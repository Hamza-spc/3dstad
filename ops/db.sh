# Shared by the local backup tools. Refuse any remote connection or URI.
set -euo pipefail
umask 077
backend=$(cd "$(dirname "$0")/../backend" && pwd)
if [[ -f "$backend/.data/local.env" ]]; then
  source "$backend/.data/local.env"
fi
export PGHOST=127.0.0.1 PGPORT=55432 PGUSER=tifo PGPASSWORD="${DB_PASSWORD:?Run ./run.sh to initialize PostgreSQL}"
unset PGHOSTADDR PGSERVICE
dir="$backend/.data/backups"
mkdir -p "$dir"
chmod 700 "$dir"
