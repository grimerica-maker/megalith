# Megalith 0.7.0-alpha.9 · Local release checks

This cumulative alpha is intended for an invited playtest. Earlier results are archived in RELEASE-CHECKS-0.5.md.

## Balance

The controlled 28-day run uses four Houses and four attendance schedules. The script plays the same basic home, shelter and sea wall strategy with no bot turns, gifts, resource edits or raids. All 12 active cases survived. All four unattended settlements washed away. Daily and alternate-day play used 18 sea wall placements per House. Weekly play took 20–22. This small scripted sample supports keeping existing prices. It cannot establish retention or show how real players will fare under attack.

## Verify a clean extraction

Use a disposable staging folder and the supported Node version in DEPLOY.md.

```bash
sha256sum -c SHA256SUMS
npm ci --omit=dev --ignore-scripts
npm test
node --no-warnings test/balance.mjs
node --no-warnings tools/flood-burst.mjs 64
bash -n deploy/install-zip.sh
```

The guard tests seat eight players, restore a SQLite snapshot to a separate database and check integrity, player rows, plots and next-dawn access. The HTTP race test joins three independent guest sessions to a private board. Two rivals attempt the same target together. One launch must succeed and only that attacker may pay. Existing coverage includes restart, presence and First Landfall.

In a local Node 24.24.0 stress run, 64 queued Flood outcomes with 1,701 blocks finished in 6.14 seconds. The 95th percentile was 154 ms for simulation work and 5.86 seconds including queue time. All 64 outcomes and monuments were written and integrity passed. This is a same-process workload with a disposable database. Production HTTP capacity is unknown. Monitor simultaneous season endings before expanding access.

## Before live use

Follow DEPLOY.md. Test a snapshot on a separate staging host, confirm /health reports 0.7.0-alpha.9, and rehearse rollback before allowing writes. Check both phone and desktop, all four Houses, claim and reconnect flows and a full board ending. Record time to first home, first raid, repeat visits and survival by House during an invited playtest. No live server or real player database was used in these checks.
