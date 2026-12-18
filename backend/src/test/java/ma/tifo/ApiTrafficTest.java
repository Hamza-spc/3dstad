package ma.tifo;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import jakarta.servlet.FilterChain;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.*;

class ApiTrafficTest {
  @Test
  void parallelRequestsRespectWindowAndIndependentBuckets() {
    var filter = new ApiTraffic(new SimpleMeterRegistry(), 30, 4);
    assertEquals(
        30,
        IntStream.range(0, 400).parallel().filter(i -> filter.allow("client", true, 42)).count());
    assertTrue(filter.allow("client", false, 42));
    assertTrue(filter.allow("peer", true, 42));
    assertTrue(filter.allow("client", true, 60000));
  }

  @Test
  void rejectionStopsChainAndAdvertisesRetry() throws Exception {
    var registry = new SimpleMeterRegistry();
    var filter = new ApiTraffic(registry, 1, 1);
    FilterChain chain = mock(FilterChain.class);
    for (int i = 0; i < 2; i++) {
      var request = new MockHttpServletRequest("GET", "/api/tifo/catalog");
      request.addHeader("X-Forwarded-For", "192.0.2." + i);
      var response = new MockHttpServletResponse();
      filter.doFilter(request, response, chain);
      assertEquals(i == 0 ? 200 : 429, response.getStatus());
      if (i == 1) assertTrue(Integer.parseInt(response.getHeader("Retry-After")) >= 1);
    }
    verify(chain).doFilter(any(), any());
    assertEquals(1, registry.get("tifo.rate.limited").counter().count());
  }
}
