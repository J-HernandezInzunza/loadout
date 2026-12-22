#!/bin/sh
# Renders the app icons in apps/desktop/src-tauri/icons from its two SVG masters: icon-small.svg for 16
# and 32 pixels, icon.svg for 64 and up. `tauri icon` takes one source and writes every platform's set,
# so it renders PNGs only here, and macOS's iconutil builds icon.icns.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root/apps/desktop/src-tauri/icons"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

tauri() { "$root/node_modules/.bin/tauri" "$@" >/dev/null; }
tauri icon "$PWD/icon-small.svg" -o "$tmp/small" -p 16,32
tauri icon "$PWD/icon.svg" -o "$tmp/large" -p 64,128,256,512,1024

set=$tmp/icon.iconset
mkdir "$set"
cp "$tmp/small/16x16.png" "$set/icon_16x16.png"
cp "$tmp/small/32x32.png" "$set/icon_16x16@2x.png"
cp "$tmp/small/32x32.png" "$set/icon_32x32.png"
cp "$tmp/large/64x64.png" "$set/icon_32x32@2x.png"
cp "$tmp/large/128x128.png" "$set/icon_128x128.png"
cp "$tmp/large/256x256.png" "$set/icon_128x128@2x.png"
cp "$tmp/large/256x256.png" "$set/icon_256x256.png"
cp "$tmp/large/512x512.png" "$set/icon_256x256@2x.png"
cp "$tmp/large/512x512.png" "$set/icon_512x512.png"
cp "$tmp/large/1024x1024.png" "$set/icon_512x512@2x.png"
iconutil -c icns "$set" -o icon.icns

# The PNGs tauri.conf.json's bundle.icon lists.
cp "$tmp/small/32x32.png" 32x32.png
cp "$tmp/large/128x128.png" 128x128.png
cp "$tmp/large/256x256.png" 128x128@2x.png
cp "$tmp/large/512x512.png" icon.png
