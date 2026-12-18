package ma.tifo;

import static ma.tifo.Security.check;

import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/** Disposable matchday rehearsal. No routes or runner in the normal application. */
@Controller
@Profile("simulation")
@Order(2)
class Simulation implements ApplicationRunner {
  private final JdbcTemplate db;
  private final TransactionTemplate tx;
  private final Booking bookings;
  private final Operations ops;
  private final Payments payments;
  private final MatchDay gates;
  private final AccessRoom rooms;
  private final PasswordEncoder passwords;
  private final Environment env;

  Simulation(
      JdbcTemplate db,
      TransactionTemplate tx,
      Booking bookings,
      Operations ops,
      Payments payments,
      MatchDay gates,
      AccessRoom rooms,
      PasswordEncoder passwords,
      Environment env) {
    this.db = db;
    this.tx = tx;
    this.bookings = bookings;
    this.ops = ops;
    this.payments = payments;
    this.gates = gates;
    this.rooms = rooms;
    this.passwords = passwords;
    this.env = env;
  }

  @PostConstruct
  void guard() {
    if (!"jdbc:postgresql://127.0.0.1:55432/tifo_simulation"
            .equals(env.getProperty("spring.datasource.url"))
        || !"tifo_simulation".equals(db.queryForObject("select current_database()", String.class))
        || !"127.0.0.1".equals(env.getProperty("server.address"))
        || !"8090".equals(env.getProperty("server.port"))
        || !"http://127.0.0.1:8090".equals(env.getProperty("tifo.origin"))
        || !"TIFO-SIM".equals(env.getProperty("tifo.cookie"))
        || !env.getProperty("spring.mail.host", "").isBlank()
        || !env.getProperty("tifo.google-client-id", "").isBlank()) {
      throw new IllegalStateException(
          "The simulator requires the isolated loopback configuration.");
    }
  }

  @GetMapping("/simulation")
  String page() {
    return "forward:/index.html";
  }

  // These three demo personas use the ordinary authenticated login, session and CSRF flows.
  // Background visitors have no usable password.
  public void run(ApplicationArguments args) throws IOException {
    String sql = new ClassPathResource("simulation.sql").getContentAsString(StandardCharsets.UTF_8);
    tx.executeWithoutResult(
        s -> {
          db.execute("select pg_advisory_xact_lock(830041)");
          if (db.queryForObject(
              "select to_regclass('public.simulation_events') is not null", Boolean.class)) return;
          if (db.queryForObject("select exists(select from users)", Boolean.class))
            throw new IllegalStateException("Refusing to seed a database with existing accounts.");
          String hash = passwords.encode("StadiumRehearsal2030");
          db.update(
              """
              insert into users(email,name,role,verified,password) values
              ('admin@example.test','Samir • Demo admin','ADMIN',true,?),
              ('support@example.test','Inès • Demo support','SUPPORT',true,?),
              ('fan@example.test','Yasmine • Demo fan','CUSTOMER',true,?)
              """,
              hash,
              hash,
              hash);
          db.execute(sql);
          User main = person("fan"), agent = person("support");
          var order = buy(main, 8, 3, 0);
          issue(
              order,
              "One extra ticket for Tangier",
              "I booked three tickets for Morocco vs Germany and only need two. Can you help refund"
                  + " the last one without cancelling the other two?");
          var incoming = buy(visitor(14), 8, 1, 0);
          gates.offer(
              incoming.buyer,
              new MatchDay.Offer(incoming.id, incoming.seats.getFirst(), main.email()));
          var help = buy(visitor(15), 8, 2, 0);
          var thread =
              issue(
                  help,
                  "Which gate should I use?",
                  "I’m travelling with a friend. Where can I see our entrance and directions?");
          ops.reply(
              agent,
              thread,
              new Operations.Reply(
                  "Open My tickets and select the booking to find the gate printed on each ticket.",
                  "RESOLVED"));
          for (String kind :
              List.of("retry", "transfer", "refund", "full", "scan", "support", "risk"))
            event(8, kind);
          recordEvent(
              8, "Welcome", "Yasmine has an open refund request and a ticket transfer to review.");
        });
  }

