package ma.tifo;

import static ma.tifo.Security.check;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/** Local simulator. There is deliberately no card, account or provider credential input. */
@RestController
@RequestMapping("/api/tifo")
class Payments {
  final JdbcTemplate db;
  final Booking bookings;
  final Live live;
  final Outbox mail;

  Payments(JdbcTemplate db, Booking bookings, Live live, Outbox mail) {
    this.db = db;
    this.bookings = bookings;
    this.live = live;
    this.mail = mail;
  }

  record Attempt(
      @NotNull UUID booking,
      @NotNull UUID requestId,
      @NotNull @Pattern(regexp = "VISA|MASTERCARD|PAYPAL") String method,
      @NotNull @Pattern(regexp = "APPROVE|DECLINE") String scenario,
      @Positive int amount) {}

  record Result(UUID id, String status) {}

  @PostMapping("/confirm")
  @Transactional
  ResponseEntity<?> confirm(@AuthenticationPrincipal User user, @Valid @RequestBody Attempt a) {
    check(user.verified(), 403, "Verify your email before reserving seats.");
    var b = bookings.lock(a.booking, user.id());
    String status = a.scenario.equals("APPROVE") ? "SUCCEEDED" : "DECLINED";
    var prior = db.queryForList("select * from demo_payments where request_id=?", a.requestId);
    if (!prior.isEmpty()) {
      var p = prior.getFirst();
      check(
          a.booking.equals(p.get("booking"))
              && a.method.equals(p.get("method"))
              && status.equals(p.get("status"))
              && a.amount == (int) p.get("amount"),
          409,
          "Payment request already used.");
      return ResponseEntity.ok(new Result((UUID) p.get("id"), status));
    }

    check("HOLD".equals(b.get("status")), 409, "Your hold ended.");
    check(b.get("checkout") == null, 409, "Release this old hold and select seats again.");
    int total = (int) b.get("price") * (int) b.get("qty");
    check(total == a.amount, 409, "Price changed. Please review the new total.");
    check(
        db.queryForObject(
                "select count(*) from demo_payments where booking=?", Integer.class, a.booking)
            < 20,
        429,
        "Too many attempts. Release the seats and try again.");
    // Recheck after acquiring the lock, including time spent waiting behind another transaction.
    if (db.queryForObject(
        "select expires<=clock_timestamp() from bookings where id=?", Boolean.class, a.booking)) {
      bookings.endHold(b, true);
      return ResponseEntity.status(409)
          .body(Map.of("error", "Hold expired. Select your seats again."));
    }
    var p =
        db.queryForMap(
            """
insert into demo_payments(request_id,booking,method,status,amount,home,away,venue,kickoff)
select ?,?,?,?,?,f.home,f.away,v.name,f.kickoff from fixtures f join venues v on v.id=f.venue
where f.id=? returning *
""",
            a.requestId,
            a.booking,
            a.method,
            status,
            total,
            b.get("fixture"));
    UUID id = (UUID) p.get("id");
    db.update(
        "insert into atlas_events(actor,event,result) values(?,'Payment',?)",
        user.id(),
        status.equals("DECLINED") ? 402 : 200);
    if (status.equals("SUCCEEDED")) {
      db.update(
          "update bookings set status='CONFIRMED',confirmed=? where id=?",
          p.get("created"),
          a.booking);
      live.stock(b.get("fixture"));
      live.notice(user.id(), "confirmed", b.get("fixture"), b.get("block"), null);
      var seats =
          db.queryForObject(
              "select string_agg('Row '||seat/1000||' · Seat '||seat%1000, ', ' order by seat) from"
                  + " tickets where booking=?",
              String.class, a.booking);
      mail.demoReceipt(
          user.id(),
          "WC 2030 MOROCCO · Simulated payment confirmed",
          """
          Your demo booking is confirmed. No money was charged.
          %s vs %s · %s
          Section %s · %s
          %s · EUR %d · %s
          Receipt %s
          Booking %s
          Open My tickets for your tickets and payment history.
          """
              .formatted(
                  p.get("home"),
                  p.get("away"),
                  p.get("venue"),
                  b.get("block"),
                  seats,
                  a.method,
                  total,
                  ((java.sql.Timestamp) p.get("created"))
                      .toInstant()
                      .truncatedTo(java.time.temporal.ChronoUnit.SECONDS),
                  id,
                  a.booking));
    }
    return ResponseEntity.ok(new Result(id, status));
  }

  @GetMapping("/payments")
  Object mine(@AuthenticationPrincipal User user, @RequestParam(defaultValue = "0") int page) {
    return history(user.id(), "", page);
  }

  @GetMapping("/admin/payments")
  Object all(
      @RequestParam(defaultValue = "") String q, @RequestParam(defaultValue = "0") int page) {
    return history(null, q.strip(), page);
  }

  private Object history(UUID owner, String q, int page) {
    check(page >= 0 && page <= 100000 && q.length() <= 100, 400, "Invalid search.");
    boolean admin = owner == null;
    var rows =
        db.queryForList(
            """
select p.id,p.booking,p.method,p.amount,p.status,p.home,p.away,p.kickoff,p.venue,p.created,
  b.block,b.price,b.status='CANCELLED' as cancelled,case when ? then u.email end as email,
  (select json_agg(json_build_object(
    'seat',t.seat,
    'eligible',p.status='SUCCEEDED' and t.active and t.admitted is null and b.status='CONFIRMED'
      and f.kickoff-make_interval(hours=>f.cancel_hours)>now(),
    'refund',r.id,'refundedAt',r.created,'reason',case when ? then r.reason end
  ) order by t.seat)::text
  from tickets t left join demo_refund_items i on i.booking=t.booking and i.seat=t.seat
    and p.status='SUCCEEDED' left join demo_refunds r on r.id=i.refund
  where t.booking=b.id) as items
from demo_payments p join bookings b on b.id=p.booking join users u on u.id=b.owner
join fixtures f on f.id=b.fixture
where (? or b.owner=?) and (?='' or strpos(lower(concat_ws(' ',u.email,p.id,b.id,p.home,p.away,p.method,p.status)),lower(?))>0)
order by p.created desc,p.id limit 21 offset ?
""",
            admin,
            admin,
            admin,
            owner,
            q,
            q,
            page * 20);
    return Map.of("entries", rows.subList(0, Math.min(20, rows.size())), "more", rows.size() > 20);
  }
}
