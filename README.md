# Recall Knowledge (Foundry VTT, PF2e)

PF2e's Recall Knowledge as a blurred stat block.

- **One shared card per kind of creature, kept for good.** The card is the creature's whole stat block, every section blurred the same way until the party learns it: what it is, defences, weaknesses, resistances and immunities, abilities, reactions, attacks, spells, senses and movement, skills and languages, and the GM's own lore.
- **Clicking a section is the question.** Pick a character and a skill (shown as Confident, Uncertain or Unfamiliar, never the DC; a Lore asks the GM first; Assurance where the character has it) and roll. The roll goes through PF2e's own Recall Knowledge action, so every bonus PF2e knows counts; the DC comes from PF2e's identification DCs (level, rarity, Lore easy or very easy).
- **Results:** a success shows the whole section (and the creature's name) to every player; a critical success also one line of the best-known section still hidden. A failure: nothing certain comes to mind, and that character can't try that kind of creature again until a rest (10 minutes of game time). A critical failure before the creature is identified reads as a failure; after, it tells a believable lie that never contradicts what the party knows, shown exactly like a success. Either way that character is locked on that kind of creature until the GM unlocks them, and their later tries read as ordinary failures. Follow-ups are hard, very hard, then incredibly hard, back to normal after a rest.
- **Learning from fights:** in a fight the card fills in by itself with what the table saw, marked with crossed swords: an attack's name and damage types, an ability it used, a spell it cast, a weakness or resistance that showed, and AC, saves and hit points as ranges that narrow ("AC 16 to 18", then "AC 17") until they are exact. Only public rolls of creatures in the fight count, it never names the creature, and one setting turns it off.
- **The GM's view:** everything shows, with what the party knows marked; the GM writes their own Lore on the card, clears a lie (a later success also crosses it out as "turned out wrong"), shows or hides a section, unlocks a character, and gets a whisper with each roll's skill, total, DC and degree.
- **Ways in:** the brain button in the token controls (one creature targeted: its card; nothing targeted: "What we know"), PF2e HUD's Recall Knowledge button and PF2e's own Recall Knowledge action (world setting, on by default), and the "Open the card" button on each result in chat.

Needs only the PF2e system (Foundry 14, PF2e 8.7 or later). Install with the manifest URL: `https://raw.githubusercontent.com/bcw3075/angel-recall-knowledge/main/module.json`

## Credit
Built on ideas and some code from **PF2e Recall Knowledge Assistant** by Vachna (MIT): its roll through PF2e's own action, its degree maths and skill likelihoods, its lie that never contradicts what is known, and its Lore ruling over the socket. Its licence notice is in `NOTICE.md` and in the files that use its code.

How the code works: `docs/DEVELOPING.md`.
