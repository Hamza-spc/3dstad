package ma.tifo;

import static ma.tifo.Security.*;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.*;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tifo")
class Accounts {
  private final JdbcTemplate db;
  private final PasswordEncoder encoder;
  private final Outbox mail;
  private final GoogleIdentity google;
  private final String dummy;

  @org.springframework.beans.factory.annotation.Value("${tifo.cookie:TIFO}")
  private String cookieName;

  Accounts(JdbcTemplate db, PasswordEncoder encoder, Outbox mail, GoogleIdentity google) {
    this.db = db;
    this.encoder = encoder;
    this.mail = mail;
    this.google = google;
    dummy = encoder.encode(secret());
  }

  record Email(@NotBlank @jakarta.validation.constraints.Email @Size(max = 254) String email) {
    Email {
      if (email != null) email = email.trim().toLowerCase(Locale.ROOT);
    }
  }

  record Credentials(
      @NotBlank @jakarta.validation.constraints.Email @Size(max = 254) String email,
      @NotBlank @Size(max = 72) String password,
      @Size(max = 64) String name) {
    Credentials {
      if (email != null) email = email.trim().toLowerCase(Locale.ROOT);
    }
  }

  record Challenge(@NotBlank @Size(max = 100) String token, String password) {}

  record EmailCode(@NotNull @Pattern(regexp = "[0-9]{6}") String code) {}

  record Profile(@NotBlank @Size(max = 64) String name) {}

  static void passwordRules(String password) {
    check(
        password != null
            && !password.isBlank()
            && password.length() >= 12
            && password.getBytes(StandardCharsets.UTF_8).length <= 72,
        400,
        "Use at least 12 characters and at most 72 UTF-8 bytes.");
  }

  @GetMapping("/session")
  Map<String, Object> sessionInfo(@AuthenticationPrincipal User user, CsrfToken csrf) {
    Map<String, Object> result = new HashMap<>();
    result.put("csrf", csrf.getToken());
    result.put("user", user);
    result.put("spring", true);
    if ("TIFO-SIM".equals(cookieName)) result.put("simulation", true);
    if (!google.clientId().isEmpty()) {
      result.put("googleClientId", google.clientId());
      if (user != null)
        result.put(
            "googleLinked",
            db.queryForObject(
                "select google_sub is not null from users where id=?", Boolean.class, user.id()));
    }
    return result;
  }

  private void cookie(HttpServletResponse response, String token) {
    response.addHeader(
        "Set-Cookie",
        ResponseCookie.from(cookieName, token)
            .httpOnly(true)
            .secure(mail.origin().startsWith("https:"))
            .sameSite("Lax")
            .path("/")
            .maxAge(token.isEmpty() ? Duration.ZERO : Duration.ofDays(7))
            .build()
            .toString());
  }

  // Committed independently of a failed login attempt.
  void throttle(String key, int max) {
    int n =
        db.queryForObject(
            """
insert into attempts(bucket,n) values(?,1) on conflict(bucket) do update set n=attempts.n+1 returning n
""",
            Integer.class,
            digest(key) + ":" + System.currentTimeMillis() / 600000);
    check(n <= max, 429, "Please wait a few minutes and try again.");
  }

  private void resetLink(UUID id, String email) {
    String token = secret();
    db.update(
        """
insert into tokens(digest,owner,purpose,expires) values(?,?,'reset',now()+interval '30 minutes')
on conflict(owner,purpose) do update set digest=excluded.digest,expires=excluded.expires
""",
        digest(token),
        id);
    mail.send(
        email,
        "Reset your WC 2030 MOROCCO password",
        "Open this link within 30 minutes.\n"
            + mail.origin()
            + "/#reset="
            + token
            + "\nIf you did not request this, ignore this email.");
  }

  private String newCode() {
    return String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
  }

  // The caller holds the account row until both the code and its email have been queued.
  private void sendCode(UUID owner, String email) {
    var previous =
        db.queryForList(
            "delete from tokens where owner=? and purpose in ('verify','email_code') returning"
                + " digest",
            String.class,
            owner);
    String code = newCode();
    for (String old : previous)
      if (old.startsWith("$")) while (encoder.matches(owner + ":" + code, old)) code = newCode();
    String hash = encoder.encode(owner + ":" + code);
    db.update(
        "insert into tokens(digest,owner,purpose,expires)"
            + " values(?,?,'email_code',clock_timestamp()+interval '10 minutes')",
        hash,
        owner);
    mail.verification(email, code, hash);
  }

  private void lockUnverified(UUID owner) {
    check(
        !db.queryForObject(
            "select verified from users where id=? and enabled for update", Boolean.class, owner),
        409,
        "Already verified.");
  }

