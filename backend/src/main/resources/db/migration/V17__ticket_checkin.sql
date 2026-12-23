-- Older passes retain their existing verification and transfer state.
alter table tickets add column qr_selected_at timestamptz;
alter table tickets add constraint single_checkin_method
  check (qr_selected_at is null or face_verified_at is null);
