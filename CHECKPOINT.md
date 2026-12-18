# Megalith v0.5 · Checkpoint 3 of 9

**Completed** — Raid physics, keeper encounters and combat presentation. This standalone release includes checkpoints 1 and 2. Use DEPLOY.md for upgrades.

New raid snapshots store rules version 2 and the keeper identity when applicable. Previous snapshots keep their original projectile and defense rules. The browser forecasts first contact against the current poses. Movement between aim and impact, ricochets and subsequent collapses can change the outcome. Server simulation remains authoritative. Boss forts use their original seasonal building inventories with new arrangements on daily restoration. Human fortifications keep all surviving towers active and their normal engine timing.

The siege view uses House-specific art, keeper portraits, tower and reinforcement markers, a first-contact guide, impact tracking and brief slow motion. Reduced motion skips automatic zoom and slow motion. The separate disaster presentation is scheduled for checkpoint 4.

## Resume from here

Keep a copy of this archive before starting the next item. If continuing in a new session, supply this ZIP and ask to resume at checkpoint 4. Use the current package as the base for each subsequent checkpoint, retain its tests and release a separately versioned ZIP after each milestone.

1. Island and coastal artwork — complete
2. Settlement architecture and animation — complete
3. Raid physics, boss encounters and combat presentation — complete
4. Flood cinematics and environmental effects — next
5. Naval combat, exploration and encounters
6. Underground ruins, artifacts and generational discoveries
7. Interface, onboarding and mobile usability
8. Performance profiling, optimization and regression tests
9. Final comparison screenshots, test results, deployment package and v0.6 roadmap

## Local checks

Use Node 22.13 or newer. Run npm ci and npm test. For focused checks run node --test test/siege.test.js test/horizons.test.js. Start a local game with npm run dev and a disposable DB_FILE. Avoid exposing development mode publicly.

All 101 tests passed along with local multiplayer and production-mode smoke checks. The companion screenshots show Chromium practice raids against all four late-season keepers, using a local test board and repeatable wind. The phone image uses a simulated mobile viewport.
