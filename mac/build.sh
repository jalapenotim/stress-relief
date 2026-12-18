#!/bin/bash
# Builds "Stress Relief.app" for Apple silicon and Intel. Run on a Mac:  bash mac/build.sh
# Needs Apple's command line tools (xcode-select --install); the full Xcode is not required.
set -euo pipefail
cd "$(dirname "$0")/.."

out="build"
app="$out/Stress Relief.app"
rm -rf "$out"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"

for arch in arm64 x86_64; do
  swiftc -O -swift-version 5 -target "$arch-apple-macos11.0" mac/main.swift -o "$out/StressRelief-$arch"
done
lipo -create "$out/StressRelief-arm64" "$out/StressRelief-x86_64" -output "$app/Contents/MacOS/StressRelief"
rm "$out/StressRelief-arm64" "$out/StressRelief-x86_64"

cp mac/Info.plist "$app/Contents/Info.plist"
cp mac/AppIcon.icns StressRelief.html "$app/Contents/Resources/"
codesign --force --sign - "$app"
ditto -c -k --keepParent "$app" "$out/StressRelief-mac.zip"

echo "Built $app"
