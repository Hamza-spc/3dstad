-- Retain historical keys for payment receipts and support cases. Only the
-- original shared layout is retired. Moroccan fixtures use layouts 5 to 10.
create view current_fixtures as
  select f.* from fixtures f join venues v on v.id=f.venue where v.layout<>0;

update fixtures f set selling=false from venues v where f.venue=v.id and v.layout=0;
update transfers x set status='CANCELLED',resolved=now()
  from bookings b join fixtures f on b.fixture=f.id join venues v on v.id=f.venue
  where x.booking=b.id and x.status='PENDING' and v.layout=0;
update tickets t set active=false,pass=gen_random_uuid()
  from fixtures f join venues v on v.id=f.venue
  where t.fixture=f.id and t.active and v.layout=0;
update bookings b set status='CANCELLED'
  from fixtures f join venues v on v.id=f.venue
  where b.fixture=f.id and v.layout=0 and b.status in ('HOLD','CONFIRMED');
