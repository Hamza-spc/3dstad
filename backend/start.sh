#!/bin/bash
set -eu
cd "$(dirname "$0")"
umask 077
if [[ -x /opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home/bin/java ]]; then
  export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
  export PATH="$JAVA_HOME/bin:$PATH"
fi
bash local-db.sh
if [[ ! -f .data/atlas/.ready ]]; then
  bash atlas/setup.sh || echo "Atlas encoder unavailable. Run bash backend/atlas/setup.sh to enable semantic search."
fi
source .data/local.env
# Use the local Brevo file only when fully configured. Never source it as shell code.
set --
mail_config=.data/brevo.properties
if [[ -f "$mail_config" && -z "${SMTP_HOST:-}" ]]; then
  chmod 600 "$mail_config"
  if grep -Eq '^spring\.mail\.username=[^[:space:]]+' "$mail_config" &&
     grep -Eq '^spring\.mail\.password=[^[:space:]]+' "$mail_config" &&
     grep -Eq '^tifo\.mail-from=[^[:space:]]+' "$mail_config"; then
    set -- "--spring.config.additional-location=file:./$mail_config" \
      --spring.mail.test-connection=true
  else
    echo "Brevo setup is incomplete. Email previews stay in backend/.data/mail."
  fi
fi
(
 cd ../website
 if [[ ! -x node_modules/.bin/vite ]]; then npm run install:ci; fi
 node scripts/spring-build.mjs
)
mvn -B -ntp package
if [[ "$JDBC_URL" == jdbc:postgresql://127.0.0.1:55432/tifo ]]; then
  bash ../ops/backup.sh tifo --daily
fi
cp target/tifo-1.0.0.jar .data/next.jar
mv .data/next.jar .data/server.jar
exec java -Xmx384m -jar .data/server.jar "$@"