  private User person(String handle) {
    return db.queryForObject(
        "select * from users where email=? and enabled and verified",
        (r, n) ->
            new User(
                r.getObject("id", UUID.class),
                r.getString("email"),
                r.getString("name"),
                r.getString("role"),
                true),
        handle + "@example.test");
  }

  private User visitor(int n) {
    return person("visitor." + n);
  }

  private User nextVisitor() {
    String handle =
        db.queryForObject(
            """
            select split_part(u.email,'@',1) from simulation_people p join users u on p.account=u.id
            where p.n<=96 and u.enabled and u.verified and u.role='CUSTOMER'
              and not exists(select from bookings b where b.owner=u.id and b.status='HOLD')
            order by random() limit 1
            """,
            String.class);
    return person(handle);
  }

  record OrderInfo(User buyer, UUID id, int block, List<Integer> seats, int price) {}

  private OrderInfo reserve(User buyer, int fixture, int count) {
    var f = db.queryForMap(Booking.FIXTURES + " where f.id=?", fixture);
    check(Boolean.TRUE.equals(f.get("open")), 409, "Choose a match with open sales.");
    if ((int) f.get("room_limit") > 0) {
      var status = (Map<?, ?>) rooms.action(buyer, new AccessRoom.Action(fixture, "join"));
      check(
          Boolean.TRUE.equals(status.get("admitted")),
          409,
          "Waiting room full. Release a place or select a different match.");
    }
    // Make a real group hold on adjacent available seats, respecting section overrides.
    var candidates =
        db.queryForList(
            """
with free as (
  select s.block,s.seat,s.premium,
    s.seat-row_number() over(partition by s.block,s.seat/1000,s.premium order by s.seat) as island
  from seats s
  left join overrides o on o.venue=? and o.block=s.block and o.seat=s.seat
  left join overrides b on b.venue=? and b.block=s.block and b.seat=0
  where s.layout=? and coalesce(o.available,s.available) and coalesce(b.available,true)
    and not exists(select from tickets t where t.fixture=? and t.active and t.block=s.block and t.seat=s.seat)
)
select block,min(seat) first_seat,premium from free
group by block,seat/1000,premium,island having count(*)>=? order by random() limit 1
""",
            f.get("venue"),
            f.get("venue"),
            f.get("layout"),
            fixture,
            count);
    check(!candidates.isEmpty(), 409, "No adjacent seats for this group.");
    var row = candidates.getFirst();
    int block = (int) row.get("block"), price = (int) row.get("premium") + (int) f.get("base");
    int first = (int) row.get("first_seat");
    List<Integer> seats = java.util.stream.IntStream.range(first, first + count).boxed().toList();
    var hold =
        (Map<?, ?>)
            bookings.hold(buyer, new Booking.Selection(fixture, block, seats, price * count));
    return new OrderInfo(buyer, (UUID) hold.get("booking"), block, seats, price);
  }

  private OrderInfo buy(User buyer, int fixture, int count, int declines) {
    var o = reserve(buyer, fixture, count);
    var method =
        List.of("VISA", "MASTERCARD", "PAYPAL").get(ThreadLocalRandom.current().nextInt(3));
    for (int i = 0; i <= declines; i++) {
      var result =
          payments.confirm(
              buyer,
              new Payments.Attempt(
                  o.id,
                  UUID.randomUUID(),
                  method,
                  i < declines ? "DECLINE" : "APPROVE",
                  count * o.price));
      check(result.getStatusCode().is2xxSuccessful(), 409, "Payment could not finish.");
    }
    recordEvent(
        fixture,
        "Payment",
        buyer.name() + " · " + count + " × €" + o.price + " · " + method + " · Section " + o.block);
    return o;
  }

  private UUID issue(OrderInfo o, String subject, String body) {
    var thread = (Map<?, ?>) ops.create(o.buyer, new Operations.TicketRequest(subject, o.id, body));
    return (UUID) thread.get("id");
  }

  private void recordEvent(int fixture, String kind, String detail) {
    db.update(
        "insert into simulation_events(fixture,kind,detail) values(?,?,?)", fixture, kind, detail);
  }

