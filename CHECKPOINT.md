# Megalith v0.7 · Checkpoint 9 of 9

Safe pause at Megalith-0.7.0-alpha.9.zip. Built on 0.7.0-alpha.8e. See CHECKPOINT-0.6.md for prior work. No live deployment.

1. Opening ten minutes — complete
2. Living settlements and working villagers — complete
3. Raids and siege physics — complete
4. Naval exploration and discoveries — complete
5. Trading, alliances and House cooperation — complete
6. Dynamic disasters — complete
7. Dynasties and technology inheritance — complete
8. Graphics, animation and sound — complete
   - 8A. Island, terrain, ocean and lighting — complete
   - 8B. Buildings, settlements and villagers — complete
   - 8C. Raids, destruction and camera effects — complete
   - 8D. Disasters and cinematic Flood — complete
   - 8E. Sound, performance and mobile optimization — complete
9. Multiplayer balance and release checks — complete

## First steps

Finishing First Landfall opens three optional goals. Skipping it leaves the regular game alone. Today reopens the checklist. Completion is recorded on this browser per player, board and season. If storage is disabled, it lasts only for the page session. The underlying buildings, population and research remain server saves. No new countdown, rewards, payments or server changes.

## Recheck

Run npm ci and npm test in a clean extraction. In Quick Adventure and Civilization, finish the guide, claim the reward, learn Sailing, reload and reopen Today. Recruit the fifth villager, then build a shelter on empty ground. Check the three ticks and verify no moves were used. Verify insufficient supplies lead to Gather.

## Checkpoint 2

Settlement → Visit village opens the same town walk as Harbour and Council. Crew controls follow a worker and cycle among workers with the same resource. Manage crews uses the existing Gather screen. Reopen the village after a change to refresh the snapshot. Verify a worker can be released from stone and added to an existing timber crew without spending a move. Check reduced motion, mobile layout and the idle worker view.

No new saved data or simulation rules.

## Checkpoint 3

Guide on enables tap-to-aim in the main view and mobile close-up. Ballistic estimates use the existing wind and fixed time step. Aiming does not fire. Inspect the predicted first contact, remaining strength and actual impact feedback. Siege records include the contact speed and block identity, plus the position, velocity and spin of shattered blocks. These visual fragments cannot cause additional damage. Existing server damage, costs, defences, Flood simulation and loot rules remain in force.

Run npm ci and npm test after extracting. Verify a two-shot breach and retreat on a disposable Priesthood target. Check both the close-up and regular controls. The additional regression tests are in test/siege.test.js.

## Checkpoint 4

Use Council → Voyages. The four coasts have illustrated landfalls and two optional sites each. Gold diamonds appear within sight. Board refreshes leave the selected course stable. Existing Sailing requirements, weather, encounters, move costs and reward limits still apply. The server checks the course and saves discoveries with the civilization for this season. Previous visits without a log can be revisited for free. The Harbour practice mode remains separate.

Recheck a first arrival, a revisit to the other site, and reload. Only the first landing can pay out. Run npm ci and npm test after extraction.

## Checkpoint 5

Council → Treaties brings together the next House milestone, leaders, your contribution and both ways to deliver stone. Negotiation opens at stage II. Offers can be withdrawn, declined, countered or accepted. Each counter replaces the original offer with a new ID. A confirmed alliance blocks raids in both directions until ended. Housemates already have protection. The client refreshes agreements after a private notification and preserves an open draft.

Back up the database before upgrading. See DEPLOY.md for the two new quantity columns. Run npm ci and npm test after extraction. Recheck with two players in different Houses and a third in the first House on the same Civilization board. Seal an alliance, offer five stone for eight food and counter with seven food. Confirm both balances change exactly once and moves stay unchanged. Haul one stone with the third player and verify the House display updates. End the alliance. Recheck at phone width.

## Checkpoint 6

Island watch adds a second, local forecast alongside regular House strikes on current 28-day Civilization boards. The server shuffles four hazards across days 5, 11, 18 and 24. After First Landfall, the first live player view enrolls only future hazards. New Civilization bots enter at board start. The saved civilization JSON holds the schedule, preparations, outcomes and completed recovery goals. No schema change from alpha.5. Regular disaster numbering, physics, forecasts, move banking and Flood rules are unchanged.

Check the forecast button beside the comet bar. Verify each illustrated forecast at phone and desktop widths, pay once for protection and reload. Advance a disposable test board through each dawn, compare the loss with the saved report and follow a recovery action. Confirm the sea returns to normal after a storm. Run npm ci and npm test in a fresh extraction. See test/watch.test.js for coverage of catch-up, old saves, storm payouts, repairs and reserve protection.

## Checkpoint 7

In Council → Ancestors, select a predecessor, name a private monument and choose learned technologies to prioritize for your heirs. The underground archive allows two selections. A copy of a collected artifact unlocks a small cache in your own inner chamber. Recover at most four units once per season. All inheritance uses the existing stage, prerequisite, excavation and storage rules. Earlier generations are linked in chronological order unless a predecessor was chosen. The twelve latest personal sites can be explored.

