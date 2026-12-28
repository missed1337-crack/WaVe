#!/bin/sh
# The Android app from source: core, page, APK. Usage: scripts/android-build.sh [assembleRelease|assembleDebug]
# Needs the NDK (ANDROID_NDK_HOME), rustup targets aarch64-linux-android and x86_64-linux-android with their linkers
# set for cargo, Node, a JDK and the Android SDK. ffmpeg comes from scripts/android-ffmpeg.sh and is built once.
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)
TASK=${1:-assembleRelease}
LIBS=$ROOT/android/app/src/main/jniLibs
STRIP=$(ls "$ANDROID_NDK_HOME"/toolchains/llvm/prebuilt/*/bin/llvm-strip* | head -1)
cd "$ROOT/core"
for pair in aarch64-linux-android:arm64-v8a x86_64-linux-android:x86_64; do
  target=${pair%%:*} abi=${pair##*:}
  test -f "$LIBS/$abi/libffmpeg.so" || { echo "no ffmpeg for $abi: run scripts/android-ffmpeg.sh $abi"; exit 1; }
  cargo build --release --target "$target" -p nuvo-android
  "$STRIP" -o "$LIBS/$abi/libnuvo_core.so" "${CARGO_TARGET_DIR:-target}/$target/release/libnuvo_core.so"
done
cd "$ROOT"
npx vite build -c vite.android.config.ts
NUVO_ANDROID_PART=worker npx vite build -c vite.android.config.ts
cd android
./gradlew ":app:$TASK"
ls -l app/build/outputs/apk/*/*.apk
