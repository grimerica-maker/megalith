#!/usr/bin/env bash
# Clip Studio installer for the Megalith droplet (Ubuntu 24.04). Run as root:
#   sudo bash /opt/megalith/tools/clip-studio/deploy/install.sh
# Safe to run again: it updates the code and keeps your settings, linked accounts and clips.
set -euo pipefail
trap 'echo; echo "Clip Studio install stopped at line $LINENO. Paste the lines above to Claude."' ERR
SRC="$(cd "$(dirname "$0")/.." && pwd)"
APP=/opt/clip-studio
DATA=/var/lib/clip-studio
ENVF=/etc/clip-studio.env

echo "== Clip Studio: installing tools (ffmpeg, Python, fonts)..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ffmpeg python3-venv python3-pip fonts-noto-core rsync curl >/dev/null

# Speech-to-text needs memory. With less than 6 GB, add a 3 GB swap file once so a long episode can't run the
# server out of memory (the game keeps priority either way).
if ! swapon --show | grep -q . && [ "$(awk '/MemTotal/ {print $2}' /proc/meminfo)" -lt 6000000 ]; then
  echo "== Adding a 3 GB swap file"
  fallocate -l 3G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

id clipstudio >/dev/null 2>&1 || useradd --system --home "$DATA" --shell /usr/sbin/nologin clipstudio
mkdir -p "$APP" "$DATA"
chown clipstudio:clipstudio "$DATA"
chmod 750 "$DATA"

echo "== Copying Clip Studio into $APP"
rsync -a --delete --exclude venv --exclude '__pycache__' "$SRC/" "$APP/"
[ -x "$APP/venv/bin/python" ] || python3 -m venv "$APP/venv"
echo "== Installing Python packages (a few minutes the first time)"
"$APP/venv/bin/pip" install -q --upgrade pip
"$APP/venv/bin/pip" install -q -r "$APP/requirements.txt"

# The web address: studio-<ip with dashes>.sslip.io, next to the game's own address. Caddy gets HTTPS by itself.
IP=$(curl -fsS https://api.ipify.org || hostname -I | awk '{print $1}')
HOST="studio-${IP//./-}.sslip.io"
if [ ! -f "$ENVF" ]; then
  CODE=$(python3 -c "import secrets; print(''.join(secrets.choice('ABCDEFGHJKLMNPQRSTUVWXYZ23456789') for _ in range(8)))")
  cat > "$ENVF" <<EOF
STUDIO_URL=https://$HOST
STUDIO_SETUP_CODE=$CODE
STUDIO_DATA=$DATA
HOME=$DATA
HF_HOME=$DATA/models
EOF
  chmod 640 "$ENVF"; chown root:clipstudio "$ENVF"
fi
CODE=$(grep '^STUDIO_SETUP_CODE=' "$ENVF" | cut -d= -f2)
HOST=$(grep '^STUDIO_URL=' "$ENVF" | sed 's#STUDIO_URL=https://##')

if ! grep -q "$HOST" /etc/caddy/Caddyfile; then
  echo "== Adding $HOST to the web server (the game's own address is left as it is)"
  cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-clip-studio
  cat >> /etc/caddy/Caddyfile <<EOF

# Clip Studio (added by its installer)
$HOST {
	encode gzip
	reverse_proxy localhost:8090 {
		transport http {
			read_timeout 15m
			write_timeout 15m
		}
	}
}
EOF
  caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1 || { echo "Caddy rejected the change; putting the old file back."; cp /etc/caddy/Caddyfile.before-clip-studio /etc/caddy/Caddyfile; exit 1; }
  systemctl reload caddy
fi

cp "$APP/deploy/clip-studio.service" /etc/systemd/system/clip-studio.service
cp "$APP/deploy/clip-studio-update.service" "$APP/deploy/clip-studio-update.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now clip-studio >/dev/null
systemctl restart clip-studio
systemctl enable --now clip-studio-update.timer >/dev/null

(cd "$SRC" && find . -type f -not -path './venv/*' -not -name '*.pyc' -print0 | sort -z | xargs -0 sha1sum | sha1sum | cut -c1-40) > "$APP/.version"
sleep 3
if curl -fsS http://127.0.0.1:8090/health >/dev/null; then STATUS="running"; else STATUS="NOT running: see  journalctl -u clip-studio -n 50"; fi
echo
echo "================================================================"
echo " Clip Studio is $STATUS"
echo " Open:        https://$HOST"
echo " Setup code:  $CODE"
echo " (The first visit asks for this code, then you pick a password.)"
echo "================================================================"
