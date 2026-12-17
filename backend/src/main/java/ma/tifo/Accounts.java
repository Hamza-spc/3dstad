package ma.tifo;

import static ma.tifo.Security.*;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.springframework.http.ResponseCookie;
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
        ResponseCookie.from("TIFO", token)
            .httpOnly(true)
            .secure(mail.origin().startsWith("https:"))
            .sameSite("Lax")
            .path("/")
            .maxAge(token.isEmpty() ? Duration.ZERO : Duration.ofDays(7))
            .build()
            .toString());
  }

  // Committed independently of a failed login attempt.
  private void throttle(String key, int max) {
    int n =
        db.queryForObject(
            """
insert into attempts(bucket,n) values(?,1) on conflict(bucket) do update set n=attempts.n+1 returning n
""",
            Integer.class,
            digest(key) + ":" + System.currentTimeMillis() / 600000);
    check(n <= max, 429, "Please wait a few minutes and try again.");
  }

  private void link(UUID id, String email, String action) {
    String token = secret();
    db.update(
        """
        insert into tokens values(?,?,?,now()+interval '30 minutes')
        on conflict(owner,purpose) do update set digest=excluded.digest,expires=excluded.expires
        """,
        digest(token),
        id,
        action);
    mail.send(
        email,
        action.equals("verify")
            ? "Verify your WC 2030 MOROCCO account"
            : "Reset your WC 2030 MOROCCO password",
        "Open this link within 30 minutes.\n"
            + mail.origin()
            + "/#"
            + action
            + "="
            + token
            + "\nIf you did not request this, ignore this email.");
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
    link(ids.getFirst(), c.email, "verify");
  }

  @PostMapping("/auth/login")
  void login(
      @Valid @RequestBody Credentials c, HttpServletRequest req, HttpServletResponse response) {
    check(c.password.getBytes(StandardCharsets.UTF_8).length <= 72, 400, "Password is too long.");
    throttle("login" + c.email, 12);
    var rows = db.queryForList("select id,password,enabled from users where email=?", c.email);
    var row = rows.isEmpty() ? Map.of() : rows.getFirst();
    String password = (String) row.get("password");
    boolean ok = encoder.matches(c.password, password == null ? dummy : password);
    check(
        ok && password != null && Boolean.TRUE.equals(row.get("enabled")),
        401,
        "Email or password is incorrect, or this account is disabled.");
    startSession((UUID) row.get("id"), password, null, req, response);
  }

  private void startSession(
      UUID owner,
      String password,
      String subject,
      HttpServletRequest req,
      HttpServletResponse response) {
    String token = secret();
    db.update("delete from sessions where digest=?", session(req));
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
    return digest(csrfCookie + ":" + session(req));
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
    db.update("delete from sessions where digest=?", session(req));
    cookie(response, "");
  }

  @PostMapping("/auth/forgot")
  @Transactional
  void forgot(@Valid @RequestBody Email e) {
    throttle("reset" + e.email, 4);
    db.queryForList("select id from users where email=? and enabled", UUID.class, e.email)
        .forEach(id -> link(id, e.email, "reset"));
  }

  @PostMapping("/profile/resend")
  @Transactional
  void resend(@AuthenticationPrincipal User user) {
    check(!user.verified(), 409, "Already verified.");
    throttle("verify" + user.email(), 4);
    link(user.id(), user.email(), "verify");
  }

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
