package ma.tifo;

import static ma.tifo.Security.check;

import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tifo/admin")
class MatchReports {
  private final JdbcTemplate db;

  MatchReports(JdbcTemplate db) {
    this.db = db;
  }

  @GetMapping("/attendance")
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  Object attendance(@RequestParam int fixture) {
    var f =
        db.queryForMap(
            "select venue,layout from current_fixtures join venues on venues.id=venue where"
                + " current_fixtures.id=?",
            fixture);
    return Map.of(
        "sections",
        db.queryForList(
            """
with changes as (
  select o.block,sum(o.available::int-s.available::int) delta from overrides o
  join seats s on (o.block,o.seat)=(s.block,s.seat) where o.venue=? group by o.block
), counts as (
  select t.block,count(*) filter(where b.status='CONFIRMED') sold,
  count(*) filter(where b.status='HOLD' and b.expires>now()) held,
  count(t.admitted) admitted, max(t.admitted) latest,
  count(*) filter(where t.admitted>=now()-interval '15 minutes') recent
  from tickets t join bookings b on b.id=t.booking where t.fixture=? and t.active group by t.block
)
select s.block,s.capacity,case when o.available is false then 0 else s.enabled+coalesce(c.delta,0) end sellable,
coalesce(t.sold,0) sold,coalesce(t.held,0) held,coalesce(t.admitted,0) admitted,
t.latest,coalesce(t.recent,0) recent
from section_totals s left join changes c using(block) left join counts t using(block)
left join overrides o on o.venue=? and o.block=s.block and o.seat=0
where s.layout=? order by s.block
""",
            f.get("venue"),
            fixture,
            f.get("venue"),
            f.get("layout")),
        "arrivals",
        db.queryForList(
            """
select date_trunc('minute',admitted) as minute,count(*) as arrivals from tickets
where fixture=? and active and admitted>=now()-interval '60 minutes' group by 1 order by 1
""",
            fixture));
  }

  @GetMapping("/sales")
  Object sales(@RequestParam LocalDate from, @RequestParam LocalDate to) {
    check(!to.isBefore(from) && !to.isAfter(from.plusYears(5)), 400, "Select up to five years.");
    // Separate payment and refund dates. Joining refunds directly to ticket
    // rows would multiply the value of a multi-seat transaction.
    return db.queryForList(
        """
with ledger as (
  select p.created,b.fixture,p.method,(p.status='SUCCEEDED')::int orders,
    (p.status='DECLINED')::int declined,
    case when p.status='SUCCEEDED' then p.amount else 0 end gross,
    0 refunded,case when p.status='SUCCEEDED' then p.amount/b.price else 0 end sold,0 returned
  from demo_payments p join bookings b on p.booking=b.id
  union all
  select r.created,b.fixture,p.method,0,0,0,r.amount,0,r.amount/b.price
  from demo_refunds r join bookings b on b.id=r.booking join demo_payments p on p.booking=b.id and p.status='SUCCEEDED'
)
select (created at time zone 'Africa/Casablanca')::date::text as "day",fixture,method,
  sum(orders) orders,sum(declined) declined,sum(gross) gross,sum(refunded) refunded,
  sum(sold) sold,sum(returned) returned
from ledger join current_fixtures f on f.id=fixture
where created>=?::date::timestamp at time zone 'Africa/Casablanca'
  and created<(?::date+1)::timestamp at time zone 'Africa/Casablanca'
group by 1,2,3 order by 1,2,3
""",
        from,
        to);
  }

  @GetMapping("/service")
  Object service() {
    return db.queryForList(
        """
with threads as (
  select c.id,c.status,c.agent,coalesce(c.category,'Other') topic,c.priority,
    min(m.created) opened,min(m.created) filter(where m.author<>c.owner) replied,c.updated
  from cases c join messages m on m.thread=c.id group by c.id
)
select coalesce(u.name,'Unassigned') agent, t.topic,count(*) total,
  count(*) filter(where status='RESOLVED') resolved,
  count(*) filter(where status<>'RESOLVED' and priority>=2) urgent,
  count(*) filter(where replied is null and status<>'RESOLVED') awaiting,
  count(*) filter(where status<>'RESOLVED' and opened<now()-interval '24 hours') overdue,
  round(avg(extract(epoch from replied-opened)/60),1) response,
  round(avg(extract(epoch from updated-opened)/60) filter(where status='RESOLVED'),1) resolution
from threads t left join users u on u.id=t.agent group by u.id,u.name,t.topic order by total desc
""");
  }
}
