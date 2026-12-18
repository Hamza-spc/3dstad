#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
action=${1:-up}
project=stad-dev
envfile=ops/.env
if [[ "$action" == smoke ]]; then
  project="stad-smoke-$$-$(openssl rand -hex 4)"
  envfile="ops/.runtime/$project/.env"
fi
runtime="ops/.runtime/$project"
mkdir -p "$runtime"
chmod 700 ops/.runtime "$runtime"
if [[ ! -e "$envfile" ]]; then
  for key in DB_PASSWORD ADMIN_PASSWORD TIFO_METRICS_TOKEN GRAFANA_PASSWORD; do
    echo "$key=$(openssl rand -hex 24)"
  done > "$envfile"
fi
chmod 600 "$envfile"
# Each Compose instance has its own credentials, independent of the native server.
unset DB_PASSWORD ADMIN_PASSWORD TIFO_METRICS_TOKEN GRAFANA_PASSWORD
compose() {
  docker compose -p "$project" --env-file "$envfile" -f compose.yaml "$@"
}
verify_stack() {
  node ops/check-stack.mjs "$envfile"
}
case "$action" in
  down) compose down; exit ;;
  logs) compose logs --tail=80; exit ;;
  ps) compose ps; exit ;;
  check) verify_stack; exit ;;
  up|smoke) ;;
  *) echo "Usage: $0 up|down|ps|logs|check|smoke"; exit 2 ;;
esac
if [[ "$action" == smoke ]]; then
  cleanup_smoke() {
    compose down --volumes
    rm -f "$runtime/app.jar" "$runtime/token" "$envfile"
    rmdir "$runtime"
  }
  trap cleanup_smoke EXIT
fi
if [[ "$action" == up && "${TIFO_USE_JAR:-}" != 1 ]]; then
  if [[ -x /opt/homebrew/opt/openjdk@21/bin/java ]]; then
    export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
    export PATH="$JAVA_HOME/bin:$PATH"
  fi
  (cd website; [[ -x node_modules/.bin/vite ]] || npm run install:ci; node scripts/spring-build.mjs)
  (cd backend; mvn -B -ntp package)
fi
cp backend/target/tifo-1.0.0.jar "$runtime/next.jar"
chmod 644 "$runtime/next.jar"
mv "$runtime/next.jar" "$runtime/app.jar"
sed -n 's/^TIFO_METRICS_TOKEN=//p' "$envfile" >"$runtime/token"
chmod 644 "$runtime/token"
compose config --quiet
compose up -d --force-recreate
verify_stack
echo "App http://127.0.0.1:18081  •  Grafana http://127.0.0.1:13000  •  Prometheus http://127.0.0.1:19090"
