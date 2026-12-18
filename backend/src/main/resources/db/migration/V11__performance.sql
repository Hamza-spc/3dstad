-- Immutable between layout imports. Overrides and ticket sales are always read live.
create materialized view section_totals as
select layout, block, count(*) as capacity, count(*) filter (where available) as enabled
from seats where layout <> 0 group by layout, block;
create unique index section_totals_key on section_totals(layout, block);

create function refresh_section_totals() returns trigger language plpgsql as $$
begin
  refresh materialized view section_totals;
  return null;
end $$;
create trigger refresh_layout_totals after insert or delete or update or truncate on seats
for each statement execute function refresh_section_totals();

create view venue_capacity as
with changes as (
  select o.venue,o.block,sum(o.available::int - s.available::int) as delta
    from overrides o join seats s on s.block=o.block and s.seat=o.seat
    where o.seat<>0 group by o.venue,o.block
)
select v.id as venue,
       sum(case when r.available is false then 0 else t.enabled+coalesce(c.delta,0) end)::bigint as capacity
from venues v join section_totals t on t.layout=v.layout
left join overrides r on r.venue=v.id and r.block=t.block and r.seat=0
left join changes c on c.venue=v.id and c.block=t.block
group by v.id;

create index messages_by_thread on messages(thread, id desc);
create index cases_by_owner on cases(owner, updated desc);
create index unseen_notices on notices(owner,fixture) where not seen;
create index holds_by_owner on bookings(owner) where status='HOLD';
create index deliveries_due on mail(due, id) where attempts<8;
create index active_fixture_holds on bookings(fixture, id) where status='HOLD';
