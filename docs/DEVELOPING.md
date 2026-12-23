# Developing Recall Knowledge

## Layout
- `module.json`: the manifest; `download` is the zip committed at `dist/angel-recall-knowledge.zip`, built only by `gate`.
- `scripts/main.mjs`: settings, hooks and the API (Foundry glue); `scripts/ids.mjs` the id and socket name.
- `scripts/sections.mjs`, `scripts/rules.mjs`: pure logic with no Foundry globals (the card's sections from a creature's facts; DCs, degrees, the locks and the rest, what a result reveals, the lie), run by the unit tests in plain Node.
- `scripts/sight.mjs` (0.4.0): the pure part of learning from fights (which cards teach, clues as ranges, hit points, damage labels, lies ruled out), run in plain Node too. `scripts/watch.mjs`: its Foundry part, the hooks that read PF2e's chat cards on the active GM's page.
- `scripts/facts.mjs`: reads a PF2e creature into plain facts. `scripts/store.mjs`: the shared cards and the one writer (the active GM's page), the socket. `scripts/lore.mjs`: the GM's Lore ruling. `scripts/roll.mjs`: the roll through PF2e's action.
- `scripts/card.mjs`: the card window (player and GM views); `scripts/list.mjs`: "What we know"; `scripts/entry.mjs`: the ways in; `scripts/place.mjs`: where the windows open and what they remember; `scripts/style.mjs`: the styles, put in the page from code.
- `scripts/shapes.mjs`: the PF2e and PF2e HUD names the module leans on, checked once at `ready`; `chatShapes` (0.4.0), the chat cards learning from fights reads, is for the page check only.
- `tools/test/unit.mjs`: the unit tests (`node tools/test/unit.mjs`), with `tools/test/stubs.mjs` standing in for Foundry's globals so every script loads; the tests run one after another because they share that stand-in's settings store. `tools/setup/`: page checks run through the bridge's `run_script`. `tools/release-check.py`: the committed zip against the source (run by GitHub on every push, `.github/workflows/tests.yml`).
- `tools/test/packs.mjs` (0.2.1): every creature of PF2e's own packs through the card, `node tools/test/packs.mjs <pf2e repo>/packs/pf2e`; needs a copy of the PF2e repo, so it is run by hand after a PF2e update or a change to `facts.mjs`.
- `scripts/ids.mjs` also holds `esc` and `safeKey`, used by every file (one copy each).
- `NOTICE.md`: the licence notice of PF2e Recall Knowledge Assistant, whose code parts of `rules.mjs`, `lore.mjs` and `roll.mjs` adapt (the notice is in those files too).

## Data
- World setting `cards` (hidden): `{ [kind]: card }`. A kind is the creature's compendium source (unless the creature was renamed away from it; "Elite " and "Weak " don't count), else its world actor's uuid, made safe for a key (`kindOf` in `store.mjs`); the actor flag `angel-recall-knowledge.kind` overrides it ("own", or a key to share). The actor flag `none` (this module's scope) keeps a creature off the cards for players (`offCards`). A card: `name`, `img`, `ref` (an actor uuid to draw it from), `identified`, `known` (`{ section: "all" | [line ids] }`), `src` (its compendium entry: a shared card is drawn from it when the world actor `ref` is gone), `lies` (`{ section: { lines: [{ id } | { text }], by, wrong } }`: `{ id }` a true line the party knew, `{ text, type }` a made-up one, `type` the damage type for weaknesses and resistances; since 0.4.0 also `line` and `types` or `spells`, the attack or spell list a made-up line is about and what it says of it, and `of` on the lie: the section's line ids of the creature it was told of, so what only another of the kind has never crosses it out), `chars` (`{ actor id: { name, failAt, crit, tries, lastAt } }`, world-time seconds), `lore` (the GM's text), and since 0.2.0 `seen` (`{ section: [{ id, text, desc? }] }`: the lines the party knows, in words, so the card can be drawn without its creature), `total` (`{ section: number of lines }`, for the counts) and `head` (the line under the name, once identified). Since 0.4.0 `sight` (`lines`: `{ section: [line ids] }`, lines learned whole by watching a fight, also in `known`; `parts`: `{ section: { [line id]: part } }`, lines only partly seen, a part being `{ name, ranged, types }` for attacks, `{ spells }`, `{ type, label, value }` for weaknesses, `{ type, label, n, exact }` or `{ type, label, immune }` for resistances; `plain`: `{ weak, resist: [types] }`, damage that landed with nothing to it, for later lies only) and `clues` (`{ ac, fortitude, reflex, will, hp: [{ k, lo, hi }] }`: ranges, one for each different true number, `k` a hash of it). The data version is `v` (3 since 0.4.0); older cards are brought up once by `migrateCards` (rules.mjs), on the active GM's page at `ready`.
- World setting `fights` (shown, on by default): learn from fights. Combat flag `hp` (this module's scope, 0.4.0): `{ [token id]: { dealt, last, clean } }`, the damage the table saw each creature take in that fight; it goes with the fight.
- Which card a creature uses is settled on the active GM's page (the `kind` flag) when its token is made or its scene is shown (again on a rename or copy, `kindAuto`), and for good at its first use or a GM tools choice (`kindBy`, which a copy keeps); a page that can't read the compendium entry's name never guesses that a creature shares it.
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
| asking | `docs/features/asking.md` | scripts/rules.mjs, scripts/roll.mjs, scripts/lore.mjs, scripts/store.mjs | 19 |
| card | `docs/features/card.md` | scripts/card.mjs, scripts/sections.mjs, scripts/facts.mjs, scripts/style.mjs, scripts/place.mjs | 24 |
| fights | `docs/features/fights.md` | scripts/sight.mjs, scripts/watch.mjs | 16 |
| module | `docs/features/module.md` | scripts/main.mjs, scripts/ids.mjs, scripts/shapes.mjs, module.json, tools/test/unit.mjs, tools/test/stubs.mjs, tools/test/packs.mjs, tools/setup/calendar-off.js, tools/setup/shapes.js, tools/release-check.py, .github/workflows/tests.yml | 6 |
| ways-in | `docs/features/ways-in.md` | scripts/entry.mjs, scripts/list.mjs | 9 |
<!-- feature-index:end -->
