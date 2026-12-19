# Megalith 0.5.0-alpha.9 · Release checks

This is a cumulative alpha for a staged playtest. Checkpoint 9 retains the gameplay and visual code from alpha 8. It adds a versioned health response, an installer check for that exact version, a loopback test server option, release documentation, an integrity manifest and a multiplayer restart test.

## Local results

| Check | Result |
|---|---|
| Node v24.24.0 automated suite | 118 passed, zero failures, zero skipped |
| Local production-mode HTTP | Correct version, guest entry and game assets served. No development sign-in link exposed when email was unconfigured. |
| Multiplayer | Private room stayed out of the lobby, required its code and started with eight seats. A guest received a WebSocket presence message. |
| Restart | Both sessions returned to the same board. The wall built before shutdown remained one block high. |
| Validation | An oversized wall request was refused. An ordinary guest could not access the admin statistics endpoint. |
| Installer rehearsal | A simulated healthy upgrade succeeded. A wrong-version response and a failed start both triggered rollback. |
| Visual capture | 53 Chromium PNGs across two builds. The gallery presents 27 comparisons, reusing one older phone view. |

The installer rehearsal used a copy with paths redirected to disposable folders, a test database and simulated systemd and HTTP commands. It used the real dependency install. It checked that the prior database bytes and service drop-in returned after failure, that failed-start writes were retained separately, and that the previously enabled update timer was re-enabled. The separate production-mode test used the real Node server and SQLite.

## Reproduce the checks

After extracting the deployment ZIP, run these commands from the megalith directory on a disposable staging machine.

```bash
sha256sum -c SHA256SUMS
npm ci --ignore-scripts
npm test
node --no-warnings --test test/release.test.js
bash -n deploy/install-zip.sh
```

Run benchmarks separately from the automated suite. See PERFORMANCE.md for the previous checkpoint’s three-run comparison with alpha 7, timing methodology and queue limits. Those measurements are historical comparisons. The server still resolves one board’s members together.

## What the screenshots show

The comparison gallery uses the 0.4.0 Living Shores release and 0.5.0-alpha.9. Both read separate copies of a disposable late-season game created in 0.4. Chromium rendered the desktop at 1440 × 900 and the phone layout at 390 × 844. The phone check uses a simulated viewport. The menu comparison shows the new Actions menu alongside the older island.

- The camera revisits the same minimap positions. Settlement views use the same capital.
- The second stronghold uses raid seed 123. Each build fires its own default first shot, so the comparison shows different trajectories. The new shot hits the forward tower.
- The ships follow the same eastward inputs. The new encounter switches to a dedicated combat view.
- The old Flood was captured at approximate elapsed times during playback. The new replay used its own pause and seek controls. Timing differences of a frame or more are expected.
- Both databases recorded the same six-block wave from the left. The sea wall failed, the shelter and vault survived, and four of nineteen vulnerable buildings were lost. Ena of Atlas saved seven of nine people and scored 110 points in each build.

## Open checks before inviting players

No production host was changed. The actual Ubuntu service, TLS proxy, outgoing email, live database restore, physical phone behavior and public concurrency limit still require validation on the intended infrastructure. Back up the database, schedule the upgrade between games, and follow DEPLOY.md. Stagger large board endings while measuring response time on your own hardware.
