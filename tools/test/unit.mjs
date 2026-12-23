/* Unit tests: node tools/test/unit.mjs. The pure logic directly; the Foundry-side files through a thin
 * stand-in for Foundry's globals (stubs.mjs, imported first: card.mjs reads them as it loads). */
import { uuids, actors, resetSettings, fakeActor, written } from "./stubs.mjs";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { buildSections, SECTION_KEYS, SECTION_HINTS, attackText, damageText, slugOf, textKey } from "../../scripts/sections.mjs";
import { degreeOf, likelihood, dcFor, newCard, charState, applyAttempt, sectionView, lieLines, bonusLine, outcomeWords, whisperWords, stepWord, lieValue, settleLies, partyState, rowsFor, recordSeen, seenSections, lostLines, migrateCards, lieIsTruth, CARD_VERSION, REST_SECONDS, D, BEST_KNOWN } from "../../scripts/rules.mjs";
import { kindOf, namedFor, handleEdit, handleAttempt, cards, settleKind, migrate, onActorDeleted, grantLore } from "../../scripts/store.mjs";
import { readFacts, plain, cutText, unlink, tempPart, withDCs } from "../../scripts/facts.mjs";
import "../../scripts/card.mjs";
import "../../scripts/list.mjs";
import "../../scripts/lore.mjs";
import "../../scripts/entry.mjs";
import "../../scripts/main.mjs";

import { freeSpot, placeToKeep } from "../../scripts/place.mjs";
import { controlHook } from "../../scripts/entry.mjs";

/* every test runs; the run fails at the end if any did (RK-6) */
/* tests run one after another, in order: they share the stand-in settings store */
let n = 0; const failed = []; const tests = [];
const t = (name, f) => { tests.push([name, f]); };
const dir = new URL("../../scripts/", import.meta.url);

t("every script parses", () => { for (const f of readdirSync(dir)) if (f.endsWith(".mjs")) execFileSync(process.execPath, ["--check", new URL(f, dir).pathname]); });
t("hook handlers have block bodies", () => {
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".mjs")) continue;
    const src = readFileSync(new URL(f, dir), "utf8");
    const bad = src.match(/Hooks\.(on|once)\([^,]+,\s*(async\s*)?(\([^)]*\)|\w+)\s*=>(?!\s*\{)/g);
    assert.equal(bad, null, `${f}: ${bad}`);
  }
});
t("licence notice travels with the Assistant's code", () => {
  for (const f of ["rules.mjs", "lore.mjs"]) { const s = readFileSync(new URL(f, dir), "utf8"); assert.match(s, /Copyright \(c\) 2026 Vachna/); assert.match(s, /THE SOFTWARE IS PROVIDED "AS IS"/); }
  /* roll.mjs follows the Assistant's roll.js too: its short credit names the licence and where the full notice is */
  const roll = readFileSync(new URL("roll.mjs", dir), "utf8"); assert.match(roll, /MIT, Copyright \(c\) 2026 Vachna/); assert.match(roll, /full\s+licence\s+\*?\s*notice is in rules\.mjs and lore\.mjs/);
});

/* a hydra-like creature, from PF2e's Monster Core data as read live 2026-12-05, plus made-up resistances */
const facts = {
  name: "Hydra", level: 6, size: "Huge", rarity: "common", types: ["Beast"], traits: ["Beast"], falseTraits: ["Amphibious", "Mindless"], about: "Multiheaded serpentine beasts.",
  ac: 23, hp: 90, hpDetails: "hydra regeneration", hardness: 0, saves: { fortitude: 15, reflex: 12, will: 10 }, allSaves: "",
  weaknesses: [{ type: "slashing", value: 5, label: "slashing 5", typeLabel: "slashing", invertible: true }],
  resistances: [{ type: "fire", value: 5, label: "fire 5", typeLabel: "fire", invertible: true }],
  immunities: [{ type: "unconscious", label: "unconscious", typeLabel: "unconscious", invertible: false }],
  abilities: [{ name: "Hydra Regeneration", actions: null, traits: [], html: "<p>regains</p>" }, { name: "Head Regrowth", actions: null, traits: [], html: "<p>heads</p>" }],
  reactions: [{ name: "Reactive Strike", actions: "reaction", traits: [], html: "" }],
  attacks: [{ name: "Fangs", bonus: 16, ranged: false, range: "reach 10 feet", traits: [], damage: [{ formula: "2d6 + 7", type: "piercing" }], effects: [] }],
  spells: [], perception: 17, senses: ["Low-Light Vision", "Scent (Imprecise) 30 Feet"], speeds: ["25 feet", "swim 25 feet"],
  skills: [{ label: "Athletics", mod: 17 }, { label: "Stealth", mod: 12 }], languages: [], lore: ["Lives in marshes."],
};
const S = buildSections(facts);
const sec = k => S.find(s => s.key === k);

t("sections: every creature gets the same eleven, in order", () => { assert.deepEqual(S.map(s => s.key), SECTION_KEYS); assert.equal(S.length, 11); assert.equal(sec("spells").lines.length, 0); });
t("sections: text", () => {
  assert.equal(sec("identity").lines[0].text, "Hydra: Huge Beast, creature 6");
  assert.equal(sec("defences").lines[0].text, "AC 23; Fort +15, Ref +12, Will +10");
  assert.equal(sec("defences").lines[1].text, "HP 90 (hydra regeneration)");
  assert.equal(sec("attacks").lines[0].text, "Melee Fangs +16 (reach 10 feet), 2d6+7 piercing");
  assert.equal(sec("resistances").lines.map(l => l.id).join(), "r-fire,i-unconscious");
  assert.equal(sec("senses").lines[1].text, "Speed 25 feet, swim 25 feet");
  assert.equal(sec("lore").lines[0].text, "Lives in marshes.");
  assert.equal(damageText([{ formula: "1d6", type: "fire" }, { formula: "1d4", type: "poison" }]), "1d6 fire plus 1d4 poison");
  assert.equal(attackText({ name: "Bow", bonus: -1, ranged: true, range: "range increment 60 feet", traits: ["deadly d10"], damage: [], effects: ["Grab"] }), "Ranged Bow -1 (range increment 60 feet) [deadly d10] plus Grab");
  assert.equal(slugOf("Head Regrowth!"), "head-regrowth");
});
t("sections: ids unique in a section", () => {
  const two = buildSections({ ...facts, abilities: [{ name: "X" }, { name: "X" }] });
  assert.deepEqual(two.find(s => s.key === "abilities").lines.map(l => l.id), ["a-x", "a-x-2"]);
});

t("degree: margins and the natural 20 and 1", () => {
  assert.equal(degreeOf(22, 22, 10), D.S); assert.equal(degreeOf(21, 22, 10), D.F); assert.equal(degreeOf(32, 22, 10), D.CS); assert.equal(degreeOf(12, 22, 10), D.CF);
  assert.equal(degreeOf(21, 22, 20), D.S); assert.equal(degreeOf(32, 22, 20), D.CS); assert.equal(degreeOf(22, 22, 1), D.F); assert.equal(degreeOf(12, 22, 1), D.CF);
  assert.equal(degreeOf(24, 22, null), D.S);
});
t("likelihood never needs the number", () => {
  assert.equal(likelihood(12, 22, true), "confident"); assert.equal(likelihood(5, 22, true), "uncertain"); assert.equal(likelihood(1, 22, true), "unfamiliar"); assert.equal(likelihood(30, 22, false), "unfamiliar");
});
t("follow-up DCs: +2, +5, +10", () => { assert.deepEqual([0, 1, 2, 3].map(s => dcFor(22, s)), [22, 24, 27, 32]); });

const A = (card, o) => applyAttempt(card, S, facts, { key: "ash", name: "Ash", now: 1000, rng: () => 0, ...o });

