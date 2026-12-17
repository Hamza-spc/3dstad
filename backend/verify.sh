#!/bin/bash
set -eu
cd "$(dirname "$0")"
source .data/local.env
export PGPASSWORD="$DB_PASSWORD"
db="tifo_qa_$$"
createdb -h 127.0.0.1 -p 55432 -U tifo "$db"
root=$PWD
export ATLAS_HOME="$root"
tempdir=$(mktemp -d "$PWD/.data/qa.XXXXXXXX")
cd "$tempdir"
mkdir -p .data/mail
export APP_ORIGIN=http://127.0.0.1:18080 PORT=18080 JDBC_URL="jdbc:postgresql://127.0.0.1:55432/$db"
unset SMTP_HOST GOOGLE_CLIENT_ID
function cleanup_tifo_qa(){
 if [[ -n "${pid:-}" ]]; then
  kill "$pid" 2>/dev/null || true
  wait "$pid" || true
 fi
 dropdb -h 127.0.0.1 -p 55432 -U tifo "$db"
}
trap cleanup_tifo_qa EXIT
(cd "$root"; TIFO_GOOGLE_QA=1 mvn -B -ntp -Dtest=GoogleLoginTest test) > google.log 2>&1 || {
 echo "Google sign-in tests failed. See $tempdir/google.log"
 exit 1
}
grep 'Tests run:' google.log | tail -1
java -Xmx320m -jar "$root/target/tifo-1.0.0.jar" > server.log 2>&1 &
pid=$!
for try in {1..50}; do
 if curl -fs "$APP_ORIGIN/api/tifo/session" >/dev/null; then break; fi
 sleep 1
done
export PGHOST=127.0.0.1 PGPORT=55432 PGUSER=tifo PGDATABASE="$db"
node "$root/verify.mjs"
cat > .data/reservations.csv <<'CSV'
fixture,block,seat,owner,booking,amount,created
3,114,1001,example,ad23d118-7e15-472d-8ca0-24503c1f0079,210,1766016000000
CSV
cat > .data/owners.csv <<'CSV'
legacy_owner,verified_email
example,alice@example.test
CSV
if psql -X -f "$root/import-legacy.sql" >import-check.log 2>&1; then exit 1; fi
grep -q "Unknown or retired stadium seat" import-check.log
cat > .data/reservations.csv <<'CSV'
fixture,block,seat,owner,booking,amount,created
7,7001,1001,example,ad23d118-7e15-472d-8ca0-24503c1f0079,60,1766016000000
CSV
psql -X -f "$root/import-legacy.sql"
test "$(psql -XAtc "select count(*) from tickets where fixture=7 and active")" = 1
