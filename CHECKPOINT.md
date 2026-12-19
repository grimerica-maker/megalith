# Megalith v0.7 · Checkpoint 6 of 9

Safe pause at Megalith-0.7.0-alpha.6.zip. Built on 0.7.0-alpha.5. See CHECKPOINT-0.6.md for prior work. No live deployment.

1. Opening ten minutes — complete
2. Living settlements and working villagers — complete
3. Raids and siege physics — complete
4. Naval exploration and discoveries — complete
5. Trading, alliances and House cooperation — complete
6. Dynamic disasters — complete
7. Dynasties and technology inheritance — next, not started
8. Graphics, animation and sound
9. Multiplayer balance and release checks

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

Safe pause after checkpoint 6. Resume with checkpoint 7, dynasties and technology inheritance, only on request. No live deployment.
