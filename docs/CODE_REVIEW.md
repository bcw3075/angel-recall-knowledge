# Code review of Recall Knowledge (2026-12-11)

Rhea, 2026-12-11: "look for bugs, poorly written code, ways to improve each project... Make these notes that the projects can see and act on." This file is that review for this module.

**How to use this file.** It is a working list, not a release record. Each finding has an id (RK-1, RK-2...), a severity, where it is, what is wrong, why it matters, a suggested fix, and how it was checked. Nothing here has been fixed: the review changed no code and no other file. When a thread fixes a finding, it changes that finding's **Status** line in place (for example `fixed in 0.1.3`), and files the lesson where `guide` says. Line numbers are those of version 0.1.2; search for the quoted code if they have moved.

**State reviewed:** `main` at `7a99199`, version 0.1.2, in a cloud sandbox with Node 22. Nothing on a Foundry server or in any world was touched or read, so nothing here was seen live.

**How it was done.** One reviewer read every file line by line: the README, `docs/DEVELOPING.md`, the four feature docs, the three change records, all twelve files under `scripts/`, the unit tests, the manifest and the tools. Then the repo's own checks were run (results below), and small Node scripts were written, outside the repo, that load the real module files (with Foundry's globals stubbed where a file needs them) and show a fault happening. The "Checked" line of each finding says which it is:

- **read**: the cited lines were read and the fault is plain from the code;
- **proved**: a small Node script against the real module file shows it. "Proved on a stub" means the script fed the real function a made-up creature or page, so the code's behaviour is certain but the shape of PF2e's real data is not.

"To check live" means the code path is real, but whether it bites depends on Foundry or PF2e behaviour that only a live test shows.

**Security and privacy notes are kept privately.** Notes about what a player's page can ask for or read, which messages the module trusts, and text that reaches a window unescaped are not in this public file. They are in the private plan repo; its docs index names the file. A thread fixing things from this list should read that file too.

## Test results (what ran, and what it showed)

| Check | Result |
|---|---|
| The repo's unit tests, `node tools/test/unit.mjs` | all 28 test groups pass. The repo has no `package.json`, so there were no test packages of its own to install |
| The release gate (`gate.py` from the build tools, on a scratch copy at `7a99199`) | PASSED: doc check clean (4 features, 156 names), privacy scan clean (101 words, 0 hits), unit tests pass, zip built |
| The committed zip against the source | all 15 files in `dist/angel-recall-knowledge.zip` are byte for byte the files at `7a99199` |
| Lint (ESLint 9, recommended rules plus a few, installed in a scratch folder) | 0 errors in the module's code, 8 warnings (RK-22). One parse error on `tools/setup/calendar-off.js`, expected: it is a script body, not a module |
| How much code the tests run (c8) | 23% of lines. `rules.mjs` 96%, `sections.mjs` 96%, every other script 0%: no test loads them (RK-6) |
| The repo's whole history (17 commits) | every commit is Rhea's; no word from the private word list and no key, token or password anywhere in it |

## The short list

| Id | Severity | What |
|---|---|---|
| RK-1 | Medium | Two made-up lies can name the same damage type, so the card shows a weakness and a resistance to it side by side |
| RK-2 | Medium | The "still named for its entry" rule is a letters-inside test: a renamed creature can land on an unrelated creature's card |
| RK-3 | Medium | Once its world actor is deleted, a card "kept for good" opens on the wrong creature or not at all |
| RK-4 | Medium | An attack's persistent (or splash, or precision) damage loses that word on the card |
| RK-5 | Medium | "Known" is counted three different ways, and the "What we know" count can give a lie away |
| RK-6 | Medium | The tests load 2 of the 12 script files; the other ten are never run |
| RK-7 | Low | A creature's Lore skills are probably missing from its Skills line |
| RK-8 | Low | An attack effect the module can't name is dropped without a word |
| RK-9 | Low | "Steady numbers" takes off conditions only: a raised shield or a spell's penalty stays, and speeds are not steadied at all |
| RK-10 | Low | An open card goes stale when the creature changes, and "Keep it off the cards" doesn't reach cards already open |
| RK-11 | Low | A GM in a world with no party members has no character to ask with |
| RK-12 | Low | A shared card takes the name, picture and numbers of whichever creature was asked about last |
| RK-13 | Low | GM tool clicks: no word when one fails, two writes for one click, a wrong message after Forget |
| RK-14 | Low | Lore rulings: a yes never lapses, a GM change leaves the popup open, and an error leaves the player waiting 5 minutes |
| RK-15 | Low | Setting the world clock back ends every rest and every harder DC |
| RK-16 | Low | Some "lies" are the truth |
| RK-17 | Low | Spells: uses a day and "at will" are not shown |
| RK-18 | Low | Every try reads the whole creature inside the write queue and rewrites every card |
| RK-19 | Low | Keyboard and screen reader: sections are buttons that hold other buttons, and focus is lost on every redraw |
| RK-20 | Low | The "about" text is cut at 600 letters, mid-word, with nothing to show it was cut |
| RK-21 | Low | Every push to `main` is a release, and the hook that guards it is off in a fresh clone |
| RK-22 | Low | Dead code, and data written that nothing reads |

