#!/bin/sh
set -e

REPO="cloudticon/ct"
INSTALL_DIR="${CT_INSTALL_DIR:-/usr/local/bin}"
BINARY_NAME="ct"

OS="$(uname -s | tr '[:upper:]' '[:lower:]')"
ARCH="$(uname -m)"

case "$ARCH" in
  x86_64) ARCH="amd64" ;;
  aarch64|arm64) ARCH="arm64" ;;
  *)
    echo "Unsupported architecture: $ARCH" >&2
    exit 1
    ;;
esac

SUFFIX=""
case "$OS" in
  linux|darwin) ;;
  mingw*|msys*|cygwin*)
    OS="windows"
    SUFFIX=".exe"
    ;;
  *)
    echo "Unsupported OS: $OS" >&2
    exit 1
    ;;
esac

TARGET="${INSTALL_DIR}/${BINARY_NAME}${SUFFIX}"

# Helm's chart-testing is also called ct. Every Cloudticon build contains its
# module path, so another program is recognised without running it.
is_cloudticon_ct() {
  grep -q "github.com/cloudticon/ct" "$1" 2>/dev/null
}

if [ -e "$TARGET" ] && [ "${CT_FORCE:-}" != "1" ] && ! is_cloudticon_ct "$TARGET"; then
  echo "${TARGET} exists and is not Cloudticon ct (Helm chart-testing is also called ct)." >&2
  echo "Nothing was changed. Run the installer again with one of:" >&2
  echo "  curl -fsSL https://cloudticon.com/install.sh | sudo CT_INSTALL_DIR=/another/dir sh" >&2
  echo "  curl -fsSL https://cloudticon.com/install.sh | sudo CT_FORCE=1 sh    # replaces ${TARGET}" >&2
  exit 1
fi

ASSET_NAME="${BINARY_NAME}-${OS}-${ARCH}${SUFFIX}"

echo "Detecting system: ${OS}/${ARCH}"
echo "Fetching latest release from github.com/${REPO}..."

LATEST_URL="$(curl -fsSL "https://api.github.com/repos/${REPO}/releases/latest" \
  | grep "browser_download_url.*${ASSET_NAME}" \
  | head -1 \
  | cut -d '"' -f 4)"

if [ -z "$LATEST_URL" ]; then
  echo "Could not find asset ${ASSET_NAME} in latest release" >&2
  exit 1
fi

echo "Downloading ${LATEST_URL}..."
TMP="$(mktemp)"
curl -fsSL -o "$TMP" "$LATEST_URL"
chmod +x "$TMP"

echo "Installing to ${TARGET}..."
mkdir -p "$INSTALL_DIR"
mv "$TMP" "$TARGET"

FOUND="$(command -v "$BINARY_NAME" || true)"
if [ -n "$FOUND" ] && [ "$FOUND" != "$TARGET" ] && ! is_cloudticon_ct "$FOUND"; then
  echo "Warning: ${FOUND} is another program called ct and comes first in PATH." >&2
fi

echo "Done! Run 'ct --help' to get started."
