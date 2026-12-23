package ma.tifo;

import static ma.tifo.Security.check;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.security.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/tifo/ticket-face")
class TicketFaces {
  private static final String EXPIRED = "Scan expired. Please start again.";
  private final JdbcTemplate db;
  private final TransactionTemplate transactions;
  private final FaceVision vision;
  private final FaceVault vault;
  private final Accounts accounts;
  private final String cookie;
  private final TicketPdf ticketPdf;
  private final Map<UUID, Scan> scans = new ConcurrentHashMap<>();

  TicketFaces(
      JdbcTemplate db,
      TransactionTemplate transactions,
      FaceVision vision,
      FaceVault vault,
      Accounts accounts,
      TicketPdf ticketPdf,
      @Value("${tifo.cookie:TIFO}") String cookie) {
    this.db = db;
    this.transactions = transactions;
    this.vision = vision;
    this.vault = vault;
    this.accounts = accounts;
    this.ticketPdf = ticketPdf;
    this.cookie = cookie;
  }

  record Ticket(@NotNull UUID booking, @Positive int seat) {}

  // Check the same prerequisites as /start on each hosted rollout, without
  // opening a scan, accessing any camera or logging account data.
  @EventListener(ApplicationReadyEvent.class)
  public void warmUp() {
    if (!vault.managed()) return;
    var log = LoggerFactory.getLogger(TicketFaces.class);
    try {
      vault.prepare();
      vision.prepare();
      log.info("Face verification ready with managed key and vision models. Active references={}",
          db.queryForObject("select count(*) from ticket_faces where expires>now()", Long.class));
    } catch (ResponseStatusException e) {
      log.error("Face verification unavailable at startup. {}", e.getReason());
    }
  }

  record Begin(@NotNull @Valid Ticket ticket, @AssertTrue boolean consent, boolean quick) {}

  record Token(@NotNull UUID id) {}

  record Scan(
      UUID id,
      String session,
      Ticket ticket,
      Object pass,
      UUID reference,
      boolean returning,
      long deadline,
      FaceChallenge challenge) {}

  private Map<String, Object> ticket(User u, Ticket t) {
    check(u.verified(), 403, "Verify your account first.");
    var row = db.queryForMap(MatchDay.LOCK_TICKET, t.booking, t.seat);
    check(u.id().equals(row.get("holder")), 404, "Ticket not found.");
    check(
        !db.queryForObject(
            "select exists(select from transfers where booking=? and seat=? and status='PENDING')",
            Boolean.class,
            t.booking,
            t.seat),
        409,
        "Resolve the pending transfer first.");
    check(row.get("admitted") == null, 409, "Entry already recorded.");
    check((boolean) row.get("upcoming"), 409, "Check-in rehearsal has ended.");
    return row;
  }

  private static boolean verified(User user, Map<String, Object> row) {
    return user.id().equals(row.get("verified_holder")) && row.get("face_verified_at") != null;
  }

  record QrPass(@NotNull @Valid Ticket ticket, @NotNull UUID code) {}

  // Rehearsals never consume the pass or affect staff attendance counts.
  private Map<String, Object> qrTicket(User u, QrPass qr) {
    var row = ticket(u, qr.ticket);
    check(qr.code.equals(row.get("pass")) && row.get("face_verified_at") == null,
        409, "Ticket changed. Reopen it.");
    return row;
  }

  @PostMapping("/choose-qr")
  @Transactional
  Object chooseQr(@AuthenticationPrincipal User u, @Valid @RequestBody QrPass qr) {
    var row = qrTicket(u, qr);
    if (row.get("qr_selected_at") == null) {
      db.update("update tickets set qr_selected_at=now() where booking=? and seat=?",
          qr.ticket.booking, qr.ticket.seat);
      ticketPdf.queue(u.id(), qr.ticket.booking, qr.ticket.seat);
    }
    return Map.of("selected", true);
  }

  @PostMapping("/simulate-qr")
  @Transactional
  Object simulateQr(@AuthenticationPrincipal User u, @Valid @RequestBody QrPass qr) {
    var row = qrTicket(u, qr);
    check(row.get("qr_selected_at") != null, 409, "Select QR check-in first.");
    return Map.of("approved", true);
  }

  @PostMapping("/status")
  @Transactional
  Object status(@AuthenticationPrincipal User u, @Valid @RequestBody Ticket ticket) {
    return Map.of(
        "verified", verified(u, ticket(u, ticket)), "enrolled", vault.reference(u.id()) != null);
  }

  @GetMapping("/reference")
  Object reference(@AuthenticationPrincipal User u) {
    return Map.of("enrolled", vault.reference(u.id()) != null);
  }

  @PostMapping("/forget")
  @Transactional
  void forget(@AuthenticationPrincipal User u) {
    vault.lock(u.id());
    db.update("delete from ticket_faces where owner=?", u.id());
    discard(u.id(), scans.get(u.id()));
  }

