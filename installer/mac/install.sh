#!/bin/bash
set -eu

VERSION="__VERSION__"
ID="io.github.l4km47.upasirasi"
CEP_ROOT="${UPASIRASI_CEP_DIR:-$HOME/Library/Application Support/Adobe/CEP/extensions}"
CEP_DEST="$CEP_ROOT/$ID"
RESOLVE_SUPPORT="${UPASIRASI_RESOLVE_SUPPORT:-/Library/Application Support/Blackmagic Design/DaVinci Resolve}"
RESOLVE_DEST="$RESOLVE_SUPPORT/Workflow Integration Plugins/$ID"
KEEP_FILES="assets/audio_wav_48k_16bit.epr assets/text_template.mogrt"

MODE=install
ASSUME_YES=0
ONLY=""
for arg in "$@"; do
  case "$arg" in
    --uninstall) MODE=uninstall ;;
    --yes|-y) ASSUME_YES=1 ;;
    --premiere) ONLY=premiere ;;
    --resolve) ONLY=resolve ;;
    --help|-h) MODE=help ;;
    *) printf 'Unknown option: %s\n\n' "$arg"; MODE=help ;;
  esac
done

INTERACTIVE=0
if [ -t 0 ] && [ "$ASSUME_YES" = 0 ]; then INTERACTIVE=1; fi
NEED_SUDO=0
WORK=""

say() { printf '%s\n' "$*"; }

finish() {
  if [ -n "$WORK" ]; then rm -rf "$WORK"; fi
  if [ "$INTERACTIVE" = 1 ] && [ -z "${UPASIRASI_NO_PAUSE:-}" ]; then
    printf '\nPress Return to close.'
    read -r _ || true
  fi
  exit "${1:-0}"
}

fail() {
  printf '\nError: %s\n' "$*" >&2
  finish 1
}

ask() {
  local answer=""
  if [ "$INTERACTIVE" = 0 ]; then return 0; fi
  printf '%s [Y/n] ' "$1"
  read -r answer || answer=""
  case "$answer" in
    [nN]*) return 1 ;;
    *) return 0 ;;
  esac
}

usage() {
  say "Upasirasi $VERSION installer for macOS"
  say ""
  say "Usage: $(basename "$0") [options]"
  say ""
  say "  --yes         Install without questions"
  say "  --premiere    Install for Premiere Pro only"
  say "  --resolve     Install for DaVinci Resolve only"
  say "  --uninstall   Remove Upasirasi"
  say "  --help        Show this help"
}

find_premiere() {
  local app found=""
  for app in /Applications/Adobe\ Premiere\ Pro*/Adobe\ Premiere\ Pro*.app; do
    if [ -d "$app" ]; then found="$(basename "$(dirname "$app")")"; fi
  done
  printf '%s' "$found"
}

find_resolve_app() {
  local app
  if [ -n "${UPASIRASI_RESOLVE_APP:-}" ]; then
    if [ -e "$UPASIRASI_RESOLVE_APP" ]; then printf '%s' "$UPASIRASI_RESOLVE_APP"; fi
    return 0
  fi
  for app in "/Applications/DaVinci Resolve/DaVinci Resolve.app" "/Applications/DaVinci Resolve Studio/DaVinci Resolve.app"; do
    if [ -d "$app" ]; then printf '%s' "$app"; return 0; fi
  done
  if command -v mdfind >/dev/null 2>&1; then
    mdfind "kMDItemCFBundleIdentifier == 'com.blackmagic-design.DaVinciResolve*'" 2>/dev/null | head -n 1 || true
  fi
}

resolve_version() {
  local plist="$1/Contents/Info.plist"
  if [ -f "$plist" ] && command -v defaults >/dev/null 2>&1; then
    defaults read "${plist%.plist}" CFBundleShortVersionString 2>/dev/null | cut -d. -f1-2 || true
  fi
}