  private static final List<String> JOURNEY =
      List.of(
          "sale",
          "scan",
          "support",
          "hold",
          "retry",
          "scan",
          "release",
          "refund",
          "transfer",
          "reply",
          "scan",
          "risk",
          "sale",
          "expiry",
          "scan",
          "full",
          "support",
          "sale",
          "transfer",
          "scan");
  private int active = 8, remaining = 0;
  private String problem = "";

  private void event(int fixture, String action) {
    if (action.equals("scan")) {
      var codes =
          db.queryForList(
              """
select t.pass from tickets t join bookings b on b.id=t.booking
join simulation_people p on p.account=b.owner
where t.fixture=? and t.active and t.admitted is null and b.status='CONFIRMED'
and t.holder is null and not exists(select from transfers x where x.booking=t.booking and x.seat=t.seat and x.status='PENDING')
order by t.block,t.seat limit 16
""",
              UUID.class,
              fixture);
      check(!codes.isEmpty(), 409, "Create a sale before admitting fans.");
      var staff = person("support");
      for (UUID code : codes) gates.scan(staff, new MatchDay.Scan(fixture, code, true));
      recordEvent(fixture, "Gate", codes.size() + " tickets scanned and admitted");
      return;
    }
    if (action.equals("release")) {
      var prior =
          db.queryForList(
              """
              select b.id, u.email from bookings b join users u on u.id=b.owner
              join simulation_people p on p.account=u.id
              where b.fixture=? and b.status='HOLD' and b.expires>now()
              order by b.created limit 1
              """,
              fixture);
      check(!prior.isEmpty(), 409, "Place a mock hold first.");
      var h = prior.getFirst();
      bookings.release(
          person(h.get("email").toString().split("@")[0]), new Booking.Ref((UUID) h.get("id")));
      recordEvent(fixture, "Release", "Mock hold released · waitlist checks availability");
      return;
    }
    var actor = nextVisitor();
    if (action.equals("hold") || action.equals("expiry")) {
      var o = reserve(actor, fixture, 2);
      if (action.equals("expiry")) {
        // Advance this one mock hold only. Normal expiry releases the seats and alerts the owner.
        db.update("update bookings set expires=clock_timestamp() where id=?", o.id);
        bookings.expire(o.id);
        recordEvent(fixture, "Expired", actor.name() + " · 2 seats returned");
      } else {
        var watcher = visitor(actor.email().equals("visitor.1@example.test") ? 2 : 1);
        rooms.action(watcher, new AccessRoom.Action(fixture, "watch"));
        recordEvent(
            fixture,
            "Hold",
            actor.name() + " · 2 seats held · " + watcher.name() + " joined the waitlist");
      }
      return;
    }
    if (action.equals("queue")) {
      // A temporary one-place room, under the fixture lock. Never replace an admin's custom limit.
      check(
          db.queryForObject(
              "select room_limit=0 from current_fixtures where id=? for update",
              Boolean.class,
              fixture),
          409,
          "Use a match with the waiting room switched off.");
      var admin = person("admin");
      var second = visitor(actor.email().equals("visitor.1@example.test") ? 2 : 1);
      rooms.configure(admin, new AccessRoom.Limit(fixture, 1));
      rooms.action(actor, new AccessRoom.Action(fixture, "join"));
      var waiting = (Map<?, ?>) rooms.action(second, new AccessRoom.Action(fixture, "join"));
      check(!Boolean.TRUE.equals(waiting.get("admitted")), 409, "Second fan should be waiting.");
      buy(actor, fixture, 1, 0);
      rooms.action(second, new AccessRoom.Action(fixture, "join"));
      check(
          Boolean.TRUE.equals(((Map<?, ?>) rooms.status(second, fixture)).get("admitted")),
          409,
          "Waiting fan did not advance.");
      rooms.configure(admin, new AccessRoom.Limit(fixture, 0));
      recordEvent(
          fixture,
          "Queue",
          actor.name() + " booked · " + second.name() + " moved from first in line to admitted");
      return;
    }
    check(JOURNEY.contains(action), 400, "Unknown simulation action.");
    int size = action.equals("sale") ? ThreadLocalRandom.current().nextInt(1, 5) : 2;
    var o = buy(actor, fixture, size, action.equals("risk") ? 3 : action.equals("retry") ? 1 : 0);
    switch (action) {
      case "retry", "risk" ->
          recordEvent(
              fixture,
              "Retry",
              actor.name()
                  + (action.equals("risk")
                      ? " · 3 declines before approval · review risk signals"
                      : " · 1 decline before approval"));
      case "support", "reply" -> {
        var subject =
            action.equals("reply")
                ? "How do I transfer my second ticket?"
                : "Duplicate ticket purchase";
        var thread =
            issue(
                o,
                subject,
                action.equals("reply")
                    ? "My friend is arriving separately. How can I share one ticket?"
                    : "I only needed one ticket and accidentally paid for two. Please refund the"
                          + " extra seat and keep my first one.");
        if (action.equals("reply")) {
          var agent = person("support");
          ops.reply(
              agent,
              thread,
              new Operations.Reply(
                  "Open My tickets and choose Ticket transfers. Send the seat to your friend’s"
                      + " verified account.",
                  "IN_PROGRESS"));
          ops.reply(actor, thread, new Operations.Reply("Thanks, they have accepted it.", null));
          ops.reply(
              agent,
              thread,
              new Operations.Reply(
                  "Great. They can now open their own QR code in My tickets.", "RESOLVED"));
        }
        recordEvent(
            fixture,
            "Support",
            actor.name() + " · " + subject + (action.equals("reply") ? " · Resolved" : " · Open"));
      }
      case "transfer" -> {
        var recipient = visitor(actor.email().equals("visitor.3@example.test") ? 4 : 3);
        var offer =
            (Map<?, ?>)
                gates.offer(actor, new MatchDay.Offer(o.id, o.seats.getLast(), recipient.email()));
        gates.decide(recipient, new MatchDay.Decision((UUID) offer.get("id"), "ACCEPTED"));
        recordEvent(
            fixture, "Transfer", actor.name() + " → " + recipient.name() + " · New QR code issued");
      }
      case "refund", "full" -> {
        var seats = action.equals("full") ? o.seats : List.of(o.seats.getLast());
        ops.refund(
            person("admin"),
            new Operations.Refund(o.id, UUID.randomUUID(), seats, "Mock fan changed plans"));
        recordEvent(
            fixture,
            "Refund",
            actor.name() + " · " + seats.size() + " of 2 tickets · €" + seats.size() * o.price);
      }
    }
  }