  @PostMapping("/profile/verify")
  @Transactional
  ResponseEntity<?> verify(
      @AuthenticationPrincipal User user, @Valid @RequestBody EmailCode input) {
    UUID owner = user.id();
    lockUnverified(owner);
    var active =
        db.queryForList(
            "select digest,failures from tokens where owner=? and purpose='email_code' and"
                + " expires>clock_timestamp() for update",
            owner);
    String expired = "Code expired or missing. Request a new code.";
    check(!active.isEmpty(), 400, expired);
    var challenge = active.getFirst();
    int failures = (int) challenge.get("failures");
    String limit = "Too many incorrect attempts. Request a new code.";
    check(failures < 5, 429, limit);
    String hash = (String) challenge.get("digest");
    if (!encoder.matches(owner + ":" + input.code, hash)) {
      db.update("update tokens set failures=failures+1 where digest=?", hash);
      // Return the error normally so the failed attempt commits.
      return ResponseEntity.status(failures == 4 ? 429 : 400)
          .body(
              Map.of("error", failures == 4 ? limit : "Incorrect code. Check your latest email."));
    }
    check(
        db.update("delete from tokens where digest=? and expires>clock_timestamp()", hash) == 1,
        400,
        expired);
    db.update("update users set verified=true where id=?", owner);
    return ResponseEntity.ok().build();
  }

  @PostMapping("/auth/signup")
  @Transactional
  void signup(@Valid @RequestBody Credentials c) {
    passwordRules(c.password);
    check(c.name != null && !c.name.isBlank(), 400, "Enter your name.");
    throttle("register" + c.email, 5);
    var ids =
        db.queryForList(
            "insert into users(email,name,password) values(?,?,?) on conflict do nothing returning"
                + " id",
            UUID.class,
            c.email,
            c.name.strip(),
            encoder.encode(c.password));
    check(!ids.isEmpty(), 409, "Try signing in or resetting your password.");
    sendCode(ids.getFirst(), c.email);
  }

  @PostMapping("/auth/login")
  Map<String, Boolean> login(
      @Valid @RequestBody Credentials c, HttpServletRequest req, HttpServletResponse response) {
    check(c.password.getBytes(StandardCharsets.UTF_8).length <= 72, 400, "Password is too long.");
    throttle("login" + c.email, 12);
    provisionConfiguredAdmin(c);
    var rows =
        db.queryForList("select id,password,enabled,verified from users where email=?", c.email);
    var row = rows.isEmpty() ? Map.of() : rows.getFirst();
    String password = (String) row.get("password");
    boolean ok = encoder.matches(c.password, password == null ? dummy : password);
    check(
        ok && password != null && Boolean.TRUE.equals(row.get("enabled")),
        401,
        "Email or password is incorrect, or this account is disabled.");
    startSession((UUID) row.get("id"), password, null, req, response);
    return Map.of("verified", (boolean) row.get("verified"));
  }

  /** Recover a configured deployment admin if its database seed was missed during startup. */
  private void provisionConfiguredAdmin(Credentials credentials) {
    String email = System.getenv("ADMIN_EMAIL"), configuredPassword = System.getenv("ADMIN_PASSWORD");
    if (email == null || configuredPassword == null) return;
    String normalized = email.trim().toLowerCase(Locale.ROOT);
    if (!credentials.email.equals(normalized)
        || !MessageDigest.isEqual(
            credentials.password.getBytes(StandardCharsets.UTF_8),
            configuredPassword.getBytes(StandardCharsets.UTF_8))) return;
    passwordRules(configuredPassword);
    db.update(
        "insert into users(email,name,password,role,verified) values(?,'WC 2030 MOROCCO"
            + " Admin',?,'ADMIN',true) on conflict(email) do update set"
            + " name=excluded.name,password=excluded.password,role='ADMIN',verified=true,enabled=true",
        normalized,
        encoder.encode(configuredPassword));
  }

  private void startSession(
      UUID owner,
      String password,
      String subject,
      HttpServletRequest req,
      HttpServletResponse response) {
    String token = secret();
    db.update("delete from sessions where digest=?", session(req, cookieName));
    check(
        db.update(
                "insert into sessions select ?,id,now()+interval '7 days' from users where id=? and"
                    + " (password=? or google_sub=?) and enabled",
                digest(token),
                owner,
                password,
                subject)
            == 1,
        401,
        "Sign in again.");
    cookie(response, token);
  }

  record GoogleLogin(@NotBlank @Size(max = 8192) String credential, boolean link) {}

  private String browser(String csrfCookie, HttpServletRequest req) {
    return digest(csrfCookie + ":" + session(req, cookieName));
  }

