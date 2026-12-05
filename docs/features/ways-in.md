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
- **"What we know"** (the design's later slice, built now because the brain button needs somewhere to go with nothing targeted): every card the party has learned something on; the GM sees every card.

## How it works
- The token controls get a brain tool (`getSceneControlButtons`, button): one creature targeted opens its card, more than one warns, none opens "What we know".
- PF2e HUD's sidebar button (`[data-action="roll-statistic-action"][data-key="recall-knowledge"]`) is caught by a click listener on the document in the capture phase, before the HUD's own handler; with one creature targeted it opens the card instead (the character is the controlled one: PF2e HUD 2.57.1's token sidebar names no actor on the button, seen live 0.1.0).
- PF2e's `recall-knowledge` action's `use` is wrapped on the action object: with one creature targeted and no module mark on the call, it opens the card and returns `[]`; the module's own roll passes the mark (`MARK` in roll.mjs) and goes through.
- `rowsFor` lists cards: players see one only once they know something on it (its name only once identified).

## Checks
- (wi-1) {live} {player} The brain button with one creature targeted opens its card; with none, "What we know".
- (wi-2) {live} PF2e HUD's Recall Knowledge button with a creature targeted opens the card, and doesn't roll its own card; with nothing targeted it rolls as before.
- (wi-3) {live} PF2e's own Recall Knowledge action (from a macro or the sheet) with a creature targeted opens the card; with `takeOver` off it rolls as PF2e does.
- (wi-4) {live} {player} The chat line's "Open the card" opens that card, as GM and as Test Player.
- (wi-5) {live} {player} "What we know" lists the card for Test Player once something is known (name only once identified); a click opens it.
- (wi-6) {live} Alt-click on PF2e HUD's Recall Knowledge button with a creature targeted rolls PF2e's own check.

## Traps

## Open items
