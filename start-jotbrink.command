#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

# Ensure Homebrew / Volta / nvm / local Node binaries are discoverable when double-clicked from macOS Finder
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$HOME/.local/bin:$PATH"
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  # shellcheck disable=SC1090
  source "$HOME/.nvm/nvm.sh" >/dev/null 2>&1 || true
fi

PORT="${PORT:-4173}"
HOST="${HOST:-127.0.0.1}"
if [ "${1:-}" = "--lan" ]; then
  HOST="0.0.0.0"
fi
export PORT HOST

echo ""
echo "========================================================"
echo "  Jotbrink - Local-First Visual Thinking & AI Studio"
echo "========================================================"
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js not found on this computer."
  echo "Please install Node.js 24 LTS or 22 LTS (22.13.0 or later in 22.x) from: https://nodejs.org/"
  echo "Then double-click start-jotbrink.command again."
  echo ""
  read -r -p "Press Enter to close..."
  exit 1
fi

if ! node scripts/check-node.cjs; then
  if [ -t 0 ]; then read -r -p "Press Enter to close..."; fi
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "[1/3] First-time setup: installing dependencies (npm install)..."
  npm install
fi

if [ ! -f "dist/index.html" ]; then
  echo "[2/3] First-time setup: building Jotbrink (npm run build)..."
  npm run build
fi

URL="http://127.0.0.1:${PORT}/"
echo "[Ready] Starting Jotbrink on ${URL} (HOST=${HOST})"
if [ "$HOST" = "0.0.0.0" ]; then
  echo "[LAN]   Open the Collab button inside Jotbrink to copy your LAN/Tailscale URL."
else
  echo "[Tip]   Run './start-jotbrink.command --lan' to share over local Wi-Fi / Tailscale."
fi
echo "[Tip]   Keep this terminal open while using Jotbrink. Press Ctrl+C to stop."
echo ""

(
  sleep 2
  if command -v open >/dev/null 2>&1; then
    open "$URL" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  fi
) &

npm start