  @PostMapping("/auth/google/challenge")
  Map<String, String> googleChallenge(
      @CookieValue("TIFO-CSRF") String csrfCookie, HttpServletRequest req) {
    check(!google.clientId().isEmpty(), 503, "Google sign-in is unavailable.");
    String browser = browser(csrfCookie, req);
    throttle("google:" + browser, 40);
    String nonce = secret();
    db.update(
        "insert into google_challenges values(?,?,now()+interval '15 minutes')",
        digest(nonce),
        browser);
    return Map.of("nonce", nonce);
  }

  @PostMapping("/auth/google")
  @Transactional
  void googleLogin(
      @Valid @RequestBody GoogleLogin login,
      @AuthenticationPrincipal User user,
      @CookieValue("TIFO-CSRF") String csrfCookie,
      HttpServletRequest req,
      HttpServletResponse response) {
    check(login.link == (user != null), 409, "Your session changed. Refresh and try again.");
    var identity = google.verify(login.credential);
    check(
        db.update(
                "delete from google_challenges where digest=? and browser=? and expires>now()",
                digest(identity.nonce()),
                browser(csrfCookie, req))
            == 1,
        401,
        "Google sign-in expired. Please try again.");
    UUID owner;
    if (login.link) {
      check(
          user.verified() && user.email().equals(identity.email()),
          403,
          "Use the Google account matching your verified WC 2030 MOROCCO email.");
      check(
          db.update(
                  "update users set google_sub=? where id=? and enabled and google_sub is null",
                  identity.subject(),
                  user.id())
              == 1,
          409,
          "Google could not be linked to this account.");
      owner = user.id();
      mail.notifyUser(
          owner,
          "Google connected to WC 2030 MOROCCO",
          "You can now sign in with Google. If this wasn't you, contact support.");
    } else {
      var ids =
          db.queryForList(
              "select id from users where google_sub=?", UUID.class, identity.subject());
      if (ids.isEmpty()) {
        // For third-party addresses Google may have verified ownership only at signup.
        check(
            identity.authoritative(),
            409,
            "Verify this email with WC 2030 MOROCCO first, then connect Google in your profile.");
        ids =
            db.queryForList(
                "insert into users(email,name,verified,google_sub) values(?,?,true,?) on conflict"
                    + " do nothing returning id",
                UUID.class,
                identity.email(),
                identity.name(),
                identity.subject());
        check(
            !ids.isEmpty(),
            409,
            "Sign in with your password first, then connect Google in your profile.");
      }
      owner = ids.getFirst();
    }
    startSession(owner, null, identity.subject(), req, response);
  }

  @PostMapping("/auth/logout")
  void logout(HttpServletRequest req, HttpServletResponse response) {
    db.update("delete from sessions where digest=?", session(req, cookieName));
    cookie(response, "");
  }

  @PostMapping("/auth/forgot")
  @Transactional
  void forgot(@Valid @RequestBody Email e) {
    throttle("reset" + e.email, 4);
    db.queryForList("select id from users where email=? and enabled", UUID.class, e.email)
        .forEach(id -> resetLink(id, e.email));
  }

  @PostMapping("/profile/resend")
  @Transactional
  void resend(@AuthenticationPrincipal User user) {
    lockUnverified(user.id());
    throttle("verify" + user.email(), 4);
    sendCode(user.id(), user.email());
  }

  // Previously mailed verification links are usable until their original expiry or a resend.
  @PostMapping("/auth/{action:verify|reset}")
  @Transactional
  void confirm(@PathVariable String action, @Valid @RequestBody Challenge c) {
    var ids =
        db.queryForList(
            "delete from tokens where digest=? and purpose=? and expires>now() returning owner",
            UUID.class,
            digest(c.token),
            action);
    check(!ids.isEmpty(), 400, "Link expired or already used. Request a new one.");
    UUID user = ids.getFirst();
    if (action.equals("reset")) {
      passwordRules(c.password);
      db.update(
          "update users set password=?,verified=true where id=?", encoder.encode(c.password), user);
      db.update("delete from sessions where owner=?", user);
      db.update("delete from tokens where owner=?", user);
      mail.notifyUser(
          user, "WC 2030 MOROCCO password changed", "All devices have been signed out.");
    } else db.update("update users set verified=true where id=?", user);
  }

  @PostMapping("/profile")
  void profile(@AuthenticationPrincipal User u, @Valid @RequestBody Profile p) {
    db.update("update users set name=? where id=?", p.name.strip(), u.id());
  }

  @Scheduled(fixedDelay = 3600000)
  void cleanup() {
    db.update("delete from google_challenges where expires<=now()");
    db.update("delete from tokens where expires<=now()");
    db.update("delete from sessions where expires<=now()");
    db.update(
        "delete from attempts where split_part(bucket,':',2)::bigint<?",
        System.currentTimeMillis() / 600000 - 1);
  }
}