No High finding: nothing found here loses data or breaks the module in ordinary play.

## Findings

### RK-1 (Medium): two made-up lies can name the same damage type

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); lies already on the card and the section's own truth are excluded from a new lie's damage type (`lieLines`); unit test.
- **Where:** `scripts/rules.mjs:132` and `:138` (the fallback picks in `lieLines`); `:173-182` (`settleLies`).
- **What is wrong:** when a critical failure's lie about weaknesses has no real resistance to turn round, it invents one: a random type from `COMMON_TYPES` that the creature has nothing real about (`present`). The lie about resistances does the same from the same pool. Neither looks at what the other section's lie already says, and `settleLies` only crosses a lie out against a *true* line. So two critical failures on one kind of creature can leave "Weakness: fire 3" and "Resistance: fire 3" both showing as known.
- **Why it matters:** the asking doc promises the opposite: "the card never holds 'Weakness: fire' and 'Resistance: fire' side by side". A player who sees both knows at least one is a lie, which is what rk-12 works to hide. It needs both lies to fall back to an invented type; then it happens about 1 time in 8.
- **Suggested fix:** in `lieLines`, collect the types every lie on the card already names (active or crossed out), `Object.values(card.lies).flatMap(l => l.lines)`, and leave them out of both fallback picks, next to `present`. Add a unit test: one non-invertible resistance, no weaknesses, both lies with a fixed `rng`, and assert the two types differ. Then the doc's sentence is true.
- **Checked:** proved. With a creature whose only resistance can't be inverted and `rng = () => 0`, both sections showed fire; with `Math.random`, 2,555 of 20,000 pairs matched (12.8%).

### RK-2 (Medium): the name rule is a letters-inside test

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); whole-word match on the plain name (`namedFor`); unit test.
- **Where:** `scripts/store.mjs:22` (`plainName`) and `:32` (the `includes` test in `kindOf`).
- **What is wrong:** a creature shares its compendium entry's card when its name still *contains* the entry's name. `includes` matches letters anywhere, not whole words. A creature made from an entry called "Rat" and renamed "Pirate Captain" shares the Rat card (pi-**rat**-e); one made from "Ooze" and renamed "Boozer the Brute" shares the Ooze card.
- **Why it matters:** the renamed creature is meant to get its own blank card. On the shared card, every section the party already learned about the plain creature shows as known for the renamed one, with the renamed one's own name and numbers, the first time anyone opens it. `settleKind` then keeps that choice for good as the `kind` flag. It only bites when the entry's name is short enough to hide inside another word, so it is rare, but when it happens it hands the party a boss's stat block.
- **Suggested fix:** match whole words: build the test as a word-boundary match of the entry's name (`\b` each side, the name escaped), still after `plainName` strips "Elite " and "Weak ". "Goblin Warrior A" and "Elite Goblin Warrior" still share; "Pirate Captain" does not. Add `kindOf` cases to the tests (RK-6 says how to load `store.mjs` in Node).
- **Checked:** proved on a stub (`fromUuidSync` answering made-up entries): "Giant Rat A" and "Elite Giant Rat" share, "Lord Vex" gets its own card, "Pirate Captain", "Strategist Morat" and "Boozer the Brute" share the plain entry's card.

### RK-3 (Medium): once its world actor is deleted, a card opens on the wrong creature or not at all

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); the card keeps what the party learned as text (`seen`, `total`, `head`) and opens from it when its creature is gone, saying so; a renamed creature's card is never drawn from the plain one. Unit tests; the player's page view is to check live (u-6).
- **Where:** `scripts/card.mjs:42-48` (`openKind`); `scripts/store.mjs:140-141` and `:218` (what a card keeps: `name`, `img`, `ref`, `src`); no `deleteActor` hook anywhere.
- **What is wrong:** a card stores which sections are known, not what they say. To draw it, the module reads the creature again from `card.ref` (the world actor last asked about), else from `card.src` (the compendium entry that actor came from). Many GMs delete imported monsters after a fight. Then, from "What we know" or a chat card's button:
  - **a renamed creature with its own card** (a boss made from a plain creature) still has the plain entry as its `src`. Its card opens on the plain creature: the title and every "known" section show the plain creature's name and numbers, as if that were what the party learned about the boss;
  - **a creature with no compendium source** (homebrew) has nothing left to read: the list still shows it, and a click answers "That creature's sheet isn't in this world any more";
  - **a shared compendium card** falls back to `src` correctly. The GM's page can load that. Whether a player's page can load an actor from a bestiary pack depends on the pack's ownership for players: **to check live**. If it can't, players lose every such card when the world actor goes.
