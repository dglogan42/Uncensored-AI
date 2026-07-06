#!/usr/bin/env bash
#
# Uncensored AI Studio - Cloud setup (Deepseek API)
# Installs portable Node.js and builds the frontend only.
#
# Copyright (c) 2026 Tech Jarves
# SPDX-License-Identifier: MIT — see ../../LICENSE and ../../README.md
#

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$(dirname "$SCRIPT_DIR")")"
APP_DIR="$ROOT_DIR/app"
FRONTEND_DIR="$APP_DIR/frontend"
TOOLS_DIR="$APP_DIR/tools"
DIST_DIR="$APP_DIR/dist"
PLATFORM="$(uname -s)"
ARCH="$(uname -m)"

if [[ "$PLATFORM" == "Darwin" ]]; then
  PLATFORM_LABEL="macOS"
  NODE_DIR="$TOOLS_DIR/node-mac"
else
  PLATFORM_LABEL="Linux"
  NODE_DIR="$TOOLS_DIR/node-linux"
fi

NODE_BIN="$NODE_DIR/bin/node"
NPM_BIN="$NODE_DIR/bin/npm"
NODE_VERSION="22.12.0"

if [[ "$PLATFORM" == "Darwin" ]]; then
  if [[ "$ARCH" == "arm64" ]]; then
    NODE_PLATFORM_ARCH="darwin-arm64"
  else
    NODE_PLATFORM_ARCH="darwin-x64"
  fi
  NODE_TARBALL="node-v${NODE_VERSION}-${NODE_PLATFORM_ARCH}.tar.gz"
else
  NODE_PLATFORM_ARCH="linux-x64"
  NODE_TARBALL="node-v${NODE_VERSION}-${NODE_PLATFORM_ARCH}.tar.xz"
fi
NODE_URL="https://nodejs.org/dist/v${NODE_VERSION}/$NODE_TARBALL"

print_header() {
  echo ""
  echo "  ============================================================"
  echo "   UNCENSORED AI STUDIO      -  $PLATFORM_LABEL Cloud Setup"
  echo "   Deepseek API mode (no local llama.cpp download)"
  echo "  ============================================================"
  echo ""
}

print_step() {
  local n="$1" total="$2" title="$3"
  echo ""
  echo "  [$n/$total] $title"
  echo "  ------------------------------------------------------------"
}

print_ok()   { echo "   OK   $1"; }
print_info() { echo "   >>   $1"; }
print_fail() { echo "   XX   $1"; }

download_file() {
  local url="$1" dest="$2" label="$3"
  print_info "Downloading: $label"
  local tmp_dest="${dest}.part"
  rm -f "$tmp_dest"
  curl -fSL --progress-bar "$url" -o "$tmp_dest" || {
    print_fail "Download failed: $url"
    rm -f "$tmp_dest"
    return 1
  }
  mv "$tmp_dest" "$dest"
  print_ok "Downloaded $label"
}

extract_tarxz() {
  local tar_path="$1" dest="$2" label="$3"
  print_info "Extracting: $label"
  mkdir -p "$dest"
  tar -xf "$tar_path" -C "$dest"
  print_ok "Extracted $label"
}

USE_SYMLINKS=true
TEST_LINK="$FRONTEND_DIR/.test_symlink"
rm -f "$TEST_LINK"
if ! ln -s "node_modules_linux" "$TEST_LINK" 2>/dev/null; then
  USE_SYMLINKS=false
else
  rm -f "$TEST_LINK"
fi

print_header
TOTAL_STEPS=3

print_step 1 $TOTAL_STEPS "Setting up portable Node.js ($NODE_DIR/)"
if [[ -x "$NODE_BIN" && -x "$NPM_BIN" ]]; then
  print_ok "Portable Node.js already ready: $("$NODE_BIN" --version)"
else
  mkdir -p "$TOOLS_DIR"
  NODE_TAR_PATH="$TOOLS_DIR/$NODE_TARBALL"
  download_file "$NODE_URL" "$NODE_TAR_PATH" "Node.js v${NODE_VERSION}"
  extract_tarxz "$NODE_TAR_PATH" "$TOOLS_DIR" "Node.js"
  rm -f "$NODE_TAR_PATH"
  EXTRACTED_DIR="$(find "$TOOLS_DIR" -maxdepth 1 -type d -name "node-v*-${NODE_PLATFORM_ARCH}" | head -n 1)"
  if [[ -d "$EXTRACTED_DIR" ]]; then
    rm -rf "$NODE_DIR"
    mv "$EXTRACTED_DIR" "$NODE_DIR"
  fi
  if [[ ! -x "$NODE_BIN" || ! -x "$NPM_BIN" ]]; then
    print_fail "Portable Node.js install is incomplete."
    exit 1
  fi
  print_ok "Portable Node.js ready: $("$NODE_BIN" --version)"
fi

print_step 2 $TOTAL_STEPS "Installing frontend dependencies"
FRONTEND_NODE_MODULES="$FRONTEND_DIR/node_modules"
if [[ "$PLATFORM" == "Darwin" ]]; then
  OS_NODE_MODULES="$FRONTEND_DIR/node_modules_mac"
  OS_LABEL="node_modules_mac"
else
  OS_NODE_MODULES="$FRONTEND_DIR/node_modules_linux"
  OS_LABEL="node_modules_linux"
fi

if [[ "$USE_SYMLINKS" = true ]]; then
  rm -rf "$FRONTEND_NODE_MODULES"
  mkdir -p "$OS_NODE_MODULES"
  ln -sf "$OS_LABEL" "$FRONTEND_NODE_MODULES"
else
  mkdir -p "$FRONTEND_NODE_MODULES"
fi

cd "$FRONTEND_DIR"
export PATH="$NODE_DIR/bin:$PATH"
if "$NPM_BIN" install --prefer-offline; then
  print_ok "Dependencies installed"
else
  print_fail "npm install failed."
  exit 1
fi

print_step 3 $TOTAL_STEPS "Building frontend -> app/dist/"
mkdir -p "$DIST_DIR"
if "$NPM_BIN" run build; then
  print_ok "Frontend built"
else
  print_fail "Frontend build failed."
  exit 1
fi

for doc in README.md LICENSE; do
  if [[ -f "$ROOT_DIR/$doc" ]]; then
    cp "$ROOT_DIR/$doc" "$DIST_DIR/$doc"
    print_ok "Bundled $doc from source"
  fi
done

echo ""
echo "  ============================================================"
echo "   Cloud setup complete!"
echo "   Documentation: README.md (MIT License: LICENSE)"
echo "   Add DEEPSEEK_API_KEY to .env, then run ./linux.sh"
echo "  ============================================================"
echo ""