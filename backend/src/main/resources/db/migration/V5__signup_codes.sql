alter table tokens add column failures int not null default 0 check (failures between 0 and 5);

-- Discard any unsent code when its challenge is replaced, consumed or removed.
alter table mail add column verification_digest text references tokens(digest) on delete cascade;
create index pending_verification_mail on mail(verification_digest) where verification_digest is not null;
