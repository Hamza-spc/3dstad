#!/bin/bash
source "$(dirname "$0")/db.sh"
file=${1:?Provide the dump filename}
db=${2:?Provide a NEW database named tifo_restore_...}
[[ "$db" =~ ^tifo_restore_[a-z0-9_]{1,40}$ ]] || { echo 'Use a fresh tifo_restore_ database' >&2; exit 2; }
cd "$(dirname "$file")"
file=$(basename "$file")
[[ "$file" =~ ^tifo(_qa_[0-9]+)?-[0-9]{8}-[0-9]{6}-[0-9]+\.dump$ ]] || exit 2
[[ "$(cat "$file.sha256")" == "$(shasum -a 256 "$file")" ]] || { echo 'Checksum mismatch' >&2; exit 1; }
pg_restore --list "$file" >/dev/null
createdb "$db"
pg_restore -1 --no-privileges --no-owner -d "$db" "$file"
psql -X -v ON_ERROR_STOP=1 -d "$db" -c "select (select count(*) from seats) seats, (select count(*) from bookings) bookings, (select count(*) from tickets) tickets"
echo "Restored to $db. The original database has not been changed."
