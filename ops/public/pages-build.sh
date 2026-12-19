#!/bin/bash
# Stage just the Vite output and a bundled Pages Function. Secrets live in Cloudflare.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
test -s backend/target/ui/index.html
mkdir -p .cache/publish
stage=$(mktemp -d "$PWD/.cache/publish/pages.XXXXXXXX")
if find backend/target/ui \( -type l -o -name '.*' -o -name '*.map' -o -name '*.jar' -o -name '*.env' -o -name '*.properties' \) | grep -q .; then
  echo 'Unexpected files in the static build.' >&2
  exit 1
fi
cp -R backend/target/ui/. "$stage/"
PAGES_OUTPUT="$stage/_worker.js" node <<'BUNDLE'
const {buildSync} = require(require.resolve("esbuild", {paths: ["./website/node_modules/wrangler"]}));
buildSync({entryPoints:["ops/public/gateway.js"], format:"esm", target:"es2022", bundle:true, minify:true,
  outfile:process.env.PAGES_OUTPUT});
BUNDLE
cat > "$stage/_routes.json" <<'ROUTES'
{"version":1,"include":["/api/*","/actuator/*"],"exclude":[]}
ROUTES
cat > "$stage/_headers" <<'HEADERS'
/*
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin
  Permissions-Policy: camera=(self), microphone=(), geolocation=()
/assets/*
  Cache-Control: public, max-age=31536000, immutable
HEADERS
printf '%s\n' "$stage"
