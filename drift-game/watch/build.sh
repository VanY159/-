#!/usr/bin/env bash
# Збирає build/pereval-wheel.apk без Gradle.
# BUILD_TOOLS - тека build-tools 34, PLATFORM - android.jar. Ключ підпису створюється раз і лежить поза git.
set -euo pipefail
cd "$(dirname "$0")"
: "${BUILD_TOOLS:?}" "${PLATFORM:?}"
KEY="${KEYSTORE:-$HOME/.pereval-wheel.jks}"
OUT=../build/watch
mkdir -p "$OUT/classes" "$OUT/dex"
[ -f "$KEY" ] || keytool -genkeypair -keystore "$KEY" -storepass pereval -keypass pereval -alias wheel -keyalg RSA -keysize 2048 -validity 10000 -dname CN=pereval
"$BUILD_TOOLS/aapt2" compile --dir res -o "$OUT/res.zip"
"$BUILD_TOOLS/aapt2" link -I "$PLATFORM" --manifest AndroidManifest.xml -o "$OUT/base.apk" "$OUT/res.zip"
javac -nowarn --release 8 -encoding UTF-8 -classpath "$PLATFORM" -d "$OUT/classes" src/ua/pereval/wheel/*.java
"$BUILD_TOOLS/d8" --release --min-api 19 --lib "$PLATFORM" --output "$OUT/dex" "$OUT"/classes/ua/pereval/wheel/*.class
(cd "$OUT/dex" && zip -q -j ../base.apk classes.dex)
"$BUILD_TOOLS/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
"$BUILD_TOOLS/apksigner" sign --ks "$KEY" --ks-pass pass:pereval --out ../build/pereval-wheel.apk "$OUT/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose ../build/pereval-wheel.apk | head -4
"$BUILD_TOOLS/aapt2" dump badging ../build/pereval-wheel.apk | grep -E "^(package|sdk|target|application:|launch|uses-perm)"
ls -la ../build/pereval-wheel.apk
