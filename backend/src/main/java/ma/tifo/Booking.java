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

@RestController
@RequestMapping("/api/tifo")
class Booking {
  final JdbcTemplate db;

  final Live live;

  Booking(JdbcTemplate db, Live live) {
    this.live = live;
    this.db = db;
  }

  static final String FIXTURES =
      """
select f.*,v.name as place,v.city,v.design,v.layout,
  c.number as cup_no,(selling and now()>=opens and now()<closes and coalesce(c.ready,true) and c.hg is null) as open
from current_fixtures f join venues v on f.venue=v.id left join cup_matches c on c.fixture=f.id
""";

  @GetMapping("/catalog")
  Object catalog() {
    return db.queryForList(FIXTURES + " order by f.id");
  }

  // The carousel and purchased tickets need the signed-in fan's passes,
  // never the entire venue's reserved-seat list.
  @GetMapping("/wallet")
  List<Map<String, Object>> wallet(@AuthenticationPrincipal User user) {
    return db.queryForList(
        """
select b.id as booking,b.fixture,b.block,(extract(epoch from b.created)*1000)::bigint as created,
 json_agg(t.seat order by t.seat)::text as codes, sum(b.price) as amount,
 json_object_agg(t.seat,json_build_object('code',case when t.admitted is null then t.pass end,
 'admitted',t.admitted,'bound',t.verified_holder is not null,'faceVerified',t.face_verified_at is not null,
 'qrSelected',t.qr_selected_at is not null,'pending',exists(select from transfers x where x.booking=t.booking and x.seat=t.seat and x.status='PENDING')))::text as passes
from bookings b join tickets t on b.id=t.booking
where coalesce(t.holder,b.owner)=? and b.status='CONFIRMED' and t.active group by b.id order by b.created desc
""",
        user.id());
  }

  @GetMapping("/stock")
  Object stock(@RequestParam int fixture, @AuthenticationPrincipal User user) {
    var f = db.queryForMap(FIXTURES + " where f.id=?", fixture);
    var sold =
        db.queryForList(
            "select block||'-'||seat from tickets where fixture=? and active order by block,seat",
            String.class,
            fixture);
    var orders = user == null ? List.of() : wallet(user);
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
    // Read the joined tournament result with a fresh snapshot after any concurrent
    // score publication or participant change releases the fixture lock.
    check(
        !db.queryForList("select id from current_fixtures where id=? for update", s.fixture)
            .isEmpty(),
        404,
        "Unknown match.");
    var f = db.queryForMap(FIXTURES + " where f.id=?", s.fixture);
    check((boolean) f.get("open"), 409, "Sales are closed for this match.");
    if ((int) f.get("room_limit") > 0)
      check(
          db.queryForObject(
              "select exists(select from match_queue where fixture=? and owner=? and admitted is"
                  + " not null and expires>clock_timestamp())",
              Boolean.class,
              s.fixture,
              u.id()),
          409,
          "Join the waiting room before reserving this match.");
    for (var previous :
        db.queryForList(
            "select *,expires<=clock_timestamp() as expired from bookings where owner=? and"
                + " status='HOLD' for update",
            u.id())) {
      check(
          (boolean) previous.get("expired"),
          409,
          "Finish or release your previous hold in My tickets.");
      endHold(previous, true);
    }
    // One lookup for the whole group. Only the placeholders depend on the validated group size.
    String slots = String.join(",", Collections.nCopies(s.seats.size(), "?"));
    List<Object> params =
        new ArrayList<>(List.of(f.get("venue"), f.get("venue"), s.block, f.get("layout")));
    params.addAll(s.seats);
    var chairs =
        db.queryForList(
            """
select premium,coalesce(r.available,true) and coalesce(o.available,s.available) as available
from seats s left join overrides r on r.venue=? and r.block=s.block and r.seat=0
left join overrides o on o.venue=? and o.block=s.block and o.seat=s.seat
where s.block=? and s.layout=? and s.seat in (%s)
"""
                .formatted(slots),
            params.toArray());
    check(chairs.size() == s.seats.size(), 404, "Record not found.");
    int price = (int) f.get("base") + (int) chairs.getFirst().get("premium");
    for (var chair : chairs) {
      check((boolean) chair.get("available"), 409, "A seat is unavailable.");
      check(price == (int) f.get("base") + (int) chair.get("premium"), 409, "Seat prices differ.");
    }
    int total = price * s.seats.size();
    check(total == s.amount, 409, "Price changed. Please review the new total.");
    Instant expires = Instant.now().plusSeconds(300);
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
    db.batchUpdate(
        "insert into tickets(booking,fixture,block,seat) values(?,?,?,?)",
        s.seats.stream().map(seat -> new Object[] {id, s.fixture, s.block, seat}).toList());
    db.update("delete from match_queue where fixture=? and owner=?", s.fixture, u.id());
    db.update("delete from ticket_watch where fixture=? and owner=?", s.fixture, u.id());
    live.stock(s.fixture);
    return current(u);
  }

  @GetMapping("/holds")
  Object current(@AuthenticationPrincipal User u) {
    var rows =
        db.queryForList(
            """
select b.id as booking,b.fixture,b.block,b.expires,json_agg(t.seat order by t.seat)::text as codes,
sum(b.price) as amount from bookings b join tickets t on t.booking=b.id
where owner=? and status='HOLD' and expires>clock_timestamp() group by b.id
""",
            u.id());
    return rows.isEmpty() ? Map.of() : rows.getFirst();
  }

  @PostMapping("/release")
  @Transactional
  void release(@AuthenticationPrincipal User u, @Valid @RequestBody Ref ref) {
    var b = lock(ref.booking, u.id());
    check(!"CONFIRMED".equals(b.get("status")), 409, "Booking already confirmed.");
    if ("HOLD".equals(b.get("status"))) endHold(b, (boolean) b.get("expired"));
  }

  Map<String, Object> lock(UUID id, UUID owner) {
    return db.queryForMap(
        """
        select b.*, expires<=clock_timestamp() as expired,
          (select count(*)::int from tickets where booking=b.id and active) as qty
        from bookings b where id=? and owner=? for update
        """,
        id,
        owner);
  }

  @Transactional
  public void expire(UUID id) {
    var b =
        db.queryForMap(
            "select *,expires<=clock_timestamp() as expired from bookings where id=? for update",
            id);
    if ("HOLD".equals(b.get("status")) && (boolean) b.get("expired")) endHold(b, true);
  }

  void endHold(Map<String, Object> b, boolean expired) {
    db.update(
        "update bookings set status=? where id=?", expired ? "EXPIRED" : "CANCELLED", b.get("id"));
    db.update("update tickets set active=false where booking=?", b.get("id"));
    if (expired)
      live.notice((UUID) b.get("owner"), "expired", b.get("fixture"), b.get("block"), null);
    live.stock(b.get("fixture"));
  }
}

@Component
class Settlement {
  final JdbcTemplate db;
  final Booking booking;

  Settlement(JdbcTemplate db, Booking booking) {
    this.db = db;
    this.booking = booking;
  }

  @Scheduled(fixedDelay = 10000)
  void reconcile() {
    for (var id :
        db.queryForList(
            "select id from bookings where status='HOLD' and expires<=now()", UUID.class)) {
      try {
        booking.expire(id);
      } catch (RuntimeException e) {
        System.err.println("Hold expiration deferred for " + id);
      }
    }
  }
}
