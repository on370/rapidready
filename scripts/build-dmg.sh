#!/usr/bin/env bash
# ==============================================================================
# RapidReady - macOS DMG Release Builder
#
# Purpose:
#   Compiles release binaries and bundles the production macOS disk image (.dmg).
#
# Explanation:
#   1. Runs 'npm run build' which automatically increments the hexadecimal build
#      number (via bump-build.js), compiles TypeScript (tsc), and bundles assets (Vite).
#   2. Invokes 'npm run tauri build' to compile native Rust crates in release mode.
#   3. Generates the standalone macOS .app bundle and packages it into:
#      src-tauri/target/release/bundle/dmg/RapidReady_<version>_<arch>.dmg
#
# Usage:
#   From terminal:
#     ./scripts/build-dmg.sh
#     ./scripts/build-dmg.sh --no-bump
#     ./scripts/build-dmg.sh --intel --no-bump
#     ./scripts/build-dmg.sh --universal --no-bump
# ==============================================================================

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

cd "${ROOT_DIR}"

# ------------------------------------------------------------------------------
# Toolchain Auto-Detection (mise / local / global)
# ------------------------------------------------------------------------------
MISE_BIN=""
if command -v mise >/dev/null 2>&1; then
  MISE_BIN="$(command -v mise)"
elif [ -x "$HOME/.local/bin/mise" ]; then
  MISE_BIN="$HOME/.local/bin/mise"
elif [ -x "/opt/homebrew/bin/mise" ]; then
  MISE_BIN="/opt/homebrew/bin/mise"
elif [ -x "$HOME/.cargo/bin/mise" ]; then
  MISE_BIN="$HOME/.cargo/bin/mise"
fi

if [ -n "$MISE_BIN" ]; then
  # Load environment for this directory (activates Node & Rust from mise.toml)
  eval "$("$MISE_BIN" env -s bash 2>/dev/null || true)"
fi

TARGET_TRIPLE=""
for arg in "$@"; do
  case "$arg" in
    --no-bump)
      export NO_BUMP=1
      ;;
    --intel)
      if [ -n "$TARGET_TRIPLE" ]; then
        echo "❌ [ERROR] Only one architecture flag (--intel or --universal) may be specified."
        exit 1
      fi
      TARGET_TRIPLE="x86_64-apple-darwin"
      ;;
    --universal)
      if [ -n "$TARGET_TRIPLE" ]; then
        echo "❌ [ERROR] Only one architecture flag (--intel or --universal) may be specified."
        exit 1
      fi
      TARGET_TRIPLE="universal-apple-darwin"
      ;;
    *)
      echo "❌ [ERROR] Unknown option: $arg"
      echo "    Usage: ./scripts/build-dmg.sh [--no-bump] [--intel | --universal]"
      exit 1
      ;;
  esac
done

echo "🔨 [RapidReady] Building production release and macOS DMG..."

command -v node >/dev/null 2>&1 || {
  echo "❌ [ERROR] Node.js is required to build RapidReady."
  if [ -n "$MISE_BIN" ]; then
    echo "    (mise was found at $MISE_BIN, but 'node' is not active. Run: mise install)"
  else
    echo "    Please install Node.js (https://nodejs.org/) or mise (https://mise.jdx.dev/)."
  fi
  exit 1
}

command -v cargo >/dev/null 2>&1 || {
  echo "❌ [ERROR] Rust (cargo) is required to compile RapidReady."
  if [ -n "$MISE_BIN" ]; then
    echo "    (mise was found at $MISE_BIN, but 'cargo' is not active. Run: mise install)"
  else
    echo "    Please install Rust (https://rustup.rs/) or mise (https://mise.jdx.dev/)."
  fi
  exit 1
}

check_rustup_target() {
  local target="$1"
  if command -v rustup >/dev/null 2>&1; then
    if ! rustup target list --installed | grep -qx "$target"; then
      echo "❌ [ERROR] Rust target '$target' is not installed."
      echo "    Install it with: rustup target add $target"
      exit 1
    fi
  fi
}

if [ "$TARGET_TRIPLE" = "x86_64-apple-darwin" ]; then
  check_rustup_target "x86_64-apple-darwin"
  npm run tauri build -- --target x86_64-apple-darwin --bundles dmg
  DMG_OUT_DIR="src-tauri/target/x86_64-apple-darwin/release/bundle/dmg/"
elif [ "$TARGET_TRIPLE" = "universal-apple-darwin" ]; then
  check_rustup_target "aarch64-apple-darwin"
  check_rustup_target "x86_64-apple-darwin"
  npm run tauri build -- --target universal-apple-darwin --bundles dmg
  DMG_OUT_DIR="src-tauri/target/universal-apple-darwin/release/bundle/dmg/"
else
  npm run tauri build
  DMG_OUT_DIR="src-tauri/target/release/bundle/dmg/"
fi

echo ""
echo "🎉 [SUCCESS] macOS DMG successfully built!"
echo "Check in: ${DMG_OUT_DIR}"
