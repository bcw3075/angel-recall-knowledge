---
feature: module
files: [scripts/main.mjs, scripts/ids.mjs, module.json, tools/test/unit.mjs, tools/setup/calendar-off.js]
functions: []
dependsOn: []
since: 0.1.0
---
The module itself: its settings, its hooks, the API other modules and tests use.

## Decisions
- **Build our own** (rk-1, Rhea 2026-12-04, 11:39 PM: "I think we should make our own mod, but I'd like you to pull this one apart for ideas and functionality"), taking PF2e Recall Knowledge Assistant 1.2.1 (MIT) apart; its licence notice goes with every piece of code reused and it is credited in the README.
- **Needs only PF2e.** PF2e HUD is used when present (its button opens the card).
- **The id** `angel-recall-knowledge`, the title "Recall Knowledge" (the repo name Rhea made, 2026-12-05).

## How it works
- `init`: the world settings `cards` (hidden, the shared cards; its `onChange` redraws every open card and the list) and `takeOver` (shown, on by default; its hint names what it takes over, including PF2e HUD's button with nothing targeted since 0.1.1); the token controls' brain button.
- `ready`: the styles, the socket, the Lore ruling's socket handlers, PF2e HUD's button, PF2e's action; `game.modules.get("angel-recall-knowledge").api`: `open(tokenOrActor, { roller, statistic })`, `openFromTargets`, `openKind(kind)`, `list()`, `openCards()`, `cards()`, `card(kind)`, `kindOf(actor)`, `sections(actor)`, `edit({ op, kind, key, sec, text })`, `attempt({ targetUuid, actorUuid, section, statistic, total, nat, assurance })` (GM only: a try as if a player made it, for tests) and `resolveActor(uuid)`.
- `updateWorldTime` redraws open cards whose rests or steps changed (checked at most twice a second), so a rest ends on screen when the clock passes it; `userConnected` redraws them and lets a waiting Lore question lapse.
- `renderChatMessageHTML`: the "Open the card" button on the module's chat cards, and the GM whisper's "Unlock" (removed on a player's page).

## Checks
- (md-1) {live} The module loads in PF2 Test with no console error on the Bridge's page, Angel's and Test Player's; `api` is there; the setting shows in Configure Settings.
- (md-2) {live} Only the active GM's page writes the cards: a player's try with two GM pages online makes one change and one pair of chat cards.
- (md-3) {unit} Hook handlers have block bodies; every script parses; the Assistant's licence notice is in the files that use its code.

## Traps

## Open items
