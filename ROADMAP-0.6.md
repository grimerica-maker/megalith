# Megalith · Proposed v0.6 roadmap

**Recommendation** — Start with a short private playtest and the handoff from the Flood to the next settlement. Players can already preserve knowledge, find tablets and inherit technology. The next release should make the consequences of those decisions clear enough that a player wants to start again.

Everything below is proposed. The shipped build remains 0.5.0-alpha.9. Keep each milestone independently playable and save a separate archive before moving on.

## First playtest

Run two private Quick Flood boards with a mix of experienced and new players. Include a physical phone and a desktop browser on each board. Ask players to think aloud before the first construction choice, after their first raid and at the chronicle. Record the device, game day and reason for each abandoned action. Use voluntary notes and aggregate timings. Keep email addresses, chat and invitation codes out of the report.

| Question | What to observe | Decision |
|---|---|---|
| Is the opening clear? | Time to a gathering order and a defensive build without hints from the host | If more than two of eight players get stuck, revise First Dawn before adding tasks. |
| Do defenses make sense? | Ask which wall will fail and why, then compare the prediction to the replay | If half the group misreads thickness or wave direction, prioritize the builder preview. |
| Is a raid fair? | Ask players to point to the expected first hit and next counterattack | Check the aiming guide against the actual collision before changing damage values. |
| Does a season create another game? | Count players who voluntarily start a second settlement and can identify their preserved legacy | If fewer than half return, test the chronicle handoff before expanding the map. |

These are proposed signals for a small playtest. Repeat with a new group before drawing conclusions about retention.

## 1 · Make endings reliable

The alpha 8 on-disk test spent 6.62 seconds at the 95th percentile including queue time when 64 Flood jobs arrived together. A real board can process several players at once. Measure simultaneous boards on the intended staging hardware before raising capacity.

- Time queue wait, physics, database commit and ordinary actions separately. Check memory and WebSocket responsiveness during the burst.
- First test staggering board endings. If players still wait, prototype a bounded worker pool for pure simulations. Keep writes serialized and reject stale work when the board, player or season changes.
- Save the simulation version and snapshot needed for replay. On retries, reuse a completed result and prevent duplicate awards.

**Exit check** — Repeat at 8, 32 and 64 settlements, three runs each. Verify identical losses and scores, one monument and one result per eligible player, SQLite integrity and recovery after a restart. Aim for ordinary actions below 500 ms at p95 during the 64-job test. Publish actual timings and a tested board limit.

## 2 · Link the chronicle to the next generation

At the end of the film, show one decisive event, the surviving population and the knowledge placed in the archive. Offer a route back to that moment in the replay. Let the player bookmark the monument for the next compatible season.

For Ena’s captured game, the card could say “The sea wall fell. Seven of nine survived. Your vault is still standing.” Derive every line from the saved result. Omit claims when an older record lacks the evidence.

- At the new camp, show the founder’s tablet and which research is eligible. Retain the current excavation cost and stage requirements.
- Keep private monuments private. Allow a player to cancel a bookmark or start without a legacy.
- Preserve the current cap on claims. Check repeated clicks, two tabs, a failed request and a second season.

**Exit check** — A fresh player can explain a loss and locate a prior settlement without help. A second account cannot see a private monument. Reloading cannot duplicate a reward.

## 3 · Improve construction and combat feedback

Ship a side-by-side rehearsal using the current plan and one proposed change. Show the sea approach, wall thickness and the additional materials needed. Label a forecast as uncertain unless the player has discovered the relevant warning. Never deduct resources for a rehearsal.

For raids, show the target type and the immediate consequence of disabling it. Keep the dotted guide optional. Test both wind directions, low and high shots, grazes, wrecked catapults and mid-raid reconnects. On phones keep the release button clear of the aiming controls.

**Exit check** — Both defense previews use the same seed. Neither changes the live settlement. A replay and the server agree on first collision and final damage. Controls fit a 360-pixel-wide screen and reduced motion works throughout.

## 4 · Give Houses a reason to cooperate

Start with the existing ten-unit trades and non-aggression pacts. Add a shared request list for one House objective, such as finishing the stone ring before the last surge. Let a captain deliver one requested shipment through an existing sea route. Preview capacity, risk and the recipient’s benefit.

Avoid automatic transfers. Validate both players, inventory, storage and season at acceptance. Expire outstanding requests cleanly at the Flood. Test simultaneous acceptance, a full store, a departing player and cancellation during transit.

**Exit check** — Every unit of cargo is accounted for and the same shipment cannot pay twice. Run the same scenario with one human and the remaining seats filled by bots so solo players can finish.

## 5 · Vary seasons without breaking existing worlds

Trial one optional seasonal variant on newly created boards. A dry season could shift food toward river valleys. A storm season could rotate safe sea routes. Explain the rule in the lobby before joining. Keep a standard board available for comparison.

Store the season seed and ruleset with the board, then verify starting access to resources, reachable harbours and playable ruins for every House. Compare survival and first-build times across Houses before expanding the variants. A saved game must reopen on its original rules.

## What can wait

Delay paid progression, unrestricted trading, larger public boards and permanent combat bonuses until the initial playtests establish whether players understand the Flood and want a second season. The next useful decision is whether the main obstacle is explanation, pacing or server delay.
