#!/bin/bash
# BoronCalc.app をビルドする。必要: Xcode のコマンドラインツール（xcode-select --install）
# 使い方: ./mac/build.sh  → dist/BoronCalc.app ができる
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/dist/BoronCalc.app"
rm -rf "$OUT"
mkdir -p "$OUT/Contents/MacOS" "$OUT/Contents/Resources/web"

ARCHS=(arm64 x86_64)
BINS=()
for a in "${ARCHS[@]}"; do
  swiftc -O -target "$a-apple-macos11.0" -framework Cocoa -framework WebKit \
    "$ROOT/mac/main.swift" -o "$ROOT/dist/BoronCalc-$a"
  BINS+=("$ROOT/dist/BoronCalc-$a")
done
lipo -create "${BINS[@]}" -output "$OUT/Contents/MacOS/BoronCalc"
rm -f "${BINS[@]}"

cp "$ROOT/mac/Info.plist" "$OUT/Contents/Info.plist"
cp "$ROOT/index.html" "$ROOT/style.css" "$ROOT/calc.js" "$ROOT/app.js" "$OUT/Contents/Resources/web/"

# アイコン
if [ -f "$ROOT/mac/icon.png" ]; then
  SET="$ROOT/dist/AppIcon.iconset"; rm -rf "$SET"; mkdir -p "$SET"
  for s in 16 32 128 256 512; do
    sips -z $s $s "$ROOT/mac/icon.png" --out "$SET/icon_${s}x${s}.png" >/dev/null
    sips -z $((s*2)) $((s*2)) "$ROOT/mac/icon.png" --out "$SET/icon_${s}x${s}@2x.png" >/dev/null
  done
  iconutil -c icns "$SET" -o "$OUT/Contents/Resources/AppIcon.icns"
  rm -rf "$SET"
fi

codesign --force --deep --sign - "$OUT"
echo "できました: $OUT"
