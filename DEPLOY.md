# Megalith 0.7.0-alpha.9 · Multiplayer balance and release checks

This cumulative build includes v0.6 and v0.7 checkpoints 1 through 9. Startup adds the raids_defender_day index. No save conversion is required from alpha.8e. Refresh all clients after updating. The new limits apply to new launches in active Civilization games, counting earlier launches on the same game day. Include public/ancestors.js and public/inheritance.js, which is also imported by the server. Include both server/watch.js and public/watch.js. No schema migration from alpha.6. Earlier monument data is read in place. Only new Floods contain exact surviving positions. The first live forecast starts with future events only. Back up the database before upgrading. Install the server and client together, including public/treaties.js and public/terms.js. Refresh open tabs. When upgrading from before alpha.5, startup adds give_qty and want_qty to diplomacy. Existing offers retain ten for ten. Older clients must refresh to accept a negotiated quantity. If rolling back, restore the matching pre-upgrade database and code together.
Include public/discoveries.js in the release. Both the browser and server import it. Each civilization keeps its seasonal voyage log in the existing saved state.

On staging, join a Civilization game and start it. Finish or skip First Landfall. Open the Week button, preview another chapter, then return to the current week. Confirm that the day, resources and moves stay the same while browsing. Check an existing save and compare the day shown in Today. Quick Adventure, Live and the shared island should have no weekly controls. See PERFORMANCE.md for earlier measurements and remaining Flood queue limits.

The coastline changes are visual only. Refresh all clients after upgrading. Old instant voyage and excavation requests now require a completed route. Deploy the entire release together, including public/routes.js, which the server imports to check player commands. See PERFORMANCE.md before scheduling large events.

**Plan a maintenance window between games and finish active raids first.** When upgrading from earlier than 0.3, New Horizons changes the island layout and raid simulation. On that first upgrade, settlements stranded at sea move to free land in their original region. Crews move to the same resource type on the new map. Travel distances and river bonuses can change. Saved island settlements are migrated too. A marker prevents duplicate migrations. Old raid replays use the new physics and may play out differently.

Take a snapshot and trial the release on a separate copy of your database before upgrading production. Do not run both versions against the same files. Keep players out until the upgrade checks pass.
 
## Verify the archive before the maintenance window

Run the following in a clean staging directory with the ZIP. Use a non-production shell and a disposable database. Internet access to the npm registry or an equivalent configured cache is required for dependency installation.

```bash
unzip -tq Megalith-0.7.0-alpha.9.zip
unzip Megalith-0.7.0-alpha.9.zip
cd megalith
sha256sum -c SHA256SUMS
npm ci --ignore-scripts
npm test
```

The checksum manifest verifies extracted files against this package. Keep an independent backup before running the installer. The next instructions start in a separate empty upload directory.

## Upgrade a server installed with the original Ubuntu installer

Keep your current deployment and its data. Upload the archive into a new empty folder on the server, outside /opt/megalith. Schedule a quiet moment between live matches. The game clock continues during restarts.

The included installer expects the original systemd service, /usr/bin/node version 22.13 or newer, npm, curl, /etc/megalith.env, port 3000, and DB_FILE=/var/lib/megalith/megalith.db. Check disk space for a copy of the database and the release. Verify that your environment file has the correct public HTTPS BASE_URL, RESEND_API_KEY and a verified MAIL_FROM address. Without mail delivery, guests can play but cannot save by email and returning players cannot request links. Keep secrets outside the ZIP. Production mode suppresses on-screen test links even if the old file has DEV=1. Remove DEV=1 from the production file.

Take an independent snapshot first. Then run these commands from the upload folder.

```bash
unzip Megalith-0.7.0-alpha.9.zip
cd megalith
sudo bash deploy/install-zip.sh
```

The installer prepares dependencies, disables the original GitHub update timer if enabled, stops the service briefly, copies the SQLite database and its sidecar files to a timestamped folder under /var/lib/megalith/releases and restarts against the same database. It installs the runtime under /opt/megalith-releases and sets the systemd working directory using /etc/systemd/system/megalith.service.d/90-zip.conf. The old checkout and Caddy configuration stay in place. The service continues to use /etc/megalith.env. Future updates must also use the ZIP path until you deliberately switch back to Git.

**Avoid deploy/setup.sh for this release.** It fetches a different version from GitHub. The legacy script and the independent clip studio are included for reference and are not run by the ZIP installer.

## Check after restarting

```bash
sudo systemctl status megalith --no-pager
curl -fsS http://127.0.0.1:3000/health
sudo journalctl -u megalith -n 30 --no-pager
```

Expect the health response to contain `"ok":true` and `"version":"0.7.0-alpha.9"`. The installer checks both the exact release and the guest entry point. If the version differs, check the active systemd working directory and the proxy target before admitting players.

Open the public URL in a private window. Check First Dawn, both defence choices, and Start your adventure. Start a private Quick Adventure, copy its code to a second browser, join, and press Start now. Open Council, study Sailing in a village, inspect a returning player’s work crews, and try a raid against the Priesthood on the test board. Verify a returning account and an email save using a separate new address. A guest has a 60-day browser cookie. Open the save link in that same browser. Signing out before saving loses access. The admin dashboard at /admin uses ADMIN_EMAILS from the existing environment.

## Roll back

The installer attempts to restore the previous service configuration if startup or health checks fail. After the backup is complete, the failure handler also archives the failed database under failed-start and restores the original backup. For a manual rollback, stop the service. Restore previous.conf from the matching backup as /etc/systemd/system/megalith.service.d/90-zip.conf if present, otherwise remove only that drop-in. Before restarting, archive the new database and its sidecars separately and restore the entire matching pre-upgrade database set with the original permissions. Run sudo systemctl daemon-reload and sudo systemctl start megalith. Only enable megalith-update.timer again when the current GitHub main is the intended release. A database restore discards subsequent play.

## Custom hosting and local testing

On a custom host stage the extracted megalith directory with Node 22.13+ and run npm ci --omit=dev --ignore-scripts. Back up the database. Retain the existing DB_FILE absolute path, origin, mail and admin settings, set MEGALITH_PRODUCTION=1 and restart with npm start behind the existing HTTPS proxy with WebSocket support. Do not serve the project root as static files.

For a local trial with a disposable database run npm ci, npm test, then npm run dev on a private machine at http://localhost:3000. Never expose development mode to the public. New SQLite tables are initialized at startup. No production data or dependencies are included in the archive.
