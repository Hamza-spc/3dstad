package ma.tifo;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Only the public deployment uses the gateway. Do not accept direct requests to its origin. */
@Component
@Order(-120)
@ConditionalOnProperty(name = "tifo.edge.key")
class PublicGateway extends OncePerRequestFilter {
  private final byte[] expected;
  private final String site;

  PublicGateway(@Value("${tifo.edge.key}") String key, @Value("${tifo.origin}") String site) {
    if (!key.matches("[0-9a-f]{64}") || !site.startsWith("https://"))
      throw new IllegalArgumentException("Invalid public gateway configuration");
    this.expected = key.getBytes(StandardCharsets.US_ASCII);
    this.site = site;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String key = request.getHeader("X-WC-Gateway");
    String client = request.getHeader("X-WC-Client");
    String path = request.getRequestURI();
    if (key == null
        || !MessageDigest.isEqual(expected, key.getBytes(StandardCharsets.US_ASCII))
        || client == null
        || !client.matches("[0-9a-fA-F:.]{2,45}")
        || !(path.matches("/api/tifo/[a-zA-Z0-9/_-]+")
            || path.equals("/actuator/health/readiness"))) {
      response.setStatus(404);
      return;
    }
    // The gateway validates the public Origin and replaces all forwarding headers.
    String host = java.net.URI.create(site).getHost();
    chain.doFilter(
        new HttpServletRequestWrapper(request) {
          @Override
          public String getRemoteAddr() {
            return client;
          }

          @Override
          public String getServerName() {
            return host;
          }

          @Override
          public int getServerPort() {
            return 443;
          }

          @Override
          public String getScheme() {
            return "https";
          }

          @Override
          public boolean isSecure() {
            return true;
          }
        },
        response);
  }
}
