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
  private final String dummy;

  Accounts(JdbcTemplate db, PasswordEncoder encoder, Outbox mail) {
    this.db = db;
    this.encoder = encoder;
    this.mail = mail;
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
        action.equals("verify") ? "Verify your Tifo account" : "Reset your Tifo password",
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
    boolean ok = encoder.matches(c.password, rows.isEmpty() ? dummy : (String) row.get("password"));
    check(
        ok && Boolean.TRUE.equals(row.get("enabled")),
        401,
        "Email or password is incorrect, or this account is disabled.");
    String token = secret();
    db.update("delete from sessions where digest=?", session(req));
    check(
        db.update(
                "insert into sessions select ?,id,now()+interval '7 days' from users where id=? and"
                    + " password=? and enabled",
                digest(token),
                row.get("id"),
                row.get("password"))
            == 1,
        401,
        "Sign in again.");
    cookie(response, token);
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
      mail.notifyUser(user, "Tifo password changed", "All devices have been signed out.");
    } else db.update("update users set verified=true where id=?", user);
  }

  @PostMapping("/profile")
  void profile(@AuthenticationPrincipal User u, @Valid @RequestBody Profile p) {
    db.update("update users set name=? where id=?", p.name.strip(), u.id());
  }

  @Scheduled(fixedDelay = 3600000)
  void cleanup() {
    db.update("delete from tokens where expires<=now()");
    db.update("delete from sessions where expires<=now()");
    db.update(
        "delete from attempts where split_part(bucket,':',2)::bigint<?",
        System.currentTimeMillis() / 600000 - 1);
  }
}
