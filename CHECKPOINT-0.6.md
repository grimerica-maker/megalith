# Megalith v0.6 · Checkpoint 9 of 9

Safe pause at 0.6.0-alpha.9. This cumulative package contains v0.5, the new lobby, First Landfall, Today, the four chapters, economy, Harbour and environmental escalation. See DEPLOY.md for upgrades. No live deployment or schema change. The v0.5 roadmap and performance reports are historical documents.

1. Opening and game selection — complete
2. Interactive first session — complete
3. Daily dashboard, reset timing and move banking — complete
4. Four chapters for the long season — complete
5. Civilization progression and economy — complete
6. Activities between moves — complete
7. Environmental escalation — complete
8. Generational continuity — complete
9. Balance, playtests and release checks — complete

## The four chapters

This checkpoint changes the client only. Keep the server, board start time, settled day, player ledger, tutorial and outcome calculations from alpha.3. The guide derives progress on demand from existing saves. It creates no persistent state, bonuses, restrictions or new claims.

- public/season-guide.js selects the live 28-day slow board after onboarding and checks three objectives per week. Days 1, 8, 15 and 22 open Settle, Explore, Fortify and Survive.
- public/season-book.js updates the map button, Today summary and chapter dialog. Week previews do not advance time. The current week follows the server when the day rolls over. The dialog closes at game end.
- Existing actions retain their costs. The first chapter counts active crews. Scouting alone does not count as a voyage. Check the final wall against the sea-facing columns and the current House reduction. Stage numbers and chapters are independent.
- The final chapter links to the existing non-destructive full Flood rehearsal. Results still come from the authoritative simulation.

## Today

The map button and T open the plan. public/today.js supplies the same actions to Today and the Next prompt. It distinguishes spending a move from paying for a building or villager. First Landfall keeps its own step until finished or skipped.

Use dayClock from the player response for the settled day, next dawn, final Flood and projected balance. Civilization runs from the board start every 24 hours. The shared island uses 06:00 in America/Edmonton. Quick and Live use the configured day length. The last board day ends at the Flood. The shared island continues into another season.

The bank is automatic. Keep MOVES_PER_DAY at 3 and MOVES_MAX at 6. A House starts the ledger on joining. For an old seat with no moves_day, the game uses board day one, the original island joining event or, if unavailable, the last recorded settlement time. Existing nonempty ledgers remain intact. No new database columns.

## First Landfall

Use a fresh guest to see the new six-step guide. Saved tutorials already underway keep their original path. Accounts that finished or skipped onboarding stay out of the guide. The standalone First Dawn demo remains available before signing in. The guided introduction has no forced duration. Existing clocks run throughout, including 36-second days in Quick Adventure.

The home, recruitment, crew assignment, wall purchase and goal reward affect the live settlement. The teaching surge is a two-block simulated event on the current plot. It does not spend moves, consume the next disaster or apply damage. A short forecast no longer restricts the practice wall. Rehearse with an exposed shore, build the wall, and repeat for a comparison. Tutorial steps use the existing stored integer with a separate range starting at 200. Preserve earlier step IDs and the lore migration guard.

## Checks and continuation

Use npm ci and npm test in a clean staging extraction. test/season-guide.test.js checks all days, exact transitions, old saves, damaged structures, Sailing, empty banks, House wall reductions and other game modes. Test with a disposable Civilization game on desktop and mobile. Compare the current day before and after previewing another week. Screenshots belong outside the deployment archive.

Safe pause at Megalith-0.6.0-alpha.9.zip. Checkpoint 6 adds Harbour through Today and Actions after onboarding. Daily pairs and practice voyages use browser scores scoped to player, board, season and day. No server rewards, migrations or changes to move costs. Checkpoint 7 adds weekly skies, a growing comet, shore swells and drifting ash. Checkpoint 8 adds owner-only history under Council → Ancestors. New monuments include the actual Flood survival summary. Older JSON remains valid. Checkpoint 9 completes the planned v0.6 alpha series. See PLAYTEST.md. No live deployment or subsequent work started.
