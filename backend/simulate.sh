#!/bin/bash
# Launch an independent, loopback-only sample project on the local Postgres instance.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
if [[ $# -gt 1 || ( $# -gt 0 && "$1" != "--fresh" ) ]]; then
  echo "Usage: ./run.sh --simulate [--fresh]" >&2
  exit 2
fi
if curl -s --max-time 2 http://127.0.0.1:8090/ -o /dev/null; then
  echo "Port 8090 is already in use. Check http://127.0.0.1:8090/simulation before restarting." >&2
  exit 1
fi
if [[ -x /opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home/bin/java ]]; then
  export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
  export PATH="$JAVA_HOME/bin:$PATH"
fi
bash local-db.sh
source .data/local.env
unset PGHOSTADDR PGSERVICE PGOPTIONS
export PGHOST=127.0.0.1 PGPORT=55432 PGUSER=tifo PGDATABASE=postgres PGPASSWORD="$DB_PASSWORD"
sandbox="$PWD/.data/simulation"
mkdir -p "$sandbox/.data/mail"
(cd ../website
 if [[ ! -x node_modules/.bin/vite ]]; then npm run install:ci; fi
 node scripts/spring-build.mjs)
mvn -B -ntp package
cp target/tifo-1.0.0.jar "$sandbox/next.jar"
mv "$sandbox/next.jar" "$sandbox/app.jar"
if [[ "${1:-}" == "--fresh" ]] && [[ "$(psql -XAtc "select count(*) from pg_database where datname='tifo_simulation'")" == 1 ]]; then
  stamp=$(date -u +%Y%m%d_%H%M%S)
  # PostgreSQL refuses the rename if another simulator is still connected.
  psql -X -v ON_ERROR_STOP=1 -c "alter database tifo_simulation rename to tifo_simulation_$stamp"
  mv "$sandbox/.data/mail" "$sandbox/.data/mail-$stamp"
  mkdir -p "$sandbox/.data/mail"
  echo "Previous simulation saved as tifo_simulation_$stamp"
fi
if [[ "$(psql -XAtc "select count(*) from pg_database where datname='tifo_simulation'")" == 0 ]]; then
  createdb tifo_simulation
fi
export ATLAS_HOME="$PWD"
cd "$sandbox"
echo "Open http://127.0.0.1:8090/simulation when Spring is ready."
# Deliberately exclude SMTP, real admin accounts, OAuth and inherited Spring settings.
# Pass the local DB password through a private config file, never in process arguments.
printf 'spring.datasource.password=%s\n' "$DB_PASSWORD" > database.properties
chmod 600 database.properties
exec env -i HOME="$HOME" PATH="$PATH" LANG="${LANG:-en_US.UTF-8}" ATLAS_HOME="$ATLAS_HOME" \
  java -Xmx384m -jar app.jar --spring.profiles.active=simulation \
  --spring.config.additional-location=file:./database.properties
