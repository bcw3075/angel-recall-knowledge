---
feature: module
files: [scripts/main.mjs, scripts/ids.mjs, scripts/shapes.mjs, module.json, tools/test/unit.mjs, tools/test/stubs.mjs, tools/test/packs.mjs, tools/setup/calendar-off.js, tools/setup/shapes.js, tools/release-check.py, .github/workflows/tests.yml]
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
- `init`: the client setting `places` (0.3.0, hidden: where this browser keeps the windows); the world settings `cards` (hidden, the shared cards; its `onChange` redraws each open card that changed, and the list when a row did) and `takeOver` (shown, on by default; its hint names what it takes over, including PF2e HUD's button with nothing targeted since 0.1.1) and `fights` (0.4.0, shown, on by default: learn from fights); the token controls' brain button.
- `ready`: the styles, the socket, the Lore ruling's socket handlers, PF2e HUD's button, PF2e's action; `game.modules.get("angel-recall-knowledge").api`: `open(tokenOrActor, { roller, statistic })`, `openFromTargets`, `openKind(kind)`, `list()`, `openCards()`, `cards()`, `card(kind)`, `kindOf(actor)`, `sections(actor)`, `edit({ op, kind, key, sec, text })`, `attempt({ targetUuid, actorUuid, section, statistic, total, nat, assurance })` (GM only: a try as if a player made it, for tests) and `resolveActor(uuid)`.
- `updateWorldTime` redraws open cards whose rests or steps changed (checked at most twice a second), so a rest ends on screen when the clock passes it; when the clock goes back (0.2.2), and at `ready`, the active GM's page brings stored times that are later than now back to now (`onClockBack`); `userConnected` redraws them and lets a waiting Lore question lapse.
- `renderChatMessageHTML`: the "Open the card" button on the module's chat cards, and the GM whisper's "Unlock" (removed on a player's page); only on a message with the module's `card` flag written by a GM (0.2.0: a player's message can't carry these buttons).
- `updateActor`, `createItem`, `updateItem`, `deleteItem`, `deleteActor`: an open card follows its creature (0.2.0; a change to current or temporary hit points alone redraws nothing, a new maximum does since 0.2.2, and redraws wait 300 ms); a rename, and `createActor` (a copy), settle its card again until first use; on the active GM's page a deleted creature's cards move to another world actor of the same kind, else keep what they kept (`onActorDeleted`).
- `canvasReady` and `createToken`, on the active GM's page: every creature on the scene gets its card settled (`settleKind`) before a player can target it (0.2.0), so a player's page never guesses which card a renamed creature uses.
- At `ready` on the active GM's page: old cards are brought up to the data version (`migrateCards`, `v` 3 since 0.4.0), and the PF2e and PF2e HUD names the module leans on are checked once (`missingShapes`, shapes.mjs): a missing one warns the GM by name. The same list is the page check `shapes`, which since 0.4.0 also counts the chat cards learning from fights reads and names what looks odd in them.
- Tests (0.2.0, RK-6): `tools/test/stubs.mjs` stands in for Foundry's globals, so the unit tests load every script; every test runs, one after another (they share the stand-in settings), and the run fails at the end. GitHub runs them on every push with `tools/release-check.py` (RK-21): the committed zip must be exactly the source files and the manifest's version, so a push that skipped the gate fails loudly. `tools/test/packs.mjs <pf2e>/packs/pf2e` runs every creature of PF2e's packs through the card (by hand, needs PF2e's source): since 0.2.2 also that every ability keeps its words, and that a lie is always found and never one of the creature's own lines, with nothing known and with weaknesses and resistances known.

## Checks
- (md-1) {live} The module loads in PF2 Test with no console error on the Bridge's page, Angel's and Test Player's; `api` is there; the setting shows in Configure Settings.
- (md-2) {live} Only the active GM's page writes the cards: a player's try with two GM pages online makes one change and one pair of chat cards.
- (md-3) {unit} Hook handlers have block bodies; every script parses; the Assistant's licence notice is in the files that use its code.
- (md-4) {live} After the install the cards from 0.1.x open as before and carry the current `v` (3 since 0.4.0); the GM sees no "has moved" warning on PF2e 8.7.2.
- (md-6) {live} 0.4.0: cards from 0.3.x open as before and carry `v` 3; "Learn from fights" shows in Configure Settings; the page check `shapes` reads clean after a fight.
- (md-5) {live} A player-typed chat message holding the module's button class wires nothing on the GM's page.

## Traps

## Open items