find_module() {
  local dir="$RESOLVE_SUPPORT/Developer/Workflow Integrations/Examples" name
  for name in SamplePlugin CompatibleSamplePlugin; do
    if [ -f "$dir/$name/WorkflowIntegration.node" ]; then printf '%s' "$dir/$name/WorkflowIntegration.node"; return 0; fi
  done
}

is_running() {
  command -v pgrep >/dev/null 2>&1 && pgrep -f "$1" >/dev/null 2>&1
}

prepare_privileges() {
  local target="$1" probe="$1"
  NEED_SUDO=0
  while [ ! -e "$probe" ]; do probe="$(dirname "$probe")"; done
  if [ -w "$probe" ] && { [ ! -e "$target" ] || [ -w "$target" ]; }; then return 0; fi
  if [ "$(id -u)" = 0 ]; then return 0; fi
  NEED_SUDO=1
  say "DaVinci Resolve plugins live in a shared folder, so macOS needs your administrator password."
  sudo -v || fail "Administrator permission was not given."
}

priv() {
  if [ "$NEED_SUDO" = 1 ]; then sudo "$@"; else "$@"; fi
}

extract_payload() {
  local start decode
  WORK="$(mktemp -d "${TMPDIR:-/tmp}/upasirasi.XXXXXX")"
  start="$(awk '/^__UPASIRASI_PAYLOAD__$/ { print NR + 1; exit }' "$0")"
  if [ -z "$start" ]; then fail "This installer is damaged: the plugin files are missing."; fi
  if base64 --decode </dev/null >/dev/null 2>&1; then decode="--decode"; else decode="-D"; fi
  mkdir -p "$WORK/plugin"
  if ! tail -n +"$start" "$0" | base64 "$decode" | tar -xzf - -C "$WORK/plugin"; then
    fail "Could not unpack the plugin files."
  fi
  if [ ! -f "$WORK/plugin/index.html" ]; then fail "This installer is damaged: index.html is missing."; fi
}

install_into() {
  local dest="$1" for_resolve="$2" src="$WORK/plugin" keep="$WORK/keep" file
  rm -rf "$keep"
  mkdir -p "$keep"
  for file in $KEEP_FILES; do
    if [ -f "$dest/$file" ]; then
      mkdir -p "$keep/$(dirname "$file")"
      cp "$dest/$file" "$keep/$file"
    fi
  done
  if [ "$for_resolve" = 1 ]; then
    rm -rf "$WORK/resolve"
    cp -R "$WORK/plugin" "$WORK/resolve"
    rm -rf "$WORK/resolve/CSXS"
    src="$WORK/resolve"
  fi
  priv mkdir -p "$dest"
  priv cp -R "$src/." "$dest/"
  if [ -n "$(ls -A "$keep")" ]; then priv cp -R "$keep/." "$dest/"; fi
  if [ "$for_resolve" = 1 ]; then priv cp "$MODULE" "$dest/WorkflowIntegration.node"; fi
}

enable_debug_mode() {
  local v
  if ! command -v defaults >/dev/null 2>&1; then
    say "  Could not allow unsigned panels: the defaults command is missing."
    return 0
  fi
  for v in 9 10 11 12 13; do
    defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1
  done
  killall -u "$(id -un)" cfprefsd >/dev/null 2>&1 || true
}

uninstall_all() {
  local removed=0
  if [ -d "$CEP_DEST" ]; then
    rm -rf "$CEP_DEST"
    say "Removed from Premiere Pro."
    removed=1
  fi
  if [ -d "$RESOLVE_DEST" ]; then
    prepare_privileges "$RESOLVE_DEST"
    priv rm -rf "$RESOLVE_DEST"
    say "Removed from DaVinci Resolve."
    removed=1
  fi
  if [ "$removed" = 0 ]; then say "Upasirasi is not installed."; fi
  say "Your API keys and settings were kept."
}

if [ "$MODE" = help ]; then usage; exit 0; fi
if [ "$(uname -s)" != Darwin ] && [ -z "${UPASIRASI_ANY_OS:-}" ]; then
  fail "This installer is for macOS. On Windows, use Upasirasi-Setup.exe."
