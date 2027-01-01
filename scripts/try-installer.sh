#!/usr/bin/env bash
# Installs the app that was just built and opens it. Used by the Release workflow, on a computer that is thrown away.
set -euo pipefail

built() { find src-tauri/target -path '*/bundle/*' -name "$1" -type f | head -1; }

# Opens the app and checks that it makes its database and keeps running.
try() {
  local data
  data=$(mktemp -d)
  command -v cygpath > /dev/null && data=$(cygpath -m "$data")
  echo "Opening $1"
  SINAUNEN_DATA_DIR="$data" "$@" &
  local app=$!
  for _ in $(seq 60); do [ -s "$data/sinaunen.db" ] && break; sleep 1; done
  test -s "$data/sinaunen.db" || { echo "It didn't make its database."; ls -la "$data"; exit 1; }
  sleep 10
  kill -0 "$app" || { echo "It closed by itself."; exit 1; }
  [ -z "${picture:-}" ] || $picture || echo "No picture could be taken."
  kill "$app"
  wait "$app" 2> /dev/null || true
}

case "$(uname -s)" in
  Linux)
    # A server has no screen and no desktop services, so we start both.
    if [ -z "${DBUS_SESSION_BUS_ADDRESS:-}" ] || [ -z "${DISPLAY:-}" ]; then
      exec dbus-run-session -- xvfb-run -s "-screen 0 1280x900x24" bash "$0"
    fi
    sudo apt-get install -y "./$(built '*.deb')"
    picture="import -window root window-deb.png" try sinaunen
    file=$(built '*.AppImage')
    chmod +x "$file"
    picture="import -window root window-appimage.png" try "$file" --appimage-extract-and-run
    ;;
  Darwin)
    disk=$(mktemp -d)
    hdiutil attach "$(built '*.dmg')" -nobrowse -mountpoint "$disk"
    cp -R "$disk/Sinaunen.app" /Applications/
    hdiutil detach "$disk"
    codesign --verify --deep --strict /Applications/Sinaunen.app
    lipo -archs /Applications/Sinaunen.app/Contents/MacOS/sinaunen
    picture="screencapture -x window.png" try /Applications/Sinaunen.app/Contents/MacOS/sinaunen
    ;;
  *)
    # Two slashes, because Git Bash turns one slash into a folder.
    "$(built '*-setup.exe')" //S
    try "$LOCALAPPDATA/Sinaunen/sinaunen.exe"
    "$LOCALAPPDATA/Sinaunen/uninstall.exe" //S
    for _ in $(seq 20); do [ -e "$LOCALAPPDATA/Sinaunen/sinaunen.exe" ] || break; sleep 1; done
    test ! -e "$LOCALAPPDATA/Sinaunen/sinaunen.exe"
    ;;
esac
echo "It works."
