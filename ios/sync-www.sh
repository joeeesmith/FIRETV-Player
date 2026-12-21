#!/bin/sh
# Copies the shared interface (the Mac app's renderer + shared core) into the iPhone app.
# Usage: ./sync-www.sh /path/to/iptv-player
set -e
SRC="${1:?path to the Mac app source}"
cd "$(dirname "$0")"
cp "$SRC/renderer/app.js" "$SRC/renderer/styles.css" "$SRC/renderer/player-engine.js" www/
cp "$SRC/core/core.js" www/
