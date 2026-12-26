#!/usr/bin/env bash
# Cross-compile Windows x64 and x86 GUI + CLI with MinGW-w64 and copy artifacts to release/.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CDIR="$ROOT/cpp"
mkdir -p "$ROOT/release"

for arch in 64 32; do
  echo "=== Building Windows $arch-bit ==="
  cmake -S "$CDIR" -B "$CDIR/build/win$arch" \
    -DCMAKE_TOOLCHAIN_FILE="$CDIR/cmake/toolchain-mingw$arch.cmake" \
    -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF
  cmake --build "$CDIR/build/win$arch" -j4
  cp "$CDIR/build/win$arch/CurrentStarLab.exe" "$ROOT/release/CurrentStarLab-win$arch.exe"
  cp "$CDIR/build/win$arch/currentlab_cli.exe" "$ROOT/release/CurrentStarLab-cli-win$arch.exe"
done

file "$ROOT/release/CurrentStarLab-win64.exe" "$ROOT/release/CurrentStarLab-win32.exe"
echo "Windows artifacts written to $ROOT/release"
