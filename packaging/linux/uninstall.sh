#!/usr/bin/env bash
set -euo pipefail

ASSUME_YES=0
[[ "${1:-}" == "--yes" || "${1:-}" == "-y" ]] && ASSUME_YES=1

BIN_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}"
CACHE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}"
STATE_DIR="$DATA_DIR/mado"
MANIFEST="$STATE_DIR/manifest"
APP_ID="com.megu.mado"

bold=$'\e[1m'; dim=$'\e[2m'; green=$'\e[32m'; red=$'\e[31m'; reset=$'\e[0m'
[[ -t 1 ]] || { bold=; dim=; green=; red=; reset=; }

ask() {
  [[ $ASSUME_YES -eq 1 ]] && return 0
  local reply
  printf '%s [y/N] ' "$1" > /dev/tty
  read -r reply < /dev/tty || return 1
  [[ "$reply" =~ ^[Yy]([Ee][Ss])?$ ]]
}

app_files=()
if [[ -f "$MANIFEST" ]]; then
  while IFS= read -r line; do
    [[ -z "$line" || "$line" == \#* ]] || app_files+=("$line")
  done < "$MANIFEST"
fi
app_files+=(
  "$BIN_DIR/mado" "$BIN_DIR/mado-uninstall"
  "$DATA_DIR/applications/mado.desktop"
)
for size in 16 24 32 48 64 128 256 512; do
  app_files+=("$DATA_DIR/icons/hicolor/${size}x${size}/apps/mado.png")
done

data_dirs=(
  "$CONFIG_DIR/$APP_ID" "$DATA_DIR/$APP_ID" "$CACHE_DIR/$APP_ID"
  "$CONFIG_DIR/mado" "$CACHE_DIR/mado" "$STATE_DIR"
)

deps="$( [[ -f "$MANIFEST" ]] && sed -n 's/^#deps //p' "$MANIFEST" || true )"

existing=()
for p in "${app_files[@]}" "${data_dirs[@]}"; do
  case "$p" in "$HOME"/?*) ;; *) continue ;; esac
  [[ -e "$p" ]] && existing+=("$p")
done
mapfile -t existing < <(printf '%s\n' "${existing[@]}" | awk '!seen[$0]++')

mime_lists=()
for f in "$CONFIG_DIR/mimeapps.list" "$DATA_DIR/applications/mimeapps.list"; do
  [[ -f "$f" ]] && grep -q 'mado\.desktop' "$f" && mime_lists+=("$f")
done

if [[ ${#existing[@]} -eq 0 && ${#mime_lists[@]} -eq 0 ]]; then
  echo "mado isn't installed — nothing to remove."
  exit 0
fi

echo "${bold}This removes mado completely:${reset}"
for p in "${existing[@]}"; do
  if [[ -d "$p" ]]; then echo "  $p/ ${dim}($(du -sh "$p" 2>/dev/null | cut -f1))${reset}"; else echo "  $p"; fi
done
for f in "${mime_lists[@]}"; do echo "  ${dim}\"Open .md with mado\" setting in${reset} $f"; done
echo "${dim}Your Markdown documents are not touched.${reset}"
if pgrep -x mado >/dev/null 2>&1; then
  echo "${bold}mado is running and will be closed${reset} ${dim}— save your work in it first.${reset}"
fi
echo
ask "Remove mado and all of its data?" || { echo "Nothing was removed."; exit 1; }

if pgrep -x mado >/dev/null 2>&1; then
  pkill -x mado || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do pgrep -x mado >/dev/null || break; sleep 0.2; done
  pkill -9 -x mado 2>/dev/null || true
fi

for p in "${existing[@]}"; do
  [[ "$p" == "$BIN_DIR/mado-uninstall" ]] && continue
  rm -rf -- "$p"
done
for f in "${mime_lists[@]}"; do
  sed -i -e 's/mado\.desktop;\{0,1\}//g' -e '/^[^[#][^=]*=$/d' "$f"
done

for size in 16 24 32 48 64 128 256 512; do
  rmdir "$DATA_DIR/icons/hicolor/${size}x${size}/apps" "$DATA_DIR/icons/hicolor/${size}x${size}" 2>/dev/null || true
done
command -v update-desktop-database >/dev/null && update-desktop-database -q "$DATA_DIR/applications" 2>/dev/null || true
command -v gtk-update-icon-cache  >/dev/null && gtk-update-icon-cache -q -t -f "$DATA_DIR/icons/hicolor" 2>/dev/null || true

if [[ -n "$deps" ]] && command -v pacman >/dev/null; then
  echo
  echo "mado's installer also installed: ${bold}$deps${reset}"
  echo "${dim}Other apps may use it; pacman refuses if something else still needs it.${reset}"
  if [[ $ASSUME_YES -eq 0 ]] && ask "Remove it too?"; then
    sudo pacman -Rns --noconfirm $deps </dev/tty || echo "Kept $deps (still needed by other packages)."
  fi
fi

rm -f -- "$BIN_DIR/mado-uninstall"

left=()
for p in "${app_files[@]}" "${data_dirs[@]}"; do [[ -e "$p" ]] && left+=("$p"); done
echo
if [[ ${#left[@]} -eq 0 ]]; then
  echo "${green}✓${reset} ${bold}mado has been completely removed.${reset}"
else
  echo "${red}Some items couldn't be removed:${reset}"
  printf '  %s\n' "${left[@]}"
  exit 1
fi
