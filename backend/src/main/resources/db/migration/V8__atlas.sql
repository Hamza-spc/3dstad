-- Keep installations without a native pgvector package bootable.
do $$
begin
 if exists (select from pg_available_extensions where name='vector') then
  create extension if not exists vector;
 end if;
exception when insufficient_privilege then
 raise notice 'Vector extension requires a database owner. Falling back to local cosine.';
end $$;

create table atlas_documents (
 id bigserial primary key, title text not null, body text not null,
 language text not null default 'all', topic text not null default 'guide',
 revision int not null default 1, updated timestamptz not null default now()
);
create table atlas_chunks (
 document bigint references atlas_documents on delete cascade,
 part int not null, passage text not null, embedding real[] not null,
 primary key(document,part), check(cardinality(embedding)=384)
);
create table atlas_events (
 id bigserial primary key, actor uuid not null references users,
 event text not null, result int not null, created timestamptz default now() not null
);
create index atlas_event_time on atlas_events(created,actor);
create table atlas_reviews (
 actor uuid not null references users, event text not null, through_id bigint not null,
 reviewer uuid not null references users, decision text not null, reviewed timestamptz not null default now(),
 primary key(actor,event)
);
create index atlas_sales on bookings(fixture,confirmed) where confirmed is not null;
alter table cases add column category text;
alter table cases add column priority int not null default 0;
alter table cases add column sentiment text;
alter table cases add column auto_answer text;
