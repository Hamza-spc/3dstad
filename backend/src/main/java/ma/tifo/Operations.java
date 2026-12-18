package ma.tifo;

import static ma.tifo.Security.check;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tifo")
class Operations {
  final JdbcTemplate db;
  final Outbox mail;

  final Live live;

  final Atlas atlas;

  Operations(JdbcTemplate db, Outbox mail, Live live, Atlas atlas) {
    this.atlas = atlas;
    this.live = live;
    this.db = db;
    this.mail = mail;
  }

  void audit(User u, String action, Object detail) {
    db.update(
        "insert into audit(actor,action,detail) values(?,?,?)",
        u.id(),
        action,
        String.valueOf(detail));
  }

  record TicketRequest(
      @NotBlank @Size(max = 120) String subject,
      UUID booking,
      @NotBlank @Size(max = 3000) String body) {}

  record Reply(
      @NotBlank @Size(max = 3000) String body,
      @Pattern(regexp = "OPEN|IN_PROGRESS|RESOLVED") String status) {}

  @GetMapping("/cases")
  Object inbox(@AuthenticationPrincipal User u) {
    return db.queryForList(
        """
select c.*,customer.name,customer.email,agent.name as assignee,
 (select body from messages where thread=c.id order by id desc limit 1) as preview
from cases c join users customer on c.owner=customer.id left join users agent on agent.id=c.agent
where ? or c.owner=? order by case when ? and c.status<>'RESOLVED' then c.priority else 0 end desc,c.updated desc
""",
        u.staff(),
        u.id(),
        u.staff());
  }

  @PostMapping("/cases")
  @Transactional
  Object create(@AuthenticationPrincipal User u, @Valid @RequestBody TicketRequest request) {
    check(u.verified(), 403, "Verify your account to send a message.");
    if (request.booking != null)
      check(
          db.queryForObject(
              "select exists(select from bookings b join tickets t on t.booking=b.id where b.id=?"
                  + " and coalesce(t.holder,b.owner)=? and b.confirmed is not null and t.active)",
              Boolean.class,
              request.booking,
              u.id()),
          404,
          "Booking not found.");
    var id =
        db.queryForObject(
            "insert into cases(owner,booking,subject) values(?,?,?) returning id",
            UUID.class,
            u.id(),
            request.booking,
            request.subject.strip());
    db.update(
        "insert into messages(thread,author,body) values(?,?,?)", id, u.id(), request.body.strip());
    atlas.classify(id, request.subject + " " + request.body);
    live.notice(u.id(), "supportOpened");
    for (var staff :
        db.queryForList(
            "select id from users where role in ('ADMIN','SUPPORT') and enabled and id<>?",
            UUID.class,
            u.id())) live.notice(staff, "supportNew");
    mail.notifyUser(
        u.id(),
        "Support request received",
        "Your message is in the WC 2030 MOROCCO support inbox. Reference " + id);
    return Map.of("id", id);
  }

  @GetMapping("/cases/{id}")
  Object messages(@AuthenticationPrincipal User u, @PathVariable UUID id) {
    return db.queryForList(
        """
        select m.id,m.body,m.created,a.name,a.role,a.id as author
        from messages m join users a on m.author=a.id join cases c on c.id=m.thread
        where c.id=? and (c.owner=? or ?) order by m.id
        """,
        id,
        u.id(),
        u.staff());
  }

  @PostMapping("/cases/{id}")
  @Transactional
  void reply(@AuthenticationPrincipal User u, @PathVariable UUID id, @Valid @RequestBody Reply r) {
    var c =
        db.queryForMap(
            "select * from cases where id=? and (owner=? or ?) for update", id, u.id(), u.staff());
    String status = u.staff() && r.status != null ? r.status : "OPEN";
    db.update("insert into messages(thread,author,body) values(?,?,?)", id, u.id(), r.body.strip());
    db.update(
        "update cases set updated=now(),status=?,agent=? where id=?",
        status,
        u.staff() ? u.id() : c.get("agent"),
        id);
    if (!u.staff()) atlas.classify(id, r.body);
    if (u.staff()) {
      live.notice((UUID) c.get("owner"), "supportReply");
      audit(u, "Support reply", id + " · " + status);
      mail.notifyUser(
          (UUID) c.get("owner"),
          "WC 2030 MOROCCO support replied",
          "Open Support to read the reply to " + c.get("subject"));
    } else if (c.get("agent") != null) {
      live.notice((UUID) c.get("agent"), "supportNew");
      mail.notifyUser((UUID) c.get("agent"), "New customer reply", "Open support request " + id);
    }
  }