- **Why it matters:** rk-6 says cards are kept for good, and "What we know" is where the party looks things up between sessions, which is when old actors have been tidied away. The first case shows wrong facts with no sign that anything is off.
- **Suggested fix:** keep the learned text on the card. When a section becomes known (and when the GM uses Show), store that section's lines (`text`, and `html` for abilities) with the card, and let `openKind` draw from that copy when `ref` doesn't resolve, with a line saying the sheet is gone and the numbers are as last seen. Only fall back to `src` for a card whose key *is* that source (a shared card). Cheaper first step: on `deleteActor`, if any card's `ref` is that actor, repoint `ref` to another world actor of the same kind or clear it, and whisper the GM that a card lost its sheet.
- **Checked:** proved on a stub for the first two cases: a card named "Lord Vex" with a dead `ref` and a goblin entry as `src` opened on "Goblin Warrior"; a homebrew card with a dead `ref` gave the warning. Read for the rest: nothing in `scripts/` listens for an actor being deleted.

### RK-4 (Medium): persistent, splash and precision damage lose that word

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); damage keeps its category ("1d6 persistent fire"); the data shape was read live on PF2e 8.7.2; unit test.
- **Where:** `scripts/facts.mjs:79` (reads `d.damage` and `d.damageType` only); `scripts/sections.mjs:51-53` (`damageText`).
- **What is wrong:** each of an NPC strike's damage rolls has a category beside its formula and type (PF2e uses it for persistent, splash and precision damage). The card reads the formula and the type and drops the category, so "1d8+4 piercing plus 1d6 persistent fire" reads "1d8+4 piercing plus 1d6 fire".
- **Why it matters:** this is the card telling the party something false about a creature they rolled well on. Persistent damage is a different threat from a one-off hit.
- **Suggested fix:** carry `category` through: `{ formula, type, category }` in `facts.mjs`, and in `damageText` put the word before the type when it is set ("1d6 persistent fire"). The attack lie's type swap (`rules.mjs:150`) keeps the category. One live read of a strike with persistent damage settles the field's name; add it to the facts page check.
- **Checked:** proved on a stub: a made-up strike with a second roll marked persistent came out as "Melee Jaws +9, 1d8+4 piercing plus 1d6 fire plus Grab". The field name `category` is from the reviewer's knowledge of PF2e's data, not read live.

### RK-5 (Medium): "known" is counted three ways, and one count can give a lie away

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); one count (`partyState`) for the GM's view, the list and the player's card; unit test.
- **Where:** `scripts/list.mjs:13-14` (`rowsFor`); `scripts/card.mjs:155-167` (`gmSection`) and `:217` (the GM tools' count); `scripts/rules.mjs:96-108` (`sectionView`, what players see).
- **What is wrong:** three places answer "does the party know this section?" differently.
  1. Players' cards (`sectionView`): known when the section is `"all"`, when it holds an active lie, or when every line was learned one at a time.
  2. "What we know" (`rowsFor`): `known` counts `"all"` or an active lie; `partial` counts any section with a list of lines. A section that has one line from a critical success *and then* a lie is counted in both. A section whose lines were all learned one by one counts as "in part" though the card says Known.
  3. The GM's view: "Party knows" and the count in GM tools use `sectionAll` only. A section learned line by line reads "Party knows part" and is left out of the count, and it gets a "Show to the party" button, never "Hide from the party".
- **Why it matters:** (2) is a tell. A player whose card shows two sections Known reads "Known: 2 of 11 sections, 1 in part" in the list: the extra "in part" is the section that holds the lie. (3) misleads the GM about what her players see, and leaves no one-click way to hide lines learned one at a time (Show, then Hide, works).
- **Suggested fix:** one helper in `rules.mjs`, for example `partyState(card, section)` giving `"all" | "partial" | "hidden"` exactly as `sectionView` does, used by all three. `rowsFor` then needs the sections, or a small count stored on the card when it changes; the simplest is to store `knownCount` and `partialCount` on the card inside `applyAttempt` and the GM edits, from that one helper. Offer Hide whenever the state isn't `"hidden"`.
- **Checked:** proved. A card with `known.weaknesses = ["w-fire"]` and an active lie there gave `known: 2, partial: 1`; a card with both weakness lines learned one by one gave `known: 1, partial: 1` in the list, state `"all"` on the player's card and `false` from `sectionAll`.

### RK-6 (Medium): the tests load 2 of the 12 script files

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); `tools/test/stubs.mjs` lets the unit tests load every script; every test runs and the run fails at the end; GitHub runs them on every push.
- **Where:** `tools/test/unit.mjs:5-6` (imports only `sections.mjs` and `rules.mjs`); `:8` (the runner); `:21-23` (the licence check).
- **What is wrong:**
  - The other ten files (`store.mjs`, `card.mjs`, `facts.mjs`, `list.mjs`, `lore.mjs`, `entry.mjs`, `roll.mjs`, `main.mjs`, `style.mjs`, `ids.mjs`) are only syntax-checked. Their logic (which card a creature gets, who may try, what the GM's edits do, how a creature is read, the list's counts) is never run. Overall the tests run 23% of the lines.
  - Inside `rules.mjs` the lies about resistances, senses and skills are never run (lines 134-138, 152-156), which is where RK-1 and RK-16 sit.
  - The runner `t()` rethrows at the first failure, so one broken test hides every later one.
  - The licence check covers `rules.mjs` and `lore.mjs`; `roll.mjs` also follows the Assistant's code and carries a short credit pointing at them, which nothing checks.