t("success: the whole section, the name, one step harder", () => {
  const { card, outcome } = A(newCard({ name: "Hydra" }), { sec: "weaknesses", degree: D.S });
  assert.equal(outcome.kind, "truth"); assert.equal(card.identified, true);
  assert.equal(card.known.weaknesses, "all"); assert.deepEqual(card.known.identity, ["name"]);
  assert.equal(charState(card, "ash", 1001).step, 1);
  assert.equal(sectionView(card, sec("weaknesses")).state, "all");
  assert.equal(sectionView(card, sec("identity")).state, "partial");
  assert.equal(sectionView(card, sec("abilities")).state, "hidden");
});
t("critical success: plus the best-known line of another hidden section", () => {
  const { card, outcome } = A(newCard({}), { sec: "weaknesses", degree: D.CS });
  assert.deepEqual(outcome.bonus, { sec: "abilities", id: "a-hydra-regeneration" });
  assert.deepEqual(card.known.abilities, ["a-hydra-regeneration"]);
  assert.equal(BEST_KNOWN.length, 11);
});
t("failure: nothing, and a 10-minute rest", () => {
  const { card, outcome } = A(newCard({}), { sec: "weaknesses", degree: D.F });
  assert.equal(outcome.kind, "nothing"); assert.equal(card.identified, false);
  assert.equal(charState(card, "ash", 1000 + REST_SECONDS - 1).resting, true);
  assert.equal(charState(card, "ash", 1000 + REST_SECONDS).resting, false);
  const again = A(card, { sec: "abilities", degree: D.CS, now: 1100 });
  assert.equal(again.outcome.kind, "rest"); assert.equal(again.card, card);
  assert.equal(charState(card, "bo", 1001).resting, false, "other characters can still try");
});
t("critical failure before identification reads as a failure, and locks", () => {
  const { card, outcome } = A(newCard({}), { sec: "weaknesses", degree: D.CF });
  assert.equal(outcome.kind, "nothing"); assert.equal(charState(card, "ash", 1001).crit, true); assert.equal(charState(card, "ash", 1001).resting, true);
  assert.equal(outcomeWords(outcome, "Ash", "this creature", "Weaknesses"), outcomeWords({ kind: "nothing" }, "Ash", "this creature", "Weaknesses"));
  /* after the rest the lock stays: every try reads as a failure (rk-12) */
  const later = A(card, { sec: "abilities", degree: D.CS, now: 1000 + REST_SECONDS });
  assert.equal(later.outcome.kind, "locked"); assert.equal(later.card.known.abilities, undefined);
  assert.equal(charState(later.card, "ash", 1000 + REST_SECONDS + 1).resting, true, "a locked try rests like a failure");
  assert.equal(outcomeWords(later.outcome, "Ash", "x", "Abilities"), outcomeWords({ kind: "nothing" }, "Ash", "x", "Abilities"));
});
t("critical failure after identification: a lie shown like a success", () => {
  const known = A(newCard({}), { key: "bo", name: "Bo", sec: "identity", degree: D.S }).card;
  const { card, outcome } = A(known, { sec: "weaknesses", degree: D.CF });
  assert.equal(outcome.kind, "lie");
  assert.equal(outcomeWords(outcome, "Ash", "Hydra", "Weaknesses"), outcomeWords({ kind: "truth" }, "Ash", "Hydra", "Weaknesses"));
  const v = sectionView(card, sec("weaknesses"));
  assert.equal(v.state, "all"); assert.deepEqual(v.lieLines, [{ text: "Weakness: fire 5", type: "fire" }], "inverts the resistance");
  assert.equal(charState(card, "ash", 1001).crit, true); assert.equal(charState(card, "ash", 1001).resting, false, "a lie doesn't rest");
  /* a later success shows the truth and crosses the lie out (rk-7) */
  const fixed = A(card, { key: "bo", name: "Bo", sec: "weaknesses", degree: D.S, now: 2000 });
  const v2 = sectionView(fixed.card, sec("weaknesses"));
  assert.equal(v2.state, "all"); assert.equal(v2.lieLines, undefined); assert.deepEqual(v2.wrong, [{ text: "Weakness: fire 5", type: "fire" }]);
});
t("a lie never contradicts what the party knows", () => {
  let card = A(newCard({}), { key: "bo", name: "Bo", sec: "resistances", degree: D.S }).card;    /* fire resistance known */
  const lie = lieLines(card, sec("weaknesses"), facts, () => 0);
  assert.ok(!lie.some(l => /fire/.test(l.text ?? "")), JSON.stringify(lie));
  card.known.defences = ["ac"];
  const d = lieLines(card, sec("defences"), facts, () => 0);
  assert.deepEqual(d[0], { id: "ac" }); assert.equal(d[1].text, "HP 63");
  const fresh = lieLines(A(newCard({}), { sec: "identity", degree: D.S }).card, sec("defences"), facts, () => 0);
  assert.equal(fresh[0].text, "AC 20; Fort +10, Ref +12, Will +15", "AC lower, best and worst saves swapped");
  const atk = lieLines(newCard({}), sec("attacks"), facts, () => 0);
  assert.equal(atk[0].text, "Melee Fangs +14 (reach 10 feet), 2d6+7 slashing");
  assert.deepEqual(lieLines(newCard({}), sec("abilities"), facts, () => 0), [], "abilities: the lie says there is nothing");
  assert.equal(lieValue(6), 5); assert.equal(lieValue(1), 2); assert.equal(lieValue(-1), 1); assert.equal(lieValue(30), 13);
});
t("follow-ups get harder, then nothing more until a rest (rk-13)", () => {
  let card = newCard({});
  for (let i = 0; i < 4; i++) card = A(card, { sec: SECTION_KEYS[i], degree: D.S, now: 1000 + i }).card;
  assert.equal(charState(card, "ash", 1004).step, 4); assert.equal(charState(card, "ash", 1004).exhausted, true);
  assert.equal(A(card, { sec: "spells", degree: D.CS, now: 1005 }).outcome.kind, "exhausted");
  assert.equal(charState(card, "ash", 1003 + REST_SECONDS).step, 0, "back to normal 10 minutes after the last try");
});
t("a critical success's bonus skips a lied section", () => {
  let card = A(newCard({}), { key: "bo", name: "Bo", sec: "identity", degree: D.S }).card;
  card = A(card, { sec: "weaknesses", degree: D.CF }).card;
  assert.deepEqual(bonusLine(card, S, "skills"), { sec: "abilities", id: "a-hydra-regeneration" });
  card.lies.abilities = { lines: [], wrong: false };
  assert.equal(bonusLine(card, S, "skills").sec, "resistances");
});
t("an empty section, known, reads as known with no lines", () => {
  const { card } = A(newCard({}), { sec: "spells", degree: D.S });
  const v = sectionView(card, sec("spells")); assert.equal(v.state, "all"); assert.equal(v.lines.length, 0);
});
t("the GM's Lore lines are keyed by their text (review 0.1.0)", () => {
  const a = buildSections({ ...facts, lore: ["One.", "Two."] }).find(s => s.key === "lore").lines.map(l => l.id);
  const b = buildSections({ ...facts, lore: ["New first.", "One.", "Two."] }).find(s => s.key === "lore").lines.map(l => l.id);
  assert.deepEqual(b.slice(1), a); assert.equal(a[0], `l-${textKey("One.")}`);
});
t("the identity lie adds a trait that is no creature type (review 0.1.0)", () => {
  const card = A(newCard({}), { key: "bo", name: "Bo", sec: "weaknesses", degree: D.S }).card;   /* identified: the name line known */
  const lie = lieLines(card, sec("identity"), facts, () => 0);
  assert.deepEqual(lie, [{ id: "name" }, { text: "Traits: Amphibious, Beast", trait: "Amphibious" }]);
});
t("a critical failure on a known section tells no new lie and says so (review 0.1.0)", () => {
  let card = A(newCard({}), { key: "bo", name: "Bo", sec: "weaknesses", degree: D.S }).card;
  const r = A(card, { sec: "weaknesses", degree: D.CF });
  assert.equal(r.outcome.kind, "lie"); assert.equal(r.outcome.repeat, true); assert.equal(r.card.lies.weaknesses, undefined);
});
t("a crossed-out lie still shows, struck, on a section not yet known (review 0.1.0)", () => {
  let card = A(newCard({}), { key: "bo", name: "Bo", sec: "identity", degree: D.S }).card;
  card = A(card, { sec: "weaknesses", degree: D.CF }).card;
  card.lies.weaknesses.wrong = true;
  const v = sectionView(card, sec("weaknesses"));
  assert.equal(v.state, "hidden"); assert.deepEqual(v.wrong, [{ text: "Weakness: fire 5", type: "fire" }]);
});
t("the truth in one section crosses out a lie it contradicts in the other (Fable pass 0.1.0)", () => {
  let card = A(newCard({}), { key: "bo", name: "Bo", sec: "identity", degree: D.S }).card;
  card = A(card, { key: "bo", name: "Bo", sec: "weaknesses", degree: D.CF }).card;   /* the lie: Weakness fire 5, from the real resistance */
  assert.equal(card.lies.weaknesses.wrong, false);
  card = A(card, { sec: "resistances", degree: D.S }).card;           /* Ash learns the truth: Resistance fire 5 */
  assert.equal(card.lies.weaknesses.wrong, true);
  assert.deepEqual(settleLies(card, 20, S), []);
  /* a known section says nothing about a type the creature doesn't have (review of the Fable fixes) */
  const c2 = newCard({}); c2.identified = true; c2.known.resistances = "all";
  c2.lies.weaknesses = { lines: [{ text: "Weakness: cold 5", type: "cold" }], by: "Bo", at: 0, wrong: false };
  assert.deepEqual(settleLies(c2, 0, S), []); assert.equal(c2.lies.weaknesses.wrong, false);
});
t("a critical failure on a section learned line by line tells no new lie (review of the Fable fixes)", () => {
  const card = newCard({}); card.identified = true; card.known.senses = sec("senses").lines.map(l => l.id);
  const r = A(card, { key: "cy", name: "Cy", sec: "senses", degree: D.CF });
  assert.equal(r.outcome.repeat, true); assert.equal(r.card.lies.senses, undefined);
});
t("a section whose every line was learned one at a time reads as known (Fable pass 0.1.0)", () => {
  const card = newCard({}); card.known.senses = sec("senses").lines.map(l => l.id);
  assert.equal(sectionView(card, sec("senses")).state, "all");
  card.known.senses = card.known.senses.slice(1);
  assert.equal(sectionView(card, sec("senses")).state, "partial");
});
t("what it is reads as a clause, the same for a lie (live test 0.1.0)", () => {
  assert.equal(outcomeWords({ kind: "truth", sec: "identity" }, "Ash", "Hydra", "What it is"), "Ash recalls what Hydra is.");
  assert.equal(outcomeWords({ kind: "lie", sec: "identity" }, "Ash", "Hydra", "What it is"), "Ash recalls what Hydra is.");
});
t("every section has a hint of what it holds (0.1.2)", () => { for (const k of SECTION_KEYS) assert.ok(SECTION_HINTS[k], k); assert.equal(Object.keys(SECTION_HINTS).length, SECTION_KEYS.length); assert.match(SECTION_HINTS.defences, /saves/); });
t("unknown section names throw", () => { assert.throws(() => A(newCard({}), { sec: "nope", degree: D.S })); });

