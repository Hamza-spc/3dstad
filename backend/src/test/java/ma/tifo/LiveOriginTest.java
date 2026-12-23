package ma.tifo;

import static org.junit.jupiter.api.Assertions.*;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.net.URI;
import java.nio.ByteBuffer;
import java.net.http.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.autoconfigure.web.servlet.*;
import org.springframework.boot.autoconfigure.websocket.servlet.WebSocketServletAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(classes = LiveOriginTest.Server.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles({"morocco-demo", "live-origin-test"})
class LiveOriginTest {
  @Configuration(proxyBeanMethods = false)
  @Profile("live-origin-test")
  @Import(SocketConfig.class)
  @ImportAutoConfiguration({
    ServletWebServerFactoryAutoConfiguration.class,
    DispatcherServletAutoConfiguration.class,
    WebMvcAutoConfiguration.class,
    WebSocketServletAutoConfiguration.class
  })
  static class Server {
    @Bean
    Live live() {
      return new Live(new JdbcTemplate(), new SimpleMeterRegistry());
    }
  }

  @LocalServerPort int port;

  private WebSocket connect(HttpClient client, String origin, WebSocket.Listener listener)
      throws Exception {
    return client.newWebSocketBuilder()
        .header("Origin", origin)
        .buildAsync(URI.create("ws://127.0.0.1:" + port + "/api/tifo/live"), listener)
        .get(5, TimeUnit.SECONDS);
  }

  @Test
  void pagesCanConnectThroughASeparateBackendHost(@Autowired Live live) throws Exception {
    try (var client = HttpClient.newHttpClient()) {
      var ready = new CompletableFuture<Void>();
      var signal = new CompletableFuture<String>();
      var listener = new WebSocket.Listener() {
        @Override
        public CompletionStage<?> onPong(WebSocket socket, ByteBuffer data) {
          ready.complete(null);
          return WebSocket.Listener.super.onPong(socket, data);
        }

        @Override
        public CompletionStage<?> onText(WebSocket socket, CharSequence data, boolean last) {
          signal.complete(data.toString());
          return WebSocket.Listener.super.onText(socket, data, last);
        }
      };
      var socket = connect(client, "https://wc2030-morocco.pages.dev", listener);
      // Wait for server-side registration before sending the availability signal.
      socket.sendPing(ByteBuffer.wrap(new byte[] {1}));
      ready.get(5, TimeUnit.SECONDS);
      live.stock(8);
      assertEquals("stock:8", signal.get(5, TimeUnit.SECONDS));
      socket.sendClose(WebSocket.NORMAL_CLOSURE, "done").get(5, TimeUnit.SECONDS);
    }
  }

  @Test
  void rejectDifferentSitesAndInsecureOrigins() {
    try (var client = HttpClient.newHttpClient()) {
      for (String origin : new String[] {"https://other.pages.dev", "http://wc2030-morocco.pages.dev"}) {
        var error = assertThrows(ExecutionException.class, () -> connect(client, origin, new WebSocket.Listener() {}));
        var handshake = assertInstanceOf(WebSocketHandshakeException.class, error.getCause());
        assertEquals(403, handshake.getResponse().statusCode());
      }
    }
  }
}
