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

## Cycle 4 (Dec 11): storming the Priesthood
- Bot: `node --no-warnings test/raid-bot.mjs` storms each stronghold layout 20 times as a careless player (random aim), a fair
  one (best of 4 tries a shot) and a sharp one (best of 40). Measures how often the banner falls.
- Found: the difficulty ran backwards. The month-3 stronghold was easier than month 2 (fair player 83% vs 57%), because a
  tall tower stack right beside the banner toppled onto it. Also: when a raider toppled a player's banner, that player's crews
  were deleted, so restarting each cost a move.
- Changed: moved the stack away from the banner in the month-3 layout. A toppled banner now sends villagers home but the
  work sites stay, so refilling them is free.
- Result (careless / fair): month 1 23% / 80%, month 2 17% / 57%, month 3 10% / 45%. Harder each month, as intended.

## Cycle 5 (Dec 11): day and night
- Found: the island looked the same at 7 AM and midnight, though the game runs on a daily clock.
- Changed: the light follows Mountain time, the game's clock. Warm orange at sunrise and sunset, blue night from about
  9:30 PM to 5:30 AM with stars in the sky, lit windows in every hut, red-lit Priesthood towers, and the megaliths' sky stones
  glowing brighter the higher they're built. On a local test server `?hour=23` previews any hour.

## Cycle 6 (Dec 11): disasters leave marks
- Found: a weekly disaster was only a line of text. Nothing on the island showed which Houses it hit.
- Changed: for the day it strikes (and faintly the day after) the map shows its marks around every settlement of the two
  Houses it hit: scorch marks and rising embers after fire rain, cracks and rubble after an earthquake, shimmering puddles
  after a storm surge. The server sends `aftermath` with the world.

## Cycle 7 (Dec 11): speed on cheap phones
- Found: drawing the map itself is quick (3 ms even with the CPU slowed 4x), but on 3x-density phone screens the canvas
  was 1170 × 2532 pixels, and filling that every frame was the cost: about 140 ms a frame in a slowed, software-drawn test.
- Changed: the map and raid canvases draw at most 2 pixels per screen point. Pixel art looks the same.
- Result: the same test dropped to 60 ms (day) and 70 ms (night), more than twice as fast. Real phones draw with the GPU and
  will be far quicker than this test; the gain carries over.

## Cycle 8 (Dec 11): the race of the Houses
- Found: the four Houses race to raise their megaliths, but nowhere showed who was ahead. Once the starter goals were
  claimed, the Goals sheet was empty.
- Changed: the Goals sheet opens with "The race of the Houses": the four Houses ranked by great stones hauled, each with a
  bar in its colour, its current stage and how many keepers it has. Your House is highlighted.

## Cycle 9 (Dec 11): the sea creeps in
- Found: the Flood arrived with no warning on the map; only the red bar counted down.
- Changed: in the last two weeks before the Flood the sea creeps onto the beaches, lapping with white foam. In the final
  days it spreads onto the low fields beside them. The island visibly shrinks toward the Flood.

## Cycle 10 (Dec 11): coming back, and losing signal
- Found: a phone left on the game overnight kept showing yesterday: no fresh moves until the once-a-minute refresh, and no
  overnight report. With no signal, a button press just said "Something went wrong."
- Changed: when the game comes back into view after 20 seconds or more away, it catches up at once (moves, map, the
  overnight report or Flood screen) and says when dawn brought fresh moves. Losing the connection shows a clear banner,
  "No connection. Your island is safe…", which clears as soon as a request gets through.

## Cycle 11 (Dec 11): fingers
- Found (375 × 667 phone audit): the HUD icons were 38 px, the Next bar and Go 32 px, crew links 32 px, Claim and Today's
  Go buttons 30 px, the reminder checkbox 20 px. All under the ~40 px a thumb needs. On that phone only 107 px of island
  showed between the top bar and the panel.
- Changed: every tappable thing is now at least about 40 px each way (the checkbox sits in a large tappable label).
  Short screens (under 720 px) start with the panel folded, until you tap a square or unfold it; a saved choice wins.
- Result: no undersized targets left in the main view or the sheets, and 286 px of island showing on the small phone.

## Cycle 12 (Dec 11): a reason to come back tomorrow
- Found: nothing rewarded showing up on consecutive days, though the whole game is built on a daily rhythm.
- Changed: a streak. Each new game day you open the game extends it; miss a day and it starts again. Gifts arrive at 3 days
  (20 food, 10 timber), 7 (40 stone, 20 timber, 2 orichalcum), 14 and 28. The Today sheet shows the streak and when the
  next gift comes. Gifts can go above the store limit, like loot.

