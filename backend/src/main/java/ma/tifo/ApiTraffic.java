package ma.tifo;

import com.github.benmanes.caffeine.cache.*;
import io.micrometer.core.instrument.MeterRegistry;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

// Apply a bounded local limit before session lookup. Never trust a forwarded IP header.
@Component
@Order(-110)
class ApiTraffic extends OncePerRequestFilter {
  private static final org.slf4j.Logger access = LoggerFactory.getLogger("tifo.access");

  record Key(String address, boolean read, long minute) {}

  final Cache<Key, AtomicInteger> counters =
      Caffeine.newBuilder().maximumSize(20000).expireAfterWrite(Duration.ofMinutes(2)).build();
  final int reads, writes;
  final MeterRegistry metrics;

  ApiTraffic(
      MeterRegistry metrics,
      @Value("${tifo.limits.read:1800}") int reads,
      @Value("${tifo.limits.write:300}") int writes) {
    if (reads < 1 || writes < 1) throw new IllegalArgumentException("Limits must be positive");
    this.metrics = metrics;
    this.reads = reads;
    this.writes = writes;
  }

  boolean allow(String ip, boolean read, long now) {
    var key = new Key(ip, read, now / 60000);
    return counters.get(key, k -> new AtomicInteger()).incrementAndGet() <= (read ? reads : writes);
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String uri = request.getRequestURI();
    if (!uri.startsWith("/api/") && !uri.startsWith("/actuator/")) {
      if (uri.matches("/assets/[a-zA-Z0-9_-]+-[a-zA-Z0-9_-]{8,}\\.(js|css)"))
        response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      else if (uri.matches(
          "/(?:(?:venues|boards)/[a-zA-Z0-9_-]+|chair|bowl|open|seats|morocco-192)\\.(bin|json|webp|png)")) {
        var query = request.getQueryString();
        response.setHeader(
            "Cache-Control",
            query != null && query.matches("v=[a-f0-9]{16}")
                ? "public, max-age=31536000, immutable"
                : "public, max-age=300, must-revalidate");
      }
      chain.doFilter(request, response);
      return;
    }
    long start = System.nanoTime();
    try {
      long now = System.currentTimeMillis();
      boolean read = request.getMethod().equals("GET") || request.getMethod().equals("HEAD");
      if (uri.startsWith("/api/") && !allow(request.getRemoteAddr(), read, now)) {
        metrics.counter("tifo.rate.limited", "category", read ? "read" : "write").increment();
        response.setStatus(429);
        response.setHeader("Retry-After", Long.toString(60 - (now / 1000) % 60));
        response.setHeader("Cache-Control", "no-store");
        response.setContentType("application/json");
        response.getWriter().write("{\"error\":\"Too many requests. Please retry shortly.\"}");
        return;
      }
      chain.doFilter(request, response);
    } finally {
      // Log only server-defined path templates. No raw URI, query, headers, IP, or body.
      Object match = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
      String pattern = match == null ? "unmapped" : match.toString();
      if (!uri.startsWith("/actuator/") || response.getStatus() >= 400)
        access.info(
            "method={} route={} status={} duration_ms={}",
            request.getMethod(),
            pattern,
            response.getStatus(),
            (System.nanoTime() - start) / 1000000);
    }
  }
}
