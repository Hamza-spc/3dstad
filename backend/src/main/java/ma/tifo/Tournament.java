package ma.tifo;

import static ma.tifo.Security.check;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tifo")
class Tournament {
  private final JdbcTemplate db;
  private final Live live;

  Tournament(JdbcTemplate db, Live live) {
    this.db = db;
    this.live = live;
  }

  record Team(String code, String name, String federation, String pool, int seed) {}

  record Game(
      int number,
      int fixture,
      String stage,
      String pool,
      String home_ref,
      String away_ref,
      String home,
      String away,
      boolean ready,
      Integer hg,
      Integer ag,
      Integer hp,
      Integer ap,
      String kickoff,
      String place,
      String city,
      int design,
      int base,
      boolean open) {}

  record Row(
      Team team,
      int played,
      int wins,
      int draws,
      int losses,
      int gf,
      int ga,
      int gd,
      int points,
      boolean qualified) {}

  record State(
      int revision,
      List<Game> games,
      Map<String, List<Row>> tables,
      List<Row> thirds,
      String champion) {}

  record Score(
      @Min(1) @Max(104) int number,
      int revision,
      @Min(0) @Max(99) Integer hg,
      @Min(0) @Max(99) Integer ag,
      @Min(0) @Max(99) Integer hp,
      @Min(0) @Max(99) Integer ap) {}

  record Swap(@NotBlank String first, @NotBlank String second, int revision) {}

  static class Stats {
    final Team team;
    int w, d, l, gf, ga;
    boolean qualified;

    Stats(Team t) {
      team = t;
    }

    int points() {
      return w * 3 + d;
    }

    int played() {
      return w + d + l;
    }

    void add(int scored, int conceded) {
      gf += scored;
      ga += conceded;
      if (scored > conceded) w++;
      else if (scored == conceded) d++;
      else l++;
    }

    Row row() {
      return new Row(team, played(), w, d, l, gf, ga, gf - ga, points(), qualified);
    }
  }

  static final Comparator<Stats> RANK =
      Comparator.comparingInt(Stats::points)
          .thenComparingInt(s -> s.gf - s.ga)
          .thenComparingInt(s -> s.gf)
          .reversed()
          .thenComparingInt(s -> s.team.seed)
          .thenComparing(s -> s.team.code);

  // Assign the strongest remaining third-placed team to the first compatible
  // slot. Backtrack if the final pairing would repeat a group encounter.
  static boolean placeThirds(List<Stats> candidates, int slot, Map<String, String> refs) {
    if (candidates.isEmpty()) return true;
    for (int j = 0; j < candidates.size(); j++) {
      var team = candidates.get(j).team;
      if (team.pool.charAt(0) == 'A' + slot) continue;
      var next = new ArrayList<>(candidates);
      next.remove(j);
      if (placeThirds(next, slot + 1, refs)) {
        refs.put("T" + (slot + 1), team.name);
        return true;
      }
    }
    return false;
  }

  List<Game> games() {
    return db.query(
        """
select c.*,f.home,f.away,f.kickoff,v.name as place,v.city,v.design,f.base,
(c.ready and c.hg is null and f.selling and now()>=f.opens and now()<f.closes) as open
from cup_matches c join fixtures f on f.id=c.fixture join venues v on v.id=f.venue order by number
""",
        (r, i) ->
            new Game(
                r.getInt("number"),
                r.getInt("fixture"),
                r.getString("stage"),
                r.getString("pool"),
                r.getString("home_ref"),
                r.getString("away_ref"),
                r.getString("home"),
                r.getString("away"),
                r.getBoolean("ready"),
                (Integer) r.getObject("hg"),
                (Integer) r.getObject("ag"),
                (Integer) r.getObject("hp"),
                (Integer) r.getObject("ap"),
                r.getTimestamp("kickoff").toInstant().toString(),
                r.getString("place"),
                r.getString("city"),
                r.getInt("design"),
                r.getInt("base"),
                r.getBoolean("open")));
  }