## Cycle 13 (Dec 11): stuck in an expedition
- Found: the three expeditions are point-and-click puzzles (King's Quest style) with no way to get unstuck short of trying
  everything on everything.
- Changed: "Ask Ena" in the expedition header. She looks at how far you've got and gives a nudge for the next step only
  (e.g. "A torch with no flame gives no light. Something in this room is still warm."), never the whole solution. Hints for
  every step of all three expeditions, plus a test.

## Cycle 14 (Dec 11): can every expedition actually be finished?
- Bot: `test/expedition-solver.mjs` searches every room's actions (tap, use an item on a thing, combine two items) for the
  shortest run that moves Ena's hint forward, step by step, until the expedition is done. It now runs with `npm test`.
- Found: all three expeditions can be finished, and every hint leads forward. Shortest solves: Drowned Temple 14 actions,
  Scribe's Cave 16, Watchers' Hill 14. The hardest single step is the water puzzle (7 actions to measure exactly 4).
- Changed: hints now report their step number, so the solver (and anything later) can tell progress from going in circles.

## Cycle 15 (Dec 11): fresh myths for the whole season
- Found: 34 daily myths for an 84-day season, so a daily player saw the first one again on day 35, and everything twice
  or more by the Flood.
- Changed: 22 more, written fresh (56 in all): 9 riddles from flood and catastrophe stories not yet used (the Greek couple who
  threw stones that became people, the son who dug channels instead of walls, the giant who floated in a mill-box, the lost
  land of the first poets, the king's enclosure against the great winter, the Baltic nutshell boat, the Welsh lake monster,
  the man on the floating skin) and 13 new glyph tablets using the same 15 marks. Indigenous North American and Australian
  stories are left out on purpose. Checked: no duplicate ids, every answer valid.
- Result: no repeat until day 57.

## Cycle 16 (Dec 11): surf
- Changed: white surf breaks along every edge where water meets land, a few pixels at a time, each stretch on its own beat.
  Worked out once when the island loads; each frame only draws the pixels that are showing.

## Cycle 17 (Dec 11): the morning after the Flood
- Played the morning after the Great Flood in the browser: the Flood screen, the score breakdown, the House table and
  "Begin season 2" all work, and the island underneath shows the ruins.
- Found: when the Flood shrank a player's crews, any crew left with nobody was deleted, so starting season 2 cost a move
  per resource just to get back to work, the same trap as cycle 2.
- Changed: emptied sites survive the Flood. With the Gather sheet's one-tap button, getting everyone back to work in
  season 2 is free.

## Cycle 18 (Dec 11): two seasons back to back
- Bot: `SEASONS=2 node --no-warnings test/season-bot.mjs` now plays through the Flood into season 2 and reports every Flood.
  The bot also plays the Flood's own day now, so the numbers are slightly higher than in cycle 0.
- Found: season 2 works as designed. Walls reset to 0, the megalith starts again, stores keep their tier's share, buildings
  stand (an unbroken settlement keeps them all), and the daily player scores the same again (1368 then 1386, both Unbroken).
- Current results, season 1: daily 1368 Unbroken, every other day 761 Survived, weekly 225 Scattered.

## Cycle 19 (Dec 11): the Codex catches up
- Found: the Codex (the ? button) had two "Great Flood" pages, and the second was out of date and contradicted the first: it
  said everything is swept away and mentioned carving messages, which the game doesn't have. Nothing mentioned work
  parties, the House race, streaks, Ask Ena or day and night.
- Changed: removed the stale page. New "Every day" page: what a five-minute day looks like, the streak and its gifts, the
  Mountain-time clock and the creeping sea. Megaliths now explains the work party and the House race; Expeditions points to
  Ask Ena.

## Cycle 20 (Dec 11): full regression
- Ran every browser walkthrough against fresh data: the newcomer from sign-up through the tutorial and day one, the work
  party, 120 taps on map squares, an expedition with Ask Ena, the Goals and House race, losing and regaining signal, and the
  small-phone layout. No script errors anywhere; 44 automated tests pass; the server log is clean.
- Taps: 111 of 120 landed on the square drawn under the finger. The other 9 were on spots covered by the panel, a hut,
  or a taller square in front, where the picker correctly chose what is drawn on top.

## Where things stand, and ideas for next time
- Balance (one season): daily 1368 Unbroken, every other day 761 Survived, weekly 225 Scattered.
- Strongholds get harder each month: a fair shot topples the banner 80% / 57% / 45% of the time.
- Next ideas: more expeditions (each is about 15 actions; players will finish all three in a week or two); a House goal
  each week that everyone in the House works on together; sound effects for the night.

# Round 2: getting ready for Darren's first real play

## Cycle 21 (Dec 11): monkey test
- Bot: 900 random taps across four accounts (buttons, map squares, settlement squares, every sheet). No script errors, no
  server errors, every screen could be closed.
- Found: the game let you try things it then refused: building on a square with nothing under it (most common), putting a
  shelter or vault off the ground, recruiting with no room, taking a villager off a crew that had none.
- Changed: the settlement answers impossible builds on the spot (and flashes the squares you can use), says exactly what
  you're short of before asking the server, the Recruit button reads "build a home first" when there's no room, and − is
  disabled at zero.

## Cycle 22 (Dec 11): you can see what happened
- Found: actions changed numbers silently. After fortifying, the only sign was a line of text in the panel.
- Changed: every change to the top bar floats up from the number it changed (+1 wall, −3 stone, +2 food as crews bring
  it in). Words also rise from the island where it happened: "+1 wall" over your hut, "+1 great stone" over your megalith,
  "+1 villager", "3 at work" over a new crew.

## Cycle 23 (Dec 11): raids on a phone held upright
- Played a raid in the browser on an upright phone. Found: to fit the catapult and the stronghold across a narrow screen,
  everything was tiny. The stronghold was a thin strip, and you could barely see what each shot did. Nothing showed
  where your last shot went, so correcting your aim was guesswork.
- Changed: the camera now leans in on the stronghold as a shot passes halfway (2.1× on an upright phone, 1.45× sideways),
  holds on the wreckage, then eases back out before the towers answer. While aiming you see power and angle (e.g.
  "78% · 41°"), your last throw's path stays faintly on screen, and a line shows how this aim differs from the last
  ("last: +6% · −3°").

## Cycle 24 (Dec 11): every expedition room, looked at
- Screenshotted all nine rooms. Found: every indoor room was the same flat grey wall; the cave looked like masonry; long
  room names ("The star chamber") pushed the Ask Ena and Leave links onto three lines.
- Changed: temple and hill rooms get courses of dressed stone (staggered blocks, shade variation, cracks), damp green stains
  in the drowned temple, a shadowed ceiling and flagstone floor. The Scribe's Cave is rough living rock with fissures.
  The header keeps its links on one line.

## Cycle 25 (Dec 11): the settlement as a place
- Found: the settlement builder was a grid of dark boxes; every empty square looked the same.
- Changed: it's now a little evening scene: red sky with the Dragon glowing, dark hills, grass and earth along the bottom.
  Empty squares you can't build on vanish; the ones you can build on are softly outlined; buildings cast a small shadow.

## Cycle 26 (Dec 11): the daily myth's moment
- Played today's myth wrong, then right. Found: after a wrong answer nothing showed which one you'd tried; after the right
  one, the answer wasn't marked; the fragment just appeared.
- Changed: wrong answers are struck through in red and can't be picked again, and the card gives a small shake; the right
  answer turns green with a tick; the fragment glows in. Glyph tablets keep their existing flow.

## Cycle 27 (Dec 11): moments
- Found: finishing a megalith stage, the biggest shared moment for a House, passed with a log line. Completing a starter
  goal gave no sign until you opened Goals.
- Changed: a banner drops in at the top with a chime (if sound is on): "Your House finished the foundation of its megalith!
  Gathering +5% for everyone in the House." The same for each goal as it's completed ("Claim your reward in Goals").
  Tap to dismiss; it fades after four seconds.

## Cycle 28 (Dec 11): megaliths worth raising
- Found: a finished megalith was a flat slab with four posts and two pillars, small next to a hut. Not much to show
  for 80 great stones.
- Changed: each House's megalith is now a stone circle that grows stage by stage: a roped-out site with waiting stones,
  a two-step platform banded in the House colour, a ring of ten standing stones drawn in the round (back half behind the
  centre, front half in front), a great trilithon in the middle, lintels across the ring and the trilithon, and at the end
  a glowing sky stone with a faint beam to the sky. The House pennant flies beside it at every stage.

## Cycle 29 (Dec 11): the first second
- Found: opening the game showed a blank dark screen while the art and the island loaded, longest on a slow phone.
- Changed: a loading screen in the game's colours ("MEGALITH · Raising the island…") with a moving bar, which fades away
  when the island is ready. If the server can't be reached it says so instead of hanging.

## Cycle 30 (Dec 11): the desktop, and honest omens
- Checked the game on a 1440 × 900 desktop: the island fills the screen, the panel sits at the side, everything fits.
- Found: with an observatory (or a House megalith at the pillars stage) you can see which two Houses the next disaster
  will hit, yet the red bar and the Next bar still nagged you to fortify when your own House wasn't one of them.
- Changed: when the omens say a disaster falls elsewhere, the bar says "the omens say your House is spared" (on small
  phones "not on you ✓") and the Today list marks it as done, noting that walls still count at the Flood.

## Cycle 31 (Dec 11): less pixel hunting
- Found: in the expedition rooms nothing told you which of the little pixel things could be touched, and a tap gave no
  sign of what it hit until the text changed.
- Changed: every few seconds a small star of light glints on one of the things you can touch (never the backdrop), and
  whatever you tap gets a quick gold outline.

## Cycle 32 (Dec 11): who lives where
- Changed: zoom in close and each settlement shows its owner's name underneath (yours in gold, other players in cream,
  Priesthood strongholds in red by their short name, e.g. "Sealed Gate"). Zoomed out, the names hide so the island stays clean.

