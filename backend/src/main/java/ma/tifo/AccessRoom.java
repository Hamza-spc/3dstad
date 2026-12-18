package ma.tifo;

import static ma.tifo.Security.check;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tifo")
class AccessRoom {
  final JdbcTemplate db;
  final Live live;

  AccessRoom(JdbcTemplate db, Live live) {
    this.db = db;
    this.live = live;
  }

  record Limit(int fixture, @Min(0) @Max(5000) int places) {}

  record Action(
      int fixture, @NotNull @Pattern(regexp = "join|leave|watch|unwatch") String action) {}

  @GetMapping("/admin/rooms")
  Object rooms() {
    return db.queryForList(
        """
select id,room_limit,
(select count(*) from match_queue where fixture=f.id and expires>now() and admitted is null) waiting,
(select count(*) from match_queue where fixture=f.id and expires>now() and admitted is not null) inside,
(select count(*) from ticket_watch where fixture=f.id) watching
from current_fixtures f order by f.id
""");
  }

  @PostMapping("/admin/rooms")
  @Transactional
  void configure(@AuthenticationPrincipal User u, @RequestBody @Valid Limit r) {
    check(
        !db.queryForList("select id from current_fixtures where id=? for update", r.fixture)
            .isEmpty(),
        404,
        "Unknown match.");
    db.update("update fixtures set room_limit=? where id=?", r.places, r.fixture);
    if (r.places == 0) db.update("delete from match_queue where fixture=?", r.fixture);
    else promote(r.fixture, r.places);
    db.update(
        "insert into audit(actor,action,detail) values(?,'Waiting room',?)", u.id(), r.toString());
    live.catalog();
  }

  @GetMapping("/room")
  Object status(@AuthenticationPrincipal User u, @RequestParam int fixture) {
    return db.queryForMap(
        """
select f.room_limit, q.expires, q.admitted is not null as admitted,
exists(select from ticket_watch w where w.owner=? and w.fixture=f.id) watching,
case when q.admitted is null and q.sequence is not null then 1+(
  select count(*) from match_queue x where x.fixture=f.id and x.expires>now()
    and x.admitted is null and x.sequence<q.sequence) else 0 end as position
from current_fixtures f left join match_queue q on q.fixture=f.id and q.owner=? and q.expires>now()
where f.id=?
""",
        u.id(),
        u.id(),
        fixture);
  }

  @PostMapping("/room")
  @Transactional
  Object action(@AuthenticationPrincipal User u, @Valid @RequestBody Action r) {
    check(u.verified(), 403, "Verify your email first.");
    check(
        !db.queryForList("select id from current_fixtures where id=? for update", r.fixture)
            .isEmpty(),
        404,
        "Unknown match.");
    var f = db.queryForMap(Booking.FIXTURES + " where f.id=?", r.fixture);
    int places = (int) f.get("room_limit");
    if (r.action.equals("join") || r.action.equals("watch"))
      check((boolean) f.get("open"), 409, "Sales are closed.");
    switch (r.action) {
      case "join" -> {
        check(places > 0, 409, "This match has no waiting room.");
        // Waiting clients renew their presence. An admission has a fixed deadline.
        db.update("delete from match_queue where fixture=? and expires<=now()", r.fixture);
        db.update(
            """
insert into match_queue(fixture,owner,expires) values(?,?,now()+interval '2 minutes')
on conflict(fixture,owner) do update set expires=excluded.expires where match_queue.admitted is null
""",
            r.fixture,
            u.id());
        promote(r.fixture, places);
      }
      case "leave" -> {
        db.update("delete from match_queue where fixture=? and owner=?", r.fixture, u.id());
        if (places > 0) promote(r.fixture, places);
      }
      case "watch" ->
          db.update(
              "insert into ticket_watch(fixture,owner) values(?,?) on conflict do nothing",
              r.fixture,
              u.id());
      case "unwatch" ->
          db.update("delete from ticket_watch where fixture=? and owner=?", r.fixture, u.id());
    }
    return status(u, r.fixture);
  }

  // The fixture lock serializes allocation with holds and administrator changes.
  void promote(int fixture, int places) {
    db.update("delete from match_queue where fixture=? and expires<=now()", fixture);
    db.update(
        """
update match_queue set admitted=now(),expires=now()+interval '10 minutes' where sequence in
 (select sequence from match_queue where fixture=? and admitted is null order by sequence
  limit greatest(0,?-(select count(*) from match_queue where fixture=? and admitted is not null)))
""",
        fixture,
        places,
        fixture);
  }

  @Scheduled(fixedDelay = 5000)
  @Transactional
  void tick() {
    for (var f :
        db.queryForList(
            """
select id,room_limit,(closes<=now() or not selling or opens>now()) as closed from fixtures
where room_limit>0 and exists(select from match_queue where fixture=fixtures.id)
order by id for update skip locked
""")) {
      if ((boolean) f.get("closed"))
        db.update("delete from match_queue where fixture=?", f.get("id"));
      else promote((int) f.get("id"), (int) f.get("room_limit"));
    }
    db.update(
        "delete from ticket_watch w using fixtures f where w.fixture=f.id and f.closes<=now()");
    // Recheck the chair after commit, including overrides and intervening rebookings.
    for (var release :
        db.queryForList(
            """
with batch as (delete from released_inventory returning *)
select distinct on(r.fixture) r.fixture,r.block,r.seat,r.released from batch r
join fixtures f on r.fixture=f.id join seats s on (s.block,s.seat)=(r.block,r.seat)
left join cup_matches c on c.fixture=f.id
left join overrides b on b.venue=f.venue and b.block=r.block and b.seat=0
left join overrides o on o.venue=f.venue and o.block=r.block and o.seat=r.seat
where f.selling and now()>=opens and now()<closes and coalesce(c.ready,true) and c.hg is null
  and coalesce(b.available,true) and coalesce(o.available,s.available)
  and not exists(select from tickets t where t.fixture=r.fixture and t.active and t.block=r.block and t.seat=r.seat)
order by r.fixture,r.released desc
""")) {
      for (UUID owner :
          db.queryForList(
              "delete from ticket_watch where fixture=? and joined<=? returning owner",
              UUID.class,
              release.get("fixture"),
              release.get("released")))
        live.notice(
            owner,
            "seatReleased",
            release.get("fixture"),
            release.get("block"),
            release.get("seat"));
    }
  }
}
