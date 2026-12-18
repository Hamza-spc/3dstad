package ma.tifo;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import jakarta.servlet.http.Cookie;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.*;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.*;

@Testcontainers
@SpringBootTest(
    properties = {
      "spring.mail.host=",
      "tifo.google-client-id=",
      "TIFO_METRICS_TOKEN=monitoring-test-only-00000000000000000"
    })
@AutoConfigureMockMvc
@org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability
@EnabledIfEnvironmentVariable(named = "TIFO_CONTAINERS", matches = "1")
class PostgresTest {
  @Container
  static final PostgreSQLContainer<?> postgres =
      new PostgreSQLContainer<>("postgres:17-alpine")
          .withTmpFs(Map.of("/var/lib/postgresql/data", "rw,size=512m"));

  @DynamicPropertySource
  static void postgresProps(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", postgres::getJdbcUrl);
    registry.add("spring.datasource.username", postgres::getUsername);
    registry.add("spring.datasource.password", postgres::getPassword);
  }

  @Autowired JdbcTemplate db;
  @Autowired MockMvc mvc;
  @Autowired Booking booking;

  User account(String role) {
    String email = UUID.randomUUID() + "@example.test";
    UUID id =
        db.queryForObject(
            "insert into users(name,email,role,password,verified)"
                + " values('Test',?,?,'disabled',true) returning id",
            UUID.class,
            email,
            role);
    return new User(id, email, "Test", role, true);
  }

  Cookie login(String role) {
    var token = Security.secret();
    db.update(
        "insert into sessions values(?,?,now()+interval '5 minutes')",
        Security.digest(token),
        account(role).id());
    return new Cookie("TIFO", token);
  }

  @Test
  void oneWinnerForSameSeat() throws Exception {
    int cost =
        db.queryForObject(
            "select premium + (select base from fixtures where id=5) from seats where block=5001"
                + " and seat=1001",
            Integer.class);
    var selection = new Booking.Selection(5, 5001, List.of(1001), cost);
    var ready = new CountDownLatch(24);
    try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
      var race = new ArrayList<Future<Boolean>>();
      for (int i = 0; i < 24; i++) {
        var buyer = account("CUSTOMER");
        race.add(
            pool.submit(
                () -> {
                  ready.countDown();
                  assertTrue(ready.await(20, TimeUnit.SECONDS));
                  try {
                    booking.hold(buyer, selection);
                    return true;
                  } catch (DataIntegrityViolationException conflict) {
                    assertTrue(conflict.getMostSpecificCause().getMessage().contains("one_claim"));
                    return false;
                  }
                }));
      }
      int winners = 0;
      for (var result : race) if (result.get(40, TimeUnit.SECONDS)) winners++;
      assertEquals(1, winners);
    }
    assertEquals(
        1,
        db.queryForObject(
            "select count(*) from bookings where fixture=5 and status='HOLD'", Integer.class));
  }

  @Test
  @Transactional
  void capacityReflectsClosuresWithoutRescanningInventory() {
    assertEquals(
        377957, db.queryForObject("select sum(capacity) from section_totals", Integer.class));
    var venue = db.queryForObject("select venue from fixtures where id=5", Integer.class);
    var sql = "select capacity from venue_capacity where venue=?";
    db.update("insert into overrides values(?,5001,1001,false)", venue);
    assertEquals(114999, db.queryForObject(sql, Integer.class, venue));
    db.update("insert into overrides values(?,5001,0,false)", venue);
    int size =
        db.queryForObject("select capacity from section_totals where block=5001", Integer.class);
    assertEquals(115000 - size, db.queryForObject(sql, Integer.class, venue));
  }

  @Test
  @Transactional
  void healthAndAdminBoundaries() throws Exception {
    mvc.perform(get("/actuator/health"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.components").doesNotExist());
    var customer = login("CUSTOMER");
    for (String path :
        List.of(
            "/actuator/prometheus",
            "/actuator/metrics",
            "/v3/api-docs",
            "/swagger-ui/index.html",
            "/api/tifo/admin/dashboard")) {
      mvc.perform(get(path)).andExpect(status().isUnauthorized());
      mvc.perform(get(path).cookie(customer)).andExpect(status().isForbidden());
    }
    var admin = login("ADMIN");
    mvc.perform(get("/v3/api-docs").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.paths['/api/tifo/holds'].post").exists());
    mvc.perform(
            get("/actuator/prometheus")
                .header("Authorization", "Bearer monitoring-test-only-00000000000000000"))
        .andExpect(status().isOk());
    mvc.perform(
            get("/api/tifo/admin/dashboard")
                .header("Authorization", "Bearer monitoring-test-only-00000000000000000"))
        .andExpect(status().isUnauthorized());
    mvc.perform(post("/api/tifo/holds").cookie(customer)).andExpect(status().isForbidden());
  }
}
