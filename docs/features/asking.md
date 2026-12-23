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
- **Failure** (rk-11, 2026-12-05, 12:12 AM: "if you fail then it resets after a short rest. But if you critically fail, then it's permanent until the GM unlocks it"): "{character} can't recall anything certain about this creature"; that character can't try that kind again until a short rest, read as 10 minutes of world time (PF2e has no short rest; Refocus and Treat Wounds take 10 minutes). Per character, per kind; others can still try.
- **Critical failure:** before the creature is identified it reads as a failure (and rests like one); after, a believable lie that never contradicts what the party knows, shown exactly like a success. Either way that character is locked on that kind until the GM's Unlock (rk-11).
- **A locked character's later tries look like an ordinary failure** (rk-12): they can roll, always get the failure's words, and rest like a failure, so a lock never gives a lie away.
- **Follow-ups at hard, very hard, incredibly hard, then nothing more for now** (GM Core; kept from the Assistant), **reset with the same rest** (rk-13): 10 minutes after a character's last try that counted (a success or a lie; a failure rests anyway), their next is back at the normal DC.
- **The lie goes both ways** (rk-7): a later success on that section shows the truth and crosses the lie out ("turned out wrong"); the GM can cross it out any time ("Cross the lie out": the party sees its made-up lines struck through, "turned out wrong", and the section as it truly stands), then remove the struck lines. Angel's call after the 0.1.0 review: deleting a lie outright made a "Known" section go blurred again, which tells the players less than a crossed-out line and looks like a glitch.
- **A critical failure on a section the party already knows, or already holds a lie about,** changes nothing and reads like a success; the GM's whisper says so.
- **A lie the truth contradicts is crossed out** (Fable pass, 0.1.0): when the party learns something true about a damage type in weaknesses or resistances, a lie in the other section about that same type turns out wrong (`settleLies`), so the card never holds "Weakness: fire" and "Resistance: fire" side by side.
- **Asking about a section the party already has** says so in neutral words ("Asking again only helps if you doubt it."), on every known section, lies included, so it gives nothing away (Fable pass).
- **The party rests 10 minutes** (GM tools, Fable pass): one press ends every character's rest and puts every follow-up DC back to normal, on every card; critical-failure locks stay. A rest otherwise needs the world clock to move 10 minutes, and Refocus or Treat Wounds don't move it by themselves.
- **Unlock from the whisper** (Fable pass): the GM's whisper for a critical failure, or for a locked character's try, carries "Unlock {character}", so a lock never sits unnoticed.
- **Answers are instant**, with a GM-only whisper of the skill, total, d20, DC and degree (rk-9). The check-first setting rk-9 also asks for is not built yet.
- **Lore needs the GM's yes at easy or very easy** (GM Core; the Assistant's ruling over the socket, kept); a yes is good for one roll by that character with that Lore on that kind, within 10 real minutes (0.2.0, RK-14: a player who closed the roll dialog kept it for good). The question goes to the active GM's page only (Rhea's own whenever she is online); it lapses as "No GM is online to rule on the Lore" when that GM leaves or reloads, or after 5 minutes with no answer, and the GM's popup closes when another GM takes over (0.2.0). One open question per player: a new one closes the older popup. A creature with no Lore DCs, kept off the cards, or a hidden token is refused at once (0.2.0, RKS-6, RK-14: no "Easy (DC 0)"); an error on the GM's page answers at once instead of a 5-minute wait.
- **Who can ask** (Fable pass): the party's characters (a player: their own); without a party actor, a player's own characters. Companions and familiars outside the party aren't offered, and the GM's page refuses a roller that isn't a character.
- **Assurance** where the character has it: 10 + the proficiency bonus, no roll (Assurance's own rule).
- **The DC** is PF2e's own `identificationDCs` (level-based DC with rarity; Lore easy or very easy).
- **The lie, by section (Angel's):** weaknesses: a resistance the party doesn't know of, turned into a weakness (its own value), else a common damage type the creature has nothing to, at GM Core's minimum weakness for its level (`lieValue`); resistances: the same the other way, and a made-up resistance when there is nothing to turn round (0.2.0, RK-16: "Nothing notable" was the truth); defences: AC 3 lower with the best and worst saves swapped, HP at 70%; attacks: 2 lower, damage types swapped (piercing to slashing, fire to cold and so on), a persistent part stays persistent; senses: Perception 3 lower, no special senses, only its first speed (land when it has one), 10 feet slower when it has only one (0.2.0); skills: each 3 lower; what it is: a false trait added that is no creature type (amphibious, aquatic, mindless, fire, cold, earth, air, water), since the header and the name line show the real types (0.1.0 review), or, when every one of those is already real, its last trait left out (0.2.0); abilities, reactions, spells, languages and Lore: left out (the lie says there is nothing more). Lines the party already knows stay true.
- **Two lies never name the same damage type** (0.2.0, RK-1): a lie about weaknesses or resistances never uses a type another lie on the card names (active or crossed out), so the card never shows "Weakness: fire" and "Resistance: fire" side by side, even when both lies are made up.
- **A critical failure with nothing false to tell is the truth** (0.2.0, RK-16, Angel's call): when the lie would say exactly what the section says (a creature with no spells: "Nothing notable"), the section is recorded as known, the player reads it like a success as always, and the GM's whisper says "there was nothing false to say: the party was told the truth"; the critical-failure lock stays. Before, the GM was told the party believed a lie that was true, and the section was marked as holding a lie.

- **The roll stays secret** (Rhea, 2026-12-05, 0.1.1, asked after a player at the table said he couldn't see his roll): the roller sees only the public line; the total and d20 stay in the GM's whisper, as the rules make Recall Knowledge a secret check and a shown nat 1 would give a lie away. PF2e's roll dialog's Roll Visibility (Blind by default for Recall Knowledge) doesn't matter here: the module posts no PF2e roll card.
- **A lie about AC, skills or speed leaves out the true small print** (0.2.1): the notes added to the card would be a truth inside the lie; a creature with only a speed note gets no speed lie.

- **A second lie about the same section** (0.2.2): the struck lines of the first stay struck beside it, it never repeats them (its numbers are further off, its false trait another), and where a lie only leaves things out (abilities, reactions, spells, Lore) and one has already turned out wrong, a critical failure brings nothing to mind (the lock stays; the GM's whisper says so).
- **A lie about damage types is always found** (0.2.2): the party knowing the other section whole counts only for the types the creature has there; it had stopped every made-up lie. A type it is both weak and resistant to is never used, nor one a wide type takes in (all damage, physical, energy); a creature that resists all damage gets a wrong number instead. Tiny numbers (HP 1, Speed 5, AC 5 or less) go up instead of down.
- **A lie never contradicts what a fight has shown** (0.4.0): a lied AC, save or HP stays inside the party's clues, an attack's damage types they were hit with stay true, a weakness, resistance or immunity they saw stands in the lie as its true line, a spell list has the spells they saw cast (DC and attack 2 lower), and no lie names a damage type that landed with nothing to it (`sight.plain`); a fight can cross a lie out (`settleFightLies`, `docs/features/fights.md`).
- **A critical failure on a section only seen in a fight ends in "Known"** (0.4.0), like a success, even with every line already seen: staying "Partly seen" would have given it away.
- **A critical success's extra line** is one the fight hasn't shown yet, while there is one (0.4.0).
- **A false trait stands in its place in the order** (0.2.2); at the end of a list that is always in order it gave the lie away.
- **A creature with no creature-type trait** (86 in PF2e's packs, such as trolls that are only "giant, troll") names no skill in PF2e: all seven Recall Knowledge skills are offered at its normal DC (0.2.2, Angel's call: GM Core leaves the skill to the GM).
- **The clock set back** (0.2.2): a rest or a harder DC still running has as long left as before, and one that had ended stays ended (`onClockBack`); before, a rest lasted until the clock caught up.
- **The GM's whisper leads with what to say** (0.3.0; `whisperWords`): "Tell them this lie: <the lie>", "Tell them: nothing certain." or "Shown to the party: Defences." (with the creature's name when this try gave it away) in bold, then "Test Hero on Dire Wolf, Defences: Nature 3 (d20 1) vs DC 20, hard: critical failure.", then what follows from it, such as a lie the players now see was wrong. Before, a lie sat in the middle of the third paragraph.
- **A harder DC is said in GM Core's one word** (0.3.0; `stepWord`): "hard", "very hard", "incredibly hard"; the normal DC says nothing (it read "DC 20 (harder (hard))").
## How it works
- The public line for "What it is" reads "Ash recalls what Hydra is." (the other sections: "Ash recalls Hydra's weaknesses.").
- The player's page rolls through PF2e's own action (`rollCheck`: its `use` with `message: { create: false }`) and sends the total and the d20 to the active GM's page (`request` with "attempt"), which checks the sender owns the character, the skill fits (or the Lore ruling it granted), works out the DC (`baseDC` plus the step), the degree (`degreeOf`) and the result (`applyAttempt`), writes the card, posts a public line ("Ash recalls Hydra's weaknesses.") and the GM's whisper, and replies with the player's words.
- Assurance sends no roll: the GM's page works the total out itself.
- Only creatures (`npc` actors) get a card; hazards are a later slice (Fable pass: the facts for them aren't read yet). An enemy built as a character (`character` actor) gets none.
- The GM's page accepts a player's try only about a creature the player can see (a token that isn't hidden, on the scene that player is looking at: 0.2.0) or one whose card the party already has (opened from "What we know"), and takes the card's picture from the token itself, never from the player's message (0.1.0 review).
- A reply to a page's request counts only from the GM it was sent to (0.4.0: also when another GM has become the active one meanwhile; before, only from the active GM's page, 0.2.0). The Lore ruling's still counts only from the active GM's.
- "Cross the lie out" and "Remove the crossed-out lines" are two edits (`crossLie`, `removeLie`; 0.4.0), so either one sent twice does nothing more.
- The GM's page reads the creature before the one write queue, without enriching its descriptions (0.2.0, RK-18: a try needs the line ids, the text and the numbers), and records on the card what the party now knows in words (`recordSeen`).
- **Which creature a shared card is named after** (0.2.0, RK-12): the one it already names, while that one still exists, unless the new one is the plain creature (no elite or weak, named exactly as its compendium entry) and the old one isn't; the same world actor always updates. Before, every try took the last creature's name and picture.
- GM edits (`handleEdit`) make a missing card in the same write (one write, not two), Forget never makes one, and every edit records the party's knowledge in words when the creature can be read (0.2.0, RK-13).
- **What a player could still read** (Angel's call, on Rhea's rule that her players won't poke at the developer console, working-with-rhea section 9): the `cards` setting and whispered cards reach every page, so the console shows the locks and the lies; the roll's total comes from the player's page. Nothing on screen gives them away.
- `charState` reads `failAt` (rest), `crit` (lock), `tries` and `lastAt` (the step) against `game.time.worldTime`.
- The Lore ruling: `requestLore` asks the active GM (a popup: No, Easy (DC n), Very easy (DC n), DCs with the character's step); the GM's page keeps the grant (`grantLore`) and `handleAttempt` uses it up.

## Checks
- (ak-1) {live} {player} As Test Player, a real click on a section, a skill and Recall Knowledge rolls through PF2e (its check dialog if it shows) and the card shows the result; a success unblurs the section and the name for every page.
- (ak-2) {live} Each try posts the public line and a GM-only whisper with skill, total, d20, DC (and step) and degree; a player can't see the whisper.
- (ak-3) {live} {player} A failure: "can't recall anything certain", the rest message instead of the choices; after 10 minutes of world time the character can try again.
- (ak-4) {live} A critical failure before identification reads as a failure for the player; the GM tools show the critical-failure lock; a later try reads as a failure; Unlock frees the character.
- (ak-5) {live} {player} A critical failure after identification shows a lie like a success; a later success crosses it out; the GM's Cross the lie out takes it away.
- (ak-6) {live} {player} A Lore: the GM's popup with No, Easy and Very easy and their DCs; Easy rolls against the easy Lore DC; No tells the player to try another skill.
- (ak-7) {live} Assurance (a PF2 Test character with Assurance (Occultism)) gives its fixed result with no roll, and the whisper says Assurance.
- (ak-8) {live} {player} A second and third try say "this try is hard", "very hard"; the whisper's DC rises by 2 and 5; after 10 minutes it is back to normal.
- (ak-9) {unit} DCs, degrees, likelihoods, results, locks, rests, follow-ups and lies (the unit tests).
- (ak-10) {live} The whisper's "Unlock" frees a locked character; "The party rests 10 minutes" ends every rest and step on every card and keeps locks.
- (ak-11) {live} {player} A Lore question lapses for the player when the GM's page reloads (no endless wait).
- (ak-12) {unit} The 0.2.0 lie rules: two lies never share a damage type; resistances, a single speed and traits always lie; a lie with nothing false is recorded as the truth (the unit tests).
- (ak-13) {live} {player} A try about a token on another scene than the player's is refused; a Lore question about a creature kept off the cards is refused at once.
- (ak-14) {unit} 0.2.1: lies with notes beside the number (the unit tests).

- (ak-18) {live} 0.3.0: the whisper's first line is what to tell the players (the lie, "nothing certain", or what was shown), then who rolled what against which DC, then what follows from it.
- (ak-19) {unit} 0.3.0: the whisper's words for every outcome (the unit tests).
- (ak-15) {live} {player} 0.2.2: two critical failures on one section, the first lie struck through between them: the second reads differently and the first stays struck.
- (ak-16) {live} 0.2.2: the world clock set back during a rest: the rest has as long left as before.
- (ak-17) {unit} 0.2.2: lies with the other section known, second lies, tiny numbers, no-type creatures, the clock (the unit tests).
## Traps

## Open items
- The check-first world setting (rk-9) is a later slice.
- Not built yet (the design's later slices): a per-kind DC adjust, another skill at an adjusted DC (GM Core lets the GM allow one), Assurance with a Lore, PF2e abilities that change the degree (Unmistakable Lore, Dubious Knowledge), the Encounter Builder filling the Lore.