- **Why it matters:** every finding in this file outside `rules.mjs` is in code no test touches, and the live checks are run by hand only for what a change touched. A wrong card key or a dropped damage word passes the gate today.
- **Suggested fix:** this review's proof scripts show the Foundry-side files load fine in plain Node once a handful of globals exist. Add `tools/test/stubs.mjs` (about 15 lines: `foundry.utils.escapeHTML`, a bare `ApplicationV2` class, `Hooks`, `CONFIG.PF2E` tables, `game` with `i18n`, `users`, `settings`, `time`; a DOM from `jsdom` only if `facts.mjs` is tested, which would be the repo's first package, so ask Rhea first, or replace `plain()` with a small pure function). Then test `kindOf` (RK-2), `rowsFor` (RK-5), `handleAttempt`'s refusals and `handleEdit`'s operations against a fake settings store, and `readFacts` on a stub creature (RK-4, RK-8, RK-9). Make `t()` collect failures and exit non-zero at the end. Add the three missing lie cases.
- **Checked:** proved. c8 with `--all`: 23.02% of lines; `rules.mjs` 96.17%, `sections.mjs` 96.46%, the rest 0%.

### RK-7 (Low): a creature's Lore skills are probably missing from its Skills line

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); Lores read from the prepared skills (`lore: true`, read live), untrained added skills left out; unit test.
- **Where:** `scripts/facts.mjs:94-95`.
- **What is wrong:** the Skills line is built from the keys of the actor's saved `system.skills`. In PF2e a creature's Lore skills ("Sailing Lore +8") are lore items on the actor, not keys there, so they would not be listed. The prepared `actor.skills` does carry them (the card's own asking side finds a character's Lores that way, `card.mjs:201`).
- **Why it matters:** a party that learns "Skills" gets an incomplete list, and a creature's Lore is often the flavourful part.
- **Suggested fix:** list from the prepared `actor.skills`: every entry with a rank or a base above untrained, Lores included, still passed through `steady`. One live read of a creature with a Lore skill settles the shape.
- **Checked:** proved on a stub (a creature with Athletics saved and a Lore only in `actor.skills` listed Athletics alone). Where PF2e keeps an NPC's Lore is from the reviewer's knowledge, not read live.

### RK-8 (Low): an attack effect the module can't name is dropped

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); an unnamed effect shows its slug; unit test.
- **Where:** `scripts/facts.mjs:66` (`effectName`); `:11` (`loc`).
- **What is wrong:** `effectName` tries an item on the actor with that slug, then PF2e's table, then `?? e` to fall back to the slug itself. But `loc(undefined)` returns `""`, and `""` is not nullish, so the last fallback never runs. An effect with no item and no table entry becomes an empty string, and `attackText` filters empties out.
- **Why it matters:** a homebrew strike "plus Venom" whose effect has no matching item shows no "plus" at all, with no warning to the GM.
- **Suggested fix:** use `||` for the last two steps: `item?.name || loc(table[e]) || e`.
- **Checked:** proved on a stub: effects `grab` and a made-up slug came back as `["Grab", ""]`.

### RK-9 (Low): "steady numbers" takes off conditions only

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); conditions and modifiers from effect or condition items are taken out (the modifier's `source` is the effect item's uuid, read live 2026-12-18), speeds included; unit tests.
- **Where:** `scripts/facts.mjs:20-21` (`condPart`, `steady`); `:38-52` (`speedsOf`).
- **What is wrong:** the card's numbers are meant to be "what it is, not how it is doing right now". `condPart` removes modifiers whose slug is a PF2e condition. Modifiers from anything else that is temporary stay in: a raised shield, cover, a spell effect's status penalty. Speeds are read as prepared and never steadied, so a creature slowed by a spell shows the slower speed.
- **Why it matters:** two players opening the card at different moments of a fight can read different ACs for the same creature. Small, and the decision as written only promises conditions.
- **Suggested fix:** decide the rule once and write it in the card doc. A wider rule that is still simple: also drop any modifier whose `type` is `status` or `circumstance` and whose source is not one of the creature's own items. Do the same for speeds from the speed statistic's modifiers. Needs a live read of where such a modifier's source shows.
- **Checked:** proved on a stub: AC 18 with frightened -2, a raised shield +2 and a spell's -1 read 19 (the condition removed, the other two kept).

