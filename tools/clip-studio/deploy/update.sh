#!/usr/bin/env bash
# Runs every 10 minutes. The game's own updater keeps /opt/megalith current from GitHub; when Clip Studio's folder in
# it has changed, copy the new code over and restart Clip Studio. Settings, accounts and clips are untouched.
set -euo pipefail
SRC=/opt/megalith/tools/clip-studio
APP=/opt/clip-studio
[ -d "$SRC" ] || exit 0
NEW=$(cd "$SRC" && find . -type f -not -path './venv/*' -not -name '*.pyc' -print0 | sort -z | xargs -0 sha1sum | sha1sum | cut -c1-40)
OLD=$(cat "$APP/.version" 2>/dev/null || true)
[ "$NEW" = "$OLD" ] && exit 0
REQ_OLD=$(sha1sum "$APP/requirements.txt" 2>/dev/null | cut -c1-40 || true)
rsync -a --delete --exclude venv --exclude '__pycache__' --exclude .version "$SRC/" "$APP/"
REQ_NEW=$(sha1sum "$APP/requirements.txt" | cut -c1-40)
[ "$REQ_OLD" = "$REQ_NEW" ] || "$APP/venv/bin/pip" install -q -r "$APP/requirements.txt"
cp "$APP/deploy/clip-studio.service" /etc/systemd/system/clip-studio.service
systemctl daemon-reload
systemctl restart clip-studio
echo "$NEW" > "$APP/.version"
echo "Clip Studio updated"
