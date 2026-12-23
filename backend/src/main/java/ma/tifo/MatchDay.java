package ma.tifo;

import static ma.tifo.Security.check;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tifo")
class MatchDay {
  final JdbcTemplate db;
  final Live live;

  MatchDay(JdbcTemplate db, Live live) {
    this.db = db;
    this.live = live;
  }

  @GetMapping("/notifications")
  Object notifications(@AuthenticationPrincipal User u) {
    return Map.of(
        "unread",
        db.queryForObject(
            "select count(*) from notices where owner=? and not seen and (fixture is null or fixture in (select id from current_fixtures))", Long.class, u.id()),
        "items",
        db.queryForList(
            "select id,kind,fixture,block,seat,created,seen from notices where owner=? and (fixture is null or fixture in (select id from current_fixtures)) order by id"
                + " desc limit 100",
            u.id()));
  }

  record Read(@Positive Long through, @Positive Long id) {}

  @PostMapping("/notifications/read")
  void read(@AuthenticationPrincipal User u, @Valid @RequestBody Read r) {
    check((r.id == null) != (r.through == null), 400, "Choose notifications to mark as read.");
    if (r.id != null)
      db.update("update notices set seen=true where owner=? and id=?", u.id(), r.id);
    else db.update("update notices set seen=true where owner=? and id<=?", u.id(), r.through);
  }

  @GetMapping("/transfers")
  Object transfers(@AuthenticationPrincipal User u) {
    return db.queryForList(
        """
select x.id,x.created,x.status,x.seat,t.block,t.fixture,x.recipient=? as incoming,
case when x.recipient=? then s.name else r.email end as contact
from transfers x join tickets t on t.booking=x.booking and t.seat=x.seat
join users s on s.id=x.sender join users r on r.id=x.recipient
join current_fixtures f on f.id=t.fixture
where x.sender=? or x.recipient=? order by (x.status='PENDING') desc,x.created desc limit 100
""",
        u.id(),
        u.id(),
        u.id(),
        u.id());
  }

  record Offer(
      @NotNull UUID booking, @Positive int seat, @Email @NotBlank @Size(max = 254) String email) {}

  record Decision(
      @NotNull UUID id, @NotNull @Pattern(regexp = "ACCEPTED|DECLINED|REVOKED") String status) {}

  static final String LOCK_TICKET =
      """
select t.fixture,t.block,t.seat,t.pass,t.qr_selected_at,t.verified_holder,t.face_verified_at,coalesce(t.holder,b.owner) as holder,t.admitted,f.kickoff>clock_timestamp() as upcoming
from tickets t join bookings b on b.id=t.booking join fixtures f on f.id=t.fixture
where t.booking=? and t.seat=? and t.active and b.status='CONFIRMED' for update of t
""";

  void note(UUID owner, String kind, Map<String, Object> t) {
    live.notice(owner, kind, t.get("fixture"), t.get("block"), t.get("seat"));
  }

  @PostMapping("/transfers")
  @Transactional
  Object offer(@AuthenticationPrincipal User u, @Valid @RequestBody Offer r) {
    check(u.verified(), 403, "Verify your account first.");
    var t = db.queryForMap(LOCK_TICKET, r.booking, r.seat);
    check(u.id().equals(t.get("holder")), 404, "Ticket not found.");
    check(
        t.get("admitted") == null && (boolean) t.get("upcoming"),
        409,
        "This ticket cannot be transferred.");
    check(t.get("verified_holder") == null, 409, "Verified tickets cannot be transferred.");
    var recipients =
        db.queryForList(
            "select id from users where email=? and verified and enabled and id<>?",
            UUID.class,
            r.email.strip().toLowerCase(Locale.ROOT),
            u.id());
    check(!recipients.isEmpty(), 400, "Enter another verified WC 2030 MOROCCO account email.");
    UUID recipient = recipients.getFirst();
    UUID id =
        db.queryForObject(
            "insert into transfers(booking,seat,sender,recipient) values(?,?,?,?) returning id",
            UUID.class,
            r.booking,
            r.seat,
            u.id(),
            recipient);
    note(recipient, "invited", t);
    note(u.id(), "sent", t);
    audit(u, "Transfer offered", id);
    return Map.of("id", id);
  }

