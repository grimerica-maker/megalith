# Playtest notes

A bot plays a whole 84-day season three ways (every day, every other day, once a week) with
`node --no-warnings test/season-bot.mjs` (set `EVERY=2` or `EVERY=7`). Each cycle records what it found and what changed.

## Cycle 0 (Dec 11)
- Found: a daily player ended the season on 16,000 stone with nothing to spend it on. Every play level scored "Unbroken" at the Flood.
- Changed: stores hold 150 of each resource, +100 per granary (max 6). Daily work party hauls a stone without a move. Flood tiers raised to 800 / 400 / 120.
- Result: daily 1280 Unbroken, every other day 717 Survived, weekly 241 Scattered.

## Cycle 1 (Dec 11): tapping squares
- Found: the map picked squares as if the island were flat. Raised tiles (quarries, ore, peaks, forest) are drawn up to 12 px higher,
  so a tap on their top face often landed on the square behind. Measured: the old picker chose the square actually drawn under the
  finger on 66.7% of taps on land. Taps on a hut or megalith roof picked the ground behind them.
- Changed: new `public/pick.js` picks the front-most square whose drawn top face or cliff side is under the finger, and huts,
  towers, megaliths and expedition sites can be tapped by their sprite. The selected square is now filled and pulses, with corner
  marks; mouse users see a soft outline on the square under the pointer. Tests in `test/pick.test.js`.
- Result: 100% by construction against the drawn shapes; in a real browser 120 taps on tile centres all landed right except where
  the panel or a hut covers the spot.

## Cycle 2 (Dec 11): a newcomer who only presses the obvious button
- Found: (1) The Keeper says "Press Settlement" but nothing points at it. (2) In the settlement the newcomer has to guess where
  to tap. (3) The Keeper's bubble sat on top of open sheets, overlapping the tablet. (4) "Read it aloud" could be pressed with
  marks still blank. (5) A real trap: taking the last villager off a crew deleted the crew, so putting someone back cost a move.
  A newcomer fiddling with − and + burned all three moves of day one this way.
- Changed: the Keeper rings the button she means (Settlement, Recruit, Gather). During the build step the open ground squares
  glow and the hint says to tap one. Only squares you can build on are lit at all. The Keeper steps back while a sheet is open.
  Read-aloud waits for every mark. An emptied crew keeps its site, so refilling it is free. The Gather sheet has a one-tap
  "Put N idle villagers on stone (free)" button, picking the resource you need most (stone if walls are short).
- Result: the newcomer run now finishes the tutorial and gets everyone working without wasting a move.

## Cycle 3 (Dec 11): settlements you can see
- Found: on the island every player looked the same, one hut, whether they had built nothing or a walled town.
- Changed: the island map now sketches each settlement from what is built there: extra roofs for homes, granaries and
  workshops, a low wall along the front once 3 walls are up, a grey tower, a white temple, rubble for ruins.
- Result: a glance at the map shows who is building. Balance unchanged (bot: 1280 / 717 / 241).