  @GetMapping("/staff/bookings")
  Object bookings(@RequestParam(defaultValue = "") String q) {
    return db.queryForList(
        """
select b.id,b.fixture,b.block,b.price,b.created,b.status,b.owner,u.name,u.email,t.seat,t.active,t.refund_state,t.admitted,
 f.kickoff-make_interval(hours=>f.cancel_hours)>now() as cancellable
from bookings b join tickets t on t.booking=b.id join users u on u.id=coalesce(t.holder,b.owner) join current_fixtures f on f.id=b.fixture
where b.confirmed is not null and (?='' or b.id::text ilike ? or u.email ilike ?)
order by b.created desc,t.seat limit 150
""",
        q,
        q + "%",
        q + "%");
  }

  record Cancellation(@NotNull UUID booking, int seat, @NotBlank @Size(max = 240) String reason) {}

  @PostMapping("/staff/cancel")
  @Transactional
  void cancel(@AuthenticationPrincipal User u, @Valid @RequestBody Cancellation req) {
    refund(u, new Refund(req.booking, UUID.randomUUID(), List.of(req.seat), req.reason), true);
  }

  record Refund(
      @NotNull UUID booking,
      @NotNull UUID requestId,
      @NotNull @Size(min = 1, max = 6) List<@NotNull Integer> seats,
      @NotBlank @Size(max = 240) String reason) {}

  @PostMapping("/admin/refunds")
  @Transactional
  Object refund(@AuthenticationPrincipal User u, @Valid @RequestBody Refund req) {
    return refund(u, req, false);
  }

  private Object refund(User u, Refund req, boolean allowLegacy) {
    var seats = req.seats.stream().distinct().sorted().toList();
    check(seats.size() == req.seats.size(), 400, "Choose distinct seats.");
    var order = db.queryForMap("select * from bookings where id=? for update", req.booking);
    var prior = db.queryForList("select * from demo_refunds where request_id=?", req.requestId);
    if (!prior.isEmpty()) {
      var r = prior.getFirst();
      check(
          req.booking.equals(r.get("booking"))
              && u.id().equals(r.get("actor"))
              && req.reason.strip().equals(r.get("reason"))
              && seats.equals(
                  db.queryForList(
                      "select seat from demo_refund_items where refund=? order by seat",
                      Integer.class,
                      r.get("id"))),
          409,
          "Refund request already used.");
      return Map.of("id", r.get("id"), "amount", r.get("amount"));
    }
    check("CONFIRMED".equals(order.get("status")), 409, "Ticket is not active.");
    check(order.get("intent") == null, 409, "This payment needs manual review.");
    boolean simulated =
        db.queryForObject(
            "select exists(select from demo_payments where booking=? and status='SUCCEEDED')",
            Boolean.class,
            req.booking);
    check(simulated || allowLegacy, 409, "No completed simulated payment.");
    int amount = seats.size() * (int) order.get("price");
    UUID id = null;
    if (simulated) {
      id =
          db.queryForObject(
              "insert into demo_refunds(request_id,booking,actor,reason,amount) values(?,?,?,?,?)"
                  + " returning id",
              UUID.class,
              req.requestId,
              req.booking,
              u.id(),
              req.reason.strip(),
              amount);
    }
    for (int seat : seats) {
      cancelSeat(u, new Cancellation(req.booking, seat, req.reason), id);
      if (simulated)
        db.update(
            "insert into demo_refund_items(booking,seat,refund) values(?,?,?)",
            req.booking,
            seat,
            id);
    }
    if (!simulated) return Map.of();
    audit(u, "Simulated refund", id + " · " + req.booking + " · EUR " + amount);
    mail.demoReceipt(
        (UUID) order.get("owner"),
        "WC 2030 MOROCCO · Simulated refund",
        "Refund "
            + id
            + "\nBooking "
            + req.booking
            + "\nEUR "
            + amount
            + " · "
            + seats.size()
            + " ticket(s) cancelled. No money moved. Open Payment history for details.");
    return Map.of("id", id, "amount", amount);
  }

