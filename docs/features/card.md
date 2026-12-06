---
feature: card
files: [scripts/card.mjs, scripts/sections.mjs, scripts/facts.mjs, scripts/style.mjs]
functions: []
dependsOn: [asking]
since: 0.1.0
---
The card window: the creature's whole stat block, every section the party hasn't learned blurred; the player's view, the GM's view and the asking side.

## Decisions
- **The blurred stat block** (rk-2, Rhea 2026-12-04, 11:53 PM: "it displays the creature's card, but heavily blurred out and then you can click on a section to unblur it"). Clicking a section is the question. Each hidden section is the same fixed-size smudge, drawn without the real text under it, so the blur can't be counted or read.
- **Each section says what it holds** (0.1.2, Rhea 2026-12-05, 9:35 PM, choosing this over a player's idea to roll first and then choose: "Pick first, clearer section names"; the player at the table couldn't find saves under Defences): a short grey line beside each section's name (`SECTION_HINTS` in sections.mjs: "AC, saves, HP" and so on), also in the asking panel's "Asking about" line and the section's aria-label. The same words for every creature, so they give nothing away.
- **Exact numbers** once revealed (rk-4, 11:55 PM: "Exact numbers is fine for this").
- **One shared card per kind, kept for good** (rk-6, 2026-12-05, 12:00 AM): what anyone learns shows on every player's card, at every later meeting.
- **The look and flow of the sample canvas** (Rhea, 2026-12-04, 11:59 PM: "I do like this"): parchment card on the left, the asking side on the right.
- **The sections** (Angel's, from the rules' examples, E1 in the design doc): what it is, defences, weaknesses, resistances and immunities, abilities, reactions, attacks, spells, senses and movement, skills and languages, Lore. Every creature gets all eleven in the same order, so their number says nothing; an empty one reads "Nothing notable" once known.
- **The GM's view** (rk-8): everything visible, a tick on what the party knows, grey for what it doesn't, each section's party status, a lie and its Clear button, Show to / Hide from the party, the Lore section to type into, and "See it as the players do".
- **One card per kind; the numbers are the creature's own:** an elite or weak creature shares the plain one's card, and the card shows the numbers of whichever creature it was opened for (Angel's call after the 0.1.0 review; a lie keeps the numbers it was made with).
- **A renamed creature gets its own card** (Fable pass, Angel's call): a creature whose name no longer contains its compendium entry's (a boss made from a plain creature, "Lord Vex") has its own card; "Goblin Warrior A" (Encounter Builder's copies) and "Elite Goblin Warrior" share the plain one's. The GM tools say which card a creature uses and switch it ("Give it its own card", "Share the … card"), a flag on the world actor (`kind`). The GM's page writes that flag the first time a creature's card is used (`settleKind`), so renaming it later doesn't move it, and every page reads the same card even when a player's page can't see the compendium.
- **Kept off the cards** (Fable pass): a GM tick on a creature (disguised, secret, a mimic) makes it act exactly like a non-creature for players: no card, PF2e's own roll, the same warning as for loot.
- **Show everything** (Fable pass): one GM press for a creature the party already knows well (every section and the name).
- **Steady numbers** (Fable pass, read live): the card shows what the creature is, not how it is doing: conditions (frightened, off-guard) are taken back out of AC, saves, Perception, skills, strikes and spell DCs; elite and weak stay in, strikes included.
- **The name** shows to players only once the creature is identified (any success); until then "Unknown creature", "Level ?".

## How it works
- `openCard({ token | actor, roller, statistic })` keeps one window per kind (`apps`), redrawn when the `cards` setting changes. `_renderHTML` reads the creature's facts once (`readFacts`; again when the GM's Lore changes) and builds the sections (`buildSections`); `sectionView` (rules.mjs) says what a player sees of each.
- An ability's or reaction's text is PF2e's description, enriched with `secrets: false`, under a `details` line; clicking inside it doesn't ask.
- A redraw keeps the scroll of both sides, which descriptions were open, and the GM's unsaved Lore with its caret. The clock redraws an open card only when what it shows about rests and steps changes (`clockSig`; a redraw closes an open dropdown).
- A card keeps the creature's compendium entry (`src`) beside its world actor (`ref`): "What we know" and the chat button open the compendium entry when the world actor has been deleted, always on the card they named (`openCard`'s `kind`).
- A window whose token has been deleted asks about the world actor (`refOf`).
- A section whose every line was learned one at a time (critical successes' extra lines) reads as known.
- A crossed-out lie that left something out shows "Nothing notable" (or "Nothing more notable") struck through, "turned out wrong"; one that left nothing out shows no struck line (it was true).
- The public notes (`publicNotes`) are enriched first (their links read as raw `@UUID[...]` text otherwise, seen live) and leave out the GM's secret blocks.
- Each section keeps its full height in the scrolling card (`flex-shrink: 0`; without it the sections were squeezed and their lines clipped, seen live).
- The GM's Lore lines are keyed by their own text (`textKey`), so adding or removing a line never moves what the party knows (0.1.0 review).
- The asking side: the character (the party's characters, a player only their own; the controlled token first), the skills PF2e's `identificationDCs` names (its skills) with Confident / Uncertain / Unfamiliar against the DC this try would have, the character's Assurance for those skills (its fixed result), every Lore ("GM decides"), then Recall Knowledge. A resting character, or one past incredibly hard, gets the reason instead of the choices.
- Styles are put into the page by `injectStyle` (a module's .css file is cached by the browser across releases).

## Checks
- (cd-1) {live} {player} As Test Player, a targeted creature's card shows "Unknown creature", every section blurred the same, no real text in the page's HTML for a hidden section.
- (cd-2) {live} The GM's view shows every line, ticks what the party knows, each section's party status, and "See it as the players do" shows the player's view.
- (cd-3) {live} {player} When the party learns something, every open card on every page redraws by itself (GM and player).
- (cd-4) {live} An ability's description opens and closes without asking a question; a redraw keeps it open.
- (cd-5) {live} {player} The GM's Lore, saved on the card, is the Lore section's lines; a player learns it like any other section.
- (cd-6) {unit} The sections and their text are built from a creature's facts (the unit tests' hydra).
- (cd-7) {live} {player} The GM tools: Show everything; Give it its own card and Share the card (the window reopens on the other card); Keep it off the cards (Test Player then gets the plain warning and no card).
- (cd-8) {live} An elite creature shares the plain one's card; a renamed copy gets its own.

## Traps

## Open items
