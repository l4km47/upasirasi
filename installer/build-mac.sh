#!/bin/bash
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
version="$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$root/version.json" | head -n 1)"
if [ -z "$version" ]; then echo "No version in version.json" >&2; exit 1; fi

work="$(mktemp -d "${TMPDIR:-/tmp}/upasirasi-build.XXXXXX")"
trap 'rm -rf "$work"' EXIT

cd "$root"
find . -type f \
  ! -path './installer/*' ! -path './dist/*' ! -path './local-ai/*' ! -path './docs/*' \
  ! -path './.git*' ! -path './install.ps1' ! -path './install.sh' ! -name '.debug' ! -name '*.md' \
  | sed 's#^\./##' | LC_ALL=C sort > "$work/files.txt"
count="$(wc -l < "$work/files.txt" | tr -d ' ')"
tar -czf "$work/payload.tgz" -T "$work/files.txt"

mkdir -p "$root/dist"
out="$root/dist/Upasirasi-Installer-$version.command"
sed "s/__VERSION__/$version/" "$here/mac/install.sh" | tr -d '\r' > "$out"
base64 < "$work/payload.tgz" | tr -d '\r' >> "$out"
chmod 755 "$out"
echo "Packed $count files from $root"
echo "Built $out"

if command -v zip >/dev/null 2>&1; then
  zipname="Upasirasi-mac-$version.zip"
  (cd "$root/dist" && rm -f "$zipname" && zip -q -X "$zipname" "$(basename "$out")")
  echo "Built $root/dist/$zipname"
fi