  @PostMapping("/start")
  Object start(
      @AuthenticationPrincipal User u, @Valid @RequestBody Begin begin, HttpServletRequest req) {
    accounts.throttle("ticket-face:" + u.id(), 12);
    String session = Security.session(req, cookie);
    check(!session.isEmpty(), 401, "Sign in to continue.");
    check(scans.size() < 256, 503, "Face scanning is busy. Try again shortly.");
    var row = transactions.execute(tx -> ticket(u, begin.ticket));
    check(row.get("qr_selected_at") == null, 409, "QR check-in already selected.");
    boolean returning = verified(u, row);
    UUID reference = vault.reference(u.id());
    // The server decides whether the returning holder can use the short notice.
    boolean quick = returning && reference != null;
    check(begin.quick == quick, 409, "Ticket changed. Reopen it.");
    vault.prepare();
    vision.prepare();
    var scan =
        new Scan(
            UUID.randomUUID(),
            session,
            begin.ticket,
            row.get("pass"),
            reference,
            returning,
            System.nanoTime() + 60_000_000_000L,
            // Enrollment and subsequent ticket checks both use one frontal pose.
            // The challenge still confirms two distinct live frames of that pose.
            new FaceChallenge(true));
    var old = scans.put(u.id(), scan);
    if (old != null)
      synchronized (old) {
        old.challenge.clear();
      }
    return Map.of("id", scan.id, "progress", scan.challenge.progress(null));
  }

  private Scan require(User u, UUID id, HttpServletRequest req) {
    Scan scan = scans.get(u.id());
    check(
        scan != null
            && scan.id.equals(id)
            && scan.deadline > System.nanoTime()
            && scan.session.equals(Security.session(req, cookie)),
        409,
        EXPIRED);
    return scan;
  }

  private void discard(UUID user, Scan scan) {
    if (scan != null && scans.remove(user, scan))
      synchronized (scan) {
        scan.challenge.clear();
      }
  }

  @Scheduled(fixedDelay = 5000)
  void purge() {
    scans.forEach(
        (owner, scan) -> {
          if (scan.deadline <= System.nanoTime()) discard(owner, scan);
        });
  }

  @PostMapping("/cancel")
  void cancel(
      @AuthenticationPrincipal User u, @Valid @RequestBody Token token, HttpServletRequest req) {
    discard(u.id(), require(u, token.id, req));
  }

  // Only images are accepted. The client cannot submit a pose, feature vector, or success flag.
  @PostMapping(path = "/frame/{id}/{sequence}", consumes = "image/jpeg")
  Object frame(
      @AuthenticationPrincipal User u,
      @PathVariable UUID id,
      @PathVariable int sequence,
      HttpServletRequest req)
      throws IOException {
    Scan scan = require(u, id, req);
    check(req.getContentLengthLong() <= FaceVision.MAX_BYTES, 413, "Invalid camera image.");
    byte[] jpeg = req.getInputStream().readNBytes(FaceVision.MAX_BYTES + 1);
    try {
      synchronized (scan) {
        check(
            require(u, id, req) == scan && sequence == scan.challenge.progress(null).next(),
            409,
            EXPIRED);
        try {
          String hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(jpeg));
          FaceVision.Sample sample = vision.analyze(jpeg);
          try {
            return scan.challenge.accept(sample, hash, System.nanoTime() / 1_000_000);
          } finally {
            sample.clear();
          }
        } catch (ResponseStatusException e) {
          discard(u.id(), scan);
          throw e;
        } catch (NoSuchAlgorithmException e) {
          throw new IllegalStateException(e);
        }
      }
    } finally {
      Arrays.fill(jpeg, (byte) 0);
    }
  }

  @PostMapping("/finish")
  @Transactional
  Object finish(
      @AuthenticationPrincipal User u, @Valid @RequestBody Token token, HttpServletRequest req) {
    var scan = require(u, token.id, req);
    synchronized (scan) {
      check(scans.remove(u.id(), scan), 409, EXPIRED);
      try {
        var features = scan.challenge.verifiedFeatures();
        var row = ticket(u, scan.ticket);
        check(
            scan.pass.equals(row.get("pass")) && row.get("qr_selected_at") == null
                && (scan.returning ? verified(u, row) : row.get("face_verified_at") == null),
            409,
            "Ticket changed. Reopen it.");
        // A changed or expired reference makes compareOrEnroll fail. A missing
        // reference at start requires the full enrollment challenge instead.
        vault.compareOrEnroll(u.id(), scan.reference, features);
        if (scan.returning) return Map.of("verified", true);
        db.update(
            "update tickets set"
                + " verified_holder=?,verified_at=coalesce(verified_at,now()),face_verified_at=now()"
                + " where booking=? and seat=?",
            u.id(),
            scan.ticket.booking,
            scan.ticket.seat);
        ticketPdf.queue(u.id(), scan.ticket.booking, scan.ticket.seat);
        db.update(
            "insert into audit(actor,action,detail) values(?,?,?)",
            u.id(),
            "Ticket face verified",
            scan.ticket.booking + " · " + scan.ticket.seat);
        return Map.of("verified", true);
      } finally {
        scan.challenge.clear();
      }
    }
  }
}