### RK-10 (Low): an open card goes stale, and "Keep it off the cards" doesn't reach open cards

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); an open card redraws when its creature or items change (debounced, HP-only changes skipped) and closes on players' pages when kept off the cards.
- **Where:** `scripts/card.mjs:82-88` (`this.facts` is read once per window); `:294-299` (`setOff`); `scripts/main.mjs:41-51` (no hook there, or anywhere, for an actor or its items changing); `scripts/list.mjs:11-19`.
- **What is wrong:** a card window reads the creature when it first draws and again only when the GM's Lore text changes. Nothing listens for the actor changing, so a card left open shows the old numbers after the GM edits the creature or makes it elite. When the GM ticks "Keep it off the cards", players who already have that card open keep it, and it stays in their "What we know" list (a click there then warns).
- **Why it matters:** the tick is for a disguised or secret creature; the GM expects it to vanish from players' screens when she ticks it.
- **Suggested fix:** on `updateActor` (and `updateItem`, `createItem`, `deleteItem` for an actor with an open card): clear `facts` on that kind's window and redraw; if the actor is now off the cards and the user isn't a GM, close the window. In `rowsFor`, drop rows a player can't open.
- **Checked:** read.

### RK-11 (Low): a GM with no party members has no character to ask with

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); a GM with no party members asks with the player-owned characters.
- **Where:** `scripts/card.mjs:52-61` (`characters`).
- **What is wrong:** a player without a party falls back to the characters they own. A GM never does: her list is the party's members, plus characters among her controlled tokens. In a world whose party actor is empty or missing she gets "You have no character to ask with" unless she first selects a character's token.
- **Why it matters:** the module is also used in another GM's world, where the party actor may not be kept up. The GM is the one who tests and demonstrates the card.
- **Suggested fix:** for a GM with an empty party, list every character that has a player owner. Drop line 59 while there: it repeats line 60.
- **Checked:** read.

### RK-12 (Low): a shared card takes after the last creature asked about

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); a shared card names itself after the creature it was made from, not the last one asked about (`prefer`).
- **Where:** `scripts/store.mjs:140-141`.
- **What is wrong:** every try overwrites the card's `name`, `ref` and (from a token) `img` with the creature just asked about. On a card shared by several world actors (a plain one, an elite copy, "Goblin Warrior Sergeant"), "What we know" then shows the last one's name and picture, and opening the card from the list shows that one's numbers.
- **Why it matters:** elite and weak sharing a card is a recorded decision; this is the side effect nobody chose. The party's entry for "Goblin Warrior" can be titled after, and show the numbers of, a tougher variant met once.
- **Suggested fix:** keep the first name unless the new actor's name equals the compendium entry's name (prefer the plain one); likewise prefer a `ref` whose actor has no elite or weak adjustment. Or keep `ref` per try and let the list open the plain entry from `src` first.
- **Checked:** read.

### RK-13 (Low): GM tool clicks give no word when they fail

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); GM tool clicks go through one request wrapper that says when they fail; an edit on a creature with no card makes it in the same write; unit test.
- **Where:** `scripts/card.mjs:274-281` (`gmEdit`), `:284-305` (`setKind`, `setOff`, `saveLore`); `scripts/card.mjs:42-48` (`openKind`).
- **What is wrong:**
  - `gmEdit` ignores the answer to its request. If the active GM's page doesn't answer (30 seconds) or refuses, the button just does nothing.
  - These handlers are `async` and called without a catch; when this page is the active GM, an error inside the edit becomes an unhandled promise rejection with nothing on screen.
  - On a creature with no card yet, any GM edit first asks for an empty card and then edits it: two writes of the whole setting. "Forget" on such a creature creates the card to delete it.
  - After Forget, old chat cards' "Open the card" buttons answer "That creature's sheet isn't in this world any more", which is not what happened.
- **Why it matters:** a second GM (not the active one) pressing Unlock during a fight can't tell a slow page from a refused edit.
- **Suggested fix:** one wrapper, `gmRequest(...)`, that awaits, catches, and shows `ui.notifications.warn` with the reply's text or "The GM's page didn't answer". Let the edit operation create the card itself inside the same write when it is missing (and skip that for `forget`). In `openKind`, say "That card was forgotten" when there is no card.
- **Checked:** read.

