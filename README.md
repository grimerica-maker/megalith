# Megalith · Before the Flood

**0.7.0-alpha.9 · Checkpoint 9 of 9**  
A multiplayer island strategy game. Found a settlement, guide your House through 28 days, and find out what survives the Great Flood.

Civilization protects villages for two game days. From day 3 each village can receive one new raid per day. Strongholds remain available from day 1. See RELEASE-CHECKS.md for local verification and limits.
Tap the music note for Sound & display. Choose Mute, Effects only or Full sound. Adjust the three volume levels or enable Battery saver. These settings stay on this device.
Use Fit island to screen (⛶) on the left to see all four Houses and the offshore ruins. Use the hut to return home.
Council → Ancestors opens your family tree. Plan your legacy before the Flood, then return with the same account to see what stood and what your heirs can recover.
In Civilization, tap the local forecast beside the comet bar to open Island watch. Select a day, check the risk and decide whether to prepare.
Open Council → Treaties to check the House megalith, contribute stone, form alliances and negotiate trades once you reach a fishing village.
Choose Council → Voyages for the four island routes. Gold diamonds mark optional discoveries. Return to a visited island for free to fill the ship’s log.
With Guide on, tap a fortress building to set your aim. Press Fire to launch.
Open Settlement → Visit village to follow workers, check production and manage crews.
After First Landfall, choose a goal and use Today → First steps to return. The checklist is optional. See CHECKPOINT.md for the current pause point.
In a 28-day Civilization game, finish or skip First Landfall and select the **Week** button on the map. Four chapters guide the settlement from its first home to the final Flood rehearsal. Each week has three objectives you can check at any point.

Open **Today** or press **T** to see the next dawn, move bank, upcoming danger and actions you can afford. Civilization days last 24 hours from the start of the game.

## Start here

- [Deploy or upgrade](DEPLOY.md) covers backups, the standard Ubuntu service, custom hosting and rollback. Use the ZIP installer for an existing standard installation. The legacy GitHub installer fetches a different build.
- [Gameplay guide](GAMEPLAY.md) explains raids, village progression, sea routes, ancestors and the Flood.
- [v0.6 playtest](PLAYTEST.md) covers season balance and final Flood guidance.
- [Release checks](RELEASE-CHECKS.md) records the v0.5 baseline.
- [Checkpoint record](CHECKPOINT.md) tracks the current milestone.
- [Performance](PERFORMANCE.md) includes reproducible benchmarks.
- [Proposed v0.6 roadmap](ROADMAP-0.6.md) prioritizes follow-up work.

## Run a local trial

Use Node 22.13 or newer and npm. Extract the archive in a new directory. Open a terminal in the extracted megalith directory and use a fresh database path for local play.

```bash
npm ci --ignore-scripts
npm test
DB_FILE="$PWD/trial.db" npm run dev
```

Open http://localhost:3000 and try First Dawn or Start your adventure. Development mode can show email sign-in links on screen. Use it only on an isolated development machine. Stop the server with Ctrl+C.

To run only the release checks against a disposable server, use the following command after installing dependencies.

```bash
node --no-warnings --test test/release.test.js
```

## Release contents

The archive includes the server, browser client, art, sound, tests, deployment scripts, dependency lockfile and documentation. The separate comparison gallery is for review. Keep it outside the web server. See [credits](CREDITS.md) and the audio licence in public/assets.
