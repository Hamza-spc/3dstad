package ma.tifo;

import java.io.IOException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.*;
import org.springframework.web.socket.*;
import org.springframework.web.socket.config.annotation.*;
import org.springframework.web.socket.handler.*;

@Configuration
@EnableWebSocket
class SocketConfig implements WebSocketConfigurer {
  private final Live live;
  private final String liveOrigin;

  SocketConfig(Live live, @Value("${tifo.live-origin:}") String liveOrigin) {
    this.live = live;
    this.liveOrigin = liveOrigin;
  }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    var registration = registry.addHandler(live, "/api/tifo/live");
    // Pages forwards the browser Origin to a separate Spring host.
    // Keep Spring's same-origin default for local and simulation profiles.
    if (!liveOrigin.isBlank()) registration.setAllowedOrigins(liveOrigin);
  }
}

// Only invalidation signals travel over sockets. Clients re-read data through authorized REST
// routes.
@Component
class Live extends TextWebSocketHandler {
  private final Map<String, WebSocketSession> clients = new ConcurrentHashMap<>();
  private final JdbcTemplate db;

  Live(JdbcTemplate db, io.micrometer.core.instrument.MeterRegistry metrics) {
    this.db = db;
    metrics.gauge("tifo.live.connections", clients, Map::size);
  }

  @Override
  public void afterConnectionEstablished(WebSocketSession s) {
    clients.put(s.getId(), new ConcurrentWebSocketSessionDecorator(s, 3000, 16384));
  }

  @Override
  public void afterConnectionClosed(WebSocketSession s, CloseStatus status) {
    clients.remove(s.getId());
  }

  private void publish(String message, UUID owner) {
    Runnable emit =
        () -> {
          var msg = new TextMessage(message);
          for (var s : clients.values()) {
            if (owner != null
                && !(s.getPrincipal() instanceof Authentication auth
                    && auth.getPrincipal() instanceof User u
                    && owner.equals(u.id()))) continue;
            try {
              if (s.isOpen()) s.sendMessage(msg);
            } catch (IOException | IllegalStateException error) {
              clients.remove(s.getId());
              try {
                s.close();
              } catch (IOException ignored) {
              }
            }
          }
        };
    if (TransactionSynchronizationManager.isSynchronizationActive())
      TransactionSynchronizationManager.registerSynchronization(
          new TransactionSynchronization() {
            @Override
            public void afterCommit() {
              emit.run();
            }
          });
    else emit.run();
  }

  void stock(Object fixture) {
    publish("stock:" + fixture, null);
  }

  void catalog() {
    publish("catalog", null);
  }

  void notice(UUID owner, String kind) {
    notice(owner, kind, null, null, null);
  }

  void notice(UUID owner, String kind, Object fixture, Object block, Object seat) {
    db.update(
        "insert into notices(owner,kind,fixture,block,seat) values(?,?,?,?,?)",
        owner,
        kind,
        fixture,
        block,
        seat);
    publish("inbox", owner);
  }
}
