#!/bin/bash
# Run a dedicated demo API. No access to the regular app or simulation database.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
export ATLAS_HOME="$PWD/backend"
runtime="${WC_RUNTIME:-$HOME/Library/Application Support/3dstad-public}"
source "$runtime/app.env"
[[ $JDBC_URL == jdbc:postgresql://127.0.0.1:55439/wc2030 && $DB_USER == wc2030 ]]
[[ $PORT == 18082 && $BIND_ADDRESS == 127.0.0.1 && ${#TIFO_EDGE_KEY} == 64 ]]
if [[ ${1:-} == --bootstrap ]]; then source "$runtime/admin.env"; fi
if [[ -s "$runtime/google.env" ]]; then source "$runtime/google.env"; fi
cd "$runtime"
if ! pg_ctl -D pg status >/dev/null; then pg_ctl -D pg -l pg.log start; fi
exec /opt/homebrew/opt/openjdk@21/bin/java -Xmx360m -XX:ActiveProcessorCount=2 \
  -jar server.jar --spring.config.additional-location="file:$ATLAS_HOME/.data/brevo.properties" \
  --spring.mail.test-connection=true >server.log 2>&1
