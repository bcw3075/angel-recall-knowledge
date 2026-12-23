---
feature: fights
files: [scripts/sight.mjs, scripts/watch.mjs]
functions: []
dependsOn: [card, asking]
since: 0.4.0
---
Learning from fights: what a creature is seen to do, and what the public rolls and damage show, goes on its shared card by itself, marked with an eye.

## Decisions
- **Numbers are clues that narrow, and show once pinned** (rk-15, Rhea 2026-12-22, 8:03 PM: "once you can guess a number is should become inhidden. Like if a 17 hit and a 16 miss you know that they have a 17 ac. Although not all creaters have one AC, they could differ with different armor. Also how much HP they have can be a range that narrws each time they kill one until they know what it is"). "AC 16 to 18", then "AC 17"; creatures that share a card but differ are kept apart: "AC 17, or 19 to 21 (they differ)". The other decisions here are Angel's proposals (F-1 to F-12 in the design doc), hers to change.
- **Only what the table saw** (F-1): a public PF2e chat card about an NPC in a started fight. Nothing from a whispered, blind or GM-only card, a hidden token, a creature the party can't perceive (PF2e Visioner), one kept off the cards, or outside a fight (a GM trying an attack in prep teaches nobody).
- **What it uses, one line at a time** (F-2): a Strike shows its name and whether it is melee or ranged, then its damage types once it deals damage, never its bonus, dice or reach. An ability or reaction shows whole, the words its chat card already showed. A spell cast shows its name only. Nothing unused shows.
- **Damage teaches** (F-3): a weakness, resistance or immunity PF2e applied shows with its number.
- **AC and saves by the margin** (F-4, F-5), so off-guard, cover, frightened or a raised shield never give a wrong number: the clue is about the plain number the card shows. Its own saves narrow loosely (the total less 1 to 20).
- **Hit points** (F-6): "more than 23" while one lives, a range once one falls, narrower with each kill. A creature healed, with temporary HP, or not at full when first hurt gives no clue.
- **A lie is caught only by the very thing it says** (F-8): damage of a made-up weakness's or resistance's type lands and PF2e applies no such thing, or a clue rules a lied number out. Anything unsure leaves the lie standing.
- **The creature isn't named by fighting it, and no chat card is posted** (F-10, F-11). The eye mark says "Seen in a fight"; a section known only that way reads "Partly seen".
- **Hide and Forget clear it; one world setting switches it off** (F-12): "Learn from fights", on by default. Switching it off keeps what is on the cards.
- **A section whose every line was seen reads "Known"** (builder's call, the same rule as lines learned from critical successes): it tells the party there is nothing more in it.
- **A clue never corrects itself from the truth** (builder's call): a clue that doesn't fit the creature's real number is thrown away with a console warning; it is never moved to fit. Clues that cross are dropped, for that variant only.
- **A lie told after the clues keeps to them** (builder's call): its numbers stay inside what the party has seen, and a damage type they were hit with stays true. When the clues have pinned everything, the critical failure tells the truth, like any with nothing false to say.
- **Forget doesn't clear the fight's own damage count** (builder's call): it belongs to the fight and goes with it.

## How it works
- `watch.mjs` listens to `createChatMessage` (and `updateChatMessage` for PF2e Toolbelt) on the active GM's page and only reads; nothing is wrapped. `readCard` answers what a card teaches, read before anything is awaited; `learnFrom` handles the cards one at a time, in order; `learnInFight` (store.mjs) tries it on a copy first, so a card that teaches nothing writes nothing, and otherwise makes the one write.
- The gate is `mayTeach` (sight.mjs, pure). A fight is found by its combatants, not its scene. With Visioner on, one party character's token on the scene must see the creature as observed or concealed; no such token, or no answer, counts as seen.
- **A check against it**: the DC's slug says which number (`dcKey`), and `checkBound` moves the bound by the margin. A natural 20 or 1 changes the degree, never the margin. PF2e's "show results" off: no such clue.
- **Its own save** (`saveBound`): modifiers that aren't part of its plain bonus are taken off; unless what is left is exactly the plain bonus, nothing is learned.
- **Damage** comes from PF2e's damage-taken card, posted after the hit points are written. The amount is the card's own sentence. `hpStep` keeps a count for each token on the combat (flag `hp`: `dealt`, `last`, `clean`); a token is clean while the damage the table saw is exactly what it has lost.
- **Weaknesses and the like** are in the same card, hidden from players, as labels; `iwrMatch` finds the creature's one entry with that label, and two that read the same teach nothing.
- **Which types landed** (`dealtTypes`) comes from the damage roll behind the card (the latest one of the same item): the damage card's own options hold only the item's base type for a Strike or spell. The roll, whole, doubled or halved, plus what was applied, must equal the stated amount, else nothing is proved.
- **PF2e Toolbelt**: with its anonymous cards on, players see "Is using an ability.." and no name, so an ability or a spell teaches only once the GM reveals the card (a spell a party character has is shown at once). Its Target Helper rolls saves inside the spell's card; they are read from its flag, private ones left out.
- On the card: `sight.lines` and `sight.parts` (what was seen), `clues` (the ranges, by a key made from the true number, never the number itself in words). A player's section is drawn from those kept words only (`seenBits`).
- **What teaches nothing**: a hazard or an enemy built as a character; a creature not in the tracker (Encounter Builder's minion creatures); a Grab with no item of its own, or a flat check, that Encounter Builder posts as a plain card; a blow Mirror Image swallows (no damage card); damage applied with PF2e's secret damage on; HP typed on the sheet (it also makes that creature's HP clue unclean); an ability described aloud and not posted.

## Checks
- (fi-1) {live} {player} In a started fight a character attacks an NPC: a hit and a miss show on Test Player's open card as an AC range with the eye mark, "Partly seen", the name still "Unknown creature"; a hit by nothing and a miss by 1 give the exact AC.
- (fi-2) {live} The same with the creature off-guard, then frightened, then with a raised shield: the range is still about its plain AC.
- (fi-3) {live} {player} The creature's Strike shows its name and melee or ranged, then its damage types after damage; Test Player's page holds no bonus or dice.
- (fi-4) {live} {player} An ability or reaction posted in chat shows whole; with Toolbelt's anonymous cards on, only after the GM reveals it. A spell cast shows its name; a spell only shown in chat doesn't.
- (fi-5) {live} {player} Damage that meets a weakness, a resistance and an immunity: each line shows with its number and the eye.
- (fi-6) {live} HP: "more than N" while it lives, a range when it falls, narrower after a second kill of the same kind; one that was healed gives nothing.
- (fi-7) {live} Saves: a Trip or Demoralize against its save DC, and its own save from PF2e's card and from Toolbelt's Target Helper, each narrow the number.
- (fi-8) {live} {player} Nothing is learned from a whispered or blind roll, a hidden token, a creature out of the fight or kept off the cards, or with the setting off.
- (fi-9) {live} A made-up weakness is crossed out when that type lands with no effect; a lied AC when a roll rules it out; a lie the fight never tests stays.
- (fi-10) {live} Hide clears what was seen of a section; Forget clears the card; the GM's view says "The party saw: …".
- (fi-11) {live} A monster turn run by Encounter Builder teaches the same way; with Visioner, a creature undetected by the whole party teaches nothing.
- (fi-12) {live} Two creatures of one kind with different AC read "AC 17, or 19 to 21 (they differ)".
- (fi-13) {unit} The gate, margins, own saves, ranges, words, HP over several kills, labels, lies, what a player's section holds, Hide, old cards, and the hooks on made-up cards (the unit tests).

## Traps
- The damage-taken card has no `appliedDamage` when nothing was taken (an immunity), so the creature comes from the card's speaker.
- `appliedDamage` stops at 0 HP; the killing blow's real amount is only in the card's sentence.
- The chat cards for a spell shown in chat and a spell cast look alike; only the cast carries `origin:action:slug:cast-a-spell`.

## Open items
- Left for later (the design): Perception, Stealth and skill numbers as clues, condition immunities, a monster's attack bonus.
