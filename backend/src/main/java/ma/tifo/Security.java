package ma.tifo;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.dao.*;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.*;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.security.web.context.NullSecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.server.ResponseStatusException;

record User(UUID id, String email, String name, String role, boolean verified) {
  boolean staff() {
    return !role.equals("CUSTOMER");
  }
}

@Configuration
class Security {
  static final SecureRandom random = new SecureRandom();

  static String secret() {
    return HexFormat.of().formatHex(random.generateSeed(32));
  }

  static String digest(String token) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException ex) {
      throw new IllegalStateException(ex);
    }
  }

  static void check(boolean valid, int code, String error) {
    if (!valid) throw new ResponseStatusException(HttpStatus.valueOf(code), error);
  }

  static String session(HttpServletRequest req) {
    if (req.getCookies() != null)
      for (var c : req.getCookies()) if (c.getName().equals("TIFO")) return digest(c.getValue());
    return "";
  }

  @Bean
  PasswordEncoder passwords() {
    return new BCryptPasswordEncoder(12);
  }

  @Bean
  SecurityFilterChain filterChain(
      HttpSecurity http, JdbcTemplate db, @Value("${tifo.origin}") String origin) throws Exception {
    var csrf = new CookieCsrfTokenRepository();
    csrf.setCookieName("TIFO-CSRF");
    csrf.setCookieCustomizer(
        c -> c.path("/").sameSite("Lax").httpOnly(true).secure(origin.startsWith("https:")));
    return http.sessionManagement(s -> s.disable())
        .securityContext(c -> c.securityContextRepository(new NullSecurityContextRepository()))
        .csrf(c -> c.csrfTokenRepository(csrf))
        .requestCache(c -> c.disable())
        .logout(l -> l.disable())
        .authorizeHttpRequests(
            a ->
                a.requestMatchers(
                        "/api/tifo/session",
                        "/api/tifo/live",
                        "/api/tifo/catalog",
                        "/api/tifo/atlas/ask",
                        "/api/tifo/atlas/predictions",
                        "/api/tifo/stock",
                        "/api/tifo/auth/**")
                    .permitAll()
                    .requestMatchers("/api/tifo/admin/**")
                    .hasRole("ADMIN")
                    .requestMatchers("/api/tifo/staff/**")
                    .hasAnyRole("SUPPORT", "ADMIN")
                    .requestMatchers("/api/**")
                    .authenticated()
                    .anyRequest()
                    .permitAll())
        .exceptionHandling(e -> e.authenticationEntryPoint((q, r, x) -> r.setStatus(401)))
        .addFilterBefore(
            new OncePerRequestFilter() {
              protected void doFilterInternal(
                  HttpServletRequest req, HttpServletResponse res, FilterChain chain)
                  throws IOException, ServletException {
                String hash = session(req);
                if (!hash.isEmpty() && req.getRequestURI().startsWith("/api/")) {
                  var users =
                      db.query(
                          "select u.* from users u join sessions s on u.id=s.owner where s.digest=?"
                              + " and s.expires>now() and u.enabled",
                          (r, i) ->
                              new User(
                                  r.getObject("id", UUID.class),
                                  r.getString("email"),
                                  r.getString("name"),
                                  r.getString("role"),
                                  r.getBoolean("verified")),
                          hash);
                  if (!users.isEmpty()) {
                    User u = users.getFirst();
                    SecurityContextHolder.getContext()
                        .setAuthentication(
                            new UsernamePasswordAuthenticationToken(
                                u, null, List.of(new SimpleGrantedAuthority("ROLE_" + u.role()))));
                  }
                }
                chain.doFilter(req, res);
              }
            },
            AnonymousAuthenticationFilter.class)
        .build();
  }
}

@RestControllerAdvice
class Errors {
  @ExceptionHandler(ResponseStatusException.class)
  ResponseEntity<?> problem(ResponseStatusException e) {
    return ResponseEntity.status(e.getStatusCode()).body(Map.of("error", e.getReason()));
  }

  @ExceptionHandler(EmptyResultDataAccessException.class)
  ResponseEntity<?> missing() {
    return ResponseEntity.status(404).body(Map.of("error", "Record not found."));
  }

  @ExceptionHandler(DataIntegrityViolationException.class)
  ResponseEntity<?> conflict() {
    return ResponseEntity.status(409)
        .body(Map.of("error", "That record is unavailable. Refresh and try again."));
  }

  @ExceptionHandler({
    HttpMessageNotReadableException.class,
    IllegalArgumentException.class,
    org.springframework.web.bind.MethodArgumentNotValidException.class
  })
  ResponseEntity<?> invalid() {
    return ResponseEntity.badRequest().body(Map.of("error", "Check the submitted details."));
  }
}
