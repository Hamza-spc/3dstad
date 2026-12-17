-- Run in psql from backend/. Both input files are private. No existing seats are overwritten.
\set ON_ERROR_STOP on
begin;
create temporary table legacy(fixture int not null, block int not null, seat int not null, owner text not null,
 booking uuid not null, amount int not null check(amount>0), created bigint not null, primary key(fixture,block,seat));
create temporary table owners(legacy_owner text primary key, verified_email text not null);
\copy legacy from '.data/reservations.csv' with (format csv, header)
\copy owners from '.data/owners.csv' with (format csv, header)
do $$
begin
 if exists(select from legacy l left join current_fixtures f on l.fixture=f.id
    left join venues v on f.venue=v.id left join seats s on s.layout=v.layout and s.block=l.block and s.seat=l.seat
    where s.block is null)
 then raise exception 'Unknown or retired stadium seat'; end if;
 if exists(select from legacy l left join owners o on l.owner=o.legacy_owner
   left join users u on u.email=lower(o.verified_email) and u.verified where u.id is null)
 then raise exception 'Resolve all owner mappings to verified users before migration'; end if;
 if exists(select from legacy group by booking having count(distinct (fixture,block,owner,amount,created))<>1)
 then raise exception 'Inconsistent booking rows'; end if;
end $$;
insert into bookings(id,owner,fixture,block,price,created,expires,confirmed,status)
 select distinct l.booking,u.id,l.fixture,l.block,l.amount,to_timestamp(l.created/1000.0),
   to_timestamp(l.created/1000.0),to_timestamp(l.created/1000.0),'CONFIRMED'
 from legacy l join owners o on o.legacy_owner=l.owner join users u on u.email=lower(o.verified_email);
insert into tickets(booking,fixture,block,seat) select booking,fixture,block,seat from legacy;
commit;
