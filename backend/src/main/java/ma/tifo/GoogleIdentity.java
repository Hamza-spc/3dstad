package ma.tifo;

import static ma.tifo.Security.check;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Component;

@Component
class GoogleIdentity {
  private final String clientId;
  private final JwtDecoder decoder;

  @Autowired
  GoogleIdentity(@Value("${tifo.google-client-id}") String clientId) {
    this(
        clientId,
        NimbusJwtDecoder.withJwkSetUri("https://www.googleapis.com/oauth2/v3/certs")
            .jwsAlgorithm(SignatureAlgorithm.RS256)
            .build());
  }

  GoogleIdentity(String clientId, JwtDecoder decoder) {
    this.clientId = clientId.strip();
    if (!this.clientId.isEmpty()
        && !this.clientId.matches("[a-zA-Z0-9_-]+[.]apps[.]googleusercontent[.]com"))
      throw new IllegalStateException("GOOGLE_CLIENT_ID must be the public Google web client ID.");
    this.decoder = decoder;
  }

  String clientId() {
    return clientId;
  }

  record Identity(String subject, String email, String name, String nonce, boolean authoritative) {}

  Identity verify(String credential) {
    check(!clientId.isEmpty(), 503, "Google sign-in is unavailable.");
    String message = "Google could not verify this sign-in. Please try again.";
    try {
      Jwt jwt = decoder.decode(credential);
      Instant now = Instant.now();
      String issuer = jwt.getClaimAsString("iss");
      String subject = jwt.getSubject();
      String nonce = jwt.getClaimAsString("nonce");
      String email = jwt.getClaimAsString("email");
      check(
          ("https://accounts.google.com".equals(issuer) || "accounts.google.com".equals(issuer))
              && List.of(clientId).equals(jwt.getAudience())
              && (!jwt.hasClaim("azp") || clientId.equals(jwt.getClaimAsString("azp")))
              && jwt.getExpiresAt() != null
              && jwt.getExpiresAt().isAfter(now)
              && jwt.getIssuedAt() != null
              && !jwt.getIssuedAt().isAfter(now.plusSeconds(60))
              && jwt.getIssuedAt().isAfter(now.minusSeconds(600))
              && nonce != null
              && nonce.length() == 64
              && subject != null
              && !subject.isBlank()
              && subject.length() <= 255
              && Boolean.TRUE.equals(jwt.getClaims().get("email_verified"))
              && email != null
              && email.length() <= 254
              && email.indexOf('@') > 0,
          401,
          message);
      email = email.strip().toLowerCase(Locale.ROOT);
      String name = jwt.getClaimAsString("name");
      if (name == null || name.isBlank()) name = email.substring(0, email.indexOf('@'));
      name = name.strip();
      if (name.codePointCount(0, name.length()) > 64)
        name = name.substring(0, name.offsetByCodePoints(0, 64));
      String domain = jwt.getClaimAsString("hd");
      return new Identity(
          subject,
          email,
          name,
          nonce,
          email.endsWith("@gmail.com") || (domain != null && !domain.isBlank()));
    } catch (JwtException | IllegalArgumentException e) {
      throw new org.springframework.web.server.ResponseStatusException(
          org.springframework.http.HttpStatus.UNAUTHORIZED, message);
    }
  }
}
