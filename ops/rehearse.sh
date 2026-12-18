#!/bin/bash
# Check the recovered content, including ticket ownership and payment history.
set -euo pipefail
[[ "${PGDATABASE:-}" =~ ^tifo_qa_[0-9]+$ && "$PGHOST" == 127.0.0.1 && "$PGPORT" == 55432 ]] || exit 2
cd "$(dirname "$0")"
target="tifo_restore_qa_$$"
archive=$(./backup.sh "$PGDATABASE")
./restore.sh "$archive" "$target"
trap 'dropdb "$target"' EXIT
fingerprint() {
  psql -X -v ON_ERROR_STOP=1 -Atd "$1" <<'SQL'
select count(*), sum(capacity) from section_totals;
select count(*),sum(premium),sum(seat) from seats;
select count(*),md5(string_agg(row_to_json(b)::text,',' order by id)) from bookings b;
select count(*),md5(string_agg(row_to_json(t)::text,',' order by booking,seat)) from tickets t;
select count(*),md5(string_agg(row_to_json(p)::text,',' order by id)) from demo_payments p;
select count(*),md5(string_agg(row_to_json(r)::text,',' order by id)) from demo_refunds r;
select count(*) from users;
select count(*) from atlas_chunks;
select revision from cup_version;
select md5(string_agg(row_to_json(t)::text,',' order by code)) from cup_teams t;
select md5(string_agg(row_to_json(c)::text,',' order by number)) from cup_matches c;
select md5(string_agg(row_to_json(f)::text,',' order by id)) from fixtures f;
select count(*) from match_queue;
select count(*) from ticket_watch;
SQL
}
before=$(fingerprint "$PGDATABASE")
after=$(fingerprint "$target")
[[ -n "$before" && "$before" == "$after" ]]
rm -f "$archive" "$archive.sha256"
echo "Restored seat, booking, ticket, payment, refund, account, retrieval and tournament checks passed."
