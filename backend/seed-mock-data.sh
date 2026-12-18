#!/bin/bash
# Seed fictional matchday activity into the regular local database once.
set -euo pipefail
cd "$(dirname "$0")"
if [[ ! -f .data/local.env ]]; then
  echo "Start the local app once first so backend/.data/local.env is created." >&2
  exit 1
fi
source .data/local.env
export PGPASSWORD="$DB_PASSWORD"
args=(-h 127.0.0.1 -p 55432 -U "$DB_USER" -d tifo -X -v ON_ERROR_STOP=1)
if [[ "$(psql "${args[@]}" -Atc "select to_regclass('public.simulation_events') is not null")" == t ]]; then
  echo "Mock matchday data is already installed." >&2
  exit 1
fi
psql "${args[@]}" -1 -f src/main/resources/simulation.sql
echo "Mock users, bookings, payments and admissions added to the local database."