  private void cancelSeat(User u, Cancellation req, UUID refundId) {
    var b =
        db.queryForMap(
            """
select b.*,t.active,t.admitted,t.holder,f.kickoff-make_interval(hours=>f.cancel_hours)>now() as allowed
from bookings b join tickets t on t.booking=b.id join current_fixtures f on f.id=b.fixture
where b.id=? and t.seat=? for update of b,t
""",
            req.booking,
            req.seat);
    check(
        (boolean) b.get("active") && "CONFIRMED".equals(b.get("status")),
        409,
        "Ticket is not active.");
    check(b.get("admitted") == null, 409, "This ticket has already been used.");
    check((boolean) b.get("allowed"), 409, "The cancellation deadline has passed.");
    String refund = refundId == null ? null : refundId.toString();
    String state = refundId == null ? "demo" : "succeeded";
    db.update(
        "update tickets set active=false,refund=?,refund_state=? where booking=? and seat=?",
        refund,
        state,
        req.booking,
        req.seat);
    db.update(
        "update bookings set status='CANCELLED' where id=? and not exists(select from tickets where"
            + " booking=? and active)",
        req.booking,
        req.booking);
    live.stock(b.get("fixture"));
    live.notice((UUID) b.get("owner"), "cancelled", b.get("fixture"), b.get("block"), req.seat);
    if (b.get("holder") != null && !b.get("holder").equals(b.get("owner")))
      live.notice((UUID) b.get("holder"), "cancelled", b.get("fixture"), b.get("block"), req.seat);
    for (var recipient :
        db.queryForList(
            "update transfers set status='CANCELLED',resolved=now() where booking=? and seat=? and"
                + " status='PENDING' returning recipient",
            UUID.class,
            req.booking,
            req.seat))
      live.notice(recipient, "revoked", b.get("fixture"), b.get("block"), req.seat);
    audit(u, "Ticket cancelled", req.booking + " · " + req.seat + " · " + req.reason);
    if (refundId == null)
      mail.notifyUser(
          (UUID) b.get("owner"),
          "WC 2030 MOROCCO ticket cancelled",
          "Booking "
              + req.booking
              + ", row "
              + (req.seat / 1000)
              + ", seat "
              + (req.seat % 1000)
              + " was cancelled. Refund status: "
              + state
              + ".");
  }

  @GetMapping("/admin/dashboard")
  Object dashboard() {
    return Map.of(
        "venues",
        db.queryForList("select * from venues where layout<>0 order by id"),
        "audit",
        db.queryForList(
            "select a.*,u.email from audit a join users u on a.actor=u.id order by a.id desc limit"
                + " 100"),
        "reports",
        db.queryForList(
            """
select f.id,
  (select count(*) from tickets h join bookings z on h.booking=z.id where z.status='HOLD' and h.fixture=f.id and h.active) as held,
  (select capacity from venue_capacity where venue=f.venue) as capacity,
  count(t.admitted) as admitted, count(distinct b.id) as orders,count(t.seat) filter(where active) as sold,
  count(t.seat) filter(where not active) as cancelled,
  coalesce(sum(b.price) filter(where active),0) as revenue,
  coalesce(sum(b.price) filter(where not active),0) as refunds
from current_fixtures f left join bookings b on b.fixture=f.id and b.confirmed is not null
left join tickets t on t.booking=b.id group by f.id,f.venue order by f.id
"""),
        "sections",
        db.queryForList("select layout,block,capacity from section_totals order by block"),
        "overrides",
        db.queryForList(
            "select o.* from overrides o join venues v on v.id=o.venue where v.layout<>0 order by"
                + " venue,block,seat"),
        "users",
        db.queryForList(
            "select id,name,email,role,verified,enabled from users order by created desc"),
        "openCases",
        db.queryForObject("select count(*) from cases where status<>'RESOLVED'", Integer.class),
        "pendingTransfers",
        db.queryForObject("select count(*) from transfers where status='PENDING'", Integer.class),
        "unsent",
        db.queryForObject("select count(*) from mail where attempts>0", Integer.class));
  }

