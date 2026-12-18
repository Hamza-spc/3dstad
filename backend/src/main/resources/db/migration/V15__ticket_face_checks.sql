-- V14 public keys are retired. Keep existing transfer locks but require a camera
-- check before an old signed verification can be used to enter the seat route.
alter table tickets drop constraint tickets_verified_holder_fkey,
    add constraint tickets_verified_holder_user_fkey foreign key (verified_holder) references users(id),
    add column face_verified_at timestamptz,
    add constraint face_requires_holder check (face_verified_at is null or verified_holder is not null);

-- One encrypted reference per account. No photos or videos.
create table ticket_faces (
    owner uuid primary key references users(id) on delete cascade,
    reference_id uuid unique not null,
    encrypted bytea not null,
    consented_at timestamptz not null default now(),
    expires timestamptz not null default now() + interval '30 days'
);
create index ticket_faces_expiry on ticket_faces (expires);
