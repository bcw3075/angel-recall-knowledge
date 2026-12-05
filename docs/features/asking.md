---
feature: asking
files: [scripts/rules.mjs, scripts/roll.mjs, scripts/lore.mjs, scripts/store.mjs]
functions: []
dependsOn: []
since: 0.1.0
---
A try: the roll through PF2e, the DC, the degree, what it reveals, the locks and the rest, the lie, the GM's Lore ruling and the shared store that records it.

## Decisions
- **A success shows the whole section** (rk-3, Rhea 2026-12-04, 11:54 PM) and the creature's name; **a critical success** also the best-known line of another hidden section (Angel's proposal shown in the sample; the order is `BEST_KNOWN`: weaknesses, abilities, resistances, reactions, attacks, spells, defences, senses, skills, Lore, what it is). A critical success's line never comes from a section that holds a lie.
- **Failure** (rk-11, 2026-12-05, 12:12 AM: "if you fail then it resets after a short rest. But if you critically fail, then it's permanent until the GM unlocks it"): "nothing certain comes to mind"; that character can't try that kind again until a short rest, read as 10 minutes of world time (PF2e has no short rest; Refocus and Treat Wounds take 10 minutes). Per character, per kind; others can still try.
- **Critical failure:** before the creature is identified it reads as a failure (and rests like one); after, a believable lie that never contradicts what the party knows, shown exactly like a success. Either way that character is locked on that kind until the GM's Unlock (rk-11).
- **A locked character's later tries look like an ordinary failure** (rk-12): they can roll, always get "nothing certain comes to mind", and rest like a failure, so a lock never gives a lie away.
- **Follow-ups at hard, very hard, incredibly hard, then nothing more for now** (GM Core; kept from the Assistant), **reset with the same rest** (rk-13): 10 minutes after a character's last try, their next is back at the normal DC.
- **The lie goes both ways** (rk-7): a later success on that section shows the truth and crosses the lie out ("turned out wrong"); the GM can clear it any time.
- **Answers are instant**, with a GM-only whisper of the skill, total, d20, DC and degree (rk-9). The check-first setting rk-9 also asks for is not built yet.
- **Lore needs the GM's yes at easy or very easy** (GM Core; the Assistant's ruling over the socket, kept); a yes is good for one roll by that character with that Lore on that kind.
- **Assurance** where the character has it: 10 + the proficiency bonus, no roll (Assurance's own rule).
- **The DC** is PF2e's own `identificationDCs` (level-based DC with rarity; Lore easy or very easy).
- **The lie, by section (Angel's):** weaknesses: a resistance the party doesn't know of, turned into a weakness (its own value), else a common damage type the creature has nothing to, at a value near GM Core's low weakness for its level; resistances: the same the other way; defences: AC 3 lower with the best and worst saves swapped, HP at 70%; attacks: 2 lower, damage types swapped (piercing to slashing, fire to cold and so on); senses: Perception 3 lower, no special senses, land speed only; skills: each 3 lower; what it is: a false creature type added; abilities, reactions, spells, languages and Lore: left out (the lie says there is nothing more). Lines the party already knows stay true.

## How it works
- The player's page rolls through PF2e's own action (`rollCheck`: its `use` with `message: { create: false }`) and sends the total and the d20 to the active GM's page (`request` with "attempt"), which checks the sender owns the character, the skill fits (or the Lore ruling it granted), works out the DC (`baseDC` plus the step), the degree (`degreeOf`) and the result (`applyAttempt`), writes the card, posts a public line ("Ash recalls the Hydra's weaknesses.") and the GM's whisper, and replies with the player's words.
- Assurance sends no roll: the GM's page works the total out itself.
- `charState` reads `failAt` (rest), `crit` (lock), `tries` and `lastAt` (the step) against `game.time.worldTime`.
- The Lore ruling: `requestLore` asks the active GM (a popup: No, Easy (DC n), Very easy (DC n), DCs with the character's step); the GM's page keeps the grant (`grantLore`) and `handleAttempt` uses it up.

## Checks
- (ak-1) {live} {player} As Test Player, a real click on a section, a skill and Recall Knowledge rolls through PF2e (its check dialog if it shows) and the card shows the result; a success unblurs the section and the name for every page.
- (ak-2) {live} Each try posts the public line and a GM-only whisper with skill, total, d20, DC (and step) and degree; a player can't see the whisper.
- (ak-3) {live} {player} A failure: "can't recall anything certain", the rest message instead of the choices; after 10 minutes of world time the character can try again.
- (ak-4) {live} A critical failure before identification reads as a failure for the player; the GM tools show the critical-failure lock; a later try reads as a failure; Unlock frees the character.
- (ak-5) {live} {player} A critical failure after identification shows a lie like a success; a later success crosses it out; the GM's Clear the lie takes it away.
- (ak-6) {live} {player} A Lore: the GM's popup with No, Easy and Very easy and their DCs; Easy rolls against the easy Lore DC; No tells the player to try another skill.
- (ak-7) {live} Assurance (a PF2 Test character with Assurance (Occultism)) gives its fixed result with no roll, and the whisper says Assurance.
- (ak-8) {live} {player} A second and third try show "harder (hard)", "harder (very hard)"; the whisper's DC rises by 2 and 5; after 10 minutes it is back to normal.
- (ak-9) {unit} DCs, degrees, likelihoods, results, locks, rests, follow-ups and lies (the unit tests).

## Traps

## Open items
- The check-first world setting (rk-9) is a later slice.