  record Access(
      @NotNull UUID id,
      @NotNull @Pattern(regexp = "ADMIN|SUPPORT|CUSTOMER") String role,
      boolean enabled) {}

  @PostMapping("/admin/access")
  @Transactional
  void access(@AuthenticationPrincipal User u, @Valid @RequestBody Access r) {
    check(!u.id().equals(r.id), 409, "Another administrator must change your access.");
    check(
        db.update(
                "update users set role=?,enabled=? where id=? and (verified or ?='CUSTOMER')",
                r.role,
                r.enabled,
                r.id,
                r.role)
            == 1,
        409,
        "Staff accounts must verify their email first.");
    db.update("delete from sessions where owner=?", r.id);
    audit(u, "Access changed", r.id + " · " + r.role + " · enabled " + r.enabled);
  }

  record Venue(
      Integer id,
      @NotBlank @Size(max = 80) String name,
      @NotBlank @Size(max = 60) String city,
      @Min(5) @Max(10) int design) {}

  @PostMapping("/admin/venues")
  @Transactional
  void venue(@AuthenticationPrincipal User u, @Valid @RequestBody Venue v) {
    if (v.id == null)
      db.update("insert into venues(name,city,design) values(?,?,?)", v.name, v.city, v.design);
    else {
      int layout =
          db.queryForObject("select layout from venues where id=? for update", Integer.class, v.id);
      check(layout == v.design, 409, "Create a new stadium to change the seating layout.");
      check(
          db.update(
                  "update venues set name=?,city=?,design=? where id=?",
                  v.name,
                  v.city,
                  v.design,
                  v.id)
              == 1,
          404,
          "Stadium missing.");
    }
    live.catalog();
    audit(u, "Stadium saved", v);
  }

  record Fixture(
      Integer id,
      @NotBlank @Size(max = 30) String home,
      @NotBlank @Size(max = 30) String away,
      int venue,
      @NotNull Instant kickoff,
      @NotNull Instant opens,
      @NotNull Instant closes,
      @Min(1) @Max(5000) int base,
      boolean selling,
      @Min(0) @Max(720) int cancelHours) {}

  @PostMapping("/admin/fixtures")
  @Transactional
  void fixture(@AuthenticationPrincipal User u, @Valid @RequestBody Fixture f) {
    check(
        f.opens.isBefore(f.closes)
            && !f.closes.isAfter(f.kickoff)
            && !f.home.equalsIgnoreCase(f.away),
        400,
        "Check teams and sales dates.");
    check(
        db.queryForObject(
            "select exists(select from venues where id=? and layout<>0)", Boolean.class, f.venue),
        400,
        "Unknown stadium.");
    // Serialize calendar edits, including attempts to occupy a tournament
    // ground through the ordinary fixture editor.
    db.queryForObject("select revision from cup_version for update", Integer.class);
    var kickoff = java.sql.Timestamp.from(f.kickoff);
    check(
        !db.queryForObject(
            """
select exists(select from fixtures x join cup_matches c on c.fixture=x.id
  where x.id is distinct from ?::int and x.venue=? and
  (x.kickoff at time zone 'Africa/Casablanca')::date=(?::timestamptz at time zone 'Africa/Casablanca')::date)
""",
            Boolean.class,
            f.id,
            f.venue,
            kickoff),
        409,
        "This stadium already hosts a tournament match on that day.");
    var params =
        new ArrayList<Object>(
            List.of(
                f.home,
                f.away,
                f.venue,
                java.sql.Timestamp.from(f.kickoff),
                java.sql.Timestamp.from(f.opens),
                java.sql.Timestamp.from(f.closes),
                f.base,
                f.selling,
                f.cancelHours));
    if (f.id == null)
      db.update(
          "insert into fixtures(home,away,venue,kickoff,opens,closes,base,selling,cancel_hours)"
              + " values(?,?,?,?,?,?,?,?,?)",
          params.toArray());
    else {
      var prior = db.queryForMap("select * from current_fixtures where id=? for update", f.id);
      if (db.queryForObject(
          "select exists(select from cup_matches where fixture=?)", Boolean.class, f.id)) {
        check(
            prior.get("home").equals(f.home) && prior.get("away").equals(f.away),
            409,
            "Use Tournament to manage team assignments.");
        check(
            !db.queryForObject(
                """
select exists(select from fixtures where id<>? and venue=? and
(kickoff at time zone 'Africa/Casablanca')::date=(?::timestamptz at time zone 'Africa/Casablanca')::date)
""",
                Boolean.class,
                f.id,
                f.venue,
                java.sql.Timestamp.from(f.kickoff)),
            409,
            "This stadium already hosts a match on that day.");
        check(
            !db.queryForObject(
                """
select exists(
  select from cup_matches m join cup_matches other on other.fixture<>m.fixture
  join fixtures x on x.id=other.fixture
  where m.fixture=? and (
    (m.stage=other.stage and m.pool is not null and m.pool=other.pool
      and (m.home_ref in (other.home_ref,other.away_ref) or m.away_ref in (other.home_ref,other.away_ref))
      and (x.kickoff at time zone 'Africa/Casablanca')::date=(?::timestamptz at time zone 'Africa/Casablanca')::date)
    or (m.stage<>other.stage and ((m.number>other.number and x.kickoff>=?)
      or (m.number<other.number and x.kickoff<=?)))))
""",
                Boolean.class,
                f.id,
                kickoff,
                kickoff,
                kickoff),
            409,
            "Keep rounds in order and schedule each team only once per day.");
        db.update("update cup_version set revision=revision+1");
      }
      if (db.queryForObject(
          "select exists(select from tickets where fixture=? and active)", Boolean.class, f.id)) {
        check(
            prior.get("venue").equals(f.venue)
                && prior.get("home").equals(f.home)
                && prior.get("away").equals(f.away),
            409,
            "Active tickets prevent team or venue reassignment.");
      }
      params.add(f.id);
      db.update(
          "update fixtures set"
              + " home=?,away=?,venue=?,kickoff=?,opens=?,closes=?,base=?,selling=?,cancel_hours=?"
              + " where id=?",
          params.toArray());
    }
    live.catalog();
    audit(u, "Match saved", f);
  }

