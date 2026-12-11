#!/usr/bin/env bash
# Runs every 5 minutes (megalith-update.timer). If GitHub has new code on main, update and restart the game.
# Only fast-forwards from the project's own public repo; does nothing if the code is already current.
set -euo pipefail
APP_DIR=/opt/megalith
cd "$APP_DIR"
git fetch -q origin main
if [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ]; then exit 0; fi
git pull -q --ff-only origin main
npm ci --omit=dev --silent
cp "$APP_DIR/deploy/megalith.service" /etc/systemd/system/megalith.service
systemctl daemon-reload
systemctl restart megalith
echo "updated to $(git rev-parse --short HEAD)"