A new Flood stores surviving coordinates before the ruins are placed. Show damage compares those coordinates with the original layout. Older monuments keep their records without a fabricated damage overlay. No schema change. Existing moves, settlement outcomes, prior gameplay and the Great Flood remain in force.

Run npm ci and npm test after extraction. On a disposable account, save and revise a monument. Play through a Flood and rejoin with that account. Check the family branch, compare buildings and recover a tablet via the inner chamber. Confirm the move cost, that an artifact remains in the original collection and that a second dig cannot pay another family cache. Check the narrow phone layout. Regression coverage is in test/dynasty.test.js and test/chamber.test.js.

## Checkpoint 8A

The map blends its shelves into a repeating ocean surface. Ridges, river channels, surf and woodland are painted on the existing board. Sun and moon reflections follow the existing lighting clock. Reduced motion freezes the new water and cloud effects. The game server, saves, seasons, world generation, move ledger, combat and Flood simulation are unchanged.

Use Fit island to screen on the left. It folds the panel and temporarily hides the minimap. Toggle the minimap to restore it manually. Back to your hut returns to the home plot at 2×. At very wide zoom on phones, a first tap centres a region and zooms in. Regular taps then select tiles.

Run npm ci and npm test after a clean extraction. Verify noon, sunset, night and dawn using the existing localhost hour override. Check desktop and phone sizes, home, zoom, minimap, banked moves and resource totals. See test/seascape.test.js and test/landscape.test.js.

## Checkpoint 8B

House-specific interlocking masonry, palisades, sea walls, tiered homes, ruins and rubble now share the client artwork. Building tops on the island echo the plot. Construction and repair show scaffolding on confirmed new cells, with reduced motion respected.

Visit village and tap a landmark or choose Buildings repeatedly to inspect the civic centre and up to 15 street lots. Plot coordinates start at one. Fallen structures use the actual repair list. Return to Construction for the complete grid and repairs. Crews retain their assignments and routes with new walking, clothing and tool details.

Recheck a new camp and a populated capital on desktop and phone. Inspect a fallen home, follow a farmer, repair the home and confirm the rubble clears. Run npm test. All gameplay rules, storage and server files remain unchanged.

## Checkpoint 8C

The raid camera tracks recorded shots and holds the first contact while debris settles. House walls now match the construction artwork. Siege crews carry a shaded stone and a signal pennant. Trails follow the recorded path, impact effects use world coordinates and broken walls shed textured stone or timber shards. Reduced motion suppresses the new trail, impact burst and camera tracking.

Client changes in public/raid.js and public/siege-art.js. No server, save, aim prediction or collision changes. Recheck a Priesthood wall in portrait, fire twice, watch the crack and breach, then retreat. Run npm test. Five-shot comparison with 8B matched across 12 fortress configurations.

## Checkpoint 8D

The 60-second Flood adds storm clouds, comet fragments, lightning, a staggered evacuation, a gilded stair exposed by the retreat, refracted light and spray, pieces of the actual lost buildings, rubble and returning sunlight. The camera moves closer to the stair and tracks the advancing wave. Loss and survivor totals use the existing record. Reduced motion opens on the chronicle.

Island Watch now animates ash, storm, drought and tremor illustrations while the forecast is open. Gameplay rules, server code and saves remain unchanged.

Recheck all four hazards and a completed board. Replay on a phone and desktop, seek both ways through all eight chapters and let a full replay return to Results. Run npm test.

## Checkpoint 8E

The music note opens Sound & display. Sound is opt-in. The three channels and Battery saver are local device settings. Existing sound and music choices still apply. Village, voyage, siege and Flood cues share cached buffers. Hidden tabs pause audio. Startup overlaps world and sprite downloads. The island stops periodic redraws beneath dialogs. Battery saver lowers map, raid and Flood pixel density and limits some animation updates. Move clocks and recorded physics remain unchanged.

Include public/preferences.js. Recheck mute, effects only, volume persistence, narrow phones, map controls, village, raids and a full Flood. Run npm test. No server changes.

## Checkpoint 9

Civilization villages have two protected opening days and one incoming rival launch per village per game day from day 3. A retreat still counts. Existing raids can finish. Both human and computer raiders use the same guard. Player, map and target views use the board clock. No changes to Quick Adventure, Live, shared-island shields, construction prices, move banking or First Landfall.

Today shows exact resource gaps. The raid list compares supplies to the actual rebuild cost and offers a home before a launch that would consume its timber. Check GAMEPLAY.md, RELEASE-CHECKS.md and DEPLOY.md before staging.

Safe pause at the end of v0.7 checkpoint 9. All nine checkpoints are complete. No live deployment. The next decision is whether to run an invited playtest. No further version has started.