  record Command(String action, int fixture) {}

  @GetMapping("/api/tifo/admin/simulation")
  @ResponseBody
  synchronized Object status() {
    return Map.of(
        "fixture",
        active,
        "remaining",
        remaining,
        "problem",
        problem,
        "events",
        db.queryForList("select * from simulation_events order by id desc limit 18"));
  }

  @PostMapping("/api/tifo/admin/simulation")
  @ResponseBody
  synchronized Object control(@RequestBody Command request) {
    String action = request.action();
    check(action != null, 400, "Choose an event.");
    if ("pause".equals(action)) {
      remaining = 0;
      return status();
    }
    check(remaining == 0, 409, "Pause the current run first.");
    check(
        db.queryForObject(
            "select exists(select from (" + Booking.FIXTURES + ") f where id=? and open)",
            Boolean.class,
            request.fixture()),
        409,
        "Choose an open match.");
    active = request.fixture();
    problem = "";
    if ("run".equals(action)) {
      remaining = JOURNEY.size();
      return status();
    }
    tx.executeWithoutResult(s -> event(active, action));
    return status();
  }

  @Scheduled(fixedDelay = 3000)
  synchronized void tick() {
    if (remaining == 0) return;
    String next = JOURNEY.get(JOURNEY.size() - remaining);
    try {
      tx.executeWithoutResult(s -> event(active, next));
      remaining--;
    } catch (RuntimeException e) {
      remaining = 0;
      problem =
          e instanceof ResponseStatusException error
              ? error.getReason()
              : "Could not complete " + next + ". Check available seats and demo accounts.";
      org.slf4j.LoggerFactory.getLogger(Simulation.class)
          .warn("Mock event {} paused ({})", next, e.getClass().getSimpleName());
    }
  }
}
