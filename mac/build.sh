#!/bin/bash
# Builds "Stress Relief.app" and "Stress Relief Christmas.app" for Apple silicon and Intel.
# Run on a Mac:  bash mac/build.sh
# Needs Apple's command line tools (xcode-select --install); the full Xcode is not required.
set -euo pipefail
cd "$(dirname "$0")/.."

out="build"
rm -rf "$out"
mkdir -p "$out"

pids=()
for arch in arm64 x86_64; do
  swiftc -O -swift-version 5 -target "$arch-apple-macos11.0" mac/main.swift -o "$out/StressRelief-$arch" &
  pids+=($!)
done
for pid in "${pids[@]}"; do wait "$pid"; done
lipo -create "$out/StressRelief-arm64" "$out/StressRelief-x86_64" -output "$out/StressRelief"

# package NAME BUNDLE-ID HTML ICON ZIP
package() {
  local app="$out/$1.app"
  mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
  cp "$out/StressRelief" "$app/Contents/MacOS/StressRelief"
  sed -e "s/@NAME@/$1/" -e "s/@ID@/$2/" mac/Info.plist > "$app/Contents/Info.plist"
  cp "$3" "$app/Contents/Resources/game.html"
  cp "$4" "$app/Contents/Resources/AppIcon.icns"
  codesign --force --sign - "$app"
  ditto -c -k --keepParent "$app" "$out/$5"
  echo "Built $app"
}
package "Stress Relief" local.stress-relief StressRelief.html mac/AppIcon.icns StressRelief-mac.zip
package "Stress Relief Christmas" local.stress-relief-christmas StressReliefChristmas.html mac/AppIcon-christmas.icns StressReliefChristmas-mac.zip
rm "$out/StressRelief" "$out/StressRelief-arm64" "$out/StressRelief-x86_64"
