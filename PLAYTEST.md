# Megalith 0.6.0-alpha.9 · Playtest notes

Run `node --no-warnings test/balance.mjs` after installing dependencies. The script runs four independent 28-day Civilization boards with one human seat per House. Each uses the same calendar seed. It prints House, visits, wall blocks purchased, whether the wall held and the final outcome. It checks that each player gets one monument with the resulting population.

| Visits per House | Wall blocks purchased | Walls held | Result |
|---|---|---|---|
| 0 | 0 | 0 of 4 | Washed away |
| 4 | 20–22 | 4 of 4 | Survived |
| 14 | 18 | 4 of 4 | Survived |
| 28 | 18 | 4 of 4 | Survived |

The active strategy places a home, adds a shelter when affordable after the first visit, and buys up to six wall blocks per visit until the forecast is safe. Starting crews keep working. The four-visit group plays days 1, 8, 15 and 22. No seed vault was built, so these runs do not test the highest tier. There are no bot turns, raids or manual resource grants. This controlled comparison cannot estimate public multiplayer win rates.

The survival route was accessible with missed days in this sample. Resource prices, disaster strength, clocks and rewards stay unchanged. Today and Next now prioritize affordable Flood protection once the final wave is next. Overflow in a tall column cannot compensate for an unfinished adjacent column.

## Release checks

Use a disposable database and follow DEPLOY.md. Run npm test for the automated suite including version, restart, move banking, Flood outcomes and final-day suggestion checks. Exercise First Landfall through claiming the home reward on mobile Quick Adventure and desktop Civilization. Reload at crew selection to check progress. In a final-day Civilization game check Today against the shore, build one block, then reopen Today. Test again with a complete wall and confirm the suggested action changes. Keep the existing performance limits in PERFORMANCE.md in mind for large events.