### RK-14 (Low): Lore rulings have loose ends

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); rulings lapse after 10 minutes, a waiting question is cancelled when the GM's page leaves, one open question per player, refused at once for a creature the player can't ask about.
- **Where:** `scripts/store.mjs:100-101` (`grants`); `scripts/lore.mjs:58-66` (`promptData`), `:93-95` (`onUserConnection`), `:109-123` (the request handler).
- **What is wrong:**
  - A GM's yes is kept in `grants` until that player rolls with it. It records `at` but nothing reads it: a player who closes the roll dialog keeps a ruling that never lapses (until the GM's page reloads). The doc says a yes is good for one roll; it doesn't say for how long.
  - When the active GM changes while a question is open, the player's side gives up ("No GM is online") but sends no cancel, so the first GM's popup stays open and its answer goes nowhere.
  - The handler is `async` with no catch. If reading the creature throws, the player sees "Waiting for the GM" for the full 5 minutes.
  - A creature with no identification DCs gives a popup offering "Easy (DC 0)": `dcFor(null, step)`.
- **Why it matters:** each is rare; together they are the kind of thing that confuses a table for a minute mid-fight.
- **Suggested fix:** drop a grant older than, say, 10 real minutes when it is looked up; send `loreCancel` from `onUserConnection`; wrap the handler in try/catch and answer "unavailable" on error; refuse the request up front when `baseDC` is `null`.
- **Checked:** read.

### RK-15 (Low): setting the world clock back ends every rest

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); time since a try never goes below zero; unit test.
- **Where:** `scripts/rules.mjs:64-70` (`charState`).
- **What is wrong:** a rest and a harder follow-up DC hold only while `now - then` is between 0 and 600 seconds. If world time is set to before the failed try (a calendar correction, a "rewind"), the difference is negative and both end at once.
- **Why it matters:** harmless most days; surprising after the GM fixes the date. Locks are not affected.
- **Suggested fix:** treat a negative difference as zero elapsed (`Math.max(0, now - t)`), so a rest set at 1000 still has its 10 minutes when the clock reads 900.
- **Checked:** proved: a failure at world time 1000 is resting at 1060 and free at 900.

### RK-16 (Low): some "lies" are the truth

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); resistances, a single speed and traits always find a false line; a lie with nothing false is recorded as the truth; unit test.
- **Where:** `scripts/rules.mjs:137` (resistances with nothing hidden), `:154` (speed), `:157-161` (traits), `:163` (sections left out).
- **What is wrong:** a critical failure after identification always counts as a lie: the character is locked and the GM's whisper says "told a lie". But the lie can equal the truth:
  - on a section the creature has nothing in (no resistances and no weakness to turn round, no abilities, no spells), the lie is "Nothing notable", which is true. Weaknesses is the exception: it always invents one;
  - the speed lie keeps only the first speed, so a creature with one speed gets its real speed;
  - the traits lie adds one false trait; when every false trait is already real it adds none.
- **Why it matters:** the GM is told the party believes a lie when they believe the truth, and the section is marked as holding a lie, which keeps a critical success's extra line out of it. No harm to the party.
- **Suggested fix:** either make these lies false (a made-up resistance, as weaknesses does; a speed 5 or 10 feet off; skip to another kind of false trait), or have `applyAttempt` notice a lie whose lines equal the truth and report it to the GM as "nothing false to say" without marking the section. The first is closer to rk-7.
- **Checked:** proved for all three (empty resistances gave `lines: []` with outcome `lie`; one-speed creature "Speed 25 feet" both ways; traits identical).

### RK-17 (Low): spells show no uses a day or "at will"

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); innate spells show their uses a day, "(×3)"; unit test.
- **Where:** `scripts/facts.mjs:83-90`.
- **What is wrong:** a spellcasting entry is read as name, DC, attack and spell names by rank. An innate spell's "at will", "constant" or "3 a day" is not read, so the card lists the name alone.
- **Why it matters:** for many creatures the at-will and constant spells are the tactically important ones, and the printed stat block shows them.
- **Suggested fix:** read each spell's uses and frequency for innate entries and add the usual words after the name. Needs a live read of where PF2e keeps them on an NPC's spell.
- **Checked:** read (the code reads none of it). PF2e's field names not checked.

