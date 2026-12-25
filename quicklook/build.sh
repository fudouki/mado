#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [[ "$(uname)" != "Darwin" ]]; then
  echo "Skipping Quick Look extension (not macOS)"
  exit 0
fi

OUT=build/MadoQuickLook.appex
rm -rf "$OUT"
mkdir -p "$OUT/Contents/MacOS" "$OUT/Contents/Resources" build/obj

npx vite build --config vite.config.ts --logLevel warn
node make-css.mjs

jobs=()
for arch in arm64 x86_64; do
  swiftc PreviewProvider.swift \
    -target "$arch-apple-macos12.0" \
    -O -parse-as-library -application-extension \
    -module-name MadoQuickLook \
    -framework Cocoa -framework QuickLookUI -framework JavaScriptCore -framework ImageIO \
    -Xlinker -e -Xlinker _NSExtensionMain \
    -o "build/obj/MadoQuickLook-$arch" &
  jobs+=($!)
done
for job in "${jobs[@]}"; do wait "$job"; done
lipo -create build/obj/MadoQuickLook-arm64 build/obj/MadoQuickLook-x86_64 -output "$OUT/Contents/MacOS/MadoQuickLook"

cp Info.plist "$OUT/Contents/Info.plist"
plutil -replace CFBundleShortVersionString -string "$(node -p 'require("../package.json").version')" "$OUT/Contents/Info.plist"
cp build/js/render.js build/preview.css "$OUT/Contents/Resources/"

codesign --force --sign - --entitlements entitlements.plist --options runtime "$OUT"
echo "Built $OUT"
