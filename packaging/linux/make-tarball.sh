#!/usr/bin/env bash
set -euo pipefail
version="$(node -p "require('./src-tauri/tauri.conf.json').version")"
arch="$(uname -m)"
out="dist-linux/mado-linux-$arch"
rm -rf dist-linux && mkdir -p "$out/icons"

install -m755 src-tauri/target/release/mado "$out/mado"
install -m644 packaging/linux/mado.desktop "$out/mado.desktop"
install -m755 packaging/linux/install.sh "$out/install.sh"
install -m755 packaging/linux/uninstall.sh "$out/uninstall.sh"
install -m644 src-tauri/icons/32x32.png      "$out/icons/32.png"
install -m644 src-tauri/icons/64x64.png      "$out/icons/64.png"
install -m644 src-tauri/icons/128x128.png    "$out/icons/128.png"
install -m644 src-tauri/icons/128x128@2x.png "$out/icons/256.png"
install -m644 src-tauri/icons/icon.png       "$out/icons/512.png"
echo "$version" > "$out/VERSION"

tar -C dist-linux -czf "dist-linux/mado-linux-$arch.tar.gz" "mado-linux-$arch"
ls -lh "dist-linux/mado-linux-$arch.tar.gz"
