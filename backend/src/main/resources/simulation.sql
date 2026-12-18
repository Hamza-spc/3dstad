-- Only the local simulation profile runs this file, once per sandbox.
create table simulation_events (
  id bigserial primary key,
  fixture int not null references fixtures,
  kind text not null, detail text not null,
  created timestamptz not null default clock_timestamp()
);
create table simulation_people (
  n int primary key,
  account uuid unique not null references users
);

-- Historical orders give each public venue a mix of quiet and busy sections.
-- The three playable accounts and the actors for live events are separate.
insert into users(email,name,password,verified,created)
select 'visitor.'||i||'@example.test',
  (array['Soufiane','Ghita','Zakaria','Amal','Hana','Lina','Jawad','Adam','Imane','Meryem','Jad','Basma','Lucas','Maya','João','Emma'])[1+(i-1)%16]
  ||' '||(array['Idrissi','Benali','Khalil','Amrani','El Fassi','Mansouri','Garcia','Costa','Silva','Martin','Rossi','Taylor','Ziani','Bennani','Saidi','Rami'])[1+((i-1)/16)%16],
  '!',true,now()-(40+i%240)*interval '1 day'
from generate_series(1,3296) i;
insert into simulation_people
select split_part(split_part(email,'@',1),'.',2)::int,id from users where email like 'visitor.%@example.test';

create temporary table batches on commit drop as
with banks as (
  select f.id fixture, f.base, s.block,s.seat,s.premium,
    ((s.seat%1000-1)/4) as party,
    (s.block/3+f.id*7)%11 as heat
  from current_fixtures f join venues v on f.venue=v.id join seats s on v.layout=s.layout
  left join cup_matches m on f.id=m.fixture
  where (m.number is null or m.number=1) and s.available
), grouped as (
  select fixture,block,seat/1000 as row_no,party,base+premium price,heat,
    array_agg(seat order by seat) seats
  from banks
  where (seat/1000*31+party*17+block*13)%100 < (array[97,81,57,32,15,6,0,0,1,0,4])[heat+1]
  group by fixture,block,seat/1000,party,base,premium,heat
), numbered as (
  select *,row_number() over(partition by fixture order by block,row_no,party) as n from grouped
)
select gen_random_uuid() id, p.account, fixture,block,price,seats,numbered.n,heat,
  now()-interval '2 hours'-((numbered.n*47+block*13)%40320)*interval '1 minute' bought
from numbered join simulation_people p on p.n=97+(numbered.n-1)%3200;

insert into bookings(id,owner,fixture,block,price,created,expires,status,confirmed)
select id,account,fixture,block,price,bought-interval '42 seconds',bought+interval '4 minutes','CONFIRMED',bought from batches;
insert into tickets(booking,fixture,block,seat,admitted,scanned_by)
select id,fixture,block,chair,
  case when arrived then now()-((n*13+block)%3600)*interval '1 second' end,
  case when arrived then (select id from users where email='support@example.test') end
from (select *, (n*13+block)%100 < (array[91,78,60,39,21,12,0,0,8,0,25])[heat+1] arrived from batches) b
cross join lateral unnest(b.seats) x(chair);

insert into demo_payments(request_id,booking,method,status,amount,home,away,venue,kickoff,created)
select gen_random_uuid(),b.id,(array['VISA','MASTERCARD','PAYPAL'])[1+(b.n%3)],attempt,
  b.price*cardinality(b.seats),f.home,f.away,v.name,f.kickoff,b.bought-case when attempt='DECLINED' then interval '20 seconds' else interval '0' end
from batches b join fixtures f on b.fixture=f.id join venues v on v.id=f.venue
cross join (values ('SUCCEEDED'),('DECLINED')) as attempts(attempt)
where attempt='SUCCEEDED' or b.n%19=0;