### RK-18 (Low): every try reads the whole creature inside the write queue

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); a try reads the creature outside the write queue, without enriching text.
- **Where:** `scripts/store.mjs:66-76` (`mutate`), `:145` (`readFacts` inside it); `scripts/facts.mjs:62-65` (an `await` per ability); `scripts/main.mjs:15` (the setting's `onChange`).
- **What is wrong:** each try enriches every ability's description one after another while holding the single write queue; then the whole `cards` setting (every card ever made) is saved and sent to every page, and every open card and list redraws on every page. A player's own card also enriches every ability on opening, though it shows only the known ones.
- **Why it matters:** fine at one table today. It grows with every kind of creature met, for good (rk-6), and a second try queued behind a slow first one waits on text that the try doesn't need.
- **Suggested fix:** read the facts before entering `mutate` and enrich with `Promise.all`; `applyAttempt` needs line ids and the IWR numbers, not the enriched HTML, so a light `readFacts(actor, { enrich: false })` is enough on the GM's page. If the setting ever feels slow, split it: one setting key per kind, or a journal page per kind.
- **Checked:** read.

### RK-19 (Low): keyboard and screen reader

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); each section's question is a real button with focus kept across redraws.
- **Where:** `scripts/card.mjs:143` and `:168` (a `section` with `role="button"` and `tabindex="0"` that contains `details`, buttons and a textarea); `:93-107` (`_replaceHTML`).
- **What is wrong:** a button that holds other controls is announced badly by screen readers and is not valid ARIA. Every click redraws the whole window with `innerHTML`, which drops keyboard focus: after picking a section with Enter, focus is back at the top of the window. Only the Lore textarea's focus is restored.
- **Why it matters:** the module already takes care here (labels, `aria-pressed`, Enter and Space on sections); this is the remaining gap for anyone playing by keyboard.
- **Suggested fix:** put a real `<button class="rk-ask">` in each section's heading as the thing that asks, and drop the role from the section. In `_replaceHTML`, remember what had focus (`data-sec`, `data-choice`, `data-roll`) and focus it again after the redraw, as is done for the textarea.
- **Checked:** read.

### RK-20 (Low): the "about" text is cut mid-word

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); cut at a sentence end with "…"; unit test.
- **Where:** `scripts/facts.mjs:99`.
- **What is wrong:** the creature's public notes are cut with `.slice(0, 600)`: mid-word, mid-sentence, no ellipsis.
- **Suggested fix:** cut at the last sentence end (or the last space) before 600 and add "…" when anything was cut.
- **Checked:** proved (a 654-letter note came back as exactly 600 letters ending inside a word).

