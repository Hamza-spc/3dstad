create table ticket_passkeys (
  owner uuid primary key references users,
  credential bytea unique not null,
  public_key bytea not null,
  counter bigint not null,
  created timestamptz not null default now()
);
alter table tickets add column verified_holder uuid references ticket_passkeys(owner),
                    add column verified_at timestamptz,
                    add constraint ticket_verification_pair check ((verified_holder is null) = (verified_at is null));
