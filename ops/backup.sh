#!/bin/bash
source "$(dirname "$0")/db.sh"
db=${1:-tifo}
[[ "$db" =~ ^tifo(_qa_[0-9]+)?$ ]] || { echo 'Only local project databases are allowed' >&2; exit 2; }
cd "$dir"
day=$(date -u +%Y%m%d)
if [[ "${2:-}" == --daily ]]; then
  [[ $(psql -XAtd "$db" -c "select to_regclass('public.users') is not null") == t ]] || exit 0
  for f in "$db-$day"-*.dump; do
    if [[ -f "$f.sha256" ]] && shasum -a 256 -c "$f.sha256" >/dev/null; then exit 0; fi
  done
fi
file="$db-$(date -u +%Y%m%d-%H%M%S)-$$.dump"
trap 'rm -f "$file.part" "$file.sha256.part"' EXIT
pg_dump --no-owner --no-privileges -Fc -f "$file.part" "$db"
pg_restore --list "$file.part" >/dev/null
mv "$file.part" "$file"
shasum -a 256 "$file" >"$file.sha256.part"
mv "$file.sha256.part" "$file.sha256"
echo "$dir/$file"