/* ---- 0.2.0: the code review's findings (RK-1 to RK-22, and the private notes) ---- */
t("RK-1: two made-up lies never name the same damage type", () => {
  const f2 = { ...facts, weaknesses: [], resistances: [{ type: "bleed", value: 3, label: "bleed 3", typeLabel: "bleed", invertible: false }], immunities: [] };
  const S2 = buildSections(f2);
  let card = applyAttempt(newCard({}), S2, f2, { key: "bo", name: "Bo", sec: "identity", degree: D.S, now: 0, rng: () => 0 }).card;
  card = applyAttempt(card, S2, f2, { key: "ash", name: "Ash", sec: "weaknesses", degree: D.CF, now: 1, rng: () => 0 }).card;
  card = applyAttempt(card, S2, f2, { key: "cy", name: "Cy", sec: "resistances", degree: D.CF, now: 2, rng: () => 0 }).card;
  const w = card.lies.weaknesses.lines.find(l => l.type)?.type, r = card.lies.resistances.lines.find(l => l.type)?.type;
  assert.ok(w && r && w !== r, `${w} / ${r}`);
});
t("RK-2: the entry's name must be whole words of the creature's", () => {
  assert.equal(namedFor("Giant Rat A", "Giant Rat"), true); assert.equal(namedFor("Elite Giant Rat", "Giant Rat"), true);
  assert.equal(namedFor("Pirate Captain", "Rat"), false); assert.equal(namedFor("Strategist Morat", "Rat"), false); assert.equal(namedFor("Boozer the Brute", "Ooze"), false);
  assert.equal(namedFor("Goblin Warrior (2)", "Goblin Warrior"), true); assert.equal(namedFor("Lord Vex", "Goblin Warrior"), false);
});
t("RK-2, RKS-1: which card a creature uses, on a GM's page and a player's", () => {
  const src = "Compendium.pf2e.pathfinder-monster-core.Actor.rat";
  uuids.set(src, { name: "Rat" });
  const pirate = fakeActor({ id: "p1", name: "Pirate Captain", source: src });
  const rat = fakeActor({ id: "r1", name: "Rat B", source: src });
  assert.equal(kindOf(pirate, true), "Actor_p1"); assert.equal(kindOf(rat, true), "Compendium_pf2e_pathfinder-monster-core_Actor_rat");
  uuids.delete(src);   /* a player's page without the compendium's index: never guesses "shares" */
  assert.equal(kindOf(rat, false), "Actor_r1");
  rat.flags["angel-recall-knowledge"].kind = src;   /* once the GM's page has settled it, every page agrees */
  assert.equal(kindOf(rat, false), "Compendium_pf2e_pathfinder-monster-core_Actor_rat");
});
t("RK-3: what the party learned is kept on the card, and can be drawn without the creature", () => {
  let card = A(newCard({}), { sec: "abilities", degree: D.S }).card;
  recordSeen(card, S, "Huge · Beast · Creature 6");
  assert.deepEqual(Object.keys(card.seen).sort(), ["abilities", "identity"]);
  assert.equal(card.seen.identity.length, 1, "only the name line of what it is"); assert.equal(card.head, "Huge · Beast · Creature 6");
  assert.equal(card.total.abilities, 2);
  const drawn = seenSections(card, S.map(s => ({ ...s, lines: [] })));
  assert.equal(drawn.find(s => s.key === "abilities").lines.length, 2); assert.equal(drawn.find(s => s.key === "defences").lines.length, 0);
  /* 0.2.2: the GM's card counts what went with the sheet instead of saying "Nothing notable" */
  assert.equal(lostLines(card, drawn.find(s => s.key === "defences")), S.find(s => s.key === "defences").lines.length);
  assert.equal(lostLines(card, drawn.find(s => s.key === "abilities")), 0);
  assert.equal(partyState(card, "identity", card.total.identity), "partial");
});
t("RK-4: persistent damage keeps its word, also in a lie", () => {
  assert.equal(damageText([{ formula: "1d8+4", type: "piercing" }, { formula: "1d6", type: "fire", category: "persistent" }]), "1d8+4 piercing plus 1d6 persistent fire");
  const f2 = { ...facts, attacks: [{ name: "Jaws", bonus: 9, ranged: false, range: "", traits: [], damage: [{ formula: "1d6", type: "bleed", category: "persistent" }], effects: [] }] };
  assert.match(lieLines(newCard({}), buildSections(f2).find(s => s.key === "attacks"), f2, () => 0)[0].text, /1d6 persistent bleed/);
});
t("RK-5: \"known\" is counted one way, as the player's card shows it", () => {
  const c = newCard({}); c.identified = true;
  c.known.weaknesses = ["w-slashing"]; c.lies.weaknesses = { lines: [{ text: "Weakness: cold 5", type: "cold" }], by: "Bo", wrong: false };
  c.known.senses = ["perception", "speed"]; c.total = { weaknesses: 1, senses: 2 };
  assert.equal(partyState(c, "weaknesses", 1), "all"); assert.equal(partyState(c, "senses", 2), "all"); assert.equal(partyState(c, "senses", 3), "partial");
  const [row] = rowsFor({ k: c }, false, SECTION_KEYS);
  assert.equal(row.known, 2); assert.equal(row.partial, 0, "no extra \"in part\" for a section holding a lie");
  assert.equal(sectionView(c, sec("senses")).state, "all");
});
t("RK-8: an attack effect the module can't name shows by its slug", async () => {
  const f = await readFacts(npc({ melee: [{ id: "m1", name: "Fangs", isRanged: false, system: { traits: { value: [] }, range: {}, damageRolls: {}, attackEffects: { value: ["grab", "venom-x"] } } }] }));
  assert.deepEqual(f.attacks[0].effects, ["PF2E.Grab", "venom-x"]);
});
t("RK-7: a creature's Lores are on its Skills line; untrained skills PF2e adds aren't", async () => {
  const f = await readFacts(npc({ skills: { athletics: { label: "Athletics", mod: 12, modifiers: [] }, arcana: { label: "Arcana", mod: 2, modifiers: [] }, "sailing-lore": { label: "Sailing Lore", mod: 8, lore: true, modifiers: [] } }, sourceSkills: { athletics: {} } }));
  assert.deepEqual(f.skills.map(s => `${s.label} ${s.mod}`), ["Athletics 12", "Sailing Lore 8"]);
});
t("RK-9: steady numbers leave out what is happening to it now", () => {
  const items = [{ id: "own", type: "action", slug: "aura", name: "Aura" }, { id: "eff", type: "effect", slug: "effect-raise-a-shield", name: "Effect: Raise a Shield" }, { id: "eff2", type: "effect", slug: "spell-effect-x", name: "Spell Effect: X" }];
  const a = { items: { get: id => items.find(i => i.id === id), filter: f => items.filter(f) } };
  const stat = { modifiers: [
    { slug: "frightened", type: "status", modifier: -2 }, { slug: "effect-raise-a-shield", type: "circumstance", modifier: 2, source: null },
    { slug: "x", label: "Spell Effect: X", type: "status", modifier: -1 }, { slug: "y", type: "status", modifier: -1, source: "Actor.a.Item.eff2" },
    { slug: "aura", type: "status", modifier: 1, source: null }, { slug: "base", type: "untyped", modifier: 8, source: null },
  ] };
  assert.equal(tempPart(stat, a), -2, "frightened -2, shield +2 (by slug), the spell's -1 (by label) and -1 (by source) out; its own aura and the base stay");
  /* the shape PF2e 8.7.2 gives (read live 2026-12-18): a compendium uuid ending in the effect's id, the short label */
  const live = [{ id: "l9HR", type: "effect", slug: "spell-effect-heroism", name: "Spell Effect: Heroism" }];
  const b = { items: { get: id => live.find(i => i.id === id), filter: f => live.filter(f) } };
  assert.equal(tempPart({ modifiers: [{ slug: "heroism", label: "Heroism", type: "status", modifier: 1, source: "Compendium.pf2e.pathfinder-monster-core.Actor.f.Item.l9HR" }] }, b), 1);
  assert.equal(tempPart({ modifiers: [{ slug: "heroism", label: "Heroism", type: "status", modifier: 1, source: null }] }, b), 1, "by the short name when there is no source");
  /* a raised shield: PF2e's own `raised-shield` modifier, source null (a Hobgoblin Soldier, read live 2026-12-18) */
  assert.equal(tempPart({ modifiers: [{ slug: "base", modifier: 8, source: null }, { slug: "raised-shield", type: "circumstance", modifier: 2, source: null }] }, b), 2);
});
t("RK-15: a clock set back counts as no time gone by", () => {
  const c = A(newCard({}), { sec: "weaknesses", degree: D.F, now: 1000 }).card;
  assert.equal(charState(c, "ash", 900).resting, true); assert.equal(charState(c, "ash", 900).restLeft, REST_SECONDS);
  assert.equal(charState(c, "ash", 1000 + REST_SECONDS).resting, false);
});
t("RK-16: a lie is never the truth", () => {
  const card = A(newCard({}), { key: "bo", name: "Bo", sec: "defences", degree: D.S }).card;   /* identified: the name line known */
  /* nothing to turn round in resistances: a made-up one */
  const f2 = { ...facts, weaknesses: [], resistances: [], immunities: [] };
  const r = lieLines(card, buildSections(f2).find(s => s.key === "resistances"), f2, () => 0);
  assert.equal(r.length, 1); assert.match(r[0].text, /^Resistance: /);
  /* one speed: slower */
  const f3 = { ...facts, speeds: ["25 feet"] };
  assert.equal(lieLines(card, buildSections(f3).find(s => s.key === "senses"), f3, () => 0).find(l => /Speed/.test(l.text ?? "")).text, "Speed 15 feet");
  /* every false trait already real: one trait left out */
  const f4 = { ...facts, traits: ["Beast", "Amphibious"], falseTraits: [] };
  assert.equal(lieLines(card, buildSections(f4).find(s => s.key === "identity"), f4, () => 0).find(l => l.text)?.text, "Traits: Beast");
  /* an empty section: "Nothing notable" is the truth, recorded as the truth and said so */
  const res = A(card, { sec: "spells", degree: D.CF });
  assert.equal(res.outcome.kind, "lie"); assert.equal(res.outcome.truthful, true); assert.equal(res.card.lies.spells, undefined); assert.equal(res.card.known.spells, "all");
  assert.equal(charState(res.card, "ash", 1001).crit, true, "still a critical-failure lock");
  assert.equal(lieIsTruth(sec("abilities"), []), false);
});
t("RK-17: an innate spell's uses a day", async () => {
  const sp = (name, max, cantrip = false) => ({ name, isCantrip: cantrip, rank: 4, system: { location: { value: "e1", uses: { value: max, max } } } });
  const f = await readFacts(npc({ entries: [{ id: "e1", name: "Divine Innate Spells", system: { prepared: { value: "innate" }, spelldc: { dc: 20, value: 12 } } }], spells: [sp("Chain Lightning", 3), sp("Heal (At Will)", 1), sp("Fly", 1)] }));
  assert.deepEqual(f.spells[0].ranks[0].spells, ["Chain Lightning (×3)", "Heal (At Will)", "Fly"]);
});
/* 0.2.1: the bug list of 2026-12-22 (RK1 to RK4 there), expected answers from PF2e's own stat blocks */
t("0.2.1: prepared spells show at their slot's rank, and as often as they are prepared", async () => {
  const sp = (id, name, rank, cantrip = false) => ({ id, name, rank, isCantrip: cantrip, system: { location: { value: "e1" } } });
  const slot = (...ids) => ({ prepared: ids.map(id => ({ id, expended: id === "blizz" })) });
  const entry = { id: "e1", name: "Arcane Prepared Spells", system: { prepared: { value: "prepared" }, spelldc: { dc: 36, value: 28 }, slots: { slot0: slot("shield"), slot4: slot("dispel", "blizz", "blizz"), slot3: slot("barrage", null) } } };
  const f = await readFacts(npc({ entries: [entry], spells: [sp("shield", "Shield", 1, true), sp("dispel", "Dispel Magic", 2), sp("barrage", "Force Barrage", 1), sp("blizz", "Howling Blizzard", 4), sp("spare", "Fly", 4)] }));
  assert.equal(buildSections({ ...facts, spells: f.spells }).find(s => s.key === "spells").lines[0].text, "Arcane Prepared Spells DC 36 attack +28; 4th: Dispel Magic, Howling Blizzard (×2); 3rd: Force Barrage; Cantrips: Shield; Not prepared: Fly");
  /* nothing in its slots: the list, by each spell's own rank */
  const g = await readFacts(npc({ entries: [{ ...entry, system: { ...entry.system, slots: {} } }], spells: [sp("dispel", "Dispel Magic", 2)] }));
  assert.deepEqual(g.spells[0].ranks, [{ label: "2nd", spells: ["Dispel Magic"] }]);
  /* a spontaneous caster: how many slots a rank has */
  const h = await readFacts(npc({ entries: [{ ...entry, system: { ...entry.system, prepared: { value: "spontaneous" }, slots: { slot2: { max: 3, value: 1 } } } }], spells: [sp("dispel", "Dispel Magic", 2)] }));
  assert.equal(h.spells[0].ranks[0].label, "2nd (3 slots)");
});
t("0.2.1: rituals are on the card", async () => {
  const a = npc({ spells: [{ id: "r", name: "Angelic Messenger", rank: 7, isRitual: true, system: { location: { value: null }, ritual: {} } }] });
  a.system.spellcasting = { rituals: { dc: 31 } };
  const f = await readFacts(a);
  assert.equal(buildSections({ ...facts, spells: f.spells }).find(s => s.key === "spells").lines[0].text, "Rituals DC 31; 7th: Angelic Messenger");
});
t("0.2.1: a stat block with no spell attack or DC shows none, elite or not", async () => {
  const e = (dc, value, elite) => ({ id: "e1", name: "Innate", system: { prepared: { value: "innate" }, spelldc: { dc, value } }, statistic: { dc: { value: dc + elite, modifiers: [] }, check: { mod: value + elite, modifiers: [] } } });
  const read = async (...x) => { const [s] = (await readFacts(npc({ entries: [e(...x)] }))).spells; return [s.dc, s.attack]; };
  assert.deepEqual(await read(26, 0, 0), [26, null]); assert.deepEqual(await read(26, 0, 2), [28, null]); assert.deepEqual(await read(0, 0, 2), [null, null]); assert.deepEqual(await read(26, 18, 2), [28, 20]);
});
t("0.2.1: the words beside a number: skills, speed, AC, saves", async () => {
  const a = npc({ skills: { athletics: { label: "Athletics", mod: 6, modifiers: [{ slug: "base", modifier: 4 }, { slug: "elite", modifier: 2 }] }, crafting: { label: "Crafting", mod: 11, modifiers: [] } }, sourceSkills: { athletics: { base: 4, special: [{ base: 6, label: "to Swim" }] }, crafting: { base: 9, note: "Repair only" } } });
  a._source.system.attributes = { ac: { details: "(26 with shield raised)" }, speed: { details: "swamp stride" } };
  a._source.system.saves = { will: { saveDetail: "; +1 status to all saves vs. magic" } };
  a.system.attributes.speed = { value: 25 }; a.system.attributes.ac.value = 24; a.saves = { will: { mod: 9, modifiers: [] } };
  const text = Object.fromEntries(buildSections(await readFacts(a)).flatMap(s => s.lines.map(l => [l.id, l])));
  assert.equal(text.skills.text, "Skills: Athletics +6 (+8 to Swim), Crafting +11 (Repair only)");
  assert.equal(text.speed.text, "Speed 25 feet; swamp stride");
  assert.equal(text.ac.text, "AC 24 (26 with shield raised); Will +9 (+1 status to all saves vs. magic)");
  /* the special bonus applying right now (its predicate met) isn't in the plain number */
  a.skills.athletics = { label: "Athletics", mod: 8, modifiers: [{ slug: "base", modifier: 4 }, { slug: "elite", modifier: 2 }, { slug: "variant", modifier: 2, enabled: true }] };
  assert.deepEqual((await readFacts(a)).skills[0], { label: "Athletics", mod: 6, special: [{ label: "to Swim", mod: 8 }] });
  /* a lie about skills keeps the words and moves every number; the AC's and speed's own words would tell the truth beside it */
  const S2 = buildSections(await readFacts(a));
  assert.equal(lieLines(newCard({}), S2.find(s => s.key === "skills"), facts, () => 0).find(l => /Skills/.test(l.text ?? "")).text, "Skills: Athletics +3 (+5 to Swim), Crafting +8");
  assert.equal(lieLines(newCard({}), S2.find(s => s.key === "senses"), facts, () => 0).find(l => /Speed/.test(l.text ?? "")).text, "Speed 15 feet");
  assert.equal(lieLines(newCard({}), S2.find(s => s.key === "defences"), facts, () => 0).find(l => /AC/.test(l.text ?? "")).text.split(";")[0], "AC 21");
  /* only words, no speed: nothing to lie about */
  a.system.attributes.speed = { value: 0 };
  assert.equal(lieLines(newCard({}), buildSections(await readFacts(a)).find(s => s.key === "senses"), facts, () => 0).some(l => /Speed/.test(l.text ?? "")), false);
});
t("0.2.1: DCs in a learned ability's text are for players too", () => {
  assert.equal(withDCs("a @Check[reflex|dc:24|basic] save"), "a @Check[reflex|dc:24|basic|showDC:all] save");
  assert.equal(withDCs("@Check[will|dc:20|showDC:owner]"), "@Check[will|dc:20|showDC:all]");
  for (const said of ["[[/act escape dc=20]] (DC 20)", "[[/act disable-device dc=22]]{DC 22 Thievery}"]) assert.equal(withDCs(said, true), said);
  assert.equal(withDCs("@Check[will|dc:20|showDC:gm]"), "@Check[will|dc:20|showDC:gm]");
  assert.equal(withDCs("[[/act escape dc=20]]", true), "[[/act escape dc=20]] (DC 20)"); assert.equal(withDCs("[[/act escape dc=20]]", false), "[[/act escape dc=20]]");
});
t("RK-20 and RKS-5: text is parsed, the GM's secrets left out, and cut at a sentence", () => {
  assert.equal(plain('<p>Seen <b>here</b>.</p><section class="secret"><p>GM only</p></section>'), "Seen here .");
  assert.equal(unlink("Uses @UUID[Compendium.x.Item.y]{Grab} and @Check[fortitude|dc:20]."), "Uses Grab and DC 20 Fortitude.");
  /* review round 2, N3: PF2e's bare `basic`, damage categories, `type:` checks, formula DCs, an unclosed link */
  assert.equal(unlink("@Check[reflex|dc:24|basic] and @Damage[2d6[persistent,fire],1d4[cold]]"), "DC 24 Reflex (basic) and 2d6 persistent fire plus 1d4 cold");
  assert.equal(unlink("@Check[type:fortitude|dc:20] or @Check[will|dc:resolve(@actor.level)]"), "DC 20 Fortitude or Will");
  assert.equal(unlink("broken @Damage[2d6"), "broken @Damage[2d6");
  assert.equal(unlink("takes @Damage[2d6[fire]] damage (@Check[reflex|dc:24|basic:true] save) in a @Template[cone|distance:30]; @UUID[Compendium.a.b] [[/r 1d4 #x]]"), "takes 2d6 fire damage (DC 24 Reflex (basic) save) in a 30-foot cone; b 1d4");
  const long = `${"A sentence here. ".repeat(40)}`;
  const cut = cutText(long, 600);
  assert.ok(cut.length <= 602 && cut.endsWith("…") && /\. …$/.test(cut), cut.slice(-20));
  assert.equal(cutText("short", 600), "short");
});
t("RK-22, data version: old cards are brought up to date once", () => {
  const all = { k: { v: 1, name: "X", known: {}, lies: { weaknesses: { lines: [], by: "Bo", at: 5, wrong: true, wrongAt: 6 } }, chars: { a: { crit: true, critAt: 3 } } } };
  assert.equal(migrateCards(all), true); assert.equal(all.k.v, CARD_VERSION); assert.deepEqual(all.k.seen, {});
  assert.equal(all.k.lies.weaknesses.at, undefined); assert.equal(all.k.chars.a.critAt, undefined); assert.equal(all.k.chars.a.crit, true);
  assert.equal(migrateCards(all), false);
});
t("RK-13: a GM edit on a creature with no card makes it in one write; Forget never makes one", async () => {
  resetSettings({}); written.length = 0;
  const gob = fakeActor({ id: "g1", name: "Goblin", img: "g.png", itemTypes: {}, items: { find: () => null, get: () => null }, system: {}, prototypeToken: {} });
  actors.set("g1", gob); uuids.set("Actor.g1", gob);
  const f = await handleEdit({ op: "forget", kind: "Actor_g1" });
  assert.equal(f.ok, false); assert.equal(written.length, 0); assert.deepEqual(cards(), {});
  const r = await handleEdit({ op: "show", kind: "Actor_g1", sec: "defences", targetUuid: "Actor.g1" });
  assert.equal(r.ok, true); assert.equal(written.length, 1, "one write");
  assert.equal(cards().Actor_g1.known.defences, "all"); assert.equal(cards().Actor_g1.total.defences, 1);
  const h = await handleEdit({ op: "hide", kind: "Actor_g1", sec: "defences" });
  assert.equal(h.ok, true); assert.equal(cards().Actor_g1.known.defences, undefined);
  assert.equal((await handleEdit({ op: "forget", kind: "Actor_g1" })).ok, true); assert.deepEqual(cards(), {});
});