## Cycle 33 (Dec 11): monkey test, round two
- Ran the monkey test again on all the new screens (banners, myth marks, expedition glints, the settlement scene): no
  script errors, no server errors.
- Found two more things the game let you try and then refused: a second temple (or observatory, shelter, vault), and
  clearing a building with something on top of it.
- Changed: both are answered on the spot. In the building palette, anything at its limit says "built 1 of 1", and
  anything you can't afford yet is dimmed.

## Cycle 34 (Dec 11): a raid, start to finish
- Played a whole raid. Found: on an upright phone the top 60% of the screen was empty sky and the stronghold sat in a
  thin strip near the middle; aiming at a particular tower was guesswork. When the towers wrecked the catapult, the
  summary said "2 shots left".
- Changed: the empty sky now holds a framed close-up of the stronghold, live, so you can see each tower, wall and the
  banner while you aim. The ground sits lower to make room. The summary now says "Your catapult was wrecked by their
  towers" or "All shots fired".

## Cycle 35 (Dec 11): a raid worth a move
- Found: knocking down 3 buildings in a stronghold paid 6 stone, 6 timber and 2 food, less than an hour of one crew,
  for a whole move. Worse, every stronghold's stores were shared: the first raider of the day emptied part of them, and
  everyone after got less.
- Changed: Priesthood stores are richer (week 1: 170 stone, 135 timber, 110 food, 7 orichalcum, rising each week), and
  every raider loots from the full stores; only real players lose what is taken from them. Three buildings down now pays
  roughly 20 stone, 16 timber and 13 food; toppling the banner as well pays several times that, plus a Priesthood secret.

## Cycle 36 (Dec 11): a real bug in "While you were away"
- Found by raiding a test player while they were away, then opening their game: the server marked the visit as seen
  *before* it gathered the report, so "While you were away" only ever showed what happened during that very page load
  (a disaster catching up). Raids on you, Keeper gifts and anything else from your time away never showed, and neither
  did the raid replay button.
- Fixed: the report now covers everything since you last looked. It also opens with what your crews brought in meanwhile
  ("You were away 10 hours. Your crews brought in about +22 stone, +11 food."), warns if stores filled up, and colours
  each line: red edge for raids on you, orange for disaster losses, green for gifts, walls that held and things found.

## Cycle 37 (Dec 11): a test that would have caught it
- Added `test/http.test.js`: starts the real server on a spare port with its own database, puts a raid in a player's log
  from two hours ago, and checks over HTTP that "While you were away" shows it, reports the hours away, and doesn't show
  it a second time. Runs with `npm test` (45 tests now).

## Cycle 38 (Dec 11): life over the island
- Changed: small flocks of birds cross the island in loose V shapes by day, wings flapping; at night they become bats,
  flitting. Three flocks on slow, staggered loops, so the sky is never busy.

## Cycle 39 (Dec 11): full regression, and one raid wrinkle
- Ran everything again on fresh data: 45 automated tests, the newcomer from sign-up through day one, work party, 120 map
  taps (111 right; the rest covered by panel, hut or a taller square in front), Ask Ena, the House race, losing and
  regaining signal, the small phone, today's myth wrong then right, a raid, and 150 more monkey taps. No script errors,
  no server errors.
