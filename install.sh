#!/bin/bash
set -euo pipefail

repo="l4km47/upasirasi"
api="${UPASIRASI_API:-https://api.github.com}"

fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

if [ "$(uname -s)" != Darwin ] && [ -z "${UPASIRASI_ANY_OS:-}" ]; then
  fail "This script is for macOS. On Windows, run in PowerShell: irm https://raw.githubusercontent.com/$repo/main/install.ps1 | iex"
fi
command -v curl >/dev/null 2>&1 || fail "curl is missing."
command -v tar >/dev/null 2>&1 || fail "tar is missing."

work="$(mktemp -d "${TMPDIR:-/tmp}/upasirasi.XXXXXX")"
trap 'rm -rf "$work"' EXIT

echo "Looking for the latest Upasirasi release..."
json="$(curl -fsSL -H "Accept: application/vnd.github+json" -H "User-Agent: Upasirasi-Installer" "$api/repos/$repo/releases/latest" 2>/dev/null || true)"
tag="$(printf '%s' "$json" | grep -o '"tag_name"[[:space:]]*:[[:space:]]*"[^"]*"' | head -n 1 | sed 's/.*"\([^"]*\)"$/\1/' || true)"
if [ -n "$tag" ]; then
  src="$api/repos/$repo/tarball/$tag"
  echo "Downloading the source of $tag..."
else
  src="$api/repos/$repo/tarball/main"
  echo "No release yet. Downloading the latest source..."
fi

curl -fsSL -H "User-Agent: Upasirasi-Installer" -o "$work/src.tgz" "$src" || fail "Download failed."
mkdir -p "$work/src"
tar -xzf "$work/src.tgz" -C "$work/src" --strip-components 1 || fail "Could not unpack the source."
[ -f "$work/src/installer/build-mac.sh" ] || fail "The download does not contain the Mac build script."

echo "Building the installer..."
bash "$work/src/installer/build-mac.sh" > /dev/null || fail "Building the installer failed."
installer="$(ls "$work"/src/dist/Upasirasi-Installer-*.command 2>/dev/null | head -n 1 || true)"
[ -n "$installer" ] || fail "The build did not produce an installer."
echo ""

if { : < /dev/tty; } 2>/dev/null; then
  UPASIRASI_NO_PAUSE=1 bash "$installer" "$@" < /dev/tty
else
  bash "$installer" --yes "$@"
fi
