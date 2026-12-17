#!/bin/bash
set -eu
cd "$(dirname "$0")"
umask 077
mkdir -p .data/mail
if [[ ! -f .data/local.env ]]; then
  echo "export DB_USER=tifo" > .data/local.env
  echo "export DB_PASSWORD=$(openssl rand -hex 24)" >> .data/local.env
  echo "export JDBC_URL=jdbc:postgresql://127.0.0.1:55432/tifo" >> .data/local.env
  echo "export ADMIN_EMAIL=admin@tifo.test" >> .data/local.env
  echo "export ADMIN_PASSWORD=$(openssl rand -hex 16)" >> .data/local.env
fi
source .data/local.env
if [[ ! -f .data/pg/PG_VERSION ]]; then
  initdb -U tifo -A scram-sha-256 --pwfile=<(echo "$DB_PASSWORD") -D .data/pg -E UTF8 --locale=C > .data/init.log
fi
if ! pg_ctl -D .data/pg status >/dev/null; then
  pg_ctl -D .data/pg -o "-h 127.0.0.1 -k $PWD/.data -p 55432" -l .data/postgres.log start
fi
if ! PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -p 55432 -U tifo -d postgres -Atc "select 1 from pg_database where datname='tifo'" | grep -q 1; then
  PGPASSWORD="$DB_PASSWORD" createdb -h 127.0.0.1 -p 55432 -U tifo tifo
fi