### RK-21 (Low): every push to `main` is a release

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); `tools/release-check.py` (run by GitHub on every push) fails a push whose committed zip isn't the gate's build of that tree. It detects, it can't prevent: releases from GitHub's Releases need Rhea.
- **Where:** `module.json` (`manifest` and `download` are raw files on `main`); `tools/githooks/pre-push`.
- **What is wrong:** Foundry installs whatever `main` holds. The only guard is the `pre-push` hook, and `core.hooksPath` is set by `guide start`: a fresh clone that never ran it has no hook (this review's clone had none). Nothing on GitHub's side checks that the pushed tree is one the gate stamped.
- **Why it matters:** a thread that edits code and pushes without `guide start` ships to both worlds on their next update check.
- **Suggested fix:** as EB-16: a small GitHub Action on `main` that fails loudly when `module.json`'s version and the zip's contents disagree with the source, or move `download` to tagged release zips so `main` can move without shipping.
- **Checked:** read; `git config core.hooksPath` was empty in the review's fresh clone.

### RK-22 (Low): dead code, and data nothing reads

- **Status:** fixed in 0.2.0 (2026-12-18, record docs/changes/0.2.0.md); dead code and unused data removed; old cards migrated once (`v` 2).
- **Where and what:**
  - `scripts/card.mjs:113` and `:119`: `const id = ...` then `void id;`. Unused.
  - `scripts/card.mjs:132`: `let body = ""` is always overwritten.
  - `scripts/card.mjs:59`: repeats line 60's filter.
  - `scripts/lore.mjs:90`: `loreWaiting` is exported and never used.
  - `scripts/entry.mjs:63`: unused `e` in a catch.
  - Written and never read: a lie's `wrongAt` and `at`, a character's `critAt`, a grant's `at`, a card's `v`. (`show` and `showAll` in `store.mjs:199` and `:204` set `wrong` without `wrongAt`, so the field isn't even consistent.)
  - `async` functions with no `await`: `entry.mjs:73`, `list.mjs:23`, `lore.mjs:58`, `store.mjs:183`, `store.mjs:218`. Harmless; listed for the lint record.
- **Suggested fix:** delete the first five. For the stored fields, either use them (show "crossed out 2 days ago" to the GM; lapse a grant by `at`, RK-14) or stop writing them. Keep `v`: see "Holding up through updates" below.
- **Checked:** read, and reported by the lint run.

## Holding up through Foundry and PF2e updates

The module leans on names in PF2e and PF2e HUD that are not promised to stay. Today a renamed one fails quietly: the card shows less, or the HUD's button goes back to its own roll. All are read today, none was checked live in this review.

- PF2e: `actor.identificationDCs` (`standard.dc`, `lore[0]`, `lore[1]`, `skills`); `game.pf2e.actions.get("recall-knowledge").use` and its `results[0].roll`; a feat's `flags.pf2e.rulesSelections.assurance`; `actor.system.actions` strikes with `totalModifier`; `system.movement.speeds` (the older `attributes.speed` is still read as a fallback); the `CONFIG.PF2E` tables for traits, sizes, languages, conditions, weakness and resistance types.
- PF2e HUD: the selector for its Recall Knowledge button, `data-statistic`, `data-actor-uuid`, `data-hud="persistent"`, and its client settings `persistent.selection` and `persistent.savedActor` (`scripts/entry.mjs:37-66`).
- `wrapAction` replaces `action.use` by assignment (`scripts/entry.mjs:69-83`). Another module doing the same, or PF2e making the action read-only, changes who runs first.

**Suggested:** one start-up check on the GM's page, `checkShapes()`, that looks for each of these names once and, when one is missing, writes a single console warning and one notification naming it ("Recall Knowledge: PF2e's X has moved; the card may show less"). Add the same list as a page check script in `tools/setup/`, so a build chat sees it after a PF2e update before any player does.

**The saved data has a version nobody reads.** Every card carries `v: 1`. When the card's shape changes (RK-3's stored text, RK-5's counts), add a small `migrate(cards)` that runs once on the active GM's page at `ready` and raises `v`, so old cards keep working.

**The manifest** says Foundry `minimum: "14"`, `verified: "14.371"`, and PF2e `minimum: "8.7"` with no verified version. Add PF2e's verified version at each release, so a later reader can tell which PF2e the live checks ran on.

## Structure

- `card.mjs` builds all its HTML as template strings on lines up to 600 characters wide. The section wrapper is written twice, word for word (`:143` and `:168`). Pull it into one `sectionShell(s, status, body, bar)` and break the long templates over lines; reviewing a diff of a 600-character line is slow and error-prone.
- `esc` is defined four times (`store`, `card`, `list`, `lore`), and the "safe key" replace three times (`store.mjs:35`, `:44`, `card.mjs:234`). Put both in `ids.mjs`.
- `rowsFor` is pure, but `list.mjs` can't be imported without Foundry because the window class is declared at the top level. Moving `rowsFor` (and RK-5's helper) into `rules.mjs` makes it testable today.
- The whole stylesheet is a string in `style.mjs`. That works, and keeps the zip simple; a `styles` entry in `module.json` with a real `.css` file would let the browser cache it and an editor lint it.
- All text is English in the code. Fine for this table; a `lang/en.json` would be the first step if that ever changes.

## Performance

Nothing slow was found for one table. The two things that grow are in RK-18 (the whole `cards` setting rewritten and broadcast on every change; facts read inside the write queue). `updateWorldTime` is already debounced, and the clock redraw is skipped unless a rest or a DC step changed, which is right.

## Already recorded (not new)

These are in the repo's own docs and are listed so nobody reports them twice.

- Elite and weak share the plain creature's card (module skill and `store.mjs` comment).
- The likelihood words bracket the DC (asking doc).
- Not built yet: the check-first setting (rk-9), a per-kind DC adjust, another skill at an adjusted DC, Assurance with a Lore, abilities that change the degree (Unmistakable Lore, Dubious Knowledge), hazards, the Encounter Builder filling the Lore (asking doc, Open items).
- u-2, open: a feat's or ancestry's own bonus to Recall Knowledge not seen live (`docs/unverified.md`).
- The roll is kept secret by Rhea's decision (0.1.1).
- Review items r-3, r-7 and r-11 of 0.1.1, as its change record leaves them.

## What was checked

- Every file in the repo at `7a99199`, read line by line.
- The unit tests, the release gate, the doc check, the privacy scan, the zip against the source, lint, and test coverage (table above).
- The whole git history for private words and secrets.
- Small proofs against the real module files for RK-1, RK-2, RK-3 (two cases), RK-4, RK-5 (two cases), RK-7, RK-8, RK-9, RK-15, RK-16 (three cases) and RK-20, and one more recorded in the private notes.

## What was not checked

- **Nothing live.** No Foundry server, no world, no browser. Every finding marked "to check live" (RK-3 in part, RK-4, RK-7, RK-9's fix, RK-17) needs one read of real PF2e data before its fix is written.
- The look of the card (the blur, the layout, the styles in `style.mjs` were read, not rendered).
- PF2e's and PF2e HUD's current code: the names listed under "Holding up through updates" were taken from this module's code and docs, not compared with those projects' sources.
- The build tools themselves (`foundry-mod-tools`) have their own review.
- The design: whether the rules are the right rules (what a success shows, how lies work) is Rhea's, and was not judged; only whether the code does what the docs say.
