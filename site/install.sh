#!/bin/sh
# Installs or updates Sayvane on a Mac:
#   curl -fsSL https://sayvane.vercel.app/install.sh | sh
#
# Downloads the newest release from GitHub, checks it against the published checksum and
# puts Sayvane in Applications. Your recordings, History and settings are not touched.
set -eu

REPO="https://github.com/Arunkumar-MS/sayvane/releases/latest/download"

fail() {
  echo "Sayvane was not installed: $1" >&2
  exit 1
}

# Everything runs from main, so a download cut off halfway does nothing.
main() {
  [ "$(uname -s)" = "Darwin" ] || fail "this command is for Macs. Get the Windows version at https://sayvane.vercel.app/#download"
  [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 13 ] || fail "it needs macOS 13 or later."

  # A Terminal running under Rosetta reports Intel on an Apple Silicon Mac.
  if [ "$(uname -m)" = "arm64" ] || [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = "1" ]; then
    file="Sayvane-macOS-AppleSilicon.dmg"
  else
    file="Sayvane-macOS-Intel.dmg"
  fi

  tmp="$(mktemp -d)"
  trap 'hdiutil detach -quiet "$tmp/disk" 2>/dev/null || true; rm -rf "$tmp"' EXIT

  echo "Downloading Sayvane…"
  curl -fL --progress-bar -o "$tmp/$file" "$REPO/$file" || fail "the download did not finish. Check your connection and try again."
  curl -fsSL -o "$tmp/sums" "$REPO/SHA256SUMS.txt" || fail "the checksum could not be downloaded. Try again."
  want="$(awk -v f="$file" '$2 == f { print $1 }' "$tmp/sums")"
  have="$(shasum -a 256 "$tmp/$file" | cut -d' ' -f1)"
  [ -n "$want" ] && [ "$want" = "$have" ] || fail "the download does not match its checksum. Try again."

  hdiutil attach -quiet -nobrowse -readonly -mountpoint "$tmp/disk" "$tmp/$file" || fail "the disk image could not be opened."
  apps="/Applications"
  if [ ! -w "$apps" ]; then
    apps="$HOME/Applications"
    mkdir -p "$apps"
  fi

  # Copy next to the old version first, so a failed copy leaves it working.
  rm -rf "$apps/.Sayvane-new.app"
  ditto "$tmp/disk/Sayvane.app" "$apps/.Sayvane-new.app" || fail "it could not be copied to $apps."
  osascript -e 'if application "Sayvane" is running then tell application "Sayvane" to quit' >/dev/null 2>&1 || true
  rm -rf "$apps/Sayvane.app"
  mv "$apps/.Sayvane-new.app" "$apps/Sayvane.app"

  echo "Sayvane is in $apps. Opening it now."
  open "$apps/Sayvane.app"
}

main
