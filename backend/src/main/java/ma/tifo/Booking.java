package ma.tifo;

import static ma.tifo.Security.check;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/tifo")
class Booking {
  final JdbcTemplate db;
  final Payments payments;
  final Outbox mail;

  final Live live;

  Booking(JdbcTemplate db, Payments payments, Outbox mail, Live live) {
    this.live = live;
    this.db = db;
    this.payments = payments;
    this.mail = mail;
  }

  static final String FIXTURES =
      """
      select f.*,v.name as place,v.city,v.design,
        (selling and now()>=opens and now()<closes) as open
      from fixtures f join venues v on f.venue=v.id
      """;

  @GetMapping("/catalog")
  Object catalog() {
    return db.queryForList(FIXTURES + " order by f.id");
  }

  @GetMapping("/stock")
  Object stock(@RequestParam int fixture, @AuthenticationPrincipal User user) {
    var f = db.queryForMap(FIXTURES + " where f.id=?", fixture);
    var sold =
        db.queryForList(
            "select block||'-'||seat from tickets where fixture=? and active order by block,seat",
            String.class,
            fixture);
    var orders =
        user == null
            ? List.of()
            : db.queryForList(
                """
select b.id as booking,b.fixture,b.block,(extract(epoch from b.created)*1000)::bigint as created,
 json_agg(t.seat order by t.seat)::text as codes, sum(b.price) as amount,
 json_object_agg(t.seat,json_build_object('code',case when t.admitted is null then t.pass end,
 'admitted',t.admitted,'pending',exists(select from transfers x where x.booking=t.booking and x.seat=t.seat and x.status='PENDING')))::text as passes
from bookings b join tickets t on b.id=t.booking
where coalesce(t.holder,b.owner)=? and b.status='CONFIRMED' and t.active group by b.id order by b.created desc
""",
                user.id());
    return Map.of(
        "match",
        f,
        "sold",
        sold,
        "tickets",
        orders,
        "overrides",
        db.queryForList(
            "select block,seat,available from overrides where venue=? order by block,seat",
            f.get("venue")));
  }

  record Selection(
      int fixture,
      int block,
      @NotNull @Size(min = 1, max = 6) List<@NotNull Integer> seats,
      int amount) {}

  record Ref(@NotNull UUID booking) {}

  @PostMapping("/holds")
  @Transactional
  Object hold(@AuthenticationPrincipal User u, @Valid @RequestBody Selection s) {
    check(u.verified(), 403, "Verify your email before reserving seats.");
    check(new HashSet<>(s.seats).size() == s.seats.size(), 400, "Choose distinct seats.");
    db.queryForObject("select id from users where id=? for update", UUID.class, u.id());
    var f = db.queryForMap(FIXTURES + " where f.id=? for update of f", s.fixture);
    check((boolean) f.get("open"), 409, "Sales are closed for this match.");
    check(
        !db.queryForObject(
            "select exists(select from bookings where owner=? and status='HOLD')",
            Boolean.class,
            u.id()),
        409,
        "Finish or release your previous hold in My tickets.");
    int price = 0;
    for (int seat : s.seats) {
      var chair =
          db.queryForMap(
              """
select premium,coalesce(r.available,true) and coalesce(o.available,s.available) as available
from seats s left join overrides r on r.venue=? and r.block=s.block and r.seat=0
left join overrides o on o.venue=? and o.block=s.block and o.seat=s.seat
where s.block=? and s.seat=?
""",
              f.get("venue"),
              f.get("venue"),
              s.block,
              seat);
      check((boolean) chair.get("available"), 409, "A seat is unavailable.");
      price = (int) f.get("base") + (int) chair.get("premium");
    }
    int total = price * s.seats.size();
    check(total == s.amount, 409, "Price changed. Please review the new total.");
    Instant expires = Instant.now().plusSeconds(payments.enabled ? 1920 : 300);
    if (payments.enabled)
      check(
          ((java.sql.Timestamp) f.get("closes")).toInstant().isAfter(expires),
          409,
          "Too close to the sales deadline for checkout.");
    UUID id =
        db.queryForObject(
            """
            insert into bookings(owner,fixture,block,price,expires,status)
            values(?,?,?,?,least(?,(select closes from fixtures where id=?)),'HOLD') returning id
            """,
            UUID.class,
            u.id(),
            s.fixture,
            s.block,
            price,
            java.sql.Timestamp.from(expires),
            s.fixture);
    for (int seat : s.seats)
      db.update(
          "insert into tickets(booking,fixture,block,seat) values(?,?,?,?)",
          id,
          s.fixture,
          s.block,
          seat);
    if (payments.enabled) {
      var checkout = payments.checkout(id, total, expires);
      db.update("update bookings set checkout=? where id=?", checkout.required("id").asText(), id);
    }
    live.stock(s.fixture);
    return current(u);
  }

