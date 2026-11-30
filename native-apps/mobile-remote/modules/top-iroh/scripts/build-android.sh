#!/usr/bin/env bash
# Builds the iroh bridge for Android. Usage: build-android.sh <out dir> <abi>...
# Gradle runs this before every build; cargo skips work when nothing changed.
set -euo pipefail

OUT="$1"
shift
cd "$(dirname "$0")/../rust"
export PATH="$HOME/.cargo/bin:$PATH"

if ! command -v cargo-ndk >/dev/null; then
  echo "error: cargo-ndk is missing. Run modules/top-iroh/scripts/setup-rust.sh android" >&2
  exit 1
fi

# Same minimum as the app
targets=()
for abi in "$@"; do targets+=(-t "$abi"); done
cargo ndk "${targets[@]}" --platform 24 build --release

# cargo-ndk's -o also copies unrelated dylibs; take only ours
for abi in "$@"; do
  case "$abi" in
    arm64-v8a) triple=aarch64-linux-android ;;
    armeabi-v7a) triple=armv7-linux-androideabi ;;
    x86) triple=i686-linux-android ;;
    x86_64) triple=x86_64-linux-android ;;
    *) echo "error: unknown ABI $abi" >&2; exit 1 ;;
  esac
  mkdir -p "$OUT/$abi"
  cp "target/$triple/release/libtop_iroh.so" "$OUT/$abi/"
done
