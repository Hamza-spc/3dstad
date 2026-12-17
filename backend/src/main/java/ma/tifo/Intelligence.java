package ma.tifo;

import static ma.tifo.Security.check;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.*;
import org.springframework.web.servlet.config.annotation.*;

// Observe outcomes after transactional handlers finish. Never store request bodies, passes or
// payment details.
@RestController
@RequestMapping("/api/tifo/admin")
class Intelligence implements WebMvcConfigurer {
  final JdbcTemplate db;

  Intelligence(JdbcTemplate db) {
    this.db = db;
  }

  static final Map<String, String> events =
      Map.of(
          "/api/tifo/holds",
          "Booking",
          "/api/tifo/confirm",
          "Payment",
          "/api/tifo/transfers",
          "Transfer",
          "/api/tifo/staff/scan",
          "Admission",
          "/api/tifo/release",
          "Release");

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry
        .addInterceptor(
            new HandlerInterceptor() {
              @Override
              public void afterCompletion(
                  HttpServletRequest request,
                  HttpServletResponse response,
                  Object handler,
                  Exception error) {
                if (!request.getMethod().equals("POST")
                    || !(request.getUserPrincipal() instanceof Authentication a)
                    || !(a.getPrincipal() instanceof User user)) return;
                String event = events.get(request.getRequestURI());
                if (event == null) return;
                if (event.equals("Payment") && response.getStatus() < 400) return;
                try {
                  db.update(
                      "insert into atlas_events(actor,event,result) values(?,?,?)",
                      user.id(),
                      event,
                      response.getStatus());
                } catch (DataAccessException ignored) {
                  /* Telemetry must not affect checkout. */
                }
              }
            })
        .addPathPatterns(events.keySet().toArray(String[]::new));
  }

  @Scheduled(fixedDelay = 86400000)
  void purge() {
    db.update("delete from atlas_events where created<now()-interval '30 days'");
  }

  // Compare this ten-minute burst with previous nonempty ten-minute windows.
  // Small samples use explicit signal thresholds instead of a fitted baseline.
  @GetMapping("/risk")
  Object risk() {
    return db.queryForList(
        """
with history as (
  select actor,event,avg(n) as mean,stddev_pop(n) as deviation,count(*) as periods from (
    select actor,event,count(*) n from atlas_events where created<now()-interval '10 minutes'
    group by actor,event,floor(extract(epoch from created)/600)
  ) h group by actor,event
), bursts as (
  select e.actor,e.event,max(e.id) as latest,max(e.created) as observed,count(*) as volume,
    count(*) filter(where result>=400) as failures,
    count(*) filter(where e.created>now()-interval '20 seconds') as rapid
  from atlas_events e left join atlas_reviews r on r.actor=e.actor and r.event=e.event
  where e.created>now()-interval '10 minutes' and e.id>coalesce(r.through_id,0)
  group by e.actor,e.event
), signals as (
  select b.*,case when periods>=5 then (volume-mean)/greatest(1,deviation) else 0 end as anomaly,
    case when event='Admission' then failures>=3
      when event='Payment' then failures>=3 or volume>=6
      when event='Transfer' then volume>=5
      else volume>=8 or failures>=4 end as burst
  from bursts b left join history using(actor,event)
)
select s.*,u.email,
  least(100,(case when burst then 45 else 0 end)+(case when rapid>=6 and event<>'Admission' then 50 else 0 end)+
    (case when anomaly>3 then 45 else 0 end)+least(30,failures*7)) as score,
  case when rapid>=6 and event<>'Admission' then 'Possible automation'
       when event='Admission' then 'Repeated gate rejections'
       when anomaly>3 then 'Above historical activity' else 'Repeated attempts' end as reason
from signals s join users u on s.actor=u.id
where burst or (rapid>=6 and event<>'Admission') or (anomaly>3 and volume>=5)
order by score desc,observed desc limit 100
""");
  }

  record Review(
      @NotNull UUID actor,
      @NotBlank String event,
      @Positive long latest,
      @NotNull @Pattern(regexp = "CLEARED|INVESTIGATE") String decision) {}

  @PostMapping("/risk")
  @org.springframework.transaction.annotation.Transactional
  void review(@AuthenticationPrincipal User reviewer, @Valid @RequestBody Review r) {
    check(
        db.update(
                """
insert into atlas_reviews(actor,event,through_id,reviewer,decision)
select actor,event,id,?,? from atlas_events where id=? and actor=? and event=?
on conflict(actor,event) do update set through_id=excluded.through_id,reviewer=excluded.reviewer,
decision=excluded.decision, reviewed=now() where atlas_reviews.through_id<excluded.through_id
""",
                reviewer.id(),
                r.decision,
                r.latest,
                r.actor,
                r.event)
            == 1,
        409,
        "Signal already reviewed or unavailable.");
    db.update(
        "insert into audit(actor,action,detail) values(?,'Risk review',?)",
        reviewer.id(),
        r.actor + " · " + r.event + " · " + r.decision + " #" + r.latest);
  }

  static int projected(int sold, int capacity, double rate, double days) {
    return (int) Math.min(capacity, sold + Math.round(Math.max(0, days) * rate));
  }

  @GetMapping("/forecast")
  Object forecast() {
    var fixtures =
        db.queryForList(
            """
  with totals as (
    select f.id,count(*) filter(where coalesce(r.available,true) and coalesce(o.available,s.available)) as capacity
    from current_fixtures f join venues v on v.id=f.venue join seats s on s.layout=v.layout
    left join overrides r on r.venue=f.venue and r.block=s.block and r.seat=0
    left join overrides o on o.venue=f.venue and o.block=s.block and o.seat=s.seat
    group by f.id
  ), sales as (
    select b.fixture,count(*) as sold,
      count(*) filter(where b.confirmed>=now()-interval '7 days') as recent,
      count(*) filter(where b.confirmed>=now()-interval '28 days') as month
    from bookings b join tickets t on b.id=t.booking and t.active
    where b.confirmed is not null group by b.fixture
  ), peaks as (
    select b.fixture,extract(hour from b.confirmed at time zone 'Africa/Casablanca')::int as hour,
      sum(exp(-extract(epoch from (now()-b.confirmed))/2419200)) as weight
    from bookings b where b.confirmed is not null group by 1,2
  )
  select f.id,f.home,f.away,v.city,v.design,f.closes,
    extract(epoch from f.closes-greatest(now(),f.opens))/86400 as days,
    greatest(t.capacity,coalesce(s.sold,0)) as capacity,coalesce(s.sold,0) as sold,
    coalesce(s.recent,0) as recent,coalesce(s.month,0) as month,
    (select hour from peaks where fixture=f.id order by weight desc,hour limit 1) as peak,
    f.selling as selling
  from current_fixtures f join totals t on t.id=f.id join venues v on v.id=f.venue
  left join sales s on s.fixture=f.id order by f.kickoff
""");
    var busy =
        db.queryForList(
            """
select distinct on (t.fixture) t.fixture,t.block,count(*) as seats from tickets t join bookings b on b.id=t.booking
where t.active and b.confirmed is not null group by t.fixture,t.block order by t.fixture,seats desc,t.block
""");
    for (var f : fixtures) {
      int sold = ((Number) f.get("sold")).intValue(),
          capacity = ((Number) f.get("capacity")).intValue();
      double days = ((Number) f.get("days")).doubleValue();
      double pace =
          (boolean) f.get("selling")
              ? .65 * ((Number) f.get("recent")).doubleValue() / 7
                  + .35 * ((Number) f.get("month")).doubleValue() / 28
              : 0;
      int expected = projected(sold, capacity, pace, days);
      f.put("pace", pace);
      f.put("expected", expected);
      if (expected == capacity && capacity > 0 && pace > 0 && days > 0)
        f.put(
            "sellout",
            ((java.sql.Timestamp) f.get("closes"))
                .toInstant()
                .minusSeconds((long) ((days - (capacity - sold) / pace) * 86400)));
      for (var gate : busy)
        if (gate.get("fixture").equals(f.get("id"))) {
          f.put("block", gate.get("block"));
          f.put(
              "gateLoad",
              Math.min(
                  expected,
                  Math.round(
                      expected * ((Number) gate.get("seats")).doubleValue() / Math.max(1, sold))));
        }
    }
    return fixtures;
  }
}