  @PostMapping("/transfers/decision")
  @Transactional
  void decide(@AuthenticationPrincipal User u, @Valid @RequestBody Decision r) {
    var x =
        db.queryForMap(
            "select * from transfers where id=? and (sender=? or recipient=?)",
            r.id,
            u.id(),
            u.id());
    UUID sender = (UUID) x.get("sender"), recipient = (UUID) x.get("recipient");
    check(
        u.verified() && (r.status.equals("REVOKED") ? sender : recipient).equals(u.id()),
        403,
        "This transfer belongs to another account.");
    Object booking = x.get("booking"), seat = x.get("seat");
    var t = db.queryForMap(LOCK_TICKET, booking, seat);
    check(t.get("verified_holder") == null, 409, "Verified tickets cannot be transferred.");
    check(
        t.get("admitted") == null && sender.equals(t.get("holder")) && (boolean) t.get("upcoming"),
        409,
        "This ticket cannot be transferred.");
    check(
        db.update(
                "update transfers set status=?,resolved=now() where id=? and status='PENDING'",
                r.status,
                r.id)
            == 1,
        409,
        "This transfer is closed.");
    if (r.status.equals("ACCEPTED")) {
      db.update(
          "update tickets set holder=?,pass=gen_random_uuid(),qr_selected_at=null where booking=? and seat=?",
          recipient,
          booking,
          seat);
      note(recipient, "received", t);
    }
    note(r.status.equals("REVOKED") ? recipient : sender, r.status.toLowerCase(Locale.ROOT), t);
    audit(u, "Transfer " + r.status, r.id);
  }

  @Scheduled(fixedDelay = 60000)
  @Transactional
  void expire() {
    var expired =
        db.queryForList(
            """
update transfers x set status='EXPIRED',resolved=now() from tickets t join fixtures f on f.id=t.fixture
where x.status='PENDING' and x.booking=t.booking and x.seat=t.seat and f.kickoff<=now()
returning x.sender,x.recipient,t.fixture,t.block,t.seat
""");
    for (var x : expired) {
      note((UUID) x.get("sender"), "transferExpired", x);
      note((UUID) x.get("recipient"), "transferExpired", x);
    }
  }

  record Scan(@NotNull @Min(0) Integer fixture, @NotNull UUID code, boolean admit) {}

  @PostMapping("/staff/scan")
  @Transactional
  Object scan(@AuthenticationPrincipal User u, @Valid @RequestBody Scan r) {
    var t =
        db.queryForMap(
            """
select t.booking,t.fixture,t.block,t.seat,t.admitted,coalesce(t.holder,b.owner) as holder,
  f.kickoff + interval '3 hours'>clock_timestamp() as valid
from tickets t join bookings b on b.id=t.booking join fixtures f on f.id=t.fixture
where t.pass=? and t.active and b.status='CONFIRMED' for update of t
""",
            r.code);
    check(r.fixture.equals(t.get("fixture")), 409, "Wrong match. Check the selected fixture.");
    check(t.get("admitted") == null, 409, "Already admitted. Do not admit again.");
    check((boolean) t.get("valid"), 409, "This match has ended.");
    check(
        !db.queryForObject(
            "select exists(select from transfers where booking=? and seat=? and status='PENDING')",
            Boolean.class,
            t.get("booking"),
            t.get("seat")),
        409,
        "Transfer pending. Resolve it before entry.");
    if (r.admit) {
      check(
          db.update(
                  "update tickets set admitted=clock_timestamp(),scanned_by=? where pass=? and"
                      + " admitted is null and active",
                  u.id(),
                  r.code)
              == 1,
          409,
          "Already admitted. Do not admit again.");
      note((UUID) t.get("holder"), "admitted", t);
      audit(u, "Ticket admitted", t.get("booking") + " · " + t.get("seat"));
    }
    return Map.of(
        "fixture",
        t.get("fixture"),
        "block",
        t.get("block"),
        "seat",
        t.get("seat"),
        "admitted",
        r.admit);
  }

  private void audit(User u, String action, Object detail) {
    db.update(
        "insert into audit(actor,action,detail) values(?,?,?)", u.id(), action, detail.toString());
  }
}
