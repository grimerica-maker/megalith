# Megalith v0.5 · Checkpoint 7 of 9

**Completed** — Interface, onboarding and mobile usability. This standalone release includes checkpoints 1–7. See DEPLOY.md for upgrades.

The Actions menu filters existing commands and opens Council tabs directly. On small screens it groups raids, myths, chat and the Codex. First Dawn tracks both practice results during the page session. Game rules, costs and saves are unchanged.

## Resume from here

Keep a copy of this archive before starting the next item. If continuing in a new session, supply this ZIP and ask to resume at checkpoint 8. Use the current package as the base for each subsequent checkpoint, retain its tests and release a separately versioned ZIP after each milestone.

1. Island and coastal artwork — complete
2. Settlement architecture and animation — complete
3. Raid physics, boss encounters and combat presentation — complete
4. Flood cinematics and environmental effects — complete
5. Naval combat, exploration and encounters — complete
6. Underground ruins, artifacts and generational discoveries — complete
7. Interface, onboarding and mobile usability — complete
8. Performance profiling, optimization and regression tests — next
9. Final comparison screenshots, test results, deployment package and v0.6 roadmap

## Local checks

Use Node 22.13 or newer. Run npm ci and npm test. For UI checks try both defenses in First Dawn. Open Actions from the island and search for Voyages. Verify Escape, keyboard shortcuts, a narrow phone viewport and the settlement exit. Use a disposable database for development.

All 113 automated tests and local multiplayer and production-mode checks passed. Screenshots use Chromium, a test settlement and a simulated 390 × 844 phone viewport.
