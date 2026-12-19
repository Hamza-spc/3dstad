package ma.tifo;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/** Replay only the fictional visitors from the December 18 demo, once per database. */
@Component
@Profile("morocco-demo")
@Order(2)
class HostedHistory implements ApplicationRunner {
  private final JdbcTemplate db;
  private final TransactionTemplate tx;

  HostedHistory(JdbcTemplate db, TransactionTemplate tx) {
    this.db = db;
    this.tx = tx;
  }

  public void run(ApplicationArguments args) throws IOException {
    var sql = new ClassPathResource("simulation.sql").getContentAsString(StandardCharsets.UTF_8);
    var log = LoggerFactory.getLogger(HostedHistory.class);
    try {
      tx.executeWithoutResult(status -> {
        db.execute("select pg_advisory_xact_lock(830041)");
        if (db.queryForObject("select to_regclass('public.simulation_people') is not null",
            Boolean.class)) return;
        // A fresh tournament may allocate different fixture IDs. Match the opener by cup number.
        var matches = db.queryForList("""
            select f.home || '/' || f.away || '/' || v.layout
            from current_fixtures f join venues v on v.id=f.venue
            left join cup_matches m on m.fixture=f.id
            where m.number is null or m.number=1 order by m.number nulls first, f.id
            """, String.class);
        if (!matches.equals(java.util.List.of("Morocco/Portugal/5","Morocco/Senegal/6",
            "Morocco/Egypt/7","Morocco/Germany/8","Morocco/Ghana/9","Morocco/Tunisia/10",
            "Morocco/Brazil/6"))) {
          log.warn("Demo history skipped because the match lineup changed");
          return;
        }
        db.execute("set local tifo.replay_at = '2026-12-18 10:59:15.517833+00'");
        db.execute("set local tifo.opener_seed = '115'");
        db.execute("lock table tickets in share row exclusive mode");
        db.execute(sql);
      });
    } catch (org.springframework.dao.DataAccessException ex) {
      // A collision rolls back the entire import. Keep the ticket office online.
      log.error("Demo history rolled back ({})", ex.getClass().getSimpleName());
    }
  }
}
