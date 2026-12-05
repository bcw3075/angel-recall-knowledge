# Developing Recall Knowledge

## Layout
- `module.json`: the manifest; `download` is the zip committed at `dist/angel-recall-knowledge.zip`, built only by `gate`.
- `scripts/main.mjs`: settings, hooks and the API (Foundry glue); `scripts/ids.mjs` the id and socket name.
- `scripts/sections.mjs`, `scripts/rules.mjs`: pure logic with no Foundry globals (the card's sections from a creature's facts; DCs, degrees, the locks and the rest, what a result reveals, the lie), run by the unit tests in plain Node.
- `scripts/facts.mjs`: reads a PF2e creature into plain facts. `scripts/store.mjs`: the shared cards and the one writer (the active GM's page), the socket. `scripts/lore.mjs`: the GM's Lore ruling. `scripts/roll.mjs`: the roll through PF2e's action.
- `scripts/card.mjs`: the card window (player and GM views); `scripts/list.mjs`: "What we know"; `scripts/entry.mjs`: the ways in; `scripts/style.mjs`: the styles, put in the page from code.
- `tools/test/unit.mjs`: the unit tests (`node tools/test/unit.mjs`). `tools/setup/`: page checks run through the bridge's `run_script`.
- `NOTICE.md`: the licence notice of PF2e Recall Knowledge Assistant, whose code parts of `rules.mjs`, `lore.mjs` and `roll.mjs` adapt (the notice is in those files too).

## Data
- World setting `cards` (hidden): `{ [kind]: card }`. A kind is the creature's compendium source (unless the creature was renamed away from it; "Elite " and "Weak " don't count), else its world actor's uuid, made safe for a key (`kindOf` in `store.mjs`); the actor flag `angel-recall-knowledge.kind` overrides it ("own", or a key to share). The actor flag `none` (this module's scope) keeps a creature off the cards for players (`offCards`). A card: `name`, `img`, `ref` (an actor uuid to draw it from), `identified`, `known` (`{ section: "all" | [line ids] }`), `src` (its compendium entry, for when the world actor `ref` is gone), `lies` (`{ section: { lines: [{ id } | { text }], by, at, wrong, wrongAt } }`: `{ id }` a true line the party knew, `{ text, type }` a made-up one, `type` the damage type for weaknesses and resistances), `chars` (`{ actor id: { name, failAt, crit, critAt, tries, lastAt } }`, world-time seconds), `lore` (the GM's text).
- Only the active GM's page writes it, one change at a time (`mutate`). Players' tries and other GM pages' edits arrive over the module's socket (`SOCKET` in `ids.mjs`) and get a reply.

## Rules for every change
- Hook handlers have block bodies and return nothing (the unit tests check every `Hooks.on`).
- Nothing a player is told may differ between a lie and a success, or between a locked try and a failure: same words, same card look, same rest message.
- Every chat card the module makes carries the flag `card` in the module's scope.

## Testing and releasing
The build protocol of `bcw3075/foundry-mod-tools`: `guide start`, guide --diff, `gate`, push to `main` (the pre-push hook checks the stamp), install, live checks, `gate` again.

## Features
<!-- feature-index:start -->
| Feature | Doc | Owns | Checks |
|---|---|---|---|
| asking | `docs/features/asking.md` | scripts/rules.mjs, scripts/roll.mjs, scripts/lore.mjs, scripts/store.mjs | 11 |
| card | `docs/features/card.md` | scripts/card.mjs, scripts/sections.mjs, scripts/facts.mjs, scripts/style.mjs | 8 |
| module | `docs/features/module.md` | scripts/main.mjs, scripts/ids.mjs, module.json, tools/test/unit.mjs, tools/setup/calendar-off.js | 3 |
| ways-in | `docs/features/ways-in.md` | scripts/entry.mjs, scripts/list.mjs | 6 |
<!-- feature-index:end -->
