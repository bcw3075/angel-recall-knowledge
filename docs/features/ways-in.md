---
feature: ways-in
files: [scripts/entry.mjs, scripts/list.mjs]
functions: []
dependsOn: [card]
since: 0.1.0
---
How a card opens: the brain button, PF2e HUD's Recall Knowledge button, PF2e's own action, the chat button, and "What we know".

## Decisions
- **One button** (E7, the agreed design: "PF2e HUD's Recall Knowledge button, the sheet's action, or the module's own token button: all open the same blurred card"), so there is one way to roll, not two. A world setting `takeOver` (on) lets the GM give PF2e HUD and PF2e their own rolls back.
- **Alt held** (Fable pass): PF2e HUD's button or PF2e's action with Alt held rolls as PF2e does, for a Recall Knowledge about something other than the targeted creature.
- **PF2e HUD's button with nothing targeted opens "What we know"** (0.1.1, Rhea's OK 2026-12-05 on the game review's finding: at the table two players pressed it with nothing targeted and got PF2e HUD's own seven-skill roll, and the GM had to open the cards for them). It shows a "target a creature first" note so the player learns the way in; Alt-click still gives PF2e HUD's own roll. PF2e's own action with nothing targeted still rolls as PF2e does, since a Recall Knowledge about a place or a topic has no creature to target. With no creature targeted, PF2e HUD's button still rolls its own when the panel's character is an NPC (a GM rolling for a monster) or when only non-creatures (a hazard) are targeted (review, 0.1.1).
- **"What we know"** (the design's later slice, built now because the brain button needs somewhere to go with nothing targeted): every card the party has learned something on; the GM sees every card.

- **Where the brain button sits** (0.3.0; Rhea, 2026-12-22, 5:36 PM, choosing "A: two buttons, Fights and Maps" for every module's toolbar buttons): a GM's is in Encounter Builder's group (`encounters`, "Fights"), fourth, and in Token Controls when that group isn't there; a player's stays in Token Controls. Its tooltip is only "Recall Knowledge"; how to use it is the first line of "What we know" and of the card's asking bar. The handler registers at `setup`, after Encounter Builder's, so the group exists when it runs.

## How it works
- The scene controls get a brain tool (`getSceneControlButtons`, button): one creature targeted opens its card, more than one warns, none opens "What we know".
- PF2e HUD's sidebar button (`[data-action="roll-statistic-action"][data-key="recall-knowledge"]`) is caught by a click listener on the document in the capture phase, before the HUD's own handler; with one creature targeted it opens the card instead, with several it warns, with none it opens "What we know" with a note (whose panel it is: an actor uuid on the panel if any, else PF2e HUD's saved actor for the persistent panel in its "manual" mode (client settings `persistent.selection` and `persistent.savedActor`, 2.57.1, seen live 0.1.1), else the controlled token's actor: PF2e HUD 2.57.1 names no actor on the button, seen live 0.1.0).
- PF2e's `recall-knowledge` action's `use` is wrapped on the action object: with one creature targeted and no module mark on the call, it opens the card and returns `[]`; the module's own roll passes the mark (`MARK` in roll.mjs) and goes through.
- "What we know" (0.3.0): each row is a real button in Foundry's look; it opens beside where a card opens, as tall as its rows, and grows as the party learns of more creatures, until someone sets its height by hand; its place and a size set by hand are remembered (`place.mjs`, card).
- With nothing to list it says "Nothing learned yet." first and how to ask under it, as a hint (0.4.1).
- The list waits to redraw while a row is pressed or the list is being drawn, so a press on a row always opens it (0.4.1).
- Two rows of one name (the shared card, and a creature given its own): the own card's line starts "Its own card:" (0.4.1).
- `rowsFor` (rules.mjs since 0.2.0, so it is unit-tested) lists cards: players see one only once they know something on it (its name only once identified), counted as the card shows it (`partyState`); a player gets no row for a creature the GM keeps off the cards (0.2.0), nor once that creature is deleted (`cardOff`, 0.4.2). A forgotten card's chat button says "That card was forgotten" (0.2.0).
- **"What we know" in a fight** (0.4.0): a card that holds only what was seen in a fight is listed too ("Unknown creature", so many in part), and the open list redraws only when one of its rows changes (`refreshList`), not at every blow.

## Checks
- (wi-1) {live} {player} The brain button with one creature targeted opens its card; with none, "What we know".
- (wi-2) {live} {player} PF2e HUD's Recall Knowledge button with a creature targeted opens the card, and doesn't roll its own card; with nothing targeted it opens "What we know" with the "target a creature first" note and rolls nothing; with two creatures targeted it warns and rolls nothing; on an NPC's panel (GM) it rolls PF2e HUD's own.
- (wi-3) {live} PF2e's own Recall Knowledge action (from a macro or the sheet) with a creature targeted opens the card; with `takeOver` off it rolls as PF2e does.
- (wi-4) {live} {player} The chat line's "Open the card" opens that card, as GM and as Test Player.
- (wi-5) {live} {player} "What we know" lists the card for Test Player once something is known (name only once identified); a click opens it.
- (wi-7) {live} {player} 0.3.0: "What we know" in dark and light, with nothing, a few and many cards; opening a card from it doesn't cover the list.
- (wi-8) {live} {player} 0.3.0: read back from the running controls: a GM's button is in Fights, fourth; Test Player's in Token Controls; with Encounter Builder off, a GM's is in Token Controls; pressing each opens the right window.
- (wi-9) {unit} 0.3.0: which group the button joins (the unit tests).
- (wi-6) {live} Alt-click on PF2e HUD's Recall Knowledge button with a creature targeted rolls PF2e's own check.

## Traps

## Open items