- Found: in a raid, dragging to aim while the last shot was still landing (or the towers were answering) was silently
  ignored, so a quick player lost their throw without knowing why.
- Changed: it now says "Reloading… wait for the dust to settle", then "Loaded. Drag back and let go to fire."

## Cycle 40 (Dec 11): ship it
- Pushed everything and checked the live server picked it up. I deliberately did not open the game in Darren's own
  browser, so his first look shows his real "While you were away" report.
- Where things stand: 45 automated tests; bots for a whole season, the strongholds, the expeditions, newcomers and
  random tapping, all clean. Balance (one season): daily player Unbroken, every other day Survived, weekly Scattered.

## Practice raids for testing (Dec 11)
- Admins (ADMIN_EMAILS) can storm Priesthood strongholds as often as they like, without spending moves. The button says
  "practice: free and unlimited for admins"; the Next bar and Today list always offer a storm. Loot and secrets still
  count, so this is for testing only. Raids on real players are unchanged.

## Darren's first raids (Dec 11)
- Asked for: defenders that fight back; arrows (up/down) instead of drag-and-release; only the angle shown, not the flight
  path (too easy).
- Changed:
  - Aiming is now ▲▼ for the angle (5–85°) and − + for power (10–100%), held down to keep turning, then a big Fire button.
    On a keyboard: ↑↓ angle, ←→ power, Space or Enter fires. Your setting stays between shots, so you adjust from the last one.
  - No flight path and no ghost of the last throw: just an arrow from the catapult showing angle (and power by its length),
    and a small cross where your last stone landed.
  - The defenders fight back after every shot: arrows from each standing tower (1 damage each), and their war engine lobs
    a stone at your catapult while their banner stands. You see it fly; it hits about 40% of the time for 3 damage, less as
    the settlement falls. Topple the banner and the engine falls silent. Your catapult has 12 health (was 10).
  - Messages say what happened: "Their war engine hit your catapult! Arrows from 2 towers too. −5".

## Better scenes (Dec 11, Darren's request)
- Raid screen: a deep dusk sky with stars; the Dragon with a long tail of sparks and faint red beams through the haze;
  clouds drifting, lit orange from below; three ranges of hills fading into the distance, pines along the ridges and a
  ruined tower on the far one; shadows under the settlement and the catapult; buildings outlined and lit from the right;
  braziers flickering on every standing tower; flames that lick upward on burning buildings; boulders with light and shade,
  fire pots trailing flame, glowing bolts; a soft vignette. The scene keeps moving between shots (about 20 frames a second).
- Expedition rooms: lights breathe and flicker; dust drifts through the air indoors (pollen outdoors); water drips in the
  drowned temple; a soft vignette. The Watchers' Hill got drifting clouds, distant ridges, a sunlit crown, swaying grass
  and wildflowers.

# Round 3: fifty more (Dec 11)

## Cycles 41–45
- 41. Words that meant two things: the top bar's "Walls" and the Fortify button are now **Sea wall** (against the
  disasters and the Flood), and the Settlement screen is **Settlement & defences**, with a line saying that's what
  raiders fire at. The Today list, the red bar and the Codex use the same words.
- 42. Map buttons on the left edge: zoom in, zoom out, and ⌂ to jump back to your hut. For mice, and anyone who
  doesn't pinch.
- 43. A Codex page, "The land", with a colour swatch and one line for every kind of square, and what the towers,
  stone circles and huts on the map are.
