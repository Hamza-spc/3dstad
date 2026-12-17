-- The purchaser stays on bookings for payment reconciliation. A null holder means the purchaser.
alter table tickets
 add column holder uuid references users,
 add column pass uuid unique not null default gen_random_uuid(),
 add column admitted timestamptz,
 add column scanned_by uuid references users;
create index tickets_by_holder on tickets(holder) where active;

create table transfers (
 id uuid primary key default gen_random_uuid(),
 booking uuid not null, seat int not null,
 sender uuid not null references users, recipient uuid not null references users,
 created timestamptz not null default now(), resolved timestamptz,
 status text not null default 'PENDING' check(status in ('PENDING','ACCEPTED','DECLINED','REVOKED','EXPIRED','CANCELLED')),
 foreign key(booking,seat) references tickets(booking,seat),
 check(sender<>recipient)
);
create unique index single_pending_transfer on transfers(booking,seat) where status='PENDING';
create index transfers_received on transfers(recipient,created desc);
create index transfers_sent on transfers(sender,created desc);

create table notices (
 id bigserial primary key, owner uuid not null references users, kind text not null,
 fixture integer references fixtures, block integer, seat integer,
 created timestamptz not null default now(), seen boolean not null default false
);
create index notices_owner on notices(owner,id desc);
