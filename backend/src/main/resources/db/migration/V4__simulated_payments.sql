-- Amounts use the same whole euros as the immutable booking price.
create table demo_payments (
 id uuid primary key default gen_random_uuid(),
 request_id uuid unique not null,
 booking uuid not null references bookings,
 method text not null check(method in ('VISA','MASTERCARD','PAYPAL')),
 status text not null check(status in ('SUCCEEDED','DECLINED')),
 amount int not null check(amount>0),
 home text not null, away text not null, venue text not null, kickoff timestamptz not null,
 created timestamptz not null default clock_timestamp()
);
create unique index one_approval on demo_payments(booking) where status='SUCCEEDED';
create index payment_attempts on demo_payments(booking,created desc);
create index payment_history on demo_payments(created desc,id);

create table demo_refunds (
 id uuid primary key default gen_random_uuid(),
 request_id uuid unique not null,
 booking uuid not null references bookings,
 actor uuid not null references users,
 reason text not null check(length(trim(reason)) between 1 and 240),
 amount int not null check(amount>0),
 created timestamptz not null default clock_timestamp(),
 unique(id,booking)
);
create table demo_refund_items (
 booking uuid not null, seat int not null, refund uuid not null,
 primary key(booking,seat),
 foreign key(booking,seat) references tickets(booking,seat),
 foreign key(refund,booking) references demo_refunds(id,booking)
);
create index refund_items on demo_refund_items(refund);
alter table mail add column local_only boolean not null default false;

create index open_holds_by_expiry on bookings(expires) where status='HOLD';
