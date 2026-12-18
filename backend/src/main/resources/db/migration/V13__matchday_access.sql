alter table fixtures add column room_limit int not null default 0 check (room_limit between 0 and 5000);
create or replace view current_fixtures as
  select f.* from fixtures f join venues v on f.venue=v.id where v.layout<>0;

create table match_queue (
  sequence bigserial primary key, fixture int not null references fixtures, owner uuid not null references users,
  admitted timestamptz, expires timestamptz not null, unique(fixture,owner)
);
create index queue_order on match_queue(fixture,sequence);
create table ticket_watch (
  fixture int references fixtures, owner uuid references users, joined timestamptz not null default clock_timestamp(),
  primary key(fixture,owner)
);
-- Record releases in the same transaction as a refund or hold expiry.
create table released_inventory (
  fixture int references fixtures, block int, seat int, released timestamptz not null,
  primary key(fixture,block,seat)
);
create function capture_release() returns trigger language plpgsql as $$
begin
  if exists(select from ticket_watch where fixture=new.fixture) then
    insert into released_inventory values(new.fixture,new.block,new.seat,clock_timestamp())
    on conflict(fixture,block,seat) do update set released=excluded.released;
  end if;
  return new;
end $$;
create trigger freed_seat after update of active on tickets for each row
  when (old.active and not new.active) execute function capture_release();
create index staff_first_response on messages(thread,created);
create index sales_by_date on demo_payments(created,booking) where status='SUCCEEDED';
create index refunds_by_date on demo_refunds(created,booking);
