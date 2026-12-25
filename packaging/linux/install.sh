#!/usr/bin/env bash
set -euo pipefail

BIN_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
STATE_DIR="$DATA_DIR/mado"
MANIFEST="$STATE_DIR/manifest"

bold=$'\e[1m'; dim=$'\e[2m'; cyan=$'\e[36m'; red=$'\e[31m'; reset=$'\e[0m'
[[ -t 1 ]] || { bold=; dim=; cyan=; red=; reset=; }
say()  { printf '%s\n' "$*"; }
step() { printf '%s›%s %s\n' "$cyan" "$reset" "$*"; }
die()  { printf '%serror:%s %s\n' "$red" "$reset" "$*" >&2; exit 1; }

[[ "$(uname -s)" == "Linux" ]] || die "this installer is for Linux. On macOS, use the .dmg from the releases page."
[[ $EUID -ne 0 ]] || die "run this as your normal user, not root — mado installs into your home folder."

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$here"
[[ -f "$SRC/mado" && -f "$SRC/mado.desktop" ]] \
  || die "run this from the unpacked mado-linux-*.tar.gz folder (missing files next to install.sh)."
VERSION="$(cat "$SRC/VERSION" 2>/dev/null || echo "?")"

installed_deps=""
has_webkit() { ldconfig -p 2>/dev/null | grep -q 'libwebkit2gtk-4\.1\.so' || [[ -n "$(ls /usr/lib*/libwebkit2gtk-4.1.so* 2>/dev/null)" ]]; }
if ! has_webkit; then
  if command -v pacman >/dev/null; then
    step "mado needs WebKitGTK (webkit2gtk-4.1). Installing it with pacman — you may be asked for your password."
    sudo pacman -S --needed --noconfirm webkit2gtk-4.1 </dev/tty
    installed_deps="webkit2gtk-4.1"
  else
    die "mado needs WebKitGTK 4.1. Install it with your package manager (e.g. libwebkit2gtk-4.1-0 on Debian/Ubuntu, webkit2gtk4.1 on Fedora), then run this again."
  fi
fi

if [[ -f "$MANIFEST" ]]; then
  prev="$(sed -n 's/^#deps //p' "$MANIFEST" || true)"
  installed_deps="$(printf '%s %s' "$prev" "$installed_deps" | xargs -n1 2>/dev/null | sort -u | xargs || true)"
fi

step "Installing mado $VERSION…"
running=0
pgrep -x mado >/dev/null 2>&1 && running=1
mkdir -p "$BIN_DIR" "$DATA_DIR/applications" "$STATE_DIR"
files=()

install -m755 "$SRC/mado" "$BIN_DIR/mado.new" && mv -f "$BIN_DIR/mado.new" "$BIN_DIR/mado"
files+=("$BIN_DIR/mado")
install -m755 "$SRC/uninstall.sh" "$BIN_DIR/mado-uninstall"
files+=("$BIN_DIR/mado-uninstall")

sed "s|^Exec=.*|Exec=$BIN_DIR/mado %F|" "$SRC/mado.desktop" > "$DATA_DIR/applications/mado.desktop"
files+=("$DATA_DIR/applications/mado.desktop")

for png in "$SRC"/icons/*.png; do
  size="$(basename "$png" .png)"
  dest="$DATA_DIR/icons/hicolor/${size}x${size}/apps/mado.png"
  install -Dm644 "$png" "$dest"
  files+=("$dest")
done

{
  echo "#version $VERSION"
  echo "#deps $installed_deps"
  printf '%s\n' "${files[@]}"
} > "$MANIFEST"
echo "$VERSION" > "$STATE_DIR/version"

command -v update-desktop-database >/dev/null && update-desktop-database -q "$DATA_DIR/applications" 2>/dev/null || true
command -v gtk-update-icon-cache  >/dev/null && gtk-update-icon-cache -q -t -f "$DATA_DIR/icons/hicolor" 2>/dev/null || true

say ""
say "${bold}mado $VERSION is installed.${reset}"
say "  Open it from your launcher, or run ${bold}mado${reset} (or ${bold}mado notes.md${reset})."
case ":$PATH:" in *":$BIN_DIR:"*) ;; *) say "  ${dim}Note: $BIN_DIR isn't in your PATH; the launcher entry works regardless.${reset}";; esac
say "  To remove it completely later: ${bold}mado-uninstall${reset}"
[[ $running -eq 1 ]] && say "  ${dim}mado is open — restart it to use $VERSION.${reset}"

if [[ "$(basename "$SRC")" == mado-linux-* && -t 0 ]]; then
  archive="$(dirname "$SRC")/$(basename "$SRC").tar.gz"
  leftovers=("$SRC")
  [[ -f "$archive" ]] && leftovers+=("$archive")
  say ""
  shown="" tilde="~"
  for p in "${leftovers[@]}"; do shown+="${shown:+, }${p/#"$HOME"/$tilde}"; done
  printf 'Delete the downloaded files (%s)? [Y/n] ' "$shown"
  read -r reply || reply="n"
  if [[ -z "$reply" || "$reply" =~ ^[Yy] ]]; then
    rm -rf -- "${leftovers[@]}"
    say "  ${dim}Removed.${reset}"
  fi
fi
exit 0