- 44. Raids: the five shots shown as icons (spent ones faded, the loaded one lit, with what it's good for), and a wind
  pennant by the catapult that streams with the wind, longer when it's stronger.
- 45. Raids end on a result card: "Banner toppled!" / "A heavy blow" / "Some damage" / "They held", buildings down, the
  loot as chips, any Priesthood secret found. Retreating early now says so instead of "All shots fired".

## Cycles 46–50
- 46. Keyboard at a computer: G gather, S settlement, W sea wall, M myth, R storm a stronghold, T today's list, H home,
  ? Codex, + − zoom, and Esc closes whatever sheet is open (or leaves an expedition). Listed in the Codex.
- 47. The settlement shows how a raider would find it: "Well defended · 2 towers shoot back · 3 stone walls · 8 timber",
  from "Open to raiders" up to "A fortress", with a tip to build a tower if you have none.
- 48. Expeditions: something new in your bag pops in with a gold glow, so you notice what you just picked up.
- 49. The map's sea has a faint swell rolling across it.
- 50. Monkey test again (300 taps): clean, except Send in House chat could be pressed with nothing typed. It's now dimmed
  until you write something.

## Round 4: Cycles 51–55
- 51. Tap anything in the top bar (Food, Stone, Timber, Orichalcum, Villagers, Sea wall) for a little card: what it's for,
  where it comes from on the map, how much is coming in, a warning if the store is full, and a button to go get more.
  (The top bar ignored taps before, so the map underneath got them.)
- 52. Undo for buildings. Put something in the wrong place? "↶ Undo that tower (everything back)" shows under the
  settlement for a few minutes. On the server, anything cleared within 5 minutes of being built is refunded in full;
  after that, clearing still gives nothing back (ruins still give 3 stone). New test covers both.
- 53. The raid happens under the island's sky: blue day with pale hills, red dusk, and a dark blue night with brighter
  stars and the whole field dimmed. Follows the same Mountain-time clock as the map.
- 54. The catapult kicks: the arm whips over on release, the frame rocks back and settles, dust puffs from the wheels,
  and the view jolts a little.
- 55. QA: phone and desktop raids at 1 pm, 7 pm and 11 pm, top-bar card, build-then-undo. Found and fixed: status messages
  everywhere broke words in half at the end of a line ("fo / r a bigger view"); they now wrap between words.

## Cycles 56–60
- 56. Newcomer walkthrough found the tutorial stalls at "Press Settlement" and "Press Recruit": the Keeper only described the
  button. Her bubble now has its own "Open my settlement →" / "Recruit a villager →" / "Open Gather supplies →" button.
- 57. The settlement opened with its building ground below the fold on a phone, so Ena's "tap a glowing square" pointed
  at something you couldn't see. The picture of your settlement is now at the top, with the tools under it.
- 58. The three dots by the icons (moves) can be tapped: how many are left, what costs a move and what's free, when they
  come back, and a "What's worth a move today?" button.
- 59. Orichalcum seams twinkle gold now and then, so the rare metal reads as rare metal from across the map.
- 60. QA: walkthrough again (gets through build and recruit on the Keeper's buttons alone), monkey test 150 × 2: no page
  errors, no server errors. 47 tests pass.

## Cycles 61–64
- 61. Goals shows a number when rewards are waiting to be claimed (they were easy to miss).
- 62. Every item on Today's list is tagged "free" or "1 move", so a day's three moves can be planned at a glance.
- 63. Your own workers on the map wear your House's colour, and chips fly as their tools come down.
- 64. Faint dashed borders between the four Houses' lands (brighter around yours), since you can only gather in your own.

## Round 5: ideas from open-source games (see CREDITS.md)
- **Sound (ZzFX, MIT):** effects are now synthesized by ZzFX, built once and cached: stone thunks, crumbling buildings,
  arrows, fire catching, the war engine's throw, a splash for the sea wall, a groan for hauled stones, a door for
  expedition rooms, loot coins, and a Dragon rumble when the report shows a disaster. Still off until you turn it on.
- **Rivers (mapgen4's idea):** rivers rise in the hills and run downhill to the sea, the same three in every House's
  land. They don't change the ground; fields beside a river give half as much food again (shown on the square,
  in Gather supplies and the Codex; tested). The sea now gets darker away from the shore, bright in the shallows.
  The coastline itself is unchanged, because reshaping it would move homes and crews already on the island.
- **Particles (LittleJS-style emitters, public/particles.js):** dust when you build or put a crew to work, a splash for
  the sea wall, gold for recruits and hauled stones, hearth smoke drifting from settlements; in raids, burning
  buildings throw embers and smoke, falling buildings raise dust, and a toppled banner bursts into sparks.
- **Live presence (BrowserQuest's idea):** everyone on the island at the same time sees the others as little cloaked
  figures in their House colours, gliding to whatever square they're looking at, with names when zoomed in.
  "● 3 here" by the move dots shows who's on; tap it for names. When someone raises a wall, hauls a stone or sets a
  crew to work, everyone sees it happen on the map ("Bo raised a sea wall"). Nothing about this is saved.
- **Expedition rooms (JSGAM / classic point-and-click):** an explorer walks to whatever you tap (or to an empty spot
  on the floor), carries the torch so the light moves with them, walks behind things nearer the viewer, and wades in
  the drowned temple. At a computer, the pointer names what it's over: "Look at the plinth", "Use the torch on the brazier".
- Fixed while testing: the expedition room had shrunk to a fraction of its width after the label was added.
- Waiting on network access: Kenney's CC0 art (kenney.nl, opengameart.org) and 0 A.D.'s CC BY-SA sounds
  (gitea.wildfiregames.com) can't be fetched from the build workspace yet.

## Round 5, part 2: Kenney art and 0 A.D. audio
- **Kenney (CC0):** Priesthood strongholds are now proper castles on the map. The island has several kinds of tree,
  boulder and ore pile mixed together instead of one of each, with bushes and the odd log on the meadows. A settlement
  with a granary gets a windmill with turning sails; one with a workshop, a market stall.
- **0 A.D. (CC BY-SA 3.0, credited in the Codex, CREDITS.md and assets/AUDIO-LICENSE.txt):** with sound on, "Peaks of
  Atlas" plays quietly over the island and "Calm Before the Storm" in raids. Recorded sounds for the catapult's
  throw, stones being laid, waves for the sea wall and now and then on the shore, and thunder with disasters and the Flood.
  The synthesized drone is quieter now so it sits under the music.
- The server now sends audio as audio/mpeg and answers byte-range requests, which Safari needs before it will play
  music (tested).

## Cycles 65–69
- 65. Minimap: the whole island in a corner, each House's lands tinted, rivers, every settlement a dot (yours white,
  strongholds red, other players online in their colours) and a box for what you're looking at. Tap it to go there.
  The ◈ button (or N) shows and hides it; on by default on big screens, remembered. Map buttons sit higher on phones
  so the tile panel no longer covers them.
- 66. Life on the island: fish leap from the sea now and then with a splash, and fireflies blink over the forests at night.
- 67. The day before a disaster, if your sea wall is short, the red bar pulses and says "tap to raise it" (or "gather
  stone" if you can't afford it); tapping does it.
- 68. Tapping a quarry, forest or field in another House's land used to show nothing to do. It now says whose land it
  is, that crews only work your own House's lands, and offers the nearest square of the same kind in yours.
- 69. Today's list puts what's left first and sinks what's done to the bottom, with "3 of 9 done".

## Cycles 70–74
- 70. The first time you storm anything, a short card explains aiming, the shot types, five shots and the towers
  shooting back, and toppling the banner. Shown once.
- 71. (Checked chat: it already shows times and lets you hide people; nothing to change.)
- 72. Greyed-out Haul and Work party buttons now say what's missing ("Needs 8 more stone", "No moves left today").
- 73. A thin line along the bottom of the red countdown bar shows how far into the season you are.
- 74. The settlement's sky follows the island clock: blue by day, red at dusk, starry at night.

## Cycles 75–83
- 75. Double-tap the map to zoom in there (double-tap when fully in to zoom back out); the mouse wheel now zooms
  toward the pointer instead of the middle of the screen.
- 76. New food crews (Gather supplies → Start, and the starting crew) go to riverside fields when there's one within
  reach, since they give half as much again. Tests updated; the Keeper's first lines say so.
- 77. Raids: under the angle and power, what you threw last time ("last 41°"), and after each shot where it came
  down: "Short by about 3 m", "Over by about 5 m" or "Right among their buildings". Still no flight path.
- 78. Archers stand on the stronghold's towers beside the braziers and raise their bows when the towers shoot.
- 79. Text size in the Codex (first page): A− / A+ from 90% to 130%, for the panels and sheets; remembered.
- 80. Footsteps (quiet) as the explorer walks in expeditions.
- 81. After a minute with no touch the island animates at half the frame rate, to spare phone batteries.
- 82–83. QA: walkthrough, phone raid, monkey test 80 × 2 (clean). Found while testing: at 130% text the top bar ran off a
  phone screen, so the top bar keeps its own size.

## Cycles 84–90 (the first 50 done)
- 84. Expeditions say which room you're in: "The flooded hall (room 2 of 3)".
- 85. The raid result card ends with a tip when the banner still stands (aim higher to drop stones behind the walls,
  or use the landing notes to adjust), and a "Find another stronghold" button that takes you to the nearest one you
  haven't stormed today.
- 86. Zoomed out, each House's name lies faintly across its lands (yours in gold), so the four quarters read at a glance.
- 87. Recruit with every home full now opens your settlement with Home picked and says why; with too little food it
  says how much more you need instead of a bare error.
- 88–90. QA: tests (49), phone raid, map, monkey test (clean).

## The next 50 — cycles 91–95
- 91. Invite links: Goals → "Share an invite link" (the phone's share sheet, or copied). The link opens the game with
  your House highlighted for your friend ("Ilun invited you"), remembered through the sign-in email.
- 92. House roster in Goals: everyone in your House, stones hauled, roughly when they were last here ("today",
  "this week"; never exact times), and a green dot for who's on now. Tested.
- 93. Errors in players' browsers are sent to the server log (five per page at most, twenty per address an hour, just
  the message and where), so problems on real phones show up in the droplet's logs.
- 94. Players whose phones ask for less motion get no screen shake in raids, a third of the particles, and no pulsing.
- 95. QA: 50 tests pass, monkey test clean.

## Cycles 96–100
- 96. At a computer, a small label follows the pointer over the map: what the square is, what it gives (with "+50%"
  by a river), and whose land it is ("(yours)").
- 97. The arrow keys move around the island.
- 98. Rain sweeps across the island the day before a storm surge and on the day it strikes (not for reduced motion).
- 99. Daily database backups: a clean copy a minute after the server starts and once a day after that, in a backups/
  folder beside the database; the last seven are kept. Tested (the copies open as real databases).
- 100. QA: 51 tests pass, monkey test clean.

## Cycles 101–110
- 101. Goals show progress ("3 of 5" with a bar). Once the first week's goals are all claimed, a second set appears
  under "Preparing for the Flood": 10 people, a sea wall of 6, a shelter, a seed vault, 5 great stones hauled,
  5 fragments, a Priesthood secret, 15 buildings, each with a bigger reward. Tested.
- 102. Now and then one of your crews sends up what it brings in ("+1.5 food/hr"), its exact share with bonuses.
- 103. (Checked: the Dragon in the island's sky already grows brighter and its tail longer as the season runs out.)
- 104. The ♪ button now has three states in turn: music and effects, effects only (marked "fx"), off. Remembered.
- 105. A tip on the loading screen while the island rises.
- 106. The Next bar has a ↻ to wave a suggestion away and see the next one (until you reload).
- 107–110. QA: 52 tests, monkey test clean.

## Cycles 111–120
- 111. One-tap phrases in House chat ("Wall up: the storm is coming!", "Haul with me today?", …): tap to fill, then Send.
- 112. A Priesthood stronghold you stormed today shows a flag at half-mast and smoke rising until it's rebuilt at dawn.
- 113. When the day's last move is spent: "A full day's work", a reminder that crews work overnight, building is still
  free, and moves come back at 6 AM.
- 114. The Codex has a search box: type a word ("walls", "river", "raid") to see every page that mentions it, with a
  line of context; tap one to open it.
- 115. Drag sideways across the settlement to build a row of walls (or clear several) in one go; up and down still
  scroll the sheet on a phone.
- 116. Esc now closes a sheet even while you're typing in it (chat, Codex search).
- 117–120. QA: drag-built 4 walls in one stroke; tests and monkey test clean.

## Cycles 121–125
- 121. Goals shows "If the Flood came today": your score by the same reckoning as the real Flood, the tier it would
  give, how many points to the next tier, what's counting, and what each thing is worth. Tested.
- 122. Every response carries basic hardening headers (no type sniffing, no framing by other sites, same-origin referrers).
- 123. Your House's unexplored expedition sites sparkle on the map until you've explored them.
- 124. Each House's megalith site has a ring on the ground that fills toward its next stage.
- 125. QA: 53 tests, monkey test clean.

## Cycles 126–130
- 126. Performance: zoomed out on a phone, the island took about 11 ms a frame to draw; the thousands of tiny water,
  surf and river glints are now drawn only when in view and in one batch per shade. About 1.5 ms now (7× faster),
  same picture; better battery and smoother panning.
- 127. Zoomed far out on high-density screens the island is drawn from a half-size copy (a quarter of the pixels).
- 128. "New on the island": once per update, players who were here before get a short card of what changed
  (after the overnight report is closed). Brand-new players don't see it.
- 129–130. QA: tests, raid, monkey test clean.

## Cycles 131–140 (the second 50 done)
- 131. Tapping a meadow, beach or high ground says what it's for ("meadows are where homes stand") and where crews
  can work, instead of a bare "Nothing to gather".
- 132. The settlement's build line gives each building's strength in a raid ("Strength 60", "burns"; shelters and
  vaults "can't be damaged").
- 133. The overnight report has an icon on each line: ⚔ raids, ☄ disasters, ✦ gifts and finds, ◆ great stones.
- 134. Raids: a heap of rubble stays where each building came down.
- 135. Expeditions: the explorer holds out whatever you picked from the bag, glinting, until you use it.
- 136. Toasts are announced to screen readers.
- 137–140. QA: 53 tests, phone raid, expedition walk, newcomer walkthrough, monkey test 80 × 2, all clean.

## Phase 1 of the build brief: disasters strike the real settlement (Dec 11)
- The physics shared by raids and disasters moved to server/physics.js. Raids give exactly the same results as before
  (18 of 18 test raids identical, frames included), so old replays still play the same.
- server/strike.js: three disasters run in the same physics against a player's own buildings, seeded so replays
  and rehearsals repeat exactly.
  - Storm surge (and the Great Flood): a wave from the sea side. Water is walked in column by column: a stack as tall
    as the water stops it, a lower one only takes some force off. Still water presses on the sea face; the leading
    edge slams; wood floats; submerged wood rots. A sea wall as tall as the wave holds up to 3; 4 and up need it
    2 thick; the Flood (6) needs about 3 thick, or the megalith's ring to lower it.
  - Earthquake: the ground shakes. A 5-high stack fell in 20 of 25 runs at strength 0.14; a 3x2 block in 0 of 30.
  - Fire rain: burning stones fall; wood they land on catches, and fire spreads to touching wood (35% a tick).
    Over 30 runs, open wooden buildings were lost 52-90% of the time, stone-roofed ones 3-27%. Stone never burns.
  - Damage counts only real knocks (from closing speed), so walls holding the water aren't worn away by it.
  - A building that moves 0.7 m or tips 0.5 rad has fallen. The banner always stays.
  - Runs: about 15-60 ms an event; the tests hold each under 100 ms.
- Disasters grow through the season: waves 1,1,2,2,2,3,3,3,4,4,4 blocks; quakes 0.07 to 0.27; fire 4 to 14 stones.
  The Flood is a wave of 6. The megalith's stone ring now lowers every wave on the House's lands by 1.
- What falls is gone, plus up to 30% of one store (food by how much of the plot flooded; stone or timber by the
  share of buildings lost), never below the starting stores.
- The sea wall: a new building (4 stone, strength 80, heavy). The Sea wall button places it on the sea edge, up to
  the next wave's height, then a second column for waves of 4+. Free of moves. Old counted walls became blocks
  (16 fit; the rest came back as 3 stone each).
- Test my defences: a free rehearsal of the next disaster (or the Flood) against the settlement as it stands,
  shown in the raid viewer; same seed as the real one, so what you see is what will happen if nothing changes.
- Replays: every strike is kept (new strikes table) and the report has Watch what happened.
- Saved moves (Darren's call): unused moves carry over, up to 6.
- Raid balance with sea walls: a typical player settlement fell to careless aim 42-50% and fair aim 100% with or
  without a sea wall; Priesthood strongholds unchanged.
- Season bot (interim, before the economy work): fire rain took 13 wooden buildings from a bot that builds in a
  timber cluster; a great quake toppled its 8-high wall. The Flood (5 after the ring) left everything standing.
- Tests: 61 pass, plus 5 new physics tests. Monkey test, phone raid and walkthrough clean.

## Boards: games that players join and play out (Dec 11)
Darren's call: instead of one never-ending island, people join a game and play it to the Flood.
- server/boards.js: a board is the same island and rules with up to 8 players (2 per House), its own Priesthood,
  its own calendar and its own clock. Live boards: a day every 75 seconds, 28 days, a disaster every 4th dawn, then
  the Great Flood (about 35 minutes). Slow boards: the same, a day per real day. The island everyone already shares
  carries on as before for the players on it.
- The clock is a time-warp: a board's time runs at 86400/day_secs times real time from its start, so every rule
  (moves at dawn, crews by the hour, myths, raids once a day) works unchanged on a board.
- season.js now makes calendars (season length, disaster spacing, seed). A short season climbs the same ladder of
  disaster strengths in fewer steps; each board's seed gives it its own run of disasters and its own daily myths.
- Lobby: quick play (joins the fullest open game of that kind with room in your House, or starts one), open games,
  a waiting room (live games start after 90 seconds or when full; the creator can start at once), your past games
  and a leaderboard.
- Computer-run players (server/bots.js) fill empty seats at the start and take one turn a day: the myth (right 60%
  of the time), crews, the sea wall for the next wave, hauling, a shelter, vault, homes with stone roofs.
- The end: at the Flood every settlement is struck and scored; players are ranked; ratings move (pairwise Elo,
  computer-run players fixed at 1000); results go to everyone's history and the leaderboard.
- Everything is scoped to a board: the map, plots, the megalith, chat, presence, live updates, raids (you can't raid
  into another game) and the Priesthood.
- In the game: a countdown to the next dawn in the top bar; the page catches up at dawn; a disaster or raid opens
  the report, otherwise a short toast. Goals has a game box (leave, results, play again). On the island, Goals has
  a way to the games.
- Load: a whole 8-seat live board took about 6 seconds of processor time over its 35 minutes. Thirty at once would
  use under a tenth of one core.
- Tests: 64 pass, including 3 for boards (full game to the Flood with ratings; boards kept apart; leaving).

## Darren's first live game: stone too fast, myths gave the answer (Dec 11)
- Stone: a board of computer-run players had full stores on 17-23 of 28 days and three Houses finished the megalith
  by day 13. Gathering is now a quarter of what it was (6 loads a villager a day). Board seats start with 30 food,
  20 stone, 15 timber so the first day still has something to do. Measured again: stores were never full, about 45
  stone a day comes in mid-game, timber limits hauling, and a full House of two finishes the megalith on day 24-26.
- The megalith on a board is sized to the House: each member adds half the old sizes (a House of two needs 80, as
  the island did; a lone player 40).
- A board's Flood bars are 60% of the island's (Unbroken 480, Survived 240, Scattered 72); sensible computer players
  score 320-430 (Survived), so a sharp player can reach Unbroken.
- Recruiting: each villager costs 1.3x the last (was 1.5x); if the next costs more than the stores hold, the button
  says to build a granary and opens the Settlement with one picked.
- Glyph tablets: the Keeper's list now holds only the marks you've learned (five to start). Up to two marks on a
  tablet are new to you: their possible words are listed without marks, with a decoy or two, to be worked out from the
  tablet's name and the rest of the line. A wrong reading says how many marks were right. Finishing a tablet teaches
  its marks, and what you've learned stays with you from game to game.
- Priesthood strongholds now hold about a quarter of what they did (40+10 a week stone, 30+8 timber, 30+6 food),
  so a raid is worth a day's gathering or so, not a week's.
- Tests run at round-number rates (YIELD=1, MEGALITH_SHARE=0.25) to check the rules; the live game uses the new ones.

## Ten scripted games, ten styles (Dec 11, evening)

One "human" per live board against seven computer-run players, played through the real rules (script in /tmp/ten).
Styles: stone rusher, guided newcomer, raider, scholar, turtle, megalith zealot, casual, town builder, sharp raider, least effort.

Fixed from this:
- The Flood cleared each member's hauled stones as they were reckoned, so House-mates reckoned later lost megalith
  points and the stone ring's lower wave. Now the House's count is written down once (house_floods).
- A 6-high wave needs a wall 3 thick (2 thick fails in the physics); the game said 2. Rule, button, bar and
  computer players now agree: 1 thick to 3 high, 2 thick for 4 and 5, 3 thick for 6.
- The Sea wall button works toward the Flood's wall once the next wave is covered, instead of one tall column.
- "Ready" looks at each column, so a taller front column no longer reads as a thinner wall.

Open (design):
- The Flood tier follows points (hauling, myths), not what the wave did: a wall that held can be "Scattered".
- A perfect board game scores 478; "Unbroken" needs 480.
- Moves are no longer scarce (26 to 80 of 84 unused unless raiding): stone limits everything.
- Food and timber sit at the cap from the second week; nothing to spend them on.
- Quakes flatten sea walls and ground-floor buildings whatever their shape.
- Raiding computer players is free of risk (no towers), loot ignores the store cap, and they hold little stone.
- The human finished last in 6 of 10.

## Darren's answers, built (Dec 11, night)

- Flood result follows what survived: Unbroken = wall kept the water out, nothing fell, shelter and vault.
  Survived = wall held, or shelter and at least half standing. Scattered = shelter or half standing. Else washed away.
  Points only rank (boards: placed by result, then points). A wall that holds is a flat 60; fragments are 2 each.
- Haul: 10 stone, 10 timber, 10 food. Work party 25 each. Starter crews are one each on stone, timber, food.
- Villagers eat 1 food a day each; with none left they stop work until the fields feed them.
- Market: 3 for 1, up to 30, once a day. Repairs: 3 timber puts back what a disaster or raid knocked down, for 3 days.
- Quakes: a block is firm if its row is at least half as wide as it is high off the ground, and what it stands on is
  firm. Orichalcum clamps (1 each) make a wall block firm whatever its row.
- Raids: 15 timber + 10 food; a wrecked catapult brings home nothing and costs 30 timber to rebuild. Bolt: 1 orichalcum.
- Computer players: easy, steady, strong, mixed on each board. Steady and strong roof with towers, repair; strong brace and trade.
- Disasters: one or two Houses each, never more than half a season's disasters on one House.

Replay of the ten styles under these rules: scholar 1st Unbroken 504, guided newcomer 2nd Unbroken 449,
raider 3rd Survived, sharp raider 3rd Survived, turtle 6th Unbroken, megalith zealot 6th Survived (no vault),
stone rusher 8th Survived (no vault: never reads a myth), town builder 8th Survived, least effort 8th Survived,
casual 8th Scattered (wall one column short). Stores at the limit: 0 days for the hauling styles.

# Round 5: the known gameplay problems, biggest first (Dec 13)
- Raid aiming: the cross (now with a stake and "N m short/long") marks where the stone first hit the ground, not where it
  rolled to; past the edge of the view an arrow at the edge says so. The close-up no longer copies the marker.
- Computer players raid: back at whoever raided them (once per raid, within 2 days), the Priesthood (steady every 3rd
  day, strong every other day), and strong ones the richest rival House every 3rd day. No human is hit twice by
  computer players in one day. Fix: humans in a game could never be raided (the new-player shield read the game clock).
- Cataclysms at each quarter of the season (days 7, 14, 21 of a game; 21, 42, 63 on the island) fall on every House,
  two rungs stronger. They take a sixth to two fifths of every store above what granaries keep (50 each per standing
  granary; a seed vault keeps all food), and villagers with no roof (hut 4, home 2, shelter 6; never below 3).
  Games now have a disaster every 3 days, none the day either side of a cataclysm. Games begun before keep their calendar.
- Joining a game puts the island settlement away whole; leaving the game (or Back to the island on the home page)
  restores it, and the island's clock catches up.
- A newcomer in a live game gets three short Keeper lessons (what a 75-second day means, build, go) instead of the
  island's seven. Crew income is shown per day everywhere.
- Small fixes: pinch-zoom keeps the point between the fingers under them and doesn't jump when a finger lifts; small text
  on buttons is 5:1 contrast; ⚔ opens a raid list (strongholds and rival settlements, the ones you can raid first,
  with towers, buildings, banner and how full their stores look, or why not).
- Replayed the 10 styles: scholar 1st Unbroken 504, guided newcomer 2nd Unbroken 449, sharp raider 2nd/5th, raider 5th,
  turtle 6th Unbroken, zealot 6th, stone rusher 7th, casual 7th, town builder 8th, least effort 8th Scattered.
  Last place in 2 of 10 (was 4). Still open: raid loot has no carry limit.