  @GetMapping("/holds")
  Object current(@AuthenticationPrincipal User u) {
    var rows =
        db.queryForList(
            """
select b.id as booking,b.fixture,b.block,b.expires,json_agg(t.seat order by t.seat)::text as codes,
sum(b.price) as amount,b.checkout from bookings b join tickets t on t.booking=b.id
where owner=? and status='HOLD' group by b.id
""",
            u.id());
    if (rows.isEmpty()) return Map.of();
    var row = rows.getFirst();
    String session = (String) row.remove("checkout");
    if (session != null) {
      check(payments.enabled, 503, "Configure the payment service to resume checkout.");
      row.put("url", payments.lookup(session).path("url").asText(""));
    }
    return row;
  }

  @PostMapping("/confirm")
  @Transactional(noRollbackFor = ResponseStatusException.class)
  void confirm(@AuthenticationPrincipal User u, @Valid @RequestBody Ref ref) {
    settle(ref.booking, u.id(), false);
  }

  @PostMapping("/release")
  @Transactional
  void release(@AuthenticationPrincipal User u, @Valid @RequestBody Ref ref) {
    settle(ref.booking, u.id(), true);
  }

  @Transactional
  public void settle(UUID id, UUID user, boolean release) {
    var b =
        db.queryForMap(
            """
select *,expires<=clock_timestamp() as expired,(select count(*) from tickets where booking=?) as qty
from bookings where id=? for update
""",
            id,
            id);
    UUID owner = (UUID) b.get("owner");
    check(user == null || user.equals(owner), 404, "Booking not found.");
    if ("CONFIRMED".equals(b.get("status"))) return;
    check("HOLD".equals(b.get("status")), 409, "Your hold ended.");
    String session = (String) b.get("checkout"), intent = null;
    boolean expired = (boolean) b.get("expired");
    if (session != null) {
      var info = payments.lookup(session);
      if (release && "open".equals(info.path("status").asText()))
        info = payments.post("checkout/sessions/" + session + "/expire", "release-" + id, Map.of());
      expired = "expired".equals(info.path("status").asText());
      if (!expired) {
        check(
            "paid".equals(info.path("payment_status").asText())
                && !info.path("livemode").asBoolean(true)
                && id.toString().equals(info.path("client_reference_id").asText())
                && "eur".equals(info.path("currency").asText())
                && info.path("amount_total").asLong()
                    == (int) b.get("price") * (long) b.get("qty") * 100,
            409,
            "Checkout is awaiting payment.");
        intent = info.required("payment_intent").asText();
        release = false;
      }
    } else if (user == null && !expired) return;
    live.stock(b.get("fixture"));
    if (expired || release) {
      if (expired) live.notice(owner, "expired", b.get("fixture"), b.get("block"), null);
      db.update("update bookings set status=? where id=?", expired ? "EXPIRED" : "CANCELLED", id);
      db.update("update tickets set active=false where booking=?", id);
      check(!expired || user == null || release, 409, "Hold expired. Select your seats again.");
      return;
    }
    db.update(
        "update bookings set status='CONFIRMED',confirmed=now(),intent=? where id=?", intent, id);
    live.notice(owner, "confirmed", b.get("fixture"), b.get("block"), null);
    mail.notifyUser(
        owner,
        "WC 2030 MOROCCO booking confirmed",
        "Booking " + id + " · Section " + b.get("block") + ". Open My tickets to view your seats.");
  }

  @ExceptionHandler(RestClientException.class)
  @ResponseStatus(org.springframework.http.HttpStatus.BAD_GATEWAY)
  Object gateway() {
    return Map.of("error", "Checkout is unavailable. Check My tickets before trying again.");
  }
}

@Component
class Settlement {
  final JdbcTemplate db;
  final Booking booking;
  final Payments payments;

  Settlement(JdbcTemplate db, Booking booking, Payments payments) {
    this.db = db;
    this.booking = booking;
    this.payments = payments;
  }

  @Scheduled(fixedDelay = 10000)
  void reconcile() {
    for (var id :
        db.queryForList(
            "select id from bookings where status='HOLD' and (expires<=now() or checkout is not"
                + " null)",
            UUID.class)) {
      try {
        booking.settle(id, null, false);
      } catch (ResponseStatusException ignored) {
      } catch (RuntimeException e) {
        System.err.println("Checkout reconciliation deferred for " + id);
      }
    }
    for (var refund :
        db.queryForList(
            "select refund from tickets where refund_state='pending' and refund is not null",
            String.class)) {
      try {
        String status = payments.refundStatus(refund).required("status").asText();
        db.update("update tickets set refund_state=? where refund=?", status, refund);
      } catch (RuntimeException e) {
        System.err.println("Refund reconciliation deferred");
      }
    }
  }
}
