#!/usr/bin/env bash
# Builds the iroh bridge for iOS devices and simulators into
# ios/TopIrohFFI.xcframework. Needs a Mac with Xcode.
set -euo pipefail

cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"
# Same minimum as the app
export IPHONEOS_DEPLOYMENT_TARGET=15.1

(
  cd rust
  for target in aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios; do
    cargo build --release --lib --target "$target"
  done
)

T=rust/target
mkdir -p "$T/ios-sim-universal"
lipo -create \
  "$T/aarch64-apple-ios-sim/release/libtop_iroh.a" \
  "$T/x86_64-apple-ios/release/libtop_iroh.a" \
  -output "$T/ios-sim-universal/libtop_iroh.a"

# The header ships with the pod's sources (ios/TopIrohFFI.h)
rm -rf ios/TopIrohFFI.xcframework
xcodebuild -create-xcframework \
  -library "$T/aarch64-apple-ios/release/libtop_iroh.a" \
  -library "$T/ios-sim-universal/libtop_iroh.a" \
  -output ios/TopIrohFFI.xcframework
