#!/usr/bin/env bash
# Upgrade the original Ubuntu/systemd deployment from an extracted release.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $EUID == 0 ]] || { echo "Use sudo bash deploy/install-zip.sh"; exit 1; }
cfg=/etc/megalith.env
db=/var/lib/megalith/megalith.db
unit=megalith.service
dropdir=/etc/systemd/system/megalith.service.d
drop=$dropdir/90-zip.conf
[[ -f "$cfg" && -f "$db" && -d /opt/megalith && -f public/assets/dragon.webp ]] || { echo 'Expected an existing standard Megalith install. See DEPLOY.md.'; exit 1; }
grep -qx "DB_FILE=$db" "$cfg" && grep -qx 'PORT=3000' "$cfg" || { echo 'Custom database path or port. Follow DEPLOY.md.'; exit 1; }
systemctl is-active --quiet "$unit" || { echo 'Start the current service and confirm it works first.'; exit 1; }
/usr/bin/node -e "require('node:sqlite')" 
version=$(/usr/bin/node -p "require('./package.json').version")
stamp=$(date -u +%Y%m%d-%H%M%S)
dir=/opt/megalith-releases/$stamp
backup=/var/lib/megalith/releases/$stamp
install -d -m 755 "$dir" "$dropdir"
install -d -m 700 "$backup"
cp -R public server package.json package-lock.json CREDITS.md "$dir/"
(cd "$dir" && npm ci --omit=dev --ignore-scripts --no-audit && /usr/bin/node --check server/index.js)
chmod -R a+rX "$dir"
if [[ -f "$drop" ]]; then cp "$drop" "$backup/previous.conf"; fi
if systemctl is-enabled --quiet megalith-update.timer; then
  touch "$backup/timer-enabled"
  systemctl disable --now megalith-update.timer
fi
rollback() {
  trap - ERR
  # Keep any writes made by the new build for recovery. Never run the old
  # world against coordinates that have already been migrated.
  if [[ -f "$backup/snapshot-ready" ]]; then
    systemctl stop "$unit"
    install -d -m 700 "$backup/failed-start"
    for suffix in '' -wal -shm; do
      if [[ -f "$db$suffix" ]]; then mv "$db$suffix" "$backup/failed-start/"; fi
      if [[ -f "$backup/megalith.db$suffix" ]]; then cp -a "$backup/megalith.db$suffix" "$db$suffix"; fi
    done
  fi
  echo "Upgrade failed. Switching back to the prior service configuration."
  if [[ -f "$backup/previous.conf" ]]; then cp "$backup/previous.conf" "$drop"; else rm -f "$drop"; fi
  systemctl daemon-reload
  systemctl restart "$unit"
  if [[ -f "$backup/timer-enabled" ]]; then systemctl enable --now megalith-update.timer; fi
}
trap rollback ERR
if systemctl is-active --quiet megalith-update.service; then echo 'Updater is running. Wait for it to finish and retry.'; false; fi
systemctl stop "$unit"
cp -a "$db" "$backup/"
for suffix in -wal -shm; do if [[ -f "$db$suffix" ]]; then cp -a "$db$suffix" "$backup/"; fi; done
touch "$backup/snapshot-ready"
cat > "$drop" <<EOF
[Service]
WorkingDirectory=$dir
Environment=MEGALITH_PRODUCTION=1
EOF
systemctl daemon-reload
systemctl start "$unit"
healthy=false
for i in {1..25}; do
  if curl -fsS --max-time 2 http://127.0.0.1:3000/health 2>/dev/null |
      grep -Fx "{\"ok\":true,\"version\":\"$version\"}" >/dev/null &&
      curl -fsS --max-time 4 http://127.0.0.1:3000/ | grep -F 'id="guest"' >/dev/null; then
    healthy=true
    break
  fi
  sleep 1
done
"$healthy"
trap - ERR
echo "Release $version active at $dir. Pre-upgrade files at $backup."
if ! grep -Eq '^RESEND_API_KEY=.+' "$cfg"; then echo 'Guest play is available. Configure email before inviting returning players.'; fi
