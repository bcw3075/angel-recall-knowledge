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
- **A renamed creature gets its own card** (Fable pass, Angel's call): a creature whose name no longer contains its compendium entry's (a boss made from a plain creature, "Lord Vex") has its own card; "Goblin Warrior A" (Encounter Builder's copies) and "Elite Goblin Warrior" share the plain one's. The GM tools say which card a creature uses and switch it ("Give it its own card", "Share the … card"), a flag on the world actor (`kind`); the GM's choice is firm at once. The GM's page writes that flag when the creature's token is made or its scene is shown, so every page reads the same card even when a player's page can't see the compendium; until the card is first used (a try or a GM edit) a rename settles it again (`kindAuto`), and a new copy of a creature settles from its own name whatever the original used, unless the GM chose the original's card with the GM tools (`kindBy`; a copy of an "own" creature gets its own card, not the original's), so a boss renamed after it was placed still gets its own card. After first use the flag is firm and a rename doesn't move it (0.2.0, review round 1).
- **Kept off the cards** (Fable pass): a GM tick on a creature (disguised, secret, a mimic) makes it act exactly like a non-creature for players: no card, PF2e's own roll, the same warning as for loot.
- **Show everything** (Fable pass): one GM press for a creature the party already knows well (every section and the name).
- **Steady numbers** (Fable pass, read live; widened in 0.2.0, RK-9, Angel's rule): the card shows what the creature is, not how it is doing. Taken back out of AC, saves, Perception, skills, strikes, spell DCs and now speeds: conditions (frightened, off-guard), and any modifier that comes from an effect or condition on it: its source is an effect or condition item (PF2e gives a uuid ending in the item's id, read live 2026-12-18), or its slug or label matches one of the creature's effects, full or short ("Heroism" for "Spell Effect: Heroism"); and a raised shield's bonus (PF2e's own `raised-shield` modifier, which names no source). A modifier with no way to tell where it came from stays in (review round 1: better a steady extra number than dropping one of its own). Its own abilities' bonuses and elite and weak stay in, strikes included.
- **What an effect lends it isn't its own** (0.2.2, the same rule): a resistance, weakness, immunity, sense, Speed, trait or size that a spell or other effect on the creature gives it now is left off, and a value of its own that an effect raised shows as typed (`lentBy`; PF2e names only the last item that gave it in the entry's `source`, so what its sheet or an ability of its own that is at work also gives stays, and so does the effect of a constant spell in its stat block); drained's lower maximum is taken back out of HP.
- **A window opened for a creature stays with the creature** (0.2.2): renamed before its card's first use, it uses another card, and the open window moves there (the question and unsaved Lore too, as with "Give it its own card") instead of writing on the plain creature's. A card opened from "What we know" or a chat button stays that card.
- **Lore the party already knows whole** (0.2.2, Angel's call): a line the GM adds later waits to be learned (the section turns "Partly known"); a line reworded in its place stays known. Before, a new secret typed there showed at once.
- **Hide takes the section's lies away too** (0.2.2), believed or struck through: they still showed on the players' card.
- **Kept for good, in words** (0.2.0, RK-3, Angel's call on the review's fix): a card keeps what the party learned as text (`seen`: the known lines, an ability's description as plain text, and the line under the name once identified) and each section's number of lines (`total`). When its creature's sheet can't be read (the world actor deleted, a player's page that can't open the bestiary), the card opens from that copy with a line saying so, asks nothing, and offers the GM no Show (there is no text to show). A section known before 0.2.0 whose words were never kept says "The party learned this, but its words weren't kept." Old cards are read once at `ready` and a creature's words are kept as it is deleted, so this is rare. A renamed creature's own card is never drawn from the plain creature it was made from (it used to show the plain creature's name and numbers).
- **What the party knows is counted one way** (0.2.0, RK-5): the GM's view ("Party knows", "Party knows part", the GM tools' count) and "What we know" use `partyState`, exactly what the player's card shows; Hide is offered whenever the party has anything in a section, lines learned one at a time included.
- **The card follows its creature** (0.2.0, RK-10): an open card reads the creature again when it or its items change, and closes on players' pages when the GM keeps it off the cards; a deleted creature's open card goes on from what the card kept.
- **More of the stat block, as PF2e prints it** (0.2.0): persistent, splash and precision damage keep that word (RK-4); the Skills line has the creature's Lores and leaves out the untrained skills PF2e adds (RK-7); innate spells show their uses a day, "(×3)" (RK-17; at will and constant are in PF2e's own names); an attack effect with no name shows its slug (RK-8); the "about" text is cut at a sentence end with "…" (RK-20).
- **The name** shows to players only once the creature is identified (any success); until then "Unknown creature", "Level ?".
- **A prepared caster's spells come from its slots** (0.2.1): under the rank of the slot they are in (Dispel Magic in a 4th-rank slot is there, not under 2nd), twice when prepared twice ("×2"), used slots too (what it is, not how it is doing). Spells it knows but has in no slot are a last list, "Not prepared". A spontaneous caster's ranks say how many slots it has.
- **Rituals** (0.2.1): their own line with their DC (they belong to no spellcasting entry, so they were missing).
- **The stat block's small print** (0.2.1): situational bonuses and notes beside AC, saves, speed and skills ("Fort +9 (+11 vs. Grapple or Shove)", "Athletics +4 (+6 to Swim)"), and an entry with no spell attack or no DC leaves it out in place of "+0".
- **DCs in a learned ability are shown** (0.2.1, from rk-4 "Exact numbers is fine for this"): PF2e takes DCs out of texts on a player's page unless its Show DCs setting is on; a learned ability's text now keeps them. One its author marked for the GM only stays hidden.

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
- Keyboard (0.2.0, RK-19): each section's name is a real button that asks (a section holds other controls, so it isn't a button itself); a redraw puts keyboard focus back on the control that had it.
- A GM with no party members asks with any character a player owns (0.2.0, RK-11).
- GM tool clicks go through one `gmRequest`: a refusal, no answer or an error says so on screen (0.2.0, RK-13).
- Text from a creature (its notes, sense and language details) is turned into plain text by parsing (`DOMParser`), never by putting it into a live element (0.2.0).
- **A creature's sheet gone, the GM's view** (0.2.2, seen live): the lines the party hadn't learned aren't kept, so each section says how many went with the sheet (`lostLines`) instead of "Nothing notable".

## Checks
- (cd-1) {live} {player} As Test Player, a targeted creature's card shows "Unknown creature", every section blurred the same, no real text in the page's HTML for a hidden section.
- (cd-2) {live} The GM's view shows every line, ticks what the party knows, each section's party status, and "See it as the players do" shows the player's view.
- (cd-3) {live} {player} When the party learns something, every open card on every page redraws by itself (GM and player).
- (cd-4) {live} An ability's description opens and closes without asking a question; a redraw keeps it open.
- (cd-5) {live} {player} The GM's Lore, saved on the card, is the Lore section's lines; a player learns it like any other section.
- (cd-6) {unit} The sections and their text are built from a creature's facts (the unit tests' hydra).
- (cd-7) {live} {player} The GM tools: Show everything; Give it its own card and Share the card (the window reopens on the other card); Keep it off the cards (Test Player then gets the plain warning and no card).
- (cd-8) {live} An elite creature shares the plain one's card; a renamed copy gets its own.
- (cd-9) {live} {player} A card whose world actor was deleted opens from "What we know" with what the party learned and the "no longer here" line, as GM and as Test Player; a renamed boss's card isn't drawn from the plain creature.
- (cd-10) {live} A strike with persistent damage reads "persistent" on the card; a creature with a Lore lists it under Skills; an innate spell with 3 uses reads "(×3)"; a raised shield doesn't change the AC shown.
- (cd-11) {live} {player} An open card redraws when the GM edits its creature, and closes on Test Player's page when the GM ticks "Keep it off the cards".
- (cd-12) {unit} Kept text, counts, steady numbers, Lores, uses, cut text (the unit tests).
- (cd-13) {live} 0.2.1: a prepared caster (Lich) lists each spell under its slot's rank; a creature with rituals shows them; a skill with a special bonus shows it.
- (cd-14) {live} {player} 0.2.1: a learned ability with a save shows its DC to Test Player with Show DCs off; a hidden section still holds no text.
- (cd-16) {live} {player} 0.2.2: a creature with a spell's resistance and drained shows its own resistances and HP; a common ability (Grab) keeps its words when its sheet is gone.
- (cd-17) {live} {player} 0.2.2: Lore added to a card whose Lore the party knows stays blurred for Test Player until shown; Hide on a section with a lie blurs it whole.
- (cd-18) {live} 0.2.2: a creature renamed while its unused card is open: the window moves to its own card.
- (cd-19) {unit} 0.2.2: lent things, kept words, counts, Lore edits, Hide (the unit tests).
- (cd-15) {unit} 0.2.1: slots, rituals, notes, empty DCs, DCs in texts (the unit tests); `tools/test/packs.mjs` runs every creature of PF2e's packs through the card.

## Traps

## Open items
- A strike's own description ("Carried by one guard only") isn't on the card: PF2e shows it to GMs only.
