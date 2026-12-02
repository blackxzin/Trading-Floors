#!/bin/sh
# Builds and starts the backend from a private copy of the jar: rebuilding or testing while the server is
# running must not replace the file the JVM is still loading classes from (requests would hang).
set -eu
cd "$(dirname "$0")"
./gradlew bootJar -q
mkdir -p run
rm -f run/app.jar
cp "$(ls -t build/libs/*.jar | grep -v -- '-plain' | head -1)" run/app.jar
exec java -jar run/app.jar "$@"
