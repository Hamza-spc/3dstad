#!/bin/bash
# Local release gate. Uses the packaged UI, disposable databases and simulated payments.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -x /opt/homebrew/opt/openjdk@21/bin/java ]]; then
  export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
  export PATH="$JAVA_HOME/bin:$PATH"
fi
if [[ -z "${DOCKER_HOST:-}" && -S "$HOME/.docker/run/docker.sock" ]]; then
  export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"
fi
docker info >/dev/null
docker compose version
if [[ -f backend/.data/local.env ]]; then
  bash backend/local-db.sh
elif [[ -z "${DB_PASSWORD:-}" ]]; then
  echo "Initialize PostgreSQL first with ./run.sh" >&2
  exit 1
fi
if [[ ! -f backend/.data/atlas/.ready ]]; then bash backend/atlas/setup.sh; fi
(
  cd qa
  npm ci --no-audit --no-fund
  ./node_modules/.bin/playwright install chromium --only-shell
)
(
  cd website
  [[ -x node_modules/.bin/vite ]] || npm run install:ci
  node_modules/.bin/tsc --noEmit
  for check in assets atlas finder morocco walk sections venues vip; do
    node_modules/.bin/jiti "tests/$check.ts"
  done
  npm run build
  node scripts/spring-build.mjs
)
(cd backend && TIFO_CONTAINERS=1 mvn -B -ntp package)
TIFO_EXTENDED_QA=1 TIFO_ATLAS_QA=1 bash backend/verify.sh
./ops/stack.sh smoke
(cd backend/target && shasum -a 256 tifo-1.0.0.jar > tifo-1.0.0.jar.sha256)
echo "All release checks passed."
