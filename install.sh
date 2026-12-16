#!/bin/bash
set -euo pipefail

repo="l4km47/upasirasi"
api="${UPASIRASI_API:-https://api.github.com}"

fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

if [ "$(uname -s)" != Darwin ] && [ -z "${UPASIRASI_ANY_OS:-}" ]; then
  fail "This script is for macOS. On Windows, run in PowerShell: irm https://raw.githubusercontent.com/$repo/main/install.ps1 | iex"
fi
command -v curl >/dev/null 2>&1 || fail "curl is missing."
command -v unzip >/dev/null 2>&1 || fail "unzip is missing."

work="$(mktemp -d "${TMPDIR:-/tmp}/upasirasi.XXXXXX")"
trap 'rm -rf "$work"' EXIT

echo "Looking for the latest Upasirasi release..."
json="$(curl -fsSL -H "Accept: application/vnd.github+json" -H "User-Agent: Upasirasi-Installer" "$api/repos/$repo/releases/latest")" \
  || fail "Could not get the latest release from GitHub."
urls="$(printf '%s' "$json" | grep -o '"browser_download_url"[[:space:]]*:[[:space:]]*"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/' || true)"
zip_url="$(printf '%s\n' "$urls" | grep '/Upasirasi-mac-[^/]*\.zip$' | head -n 1 || true)"
sums_url="$(printf '%s\n' "$urls" | grep '/SHA256SUMS\.txt$' | head -n 1 || true)"
[ -n "$zip_url" ] || fail "The latest release has no Mac installer."

name="${zip_url##*/}"
echo "Downloading $name..."
curl -fsSL -o "$work/$name" "$zip_url" || fail "Download failed."

if [ -n "$sums_url" ]; then
  curl -fsSL -o "$work/SHA256SUMS.txt" "$sums_url" || fail "Could not download the checksums."
  expected="$(awk -v n="$name" '{ f = $2; sub(/^\*/, "", f); if (f == n) { print tolower($1); exit } }' "$work/SHA256SUMS.txt")"
  if command -v shasum >/dev/null 2>&1; then
    actual="$(shasum -a 256 "$work/$name" | awk '{ print tolower($1) }')"
  else
    actual="$(sha256sum "$work/$name" | awk '{ print tolower($1) }')"
  fi
  [ -n "$expected" ] && [ "$expected" = "$actual" ] || fail "The download does not match its checksum. Nothing was installed."
  echo "Checksum OK."
fi

unzip -q "$work/$name" -d "$work/app"
installer="$(ls "$work"/app/Upasirasi-Installer-*.command 2>/dev/null | head -n 1 || true)"
[ -n "$installer" ] || fail "The download does not contain the installer."

if { : < /dev/tty; } 2>/dev/null; then
  UPASIRASI_NO_PAUSE=1 bash "$installer" "$@" < /dev/tty
else
  bash "$installer" --yes "$@"
fi