fi

say "Upasirasi $VERSION"
say ""

if [ "$MODE" = uninstall ]; then
  if ask "Remove Upasirasi from Premiere Pro and DaVinci Resolve?"; then uninstall_all; fi
  finish 0
fi

PREMIERE="$(find_premiere)"
RESOLVE_APP="$(find_resolve_app)"
MODULE="$(find_module)"
RESOLVE_READY=0
if [ -n "$RESOLVE_APP" ] && [ -n "$MODULE" ]; then RESOLVE_READY=1; fi

if [ -n "$PREMIERE" ]; then say "Premiere Pro:     ${PREMIERE#Adobe }"; else say "Premiere Pro:     not installed"; fi
if [ "$RESOLVE_READY" = 1 ]; then
  RV="$(resolve_version "$RESOLVE_APP")"
  say "DaVinci Resolve:  ${RV:+DaVinci Resolve }${RV:-found}"
elif [ -n "$RESOLVE_APP" ]; then
  say "DaVinci Resolve:  no plugin support (needs DaVinci Resolve Studio)"
else
  say "DaVinci Resolve:  not installed"
fi
say ""

if [ "$INTERACTIVE" = 1 ] && [ -z "$ONLY" ] && { [ -d "$CEP_DEST" ] || [ -d "$RESOLVE_DEST" ]; }; then
  printf 'Upasirasi is already installed. Type U and press Return to uninstall, or just press Return to update: '
  read -r choice || choice=""
  case "$choice" in
    [uU]*) uninstall_all; finish 0 ;;
  esac
  say ""
fi

WANT_PREMIERE=0
WANT_RESOLVE=0
case "$ONLY" in
  premiere) WANT_PREMIERE=1 ;;
  resolve)
    if [ "$RESOLVE_READY" = 0 ]; then fail "DaVinci Resolve Studio was not found. The free edition cannot run plugins."; fi
    WANT_RESOLVE=1 ;;
  *)
    if [ -n "$PREMIERE" ] || [ "$RESOLVE_READY" = 0 ]; then
      if ask "Install for Premiere Pro?"; then WANT_PREMIERE=1; fi
    elif [ "$INTERACTIVE" = 1 ] && ask "Premiere Pro was not found. Install for it anyway?"; then
      WANT_PREMIERE=1
    fi
    if [ "$RESOLVE_READY" = 1 ] && ask "Install for DaVinci Resolve?"; then WANT_RESOLVE=1; fi ;;
esac
if [ "$WANT_PREMIERE" = 0 ] && [ "$WANT_RESOLVE" = 0 ]; then fail "Nothing was selected."; fi

extract_payload

if [ "$WANT_PREMIERE" = 1 ]; then
  say "Installing for Premiere Pro..."
  enable_debug_mode
  NEED_SUDO=0
  install_into "$CEP_DEST" 0
  say "  $CEP_DEST"
fi

if [ "$WANT_RESOLVE" = 1 ]; then
  say "Installing for DaVinci Resolve..."
  prepare_privileges "$RESOLVE_DEST"
  install_into "$RESOLVE_DEST" 1
  say "  $RESOLVE_DEST"
fi

say ""
say "Installed."
if [ "$WANT_PREMIERE" = 1 ]; then
  say "Premiere Pro: restart it, then open Window > Extensions > Upasirasi."
  if is_running "Adobe Premiere Pro.*\.app/Contents/MacOS"; then say "  Premiere Pro is open. Restart it to load the panel."; fi
fi
if [ "$WANT_RESOLVE" = 1 ]; then
  say "DaVinci Resolve: restart it, then open Workspace > Workflow Integrations > Upasirasi."
  if is_running "DaVinci Resolve.app/Contents/MacOS"; then say "  DaVinci Resolve is open. Restart it to load the plugin."; fi
fi
finish 0
__UPASIRASI_PAYLOAD__