  record Availability(int venue, int block, @Min(0) int seat, Boolean available) {}

  @PostMapping("/admin/availability")
  @Transactional
  void override(@AuthenticationPrincipal User u, @Valid @RequestBody Availability a) {
    db.queryForList("select id from fixtures where venue=? order by id for update", a.venue);
    check(
        db.queryForObject(
            "select exists(select from seats join venues using(layout) where venues.id=? and"
                + " venues.layout<>0 and block=? and (seat=? or ?=0))",
            Boolean.class,
            a.venue,
            a.block,
            a.seat,
            a.seat),
        400,
        "Unknown section or seat.");
    boolean previouslyOpen =
        db.queryForObject(
            """
            select coalesce((select available from overrides where venue=? and block=? and seat=?),
                            (select available from seats where block=? and seat=?),true)
            """,
            Boolean.class,
            a.venue,
            a.block,
            a.seat,
            a.block,
            a.seat);
    if (a.available == null)
      db.update(
          "delete from overrides where venue=? and block=? and seat=?", a.venue, a.block, a.seat);
    else
      db.update(
          "insert into overrides values(?,?,?,?) on conflict(venue,block,seat) do update set"
              + " available=excluded.available",
          a.venue,
          a.block,
          a.seat,
          a.available);
    if (!previouslyOpen && !Boolean.FALSE.equals(a.available)) {
      // One bookable example per fixture is sufficient for a one-shot alert.
      db.update(
          """
insert into released_inventory(fixture,block,seat,released)
select distinct on (f.id) f.id,s.block,s.seat,clock_timestamp()
from current_fixtures f join seats s on s.block=? and (?=0 or s.seat=?)
left join overrides o on o.venue=f.venue and o.block=s.block and o.seat=s.seat
where f.venue=? and coalesce(o.available,s.available)
  and exists(select from ticket_watch w where w.fixture=f.id)
  and not exists(select from tickets t where t.fixture=f.id and t.block=s.block and t.seat=s.seat and t.active)
order by f.id,s.seat
on conflict(fixture,block,seat) do update set released=excluded.released
""",
          a.block,
          a.seat,
          a.seat,
          a.venue);
    }
    live.catalog();
    audit(u, "Availability changed", a);
  }
}
