#!/usr/bin/env bash
# Installs Rust and the targets needed to build the iroh bridge.
# Usage: setup-rust.sh android|ios
# EAS runs this from package.json's eas-build-pre-install.
set -euo pipefail

PLATFORM="${1:?android or ios}"
export PATH="$HOME/.cargo/bin:$PATH"

if ! command -v rustup >/dev/null; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --no-modify-path
fi

case "$PLATFORM" in
  android)
    rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android i686-linux-android
    command -v cargo-ndk >/dev/null || cargo install cargo-ndk --locked
    ;;
  ios)
    rustup target add aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios
    ;;
  *)
    echo "error: unknown platform $PLATFORM" >&2
    exit 1
    ;;
esac
