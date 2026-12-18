#!/bin/bash
set -eu
cd "$(dirname "$0")"
umask 077
mkdir -p .data
if [[ -f .data/local.env ]]; then source .data/local.env; fi
if curl -s -o /dev/null --max-time 2 http://127.0.0.1:18080/; then
  echo "Port 18080 is occupied. The tests need an isolated instance."
  exit 1
fi
unset PGHOSTADDR PGSERVICE
export DB_USER=tifo ADMIN_EMAIL=admin@tifo.test ADMIN_PASSWORD="$(openssl rand -hex 20)"
export PGPASSWORD="$DB_PASSWORD"
db="tifo_qa_$$"
createdb -h 127.0.0.1 -p 55432 -U tifo "$db"
root=$PWD
export ATLAS_HOME="$root"
tempdir=$(mktemp -d "$PWD/.data/qa.XXXXXXXX")
cd "$tempdir"
mkdir -p .data/mail
export APP_ORIGIN=http://127.0.0.1:18080 PORT=18080 JDBC_URL="jdbc:postgresql://127.0.0.1:55432/$db"
unset SMTP_HOST SMTP_PASSWORD SMTP_USERNAME GOOGLE_CLIENT_ID SPRING_MAIL_HOST SPRING_CONFIG_ADDITIONAL_LOCATION
# Hundreds of deliberate negative writes originate from one loopback address.
# Exercise production limits separately in ApiTrafficTest.
export BIND_ADDRESS=127.0.0.1 TIFO_LIMITS_WRITE=1200 TIFO_LIMITS_READ=3000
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
for try in {1..120}; do
 kill -0 "$pid" 2>/dev/null || { echo "Startup failed. See $tempdir/server.log"; exit 1; }
 if curl -fs "$APP_ORIGIN/actuator/health/readiness" >/dev/null; then break; fi
 sleep 1
done
curl -fs "$APP_ORIGIN/actuator/health/readiness" >/dev/null
kill -0 "$pid"
export PGHOST=127.0.0.1 PGPORT=55432 PGUSER=tifo PGDATABASE="$db"
TIFO_CUP_QA=1 node "$root/verify.mjs"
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
if [[ "${TIFO_EXTENDED_QA:-}" == 1 ]]; then
  export TIFO_QA_MAIL="$PWD/.data/mail"
  (cd "$root/../qa" && npm test)
  node "$root/../ops/load/race.mjs"
  if command -v k6 >/dev/null; then
    K6_NO_USAGE_REPORT=true k6 run --quiet "$root/../ops/load/read.js"
  elif [[ "$(uname -s)" == Linux ]]; then
    docker run --rm -i --network host -e K6_NO_USAGE_REPORT=true grafana/k6:2.2.0 run --quiet - < "$root/../ops/load/read.js"
  else
    echo "Install k6 to run the local load test." >&2
    exit 1
  fi
  bash "$root/../ops/rehearse.sh"
fi