  State calculate(boolean update) {
    int revision = db.queryForObject("select revision from cup_version", Integer.class);
    var all = games();
    Map<String, Stats> byName = new HashMap<>();
    Map<String, List<Stats>> groups = new TreeMap<>();
    Map<String, String> refs = new HashMap<>();
    for (var t :
        db.query(
            "select * from cup_teams order by pool,seed",
            (r, i) ->
                new Team(
                    r.getString("code"),
                    r.getString("name"),
                    r.getString("federation"),
                    r.getString("pool"),
                    r.getInt("seed")))) {
      var s = new Stats(t);
      groups.computeIfAbsent(t.pool, k -> new ArrayList<>()).add(s);
      byName.put(t.name, s);
      refs.put(t.pool + t.seed, t.name);
    }
    for (var g : all)
      if (g.pool != null && g.hg != null) {
        byName.get(g.home).add(g.hg, g.ag);
        byName.get(g.away).add(g.ag, g.hg);
      }
    var thirds = new ArrayList<Stats>();
    for (var entry : groups.entrySet()) {
      var group = entry.getValue();
      group.sort(RANK);
      thirds.add(group.get(2));
      if (group.stream().allMatch(s -> s.played() == 3)) {
        for (int j = 0; j < 2; j++) {
          var s = group.get(j);
          s.qualified = true;
          refs.put((j + 1) + entry.getKey(), s.team.name);
        }
      }
    }
    thirds.sort(RANK);
    if (all.stream().filter(g -> g.pool != null).allMatch(g -> g.hg != null)) {
      var best = thirds.subList(0, 8);
      best.forEach(t -> t.qualified = true);
      check(placeThirds(best, 0, refs), 409, "Unable to resolve third-place opponents.");
    }
    for (var g : all) {
      String home = refs.getOrDefault(g.home_ref, g.home_ref);
      String away = refs.getOrDefault(g.away_ref, g.away_ref);
      boolean ready = refs.containsKey(g.home_ref) && refs.containsKey(g.away_ref);
      if (update && (!home.equals(g.home) || !away.equals(g.away) || ready != g.ready)) {
        check(g.hg == null, 409, "Clear the dependent result in match " + g.number + " first.");
        db.queryForObject(
            "select id from fixtures where id=? for update", Integer.class, g.fixture);
        check(
            !db.queryForObject(
                "select exists(select from tickets where fixture=? and active)",
                Boolean.class,
                g.fixture),
            409,
            "Active tickets protect the participants in match " + g.number + ".");
        db.update("update fixtures set home=?,away=? where id=?", home, away, g.fixture);
        db.update("update cup_matches set ready=? where number=?", ready, g.number);
      }
      if (g.pool == null && g.hg != null) {
        boolean won = g.hg > g.ag || (g.hg.equals(g.ag) && g.hp > g.ap);
        refs.put("W" + g.number, won ? home : away);
        refs.put("L" + g.number, won ? away : home);
      }
    }
    var tables = new TreeMap<String, List<Row>>();
    groups.forEach((key, group) -> tables.put(key, group.stream().map(Stats::row).toList()));
    return new State(
        revision,
        update ? games() : all,
        tables,
        thirds.stream().map(Stats::row).toList(),
        refs.get("W104"));
  }

  @GetMapping("/tournament")
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  State read() {
    return calculate(false);
  }

  private void lock(int revision) {
    check(
        db.update("update cup_version set revision=revision+1 where revision=?", revision) == 1,
        409,
        "The tournament changed. Refresh before editing.");
  }

  private State finish(User u, String action, String detail) {
    var state = calculate(true);
    db.update("insert into audit(actor,action,detail) values(?,?,?)", u.id(), action, detail);
    live.catalog();
    return state;
  }

  @PostMapping("/admin/tournament/score")
  @Transactional
  State score(@AuthenticationPrincipal User u, @Valid @RequestBody Score s) {
    lock(s.revision);
    var g =
        db.queryForMap(
            """
select c.* from cup_matches c join fixtures f on c.fixture=f.id where c.number=? for update of f
""",
            s.number);
    check((boolean) g.get("ready"), 409, "Both teams must qualify first.");
    check((s.hg == null) == (s.ag == null), 400, "Enter both scores or clear both.");
    boolean penalties = s.number > 72 && s.hg != null && s.hg.equals(s.ag);
    check(
        penalties
            ? s.hp != null && s.ap != null && !s.hp.equals(s.ap)
            : s.hp == null && s.ap == null,
        400,
        "A drawn knockout match needs a decisive shootout. Otherwise leave penalties empty.");
    check(
        !db.queryForObject(
            "select exists(select from bookings where fixture=? and status='HOLD')",
            Boolean.class,
            g.get("fixture")),
        409,
        "Wait for outstanding holds to finish.");
    db.update(
        "update cup_matches set hg=?,ag=?,hp=?,ap=? where number=?",
        s.hg,
        s.ag,
        s.hp,
        s.ap,
        s.number);
    if (s.hg != null) {
      db.update("delete from match_queue where fixture=?", g.get("fixture"));
      db.update("delete from ticket_watch where fixture=?", g.get("fixture"));
    }
    return finish(u, "Tournament score", s.toString());
  }

  @PostMapping("/admin/tournament/swap")
  @Transactional
  State swap(@AuthenticationPrincipal User u, @Valid @RequestBody Swap s) {
    lock(s.revision);
    check(
        !db.queryForObject(
            "select exists(select from cup_matches where hg is not null)", Boolean.class),
        409,
        "The draw is locked after the first result.");
    check(
        !s.first.equals(s.second)
            && db.update(
                    """
                    update cup_teams t set pool=o.pool,seed=o.seed from cup_teams o
                    where (t.code=? and o.code=?) or (t.code=? and o.code=?)
                    """,
                    s.first,
                    s.second,
                    s.second,
                    s.first)
                == 2,
        400,
        "Select two different teams.");
    return finish(u, "Draw swap", s.toString());
  }
}
