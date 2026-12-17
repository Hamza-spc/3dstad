alter table users add column google_sub text unique;
alter table users alter column password drop not null;
alter table users add constraint users_login_method check (password is not null or google_sub is not null);

-- A Google popup can complete once, in the same browser and login session that opened it.
create table google_challenges (
 digest text primary key, browser text not null, expires timestamptz not null
);
create index google_challenge_expiry on google_challenges(expires);
