#!/bin/bash
set -eu
cd "$(dirname "$0")"
umask 077
if [[ -x /opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home/bin/java ]]; then
  export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
  export PATH="$JAVA_HOME/bin:$PATH"
fi
bash local-db.sh
source .data/local.env
(
 cd ../website
 if [[ ! -x node_modules/.bin/vite ]]; then npm run install:ci; fi
 node scripts/spring-build.mjs
)
mvn -B -ntp package
cp target/tifo-1.0.0.jar .data/next.jar
mv .data/next.jar .data/server.jar
exec java -Xmx384m -jar .data/server.jar