/* ---- round 1 of the 0.2.0 review ---- */
const SRC = "Compendium.pf2e.pathfinder-monster-core.Actor.gob";
const KEY = "Compendium_pf2e_pathfinder-monster-core_Actor_gob";
function goblin(id, name) {
  const a = fakeActor({ id, name, source: SRC, img: "g.png", ...npc(), prototypeToken: {}, identificationDCs: { standard: { dc: 15 }, lore: [{ dc: 10 }, { dc: 8 }], skills: ["nature"] } });
  a.name = name;
  a.update = async u => { for (const [k, v] of Object.entries(u)) { const key = k.split(".").pop(); a.flags["angel-recall-knowledge"][key] = v; } };
  actors.set(id, a); uuids.set(a.uuid, a);
  return a;
}
t("review 1, finding 1: a placed creature renamed before its card is used gets its own card; after first use a rename doesn't move it", async () => {
  uuids.set(SRC, { name: "Goblin Warrior" });
  const g = goblin("gw1", "Goblin Warrior");
  await settleKind(g, { auto: true });                    /* its token made */
  assert.equal(g.getFlag("angel-recall-knowledge", "kind"), SRC); assert.equal(g.getFlag("angel-recall-knowledge", "kindAuto"), true);
  g.name = "Lord Vex"; await settleKind(g, { auto: true, redo: true });   /* renamed: settled again */
  assert.equal(g.getFlag("angel-recall-knowledge", "kind"), "own"); assert.equal(kindOf(g, false), "Actor_gw1");
  const h = goblin("gw2", "Goblin Warrior B");
  await settleKind(h, { auto: true }); await settleKind(h);   /* first used: for good */
  assert.equal(h.getFlag("angel-recall-knowledge", "kindAuto"), false);
  h.name = "Captain Hook"; await settleKind(h, { auto: true, redo: true });
  assert.equal(kindOf(h, false), KEY, "a rename after first use doesn't move it");
});
t("review 2, N1 and N2: the GM's card choice is firm at once; a copy of a used creature settles from its own name", async () => {
  uuids.set(SRC, { name: "Goblin Warrior" });
  const g = goblin("gw5", "Goblin Warrior Chief");
  await settleKind(g, { auto: true });
  await g.update({ "flags.angel-recall-knowledge.kind": "own", "flags.angel-recall-knowledge.kindAuto": false });   /* what "Give it its own card" writes */
  await settleKind(g);                                    /* its first try */
  assert.equal(kindOf(g, false), "Actor_gw5");
  const c = goblin("gw6", "Chief Grok");                  /* a copy of a used goblin, renamed */
  await c.update({ "flags.angel-recall-knowledge.kind": SRC, "flags.angel-recall-knowledge.kindAuto": false });
  await settleKind(c, { auto: true, redo: true, fresh: true });
  assert.equal(kindOf(c, false), "Actor_gw6");
  assert.match(readFileSync(new URL("card.mjs", dir), "utf8"), /flags\.\$\{ID\}\.kindBy`\]: "gm"/, "the GM tools mark their choice");
  const sh = goblin("gw8", "Raider Chief");                /* a copy of one the GM shared keeps the share (round 3, R3-1) */
  await sh.update({ "flags.angel-recall-knowledge.kind": SRC, "flags.angel-recall-knowledge.kindAuto": false, "flags.angel-recall-knowledge.kindBy": "gm" });
  await settleKind(sh, { auto: true, redo: true, fresh: true });
  assert.equal(kindOf(sh, false), KEY);
  const o = goblin("gw7", "Goblin Warrior");              /* a copy of one the GM gave its own card keeps it */
  await o.update({ "flags.angel-recall-knowledge.kind": "own", "flags.angel-recall-knowledge.kindAuto": false });
  await settleKind(o, { auto: true, redo: true, fresh: true });
  assert.equal(kindOf(o, false), "Actor_gw7");
});
t("review 1, finding 2: Show is refused when the creature's sheet can't be read", async () => {
  resetSettings({ K: { ...newCard({ name: "Gone", ref: "Actor.gone" }), src: "" } });
  const r = await handleEdit({ op: "show", kind: "K", sec: "weaknesses" });
  assert.equal(r.ok, false); assert.equal(cards().K.known.weaknesses, undefined);
});
t("review 1, finding 3: old cards are read once and keep their words; a known section with no words says so", async () => {
  uuids.set(SRC, { name: "Goblin Warrior" });
  const g = goblin("gw3", "Goblin Warrior");
  resetSettings({ [KEY]: { v: 1, name: "Goblin Warrior", ref: g.uuid, src: SRC, identified: true, known: { defences: "all", weaknesses: "all" }, lies: {}, chars: {} } });
  await migrate();
  const c = cards()[KEY];
  assert.equal(c.v, CARD_VERSION); assert.equal(c.seen.defences.length, 2); assert.deepEqual(c.seen.weaknesses, []);
  const old = { known: { defences: "all" }, seen: {} };
  assert.equal(seenSections(old, S).find(s => s.key === "defences").lines[0].id, "not-kept");
  /* learned line by line: the placeholder still shows on the player's card (review round 2, N5) */
  const byLine = { known: { defences: ["ac"] }, seen: {} };
  const v = sectionView(byLine, seenSections(byLine, S).find(s => s.key === "defences"));
  assert.match(JSON.stringify(v), /words weren't kept/);
  /* a deleted creature leaves its words on the card */
  resetSettings({ [KEY]: { ...newCard({ name: "Goblin Warrior", ref: g.uuid }), src: SRC, known: { defences: "all" } } });
  for (const id of ["gw2", "gw3", "gw8"]) actors.delete(id);
  await onActorDeleted(g);
  assert.equal(cards()[KEY].ref, "", "no other goblin in the world"); assert.equal(cards()[KEY].seen.defences.length, 2);
});
t("review 1, finding 9: a try's refusals", async () => {
  resetSettings({});
  uuids.set(SRC, { name: "Goblin Warrior" });
  const g = goblin("gw4", "Goblin Warrior");
  const tok = (id, hidden, scene) => { const d = { documentName: "Token", hidden, parent: { id: scene }, actor: g, texture: { src: "t.png" }, uuid: `Scene.${scene}.Token.${id}` }; uuids.set(d.uuid, d); return d.uuid; };
  const hero = fakeActor({ id: "h1", name: "Ash", type: "character", testUserPermission: (u) => u.id === "p1", skills: { nature: { label: "Nature" } }, itemTypes: { feat: [] } });
  uuids.set(hero.uuid, hero);
  const player = { id: "p1", isGM: false, viewedScene: "s1" };
  const go = (targetUuid, o = {}) => handleAttempt({ targetUuid, actorUuid: hero.uuid, section: "defences", statistic: "nature", total: 20, nat: 10, ...o }, player);
  assert.match((await go(tok("a", true, "s1"))).text, /can't be found/, "a hidden token");
  assert.match((await go(tok("b", false, "s2"))).text, /can't be found/, "a token on another scene");
  assert.match((await go(g.uuid)).text, /can't be found/, "a world actor with no card yet");
  assert.match((await go(tok("c", false, "s1"), { statistic: "arcana" })).text, /can't recall this creature/, "a skill that doesn't fit");
  assert.match((await handleAttempt({ targetUuid: tok("d", false, "s1"), actorUuid: hero.uuid, section: "defences", statistic: "nature", total: 20 }, { id: "p2", isGM: false, viewedScene: "s1" })).text, /don't own/, "someone else's character");
  grantLore("old", { userId: "p1", actorUuid: hero.uuid, slug: "sailing-lore", kind: KEY, ease: "easy" });
  const realNow = Date.now; Date.now = () => realNow() + 11 * 60 * 1000;
  try { assert.match((await go(tok("e", false, "s1"), { statistic: "sailing-lore", loreRequestId: "old" })).text, /ruling wasn't found/, "a Lore ruling older than 10 minutes"); }
  finally { Date.now = realNow; }
  const ok = await go(tok("f", false, "s1"));
  assert.equal(ok.ok, true); assert.equal(cards()[KEY].known.defences, "all"); assert.equal(cards()[KEY].seen.defences.length, 2);
});

/* a stand-in PF2e creature for readFacts */
function npc({ melee = [], skills = {}, sourceSkills = {}, entries = [], spells = [] } = {}) {
  return {
    name: "Test", type: "npc", level: 2, system: { traits: { value: [] }, attributes: { ac: { value: 15 }, hp: { max: 20 } }, details: {}, perception: { senses: [] }, actions: [] },
    _source: { system: { skills: sourceSkills } }, skills, saves: {}, attributes: {},
    itemTypes: { melee, spellcastingEntry: entries, spell: spells, action: [] },
    items: { find: () => null, get: () => null },
  };
}

/* ---- 0.2.2: the full bug check ---- */
/* 0.3.0: the windows in Foundry's own look */
t("styles: only Foundry's colours, fonts and text sizes", () => {
  const css = readFileSync(new URL("style.mjs", dir), "utf8");
  assert.equal(css.match(/#[0-9a-f]{3,8}\b|rgba?\(/gi), null, "no colour of our own");
  assert.equal(css.match(/font-size:\s*(?!\s|var\()[^;]+/g), null, "no text size of our own");
  assert.equal(css.match(/font-size-1[0-3]\b/g), null, "nothing under the body size");
});
t("windows: a free spot, stepped by a title bar, inside the screen", () => {
  const view = { width: 1600, height: 1000 }, want = { left: 101, top: 48, width: 560, height: 640 };
  assert.deepEqual(freeSpot(want, [], view), want);
  assert.deepEqual(freeSpot(want, [{ left: 101, top: 48 }, { left: 137, top: 84 }], view), { ...want, left: 173, top: 120 });
  const small = freeSpot({ ...want, left: 4000, top: 900, height: 900 }, [], { width: 1000, height: 760 });
  assert.deepEqual(small, { left: 440, top: 0, width: 560, height: 760 }, "a place saved on a bigger screen comes back inside this one");
  assert.ok(freeSpot(want, [{ left: 440, top: 120 }], { width: 1000, height: 760 }), "ends when there is no room left to step");
  assert.deepEqual(freeSpot({ ...want, left: 1040, top: 360 }, [{ left: 1040, top: 360 }], view), { ...want, left: 1004, top: 324 }, "from the bottom corner it steps up and left");
});
t("windows: a height the list chose itself isn't kept, one set by hand is", () => {
  const now = { left: 5, top: 6, width: 420, height: 160 };
  assert.deepEqual(placeToKeep(now, 160), { left: 5, top: 6, width: 420 }, "moved only");
  assert.deepEqual(placeToKeep({ ...now, height: 300 }, 160), { ...now, height: 300 }, "sized by hand");
  assert.deepEqual(placeToKeep(now, undefined), now, "a card keeps its whole place");
});
t("the toolbar button: a GM's joins Fights when that group is there, a player's stays in Token Controls", () => {
  let hook; const on = Hooks.on; Hooks.on = (n, f) => { if (n === "getSceneControlButtons") hook = f; }; controlHook(); Hooks.on = on;
  const id = "angel-recall-knowledge-recall", bar = (gm, groups) => { game.user.isGM = gm; const c = Object.fromEntries(groups.map(g => [g, { tools: {} }])); hook(c); game.user.isGM = true; return c; };
  const both = bar(true, ["tokens", "encounters"]);
  assert.equal(both.encounters.tools[id].order, 4); assert.equal(both.encounters.tools[id].title, "Recall Knowledge"); assert.equal(both.tokens.tools[id], undefined);
  assert.ok(bar(true, ["tokens"]).tokens.tools[id]);
  const player = bar(false, ["tokens", "encounters"]);
  assert.ok(player.tokens.tools[id]); assert.equal(player.encounters.tools[id], undefined);
});
t("a success that shows a lie up says which", () => {
  const card = { ...newCard({ name: "X" }), identified: true, lies: { defences: { lines: [{ text: "AC 1" }], by: "Ash" } } };
  const r = applyAttempt(card, [{ key: "defences", name: "Defences", lines: [{ id: "ac", text: "AC 9" }] }], {}, { key: "a", name: "Ash", sec: "defences", degree: D.S, now: 0 });
  assert.deepEqual(r.outcome.exposed, ["defences"]);
});
t("the GM's whisper says first what to tell the players", () => {
  const base = { who: "Ash", target: "Dire Wolf", section: "Defences", stat: "Nature", total: 3, nat: 1, dc: 20, step: 1, degree: 0 };
  const lie = whisperWords({ ...base, o: { kind: "lie" }, lie: "AC 15" });
  assert.equal(lie.lead, "Tell them this lie: AC 15");
  assert.equal(lie.roll, "Ash on Dire Wolf, Defences: Nature 3 (d20 1) vs DC 20, hard: critical failure.");
  assert.match(lie.note, /^The party sees it as a success\..*locked out/);
  const ok = whisperWords({ ...base, o: { kind: "truth" }, bonus: "Weaknesses", total: 30, nat: 20, dc: 18, step: 0, degree: 3 });
  assert.equal(ok.lead, "Shown to the party: Defences and one line of Weaknesses.");
  const first = whisperWords({ ...base, o: { kind: "truth", identifiedNow: true }, exposed: ["Attacks"], degree: 2 });
  assert.equal(first.lead, "Shown to the party: Defences and the creature's name.");
  assert.equal(first.note, "They now see that what they believed about Attacks was wrong.");
  assert.match(ok.roll, /vs DC 18: critical success\.$/);
  assert.equal(whisperWords({ ...base, o: { kind: "nothing" }, degree: 1 }).note, "Ash can try again after resting 10 minutes.");
  assert.equal(whisperWords({ ...base, o: { kind: "locked" }, degree: 3 }).lead, "Tell them: nothing certain.");
  assert.equal(whisperWords({ ...base, o: { kind: "lie", repeat: true } }).lead, "Tell them: nothing new.");
  assert.match(whisperWords({ ...base, o: { kind: "lie", truthful: true } }).lead, /^Shown to the party/);
  assert.match(whisperWords({ ...base, o: { kind: "truth" }, step: 0, loreEase: "very-easy", degree: 2 }).roll, /DC 20 \(very easy Lore\): success/);
  assert.equal(stepWord(9), "incredibly hard");
});

const NOW = await import("../../scripts/rules.mjs"), FX = await import("../../scripts/facts.mjs"), ST = await import("../../scripts/store.mjs");
t("0.2.2: the card leaves out what an effect lent the creature, and drained's lower maximum", async () => {
  const eff = { id: "e1", type: "effect", name: "Spell Effect: Resist Energy (Fire)", slug: "spell-effect-resist-energy", system: { rules: [{ key: "ActorTraits", add: ["fire"] }, { key: "CreatureSize", value: "large" }] } };
  const a = npc();
  a.items = Object.assign([eff], { get: id => [eff].find(i => i.id === id) });
  a._source.system = { traits: { value: ["goblin"], size: { value: "sm" } }, skills: {}, attributes: { resistances: [{ type: "cold", value: 2 }], speed: { value: 25, otherSpeeds: [] } }, perception: { senses: [{ type: "low-light-vision" }] } };
  a.system.traits = { value: ["goblin", "fire"], size: { value: "lg" } };
  a.system.attributes.hp = { max: 14, modifiers: [{ slug: "drained", modifier: -6, enabled: true }] };
  a.system.movement = { speeds: { land: { value: 40, source: "Resist Energy" }, fly: { value: 30, source: "Resist Energy" }, swim: { value: 15 } } };
  a.system.perception.senses = [{ type: "low-light-vision", label: "low-light vision" }, { type: "darkvision", label: "darkvision", source: eff.name }];
  a.attributes = { resistances: [{ type: "fire", value: 5, label: "fire 5", source: eff.name }, { type: "cold", value: 10, label: "cold 10", source: eff.name }, { type: "acid", value: 3, label: "acid 3", source: "Slimy Hide" }] };
  const was = CONFIG.PF2E.conditionTypes; CONFIG.PF2E.conditionTypes = { ...was, drained: "x" };
  const f = await FX.readFacts(a, { enrich: false }); CONFIG.PF2E.conditionTypes = was;
  assert.deepEqual(f.resistances.map(r => r.label), ["cold 2", "acid 3"]);
  assert.deepEqual(f.senses, ["low-light vision"]); assert.deepEqual(f.speeds, ["25 feet", "swim 15 feet"]);
  assert.deepEqual(f.traits, ["goblin"]); assert.equal(f.hp, 20);
  /* its own ability gives the same things: PF2e names only the effect, and they stay */
  const own = [eff, { id: "o1", type: "action", name: "Fiery", system: { rules: [{ key: "Resistance", type: ["fire"], value: 4 }, { key: "BaseSpeed", selector: "fly", value: 20 }, { key: "Sense", selector: "darkvision" }, { key: "ActorTraits", add: ["fire"] }] } }];
  a.items = Object.assign(own, { get: id => own.find(i => i.id === id) });
  const g = await FX.readFacts(a, { enrich: false });
  assert.deepEqual(g.resistances.map(r => r.label), ["fire 4", "cold 2", "acid 3"]); assert.deepEqual(g.speeds, ["25 feet", "fly 20 feet", "swim 15 feet"]);
  assert.deepEqual(g.senses, ["low-light vision", "darkvision"]); assert.deepEqual(g.traits, ["goblin", "fire"]);
});
t("0.2.2: shared texts and links with no words of their own are kept in words", () => {
  const was = game.i18n.localize; game.i18n.localize = k => (k === "X.Grab" ? "<p>It grabs you.</p><p>See @UUID[Compendium.pf2e.conditionitems.Item.Grabbed].</p>" : k);
  try { assert.equal(FX.unlink(FX.plain(FX.localized("<p>@Localize[X.Grab]</p>"))), "It grabs you. See Grabbed."); assert.equal(FX.localized("@Localize[X.None]"), ""); }
  finally { game.i18n.localize = was; }
});
t("0.2.2: a lie is never one of the creature's own true lines", () => {
  const card = NOW.newCard({ name: "x" });
  const facts = { level: 5, weaknesses: [{ type: "fire", value: 8, invertible: true }], resistances: [{ type: "fire", value: 8, invertible: true }], immunities: [] };
  for (let i = 0; i < 40; i++) for (const key of ["weaknesses", "resistances"]) assert.ok(!/fire/.test(NOW.lieLines(card, { key, lines: [] }, facts)[0].text));
  const say = (key, l) => NOW.lieLines(card, { key, lines: [l] }, {})[0].text;
  assert.equal(say("senses", { id: "speed", data: { speeds: ["5 feet"] } }), "Speed 15 feet");
  assert.equal(say("senses", { id: "speed", data: { speeds: ["25 feet"] } }), "Speed 15 feet");
  assert.equal(say("defences", { id: "hp", data: { hp: 1 } }), "HP 5");
  assert.match(say("defences", { id: "ac", data: { ac: 1, saves: {} } }), /^AC 4/);
});
t("0.2.2: with the other section known whole, a lie is still made up (a section known whole says yes to any line)", () => {
  const facts = { level: 1, weaknesses: [], resistances: [{ type: "cold", value: 2, invertible: true }], immunities: [] };
  const S = [{ key: "weaknesses", lines: [] }, { key: "resistances", lines: [{ id: "r-cold", text: "Resistance: cold 2" }] }];
  const c = NOW.newCard({ name: "x" }); c.identified = true; c.known.resistances = "all";
  const r = NOW.applyAttempt(c, S, facts, { key: "h", name: "Ash", sec: "weaknesses", degree: 0, now: 0 });
  assert.equal(r.outcome.truthful, false); assert.match(r.card.lies.weaknesses.lines[0].text, /^Weakness: (?!cold)/);
});
t("0.2.2: a second lie differs from the one struck through, which stays struck; with nothing else to say, nothing comes to mind", () => {
  const S = [{ key: "defences", lines: [{ id: "hp", text: "HP 90", data: { hp: 90 } }] }, { key: "abilities", lines: [{ id: "a-x", text: "X" }] }];
  let c = NOW.newCard({ name: "x" }); c.identified = true;
  const seen = [];
  for (const who of ["a", "b", "c"]) {
    c = NOW.applyAttempt(c, S, {}, { key: who, name: who, sec: "defences", degree: 0, now: 0 }).card;
    seen.push(c.lies.defences.lines[0].text); assert.equal(NOW.sectionView(c, S[0]).wrong?.length ?? 0, seen.length - 1);
    c.lies.defences.wrong = true;
  }
  for (const [key, line, facts] of [["senses", { id: "speed", text: "Speed 25 feet", data: { speeds: ["25 feet"] } }], ["senses", { id: "speed", text: "", data: { speeds: ["25 feet", "fly 40 feet"] } }], ["defences", { id: "hp", text: "HP 2", data: { hp: 2 } }], ["identity", { id: "traits", text: "Traits: Beast", data: { traits: ["Beast"] } }, { falseTraits: ["Aquatic", "Fire"] }]]) {
    let c = NOW.newCard({ name: "x" }); c.identified = true; const said = [];
    for (const who of ["a", "b", "c", "d"]) { const r = NOW.applyAttempt(c, [{ key, lines: [line] }], facts ?? {}, { key: who, name: who, sec: key, degree: 0, now: 0 }); c = r.card; if (r.outcome.kind === "lie" && !r.outcome.truthful && !r.outcome.repeat) { said.push(c.lies[key].lines[0].text); c.lies[key].wrong = true; } }
    assert.equal(new Set(said).size, said.length, said.join(" / ")); assert.ok(!said.includes(line.text)); assert.ok(said.length >= 2);
  }
  assert.equal(new Set(seen).size, 3); assert.equal(NOW.sectionView(c, S[0]).wrong.length, 3);
  let r = NOW.applyAttempt(c, S, {}, { key: "d", name: "d", sec: "abilities", degree: 0, now: 0 }); assert.equal(r.outcome.kind, "lie"); r.card.lies.abilities.wrong = true;
  r = NOW.applyAttempt(r.card, S, {}, { key: "e", name: "e", sec: "abilities", degree: 0, now: 0 });
  assert.equal(r.outcome.kind, "nothing"); assert.equal(r.card.chars.e.crit, true); assert.equal(r.card.lies.abilities.wrong, true);
});
t("0.2.2: a learned line the creature no longer has doesn't count as known; no creature-type trait still leaves skills; no vision is said", async () => {
  const c = NOW.newCard({ name: "x" }); c.known.weaknesses = ["w-fire"];
  assert.equal(NOW.partyState(c, "weaknesses", 1, [{ id: "w-cold" }]), "hidden");
  assert.equal(ST.recallSkills({ identificationDCs: { skills: [], standard: { dc: 15 } } }).length, 7); assert.deepEqual(ST.recallSkills({ identificationDCs: { skills: ["nature"] } }), ["nature"]); assert.deepEqual(ST.recallSkills({}), []);
  const a = npc(); a.system.perception = { mod: 3, vision: false, senses: [] }; assert.equal((await FX.readFacts(a, { enrich: false })).senses.length, 1);
});
t("0.2.2: Lore added to a card the party knows whole waits to be learned; a reworded line stays known", () => {
  const c = NOW.newCard({ name: "x" }); c.known.lore = "all"; c.lore = "Old one\nOld two";
  NOW.setLoreText(c, "Old one\nOld two, reworded"); assert.equal(c.known.lore, "all");
  NOW.setLoreText(c, "Old one\nOld two, reworded\nA new secret"); assert.equal(c.known.lore.length, 2);
  NOW.setLoreText(c, "Old one, better\nOld two, reworded\nA new secret"); assert.equal(c.known.lore.length, 2);
  const h = NOW.newCard({ name: "h" }); h.lore = "It fers fire"; h.known.lore = [textKey("It fers fire")].map(k => `l-${k}`); h.lies.lore = { lines: [{ id: h.known.lore[0] }], wrong: false }; NOW.setLoreText(h, "It fears fire");
  assert.equal(h.lies.lore.lines[0].id, `l-${textKey("It fears fire")}`); assert.deepEqual(h.known.lore, [h.lies.lore.lines[0].id]);
  const e = NOW.newCard({ name: "y" }); e.known.lore = "all"; NOW.setLoreText(e, "First line"); assert.equal(e.known.lore, undefined);
  const g = NOW.newCard({ name: "z" }); g.known.lore = "all"; g.lore = "a\nb"; NOW.setLoreText(g, "a"); assert.equal(g.known.lore, "all");
});
t("0.2.2: a clock set back doesn't stretch a rest, nor bring an ended one back", async () => {
  const mk = () => { const c = NOW.newCard({ name: "x" }); c.chars.h = { failAt: 90000, lastAt: 90000, tries: 1 }; c.chars.i = { failAt: 1000, lastAt: 1000, tries: 4 }; resetSettings({ k: c }); };
  const rest = (who, at) => NOW.charState(cards().k, who, at);
  try {
    mk(); game.time.worldTime = 500; await ST.onClockBack(89600);   /* it was 90100: "h" 100 seconds into the rest, "i" long done */
    assert.equal(rest("h", 500).restLeft, 500); assert.equal(rest("h", 1000).resting, false); assert.equal(rest("i", 500).resting, false); assert.equal(rest("i", 500).step, 0);
    mk(); game.time.worldTime = 500; await ST.onClockBack();   /* how far is unknown */
    assert.equal(rest("h", 500).restLeft, 600);
  } finally { game.time.worldTime = 0; }
});
t("0.2.2: a made-up type is never one a wide type takes in", () => {
  const no = { weaknesses: [], immunities: [], level: 5 }, sec = lines => ({ key: "resistances", lines });
  for (let k = 0; k < 40; k++) {
    const r = k / 40, phys = { ...no, resistances: [{ type: "physical", value: 5, exceptions: ["piercing"] }] };
    const l = NOW.lieLines(NOW.newCard({}), sec([{ id: "r-physical", text: "Resistance: physical 5" }]), phys, () => r)[0]; assert.ok(!["slashing", "bludgeoning"].includes(l.type), l.text);
  }
  const all = { ...no, resistances: [{ type: "all-damage", typeLabel: "all damage", value: 7, exceptions: [] }] }, line = [{ id: "r-all-damage", text: "Resistance: all damage 7" }];
  assert.equal(NOW.lieLines(NOW.newCard({}), sec(line), all)[0].text, "Resistance: all damage 4");
  assert.match(NOW.lieLines(NOW.newCard({}), { key: "weaknesses", lines: [] }, all)[0].text, /^Weakness: /);
});
t("0.2.2: a learned line the creature no longer has: the list says what the card shows", () => {
  const c = NOW.newCard({ name: "x" }); c.known.abilities = ["gone"]; NOW.recordSeen(c, [{ key: "abilities", lines: [{ id: "new", text: "New" }] }]);
  assert.equal(NOW.partyState(c, "abilities", 1), "hidden");
});
t("0.2.2: constant spells' effects are its own; its spell Fly doesn't hide the effect Fly; forms that are off give nothing", () => {
  const actor = (items, src = {}) => ({ _source: { system: { attributes: { speed: { value: 25, otherSpeeds: [] } }, perception: { senses: [] }, traits: { value: [], size: { value: "med" } }, ...src } }, items });
  const fly = { type: "effect", name: "Spell Effect: Fly", system: { rules: [{ key: "BaseSpeed", selector: "fly", value: 30 }] } }, v = { value: 30, source: "Fly" };
  assert.equal(FX.lentBy(actor([fly, { type: "spell", name: "Fly" }])).speed("fly", v), 0);
  assert.equal(FX.lentBy(actor([fly, { type: "spell", name: "Fly (Constant)" }])).speed("fly", v), 30);
  const big = { type: "effect", name: "Spell Effect: Enlarge", system: { rules: [{ key: "CreatureSize", value: "large" }] } };
  const form = on => ({ type: "action", name: "Change Shape", rules: [{ key: "CreatureSize", sourceIndex: 0, test: () => on }], _source: { system: { rules: [{ key: "CreatureSize", value: "large" }] } } });
  assert.equal(FX.lentBy(actor([big, form(false)])).size("lg"), "med"); assert.equal(FX.lentBy(actor([big, form(true)])).size("lg"), "lg");
  /* PF2e took the merged type off the live rule */
  const own = { type: "action", name: "Fiery", rules: [{ key: "Resistance", type: [], value: 10, sourceIndex: 0, test: () => true }], _source: { system: { rules: [{ key: "Resistance", type: ["fire"], value: 10 }] } } };
  const eff = { type: "effect", name: "Spell Effect: Resist", system: { rules: [] } };
  assert.equal(FX.lentBy(actor([eff, own], { attributes: { resistances: [{ type: "fire", value: 5 }] } })).iwr("resistances", [{ type: "fire", value: 10, source: "Spell Effect: Resist" }])[0].value, 10);
});
t("0.2.2: Hide takes a lie away with the section", async () => {
  const g = goblin("gwh", "Goblin Warrior"); uuids.set(g.uuid, g); uuids.set(SRC, { name: "Goblin Warrior" });
  const c = NOW.newCard({ name: "Goblin Warrior", ref: g.uuid }); c.known.weaknesses = ["w-cold"]; c.lies.weaknesses = { lines: [{ text: "Weakness: fire 5", type: "fire" }], by: "Ash", wrong: false }; resetSettings({ [KEY]: c });
  await ST.handleEdit({ op: "hide", kind: KEY, sec: "weaknesses" });
  assert.equal(NOW.partyState(cards()[KEY], "weaknesses"), "hidden"); assert.equal(cards()[KEY].lies.weaknesses, undefined);
});

for (const [name, f] of tests) {
  try { await f(); n++; } catch (e) { failed.push(name); console.error(`FAIL: ${name}\n`, e); }
}
if (failed.length) { console.error(`${failed.length} unit test group(s) failed: ${failed.join("; ")}`); process.exit(1); }
console.log(`${n} unit test groups passed`);
