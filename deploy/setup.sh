#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu 24.04 droplet. Run as root:
#   curl -fsSL https://raw.githubusercontent.com/grimerica-maker/megalith/main/deploy/setup.sh | bash
# Safe to run again: it updates the code and restarts the game.
set -euo pipefail

APP_DIR=/opt/megalith
DATA_DIR=/var/lib/megalith
REPO=https://github.com/grimerica-maker/megalith.git

# Node.js 22 (for the built-in SQLite driver) and Caddy (web server, HTTPS once a domain points here).
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
if ! command -v caddy >/dev/null; then
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update && apt-get install -y caddy
fi
apt-get install -y git ufw

# A plain user to run the game, so it never runs as root.
id megalith >/dev/null 2>&1 || useradd --system --home "$DATA_DIR" --shell /usr/sbin/nologin megalith
mkdir -p "$DATA_DIR" && chown megalith:megalith "$DATA_DIR"

# Get or update the code.
if [ -d "$APP_DIR/.git" ]; then git -C "$APP_DIR" pull --ff-only; else git clone "$REPO" "$APP_DIR"; fi
cd "$APP_DIR" && npm ci --omit=dev

# The web address: MEGALITH_SITE if given, otherwise <ip-with-dashes>.sslip.io, which points at this droplet.
IP=$(curl -fsS https://api.ipify.org || hostname -I | awk '{print $1}')
SITE=${MEGALITH_SITE:-$(echo "$IP" | tr . -).sslip.io}

# Settings live in /etc/megalith.env (kept between updates). BASE_URL is the address players use.
if [ ! -f /etc/megalith.env ]; then
  cat > /etc/megalith.env <<EOF
PORT=3000
BASE_URL=https://$SITE
DB_FILE=$DATA_DIR/megalith.db
# Until an email service key is set, sign-in links are shown on screen (test mode).
DEV=1
# RESEND_API_KEY=
# MAIL_FROM=Megalith <play@megalith.game>
EOF
  chmod 600 /etc/megalith.env
fi

cp "$APP_DIR/deploy/megalith.service" /etc/systemd/system/megalith.service
# Auto-update: every 5 minutes, pull new code from GitHub and restart if it changed.
cp "$APP_DIR/deploy/megalith-update.service" "$APP_DIR/deploy/megalith-update.timer" /etc/systemd/system/
sed "s/^SITE /$SITE /" "$APP_DIR/deploy/Caddyfile" > /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable --now megalith-update.timer
systemctl enable --now megalith
systemctl restart megalith
systemctl reload caddy || systemctl restart caddy

# Firewall: only SSH and the web.
ufw allow OpenSSH >/dev/null && ufw allow 80/tcp >/dev/null && ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

sleep 2
curl -fsS http://localhost:3000/health && echo " Megalith is running at https://$SITE"
