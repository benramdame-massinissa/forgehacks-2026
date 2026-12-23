#!/bin/sh
set -eu
node --test
python tests/provider_browser.py
env -i PATH="$PATH" node start.js > /dev/null &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
sleep 1
kill -0 "$server"
python tests/browser.py
python tests/snapshot_browser.py
python tests/navigation_browser.py
