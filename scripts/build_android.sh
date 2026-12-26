#!/usr/bin/env bash
# Build CurrentStar Lab Android APK without Gradle (aapt2 + javac + d8 + apksigner).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
BT="${ANDROID_BUILD_TOOLS:-$SDK/build-tools/36.1.0}"
PLATFORM="${ANDROID_PLATFORM:-$SDK/platforms/android-36/android.jar}"
JAVA_RELEASE="${JAVA_RELEASE:-11}"
PROJ="$ROOT/android"
APP="$PROJ/app/src/main"
BUILD="$PROJ/build/manual"
APK_OUT="$PROJ/CurrentStarLab-android.apk"

if [ ! -x "$BT/aapt2" ] || [ ! -f "$PLATFORM" ]; then
  echo "Android SDK/build-tools not found. Set ANDROID_HOME or install platforms;android-36 + build-tools;36.1.0" >&2
  exit 1
fi

# Refresh Web assets from canonical web/index.html
python3 "$ROOT/scripts/inject_web_plugins.py" >/dev/null
cp "$ROOT/web/index.html" "$APP/assets/index.html"
cp "$ROOT/plugins/catalog.json" "$APP/assets/plugins/catalog.json"
mkdir -p "$APP/assets/shared"
cp "$ROOT/shared/presets.json" "$APP/assets/shared/presets.json" || true

rm -rf "$BUILD"
mkdir -p "$BUILD/res" "$BUILD/gen" "$BUILD/classes" "$BUILD/dex"

echo "[1/6] aapt2 compile resources"
"$BT/aapt2" compile --dir "$APP/res" -o "$BUILD/res.zip"

echo "[2/6] aapt2 link resources + assets"
"$BT/aapt2" link -o "$BUILD/base.apk" \
  -I "$PLATFORM" \
  --manifest "$APP/AndroidManifest.xml" \
  --java "$BUILD/gen" \
  --min-sdk-version 24 --target-sdk-version 36 \
  --version-code 200 --version-name 2.0.0 \
  -A "$APP/assets" \
  --auto-add-overlay \
  "$BUILD/res.zip"

echo "[3/6] javac (release $JAVA_RELEASE)"
find "$APP/java" "$BUILD/gen" -name '*.java' > "$BUILD/sources.txt"
javac --release "$JAVA_RELEASE" -encoding UTF-8 -classpath "$PLATFORM" -d "$BUILD/classes" @"$BUILD/sources.txt"

echo "[4/6] d8 -> classes.dex"
"$BT/d8" --release --min-api 24 --lib "$PLATFORM" --output "$BUILD/dex" $(find "$BUILD/classes" -name '*.class')

echo "[5/6] package + zipalign"
cp "$BUILD/base.apk" "$BUILD/unsigned.apk"
(cd "$BUILD/dex" && zip -q -j "$BUILD/unsigned.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"

echo "[6/6] sign APK"
KS="$BUILD/debug.keystore"
if [ ! -f "$KS" ]; then
  keytool -genkeypair -v -keystore "$KS" -storepass android -keypass android \
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=CurrentStar Lab, OU=Education, O=CurrentStar, L=Local, C=CN" >/dev/null 2>&1
fi
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android \
  --ks-key-alias androiddebugkey --out "$APK_OUT" "$BUILD/aligned.apk"
"$BT/apksigner" verify --verbose "$APK_OUT" | head -8
ls -lh "$APK_OUT"
