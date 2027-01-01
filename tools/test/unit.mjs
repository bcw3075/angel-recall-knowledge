/* Unit tests: node tools/test/unit.mjs. The pure logic directly; the Foundry-side files through a thin
 * stand-in for Foundry's globals (stubs.mjs, imported first: card.mjs reads them as it loads). */
import { uuids, actors, resetSettings, fakeActor, written } from "./stubs.mjs";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { buildSections, SECTION_KEYS, SECTION_HINTS, attackText, damageText, slugOf, textKey } from "../../scripts/sections.mjs";
import { degreeOf, likelihood, dcFor, newCard, charState, applyAttempt, sectionView, lieLines, bonusLine, outcomeWords, whisperWords, stepWord, lieValue, settleLies, partyState, rowsFor, recordSeen, seenSections, lostLines, migrateCards, lieIsTruth, CARD_VERSION, REST_SECONDS, D, BEST_KNOWN } from "../../scripts/rules.mjs";
import { kindOf, namedFor, handleEdit, handleAttempt, cards, settleKind, migrate, onActorDeleted, onKindChanged, cardOff, grantLore } from "../../scripts/store.mjs";
import { readFacts, plain, cutText, unlink, tempPart, withDCs } from "../../scripts/facts.mjs";
import { CardApp } from "../../scripts/card.mjs";
import "../../scripts/list.mjs";
import "../../scripts/lore.mjs";
import "../../scripts/entry.mjs";
import "../../scripts/main.mjs";

import { freeSpot, placeToKeep, stepAside } from "../../scripts/place.mjs";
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

t("0.4.2: a GM's roll on a creature kept off the cards stays with the GM", async () => {
  const C = ChatMessage.implementation, keep = [C.create, ChatMessage.getWhisperRecipients], sentOut = [];
  C.create = async d => { sentOut.push(d); return {}; }; ChatMessage.getWhisperRecipients = () => [{ id: "gm1" }];
  const isPublic = m => !m.whisper?.length;
  try {
    actors.clear(); resetSettings({}); uuids.set(SRC, { name: "Goblin Warrior" });
    const hero = fakeActor({ id: "h1", name: "Ash", type: "character", testUserPermission: () => true, skills: { nature: { label: "Nature" } }, itemTypes: { feat: [] } });
    uuids.set(hero.uuid, hero);
    const gm = { id: "gm1", isGM: true }, player = { id: "p1", isGM: false, viewedScene: "s1" };
    const ask = (a, user, total = 20, nat = 10) => handleAttempt({ targetUuid: a.uuid, actorUuid: hero.uuid, section: "defences", statistic: "nature", total, nat }, user);
    const secret = goblin("off1", "Odo the Goblin Warrior"); secret.flags["angel-recall-knowledge"].none = true;
    /* every degree, with no card yet */
    for (const [total, nat] of [[40, 20], [20, 10], [12, 10], [2, 1]]) {
      const r = await ask(secret, gm, total, nat);
      assert.equal(r.ok, true); assert.match(r.text, /kept off the cards/);
    }
    assert.equal(sentOut.filter(isPublic).length, 0, "nothing in public chat"); assert.equal(sentOut.length, 4, "the GM is told each time");
    assert.match(sentOut[1].content, /Odo the Goblin Warrior/); assert.match(sentOut[1].content, /: success\./); assert.doesNotMatch(sentOut[3].content, /Unlock|Tell them this lie/);
    assert.deepEqual(cards(), {}, "no card made, no lock kept"); assert.equal(secret.getFlag("angel-recall-knowledge", "kind"), undefined, "its card isn't settled by it");
    assert.match((await ask(secret, player)).text, /can't be found/, "a player still can't");
    /* the shared card of its plain kind isn't taught or renamed by it */
    const plainOne = goblin("on1", "Goblin Warrior");
    resetSettings({ [KEY]: { ...newCard({ name: "Goblin Warrior", ref: plainOne.uuid }), src: SRC } });
    const before = JSON.stringify(cards());
    await ask(secret, gm); assert.equal(JSON.stringify(cards()), before);
    /* unmarked again, a try is public as always */
    sentOut.length = 0; secret.flags["angel-recall-knowledge"].none = false;
    await ask(secret, gm); assert.equal(sentOut.filter(isPublic).length, 1); assert.equal(cards()[KEY].known.defences, "all");
  } finally { [C.create, ChatMessage.getWhisperRecipients] = keep; }
});
t("0.4.3: a GM's roll on a hidden creature stays with the GM", async () => {
  const C = ChatMessage.implementation, keep = [C.create, ChatMessage.getWhisperRecipients, game.scenes], sentOut = [];
  C.create = async d => { sentOut.push(d); return {}; }; ChatMessage.getWhisperRecipients = () => [{ id: "gm1" }];
  const isPublic = m => !m.whisper?.length;
  try {
    actors.clear(); resetSettings({}); uuids.set(SRC, { name: "Goblin Warrior" });
    const hero = uuids.get("Actor.h1"), gm = { id: "gm1", isGM: true }, player = { id: "p1", isGM: false, viewedScene: "s1" };
    const gob = goblin("hid1", "Goblin Warrior A"), here = { id: "s1", tokens: [] }, other = { id: "s2", tokens: [] };
    const tok = { documentName: "Token", uuid: "Scene.s1.Token.h1", actorId: gob.id, actor: gob, hidden: true, parent: here, texture: { src: "t.png" } };
    here.tokens.push(tok); uuids.set(tok.uuid, tok);
    game.scenes = Object.assign([here, other], { active: here, get: id => [here, other].find(s => s.id === id) });
    const ask = (uuid, user = gm, total = 20, nat = 10) => handleAttempt({ targetUuid: uuid, actorUuid: hero.uuid, section: "defences", statistic: "nature", total, nat }, user);
    /* its token hidden: every degree is the GM's alone, and no card is made */
    for (const [total, nat] of [[40, 20], [20, 10], [12, 10], [2, 1]]) assert.match((await ask(tok.uuid, gm, total, nat)).text, /Goblin Warrior A is hidden, so only you see this/);
    assert.equal(sentOut.length, 4); assert.equal(sentOut.filter(isPublic).length, 0); assert.match(sentOut[0].content, /Goblin Warrior A is hidden\./); assert.doesNotMatch(sentOut[0].content, /kept off/); assert.deepEqual(cards(), {});
    assert.match((await ask(tok.uuid, player)).text, /can't be found/);
    /* marked as well: the mark is the reason given */
    gob.flags["angel-recall-knowledge"].none = true; assert.match((await ask(tok.uuid)).text, /kept off the cards/); gob.flags["angel-recall-knowledge"].none = false;
    /* asked about without its token: as long as the players can't see one and don't know its kind */
    sentOut.length = 0; await ask(gob.uuid); assert.equal(sentOut.filter(isPublic).length, 0);
    other.tokens.push({ ...tok, hidden: false, parent: other }); await ask(gob.uuid); assert.equal(sentOut.filter(isPublic).length, 0, "one in sight on a scene the players aren't on doesn't count");
    here.tokens.push({ ...tok, uuid: "Scene.s1.Token.h2", hidden: false }); await ask(gob.uuid); assert.equal(sentOut.filter(isPublic).length, 1, "one of it stands in sight");
    here.tokens.pop(); sentOut.length = 0; await ask(gob.uuid); assert.equal(sentOut.filter(isPublic).length, 1, "the players have its card already");
    sentOut.length = 0; await ask(tok.uuid); assert.equal(sentOut.filter(isPublic).length, 0, "...but this very one is hidden");
    /* a card the players don't see, because of who it is named after, isn't one they know (review F1); a failed try they heard of is (F2); a scene a player looks at counts like the active one (F3) */
    const odd = goblin("hid2", "Odo the Goblin Warrior"); odd.flags["angel-recall-knowledge"].none = true;
    resetSettings({ [KEY]: { ...newCard({ name: odd.name, ref: odd.uuid }), src: SRC, identified: true } }); sentOut.length = 0; await ask(gob.uuid); assert.equal(sentOut.filter(isPublic).length, 0);
    resetSettings({ [KEY]: { ...newCard({ name: gob.name, ref: gob.uuid }), src: SRC, chars: { h9: { failAt: 0 } } } }); await ask(gob.uuid); assert.equal(sentOut.filter(isPublic).length, 1);
    resetSettings({}); sentOut.length = 0; const users = game.users; game.users = [{ id: "p1", isGM: false, active: true, viewedScene: "s2" }]; try { await ask(gob.uuid); } finally { game.users = users; } assert.equal(sentOut.filter(isPublic).length, 1);
    /* shown to the players, and a creature with no token at all: public as always */
    sentOut.length = 0; tok.hidden = false; await ask(tok.uuid); assert.equal(sentOut.filter(isPublic).length, 1);
    resetSettings({}); sentOut.length = 0; here.tokens.length = other.tokens.length = 0; await ask(gob.uuid); assert.equal(sentOut.filter(isPublic).length, 1); assert.equal(cards()[KEY].known.defences, "all");
  } finally { [C.create, ChatMessage.getWhisperRecipients, game.scenes] = keep; }
});
t("0.4.2: a card doesn't keep the name of a creature kept off the cards", async () => {
  const C = ChatMessage.implementation, keep = C.create, sentOut = []; C.create = async d => { sentOut.push(d); return {}; };
  try {
    const hero = uuids.get("Actor.h1"), gm = { id: "gm1", isGM: true };
    const ask = a => handleAttempt({ targetUuid: a.uuid, actorUuid: hero.uuid, section: "attacks", statistic: "nature", total: 20, nat: 10 }, gm);
    const known = a => ({ ...newCard({ name: a.name, ref: a.uuid }), src: SRC, identified: true, known: { defences: "all" } });
    actors.clear();
    const secret = goblin("off2", "Odo the Goblin Warrior"); secret.flags["angel-recall-knowledge"].none = true;
    /* another of its kind is asked about: the card takes that one's name, so the public line does too */
    const other = goblin("on2", "Goblin Warrior A");
    resetSettings({ [KEY]: known(secret) });
    await ask(other); assert.equal(cards()[KEY].name, "Goblin Warrior A"); assert.doesNotMatch(JSON.stringify(sentOut), /Odo/);
    /* the creature is deleted: its card goes to another of its kind under that one's name... */
    resetSettings({ [KEY]: known(secret) }); await onActorDeleted(secret);
    assert.equal(cards()[KEY].ref, other.uuid); assert.equal(cards()[KEY].name, "Goblin Warrior A"); assert.equal(cardOff(cards()[KEY]), false);
    /* ...or, with none left, stays off the players' list and closed to them */
    actors.delete("on2"); uuids.delete(other.uuid);
    resetSettings({ [KEY]: known(secret) }); await onActorDeleted(secret);
    assert.equal(cards()[KEY].ref, ""); assert.equal(cardOff(cards()[KEY]), true);
    /* a creature that isn't kept off leaves its card in sight, as before */
    secret.flags["angel-recall-knowledge"].none = false; resetSettings({ [KEY]: known(secret) }); await onActorDeleted(secret);
    assert.equal(cardOff(cards()[KEY]), false);
    /* an unmarked heir comes before a marked one */
    const marked = goblin("off3", "Pim the Goblin Warrior"); marked.flags["angel-recall-knowledge"].none = true; const fair = goblin("on4", "Goblin Warrior C"); fair.prototypeToken = { texture: { src: "gob-*.webp" } };
    secret.flags["angel-recall-knowledge"].none = true; resetSettings({ [KEY]: known(secret) }); await onActorDeleted(secret);
    assert.equal(cards()[KEY].ref, fair.uuid); assert.equal(cards()[KEY].img, "g.png"); assert.equal(cardOff(cards()[KEY]), false);
    for (const a of [marked, fair]) { actors.delete(a.id); uuids.delete(a.uuid); }
    /* out of sight with nobody left, then the GM shows a section on a new one of its kind: in sight under that one's name */
    resetSettings({ [KEY]: known(secret) }); await onActorDeleted(secret); assert.equal(cardOff(cards()[KEY]), true);
    const shown = goblin("on5", "Goblin Warrior D"); await handleEdit({ op: "show", kind: KEY, sec: "attacks", targetUuid: shown.uuid });
    assert.equal(cards()[KEY].name, "Goblin Warrior D"); assert.equal(cardOff(cards()[KEY]), false); actors.delete("on5"); uuids.delete(shown.uuid);
    /* a player's open window isn't drawn from one that is kept off: it closes; a GM's stays */
    resetSettings({ [KEY]: known(secret) });
    let closed = 0, drawn = 0; const win = Object.assign(Object.create(CardApp.prototype), { kind: KEY, actor: null, token: null, rendered: true, close() { closed++; }, render() { drawn++; }, inHand: () => false, redrawLater() {} });
    game.user.isGM = false; try { win.redrawSoon({ force: true }); } finally { game.user.isGM = true; }
    assert.deepEqual([closed, drawn], [1, 0]); win.redrawSoon({ force: true }); assert.deepEqual([closed, drawn], [1, 1]);
    /* given a card of its own, it leaves the shared one the same way */
    secret.flags["angel-recall-knowledge"].none = true; resetSettings({ [KEY]: known(secret) }); secret.flags["angel-recall-knowledge"].kind = "own";
    await onKindChanged(secret); assert.equal(cardOff(cards()[KEY]), true); delete secret.flags["angel-recall-knowledge"].kind;
    /* met again in another creature: in sight again */
    secret.flags["angel-recall-knowledge"].none = true; resetSettings({ [KEY]: known(secret) }); await onActorDeleted(secret);
    const later2 = goblin("on3", "Goblin Warrior B"); await ask(later2); assert.equal(cardOff(cards()[KEY]), false); assert.equal(cards()[KEY].name, "Goblin Warrior B");
  } finally { C.create = keep; }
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

/* ---- 0.4.0: learning from fights ---- */
const SI = await import("../../scripts/sight.mjs"), WA = await import("../../scripts/watch.mjs"), STUB = await import("./stubs.mjs"), FA = await import("../../scripts/facts.mjs"), CARD = await import("../../scripts/card.mjs");
t("fights: the gate teaches only what the table saw", () => {
  const ok = { on: true, message: { whisper: [], blind: false, mode: "public" }, type: "npc", inFight: true, hidden: false, offCards: false };
  assert.equal(SI.mayTeach(ok), true);
  for (const no of [{ on: false }, { message: { whisper: ["gm1"] } }, { message: { blind: true } }, { message: { mode: "gm" } }, { message: { mode: "blindroll" } }, { message: { mode: "self" } }, { type: "character" }, { type: "hazard" }, { inFight: false }, { hidden: true }, { offCards: true }])
    assert.equal(SI.mayTeach({ ...ok, ...no }), false, JSON.stringify(no));
  assert.equal(SI.mayTeach({ ...ok, message: { mode: "ic" } }), true);
});
t("fights: a clue is about the plain number, by the margin", () => {
  assert.deepEqual(["armor", "ac", "reflex-dc", "will", "perception", null].map(SI.dcKey), ["ac", "ac", "reflex", "will", null, null]);
  const ac = (total, dc) => SI.checkBound({ key: "ac", total, dc, plain: 17 });
  assert.deepEqual(ac(17, 17), { lo: null, hi: 17 }); assert.deepEqual(ac(16, 17), { lo: 17, hi: null });
  /* off-guard: AC 15 now, a 15 hits by nothing: the plain AC is 17 or less; a raised shield: 19 now, 18 misses by 1 */
  assert.deepEqual(ac(15, 15), { lo: null, hi: 17 }); assert.deepEqual(ac(18, 19), { lo: 17, hi: null });
  /* a natural 20 that missed by the numbers (hits), a natural 1 that beat it (misses): only the margin counts */
  assert.deepEqual(ac(12, 17), { lo: 13, hi: null }); assert.deepEqual(ac(21, 17), { lo: null, hi: 21 });
  /* a save DC of 18 is a bonus of +8 */
  const ref = (total, dc) => SI.checkBound({ key: "reflex", total, dc, plain: 8 });
  assert.deepEqual(ref(18, 18), { lo: null, hi: 8 }); assert.deepEqual(ref(17, 18), { lo: 8, hi: null }); assert.deepEqual(ref(15, 16), { lo: 8, hi: null });
  assert.equal(SI.checkBound({ key: "ac", total: undefined, dc: 17, plain: 17 }), null);
  for (let total = 1; total < 40; total++) for (const dc of [13, 17, 21]) assert.ok(SI.fits(ac(total, dc), 17));
});
t("fights: its own save, temporary modifiers taken off, or nothing", () => {
  const own = [{ slug: "base", modifier: 8 }, { slug: "elite", modifier: 2 }], base = [{ slug: "base", modifier: 8, enabled: true }, { slug: "elite", modifier: 2, enabled: true }];
  assert.deepEqual(SI.saveBound({ total: 22, nat: 12, mods: base, own, plain: 10 }), { lo: 2, hi: 21 });
  assert.deepEqual(SI.saveBound({ total: 20, nat: 12, mods: [...base, { slug: "frightened", modifier: -2, enabled: true }, { slug: "x", modifier: 3, enabled: false }], own, plain: 10 }), { lo: 2, hi: 21 });
  assert.equal(SI.saveBound({ total: 25, nat: 12, mods: base, own, plain: 10 }), null, "doesn't add up"); assert.equal(SI.saveBound({ total: 22, nat: null, mods: base, own, plain: 10 }), null, "no die");
});
t("fights: ranges narrow, cross, and stay apart for creatures that differ", () => {
  const c = newCard({}), said = [], w = x => { said.push(x); }, add = (truth, b) => SI.addClue(c, "ac", truth, b, w), words = () => SI.clueWords("ac", c.clues.ac);
  assert.equal(add(17, { lo: 16, hi: null }), true); assert.equal(words(), "AC 16 or more");
  assert.equal(add(17, { lo: 14, hi: null }), false, "a wider bound changes nothing"); add(17, { lo: null, hi: 18 }); assert.equal(words(), "AC 16 to 18");
  add(17, { lo: 17, hi: null }); add(17, { lo: null, hi: 17 }); assert.equal(words(), "AC 17");
  add(20, { lo: 19, hi: 21 }); assert.equal(words(), "AC 17, or 19 to 21 (they differ)"); assert.equal(c.clues.ac.length, 2);
  assert.equal(add(17, { lo: 18, hi: null }), false); assert.equal(said.length, 1, "one that leaves the truth out is thrown away"); assert.equal(words(), "AC 17, or 19 to 21 (they differ)");
  c.known.defences = "all"; assert.equal(add(17, { lo: 17, hi: 17 }), false, "known already");
});
t("fights: the words of every clue", () => {
  const W = (k, ...v) => SI.clueWords(k, v.map(([lo, hi], i) => ({ k: `${i}`, lo, hi })));
  assert.equal(W("ac", [null, 18]), "AC 18 or less"); assert.equal(W("fortitude", [5, 9]), "Fort +5 to +9"); assert.equal(W("reflex", [7, 7]), "Ref +7"); assert.equal(W("will", [4, null]), "Will +4 or more"); assert.equal(W("will", [-2, 0]), "Will -2 to +0");
  assert.equal(W("hp", [24, null]), "HP more than 23"); assert.equal(W("hp", [24, 30]), "HP 24 to 30"); assert.equal(W("hp", [30, 30]), "HP 30"); assert.equal(W("hp", [24, null], [40, 40]), "HP more than 23, or 40 (they differ)");
  assert.equal(W("ac"), ""); assert.equal(W("ac", [17, 17], [17, 17]), "AC 17");
});
t("fights: a save's range wider than 10 is kept but not said, and its section isn't seen", () => {
  const W = (k, ...v) => SI.clueWords(k, v.map(([lo, hi], i) => ({ k: `${i}`, lo, hi })));
  for (const [k, name] of [["fortitude", "Fort"], ["reflex", "Ref"], ["will", "Will"]]) {
    assert.equal(W(k, [-5, 14]), ""); assert.equal(W(k, [2, 13]), "", "11 wide"); assert.equal(W(k, [2, 12]), `${name} +2 to +12`, "10 wide");
    assert.equal(W(k, [6, null]), `${name} +6 or more`); assert.equal(W(k, [null, 14]), `${name} +14 or less`); assert.equal(W(k, [7, 7]), `${name} +7`);
    assert.equal(W(k, [-5, 14], [8, 12]), `${name} +8 to +12`, "only the other, and no \"they differ\"");
  }
  assert.equal(W("ac", [10, 25]), "AC 10 to 25"); assert.equal(W("hp", [24, 43]), "HP 24 to 43");
  /* the only thing seen in Defences: nothing shows anywhere */
  const c = newCard({}), D0 = sec("defences"), gm = () => { const d = drawing(); d.asPlayer = false; return d.gmSection(c, D0); }, player = () => drawing().playerSection(c, D0);
  const note = () => { const d = drawing(); d.facts = { name: "x" }; return d.cardHTML(c); };
  assert.equal(SI.addClue(c, "will", 10, { lo: -5, hi: 14 }), true); assert.equal(c.clues.will.length, 1);
  assert.deepEqual(SI.seenBits(c, "defences"), []); assert.equal(sectionView(c, D0).state, "hidden"); assert.equal(partyState(c, "defences", D0.lines.length, D0.lines), "hidden");
  assert.deepEqual(rowsFor({ k: c }, false, SECTION_KEYS), []);
  assert.match(player(), />Unknown</); assert.ok(!/rk-fought|Partly/.test(player())); assert.ok(!note().includes("Seen in a fight")); assert.ok(!gm().includes("The party saw")); assert.match(gm(), /Hidden from party/); assert.ok(!gm().includes('data-gm="hide"'));
  /* a second roll brings it to 10 wide: 4 to 14 */
  SI.addClue(c, "will", 10, { lo: 4, hi: 23 }); assert.deepEqual(SI.seenBits(c, "defences").map(b => b.text), ["Will +4 to +14"]);
  assert.equal(sectionView(c, D0).state, "partial"); assert.match(player(), />Partly seen</); assert.ok(note().includes("rk-seen-note")); assert.match(gm(), /The party saw: Will \+4 to \+14/);
});
t("fights: hit points narrow with each kill, and an unclean creature gives nothing", () => {
  const c = newCard({}), kill = (...blows) => { let rec = null, hp = 30; for (const amount of blows) { const after = Math.max(0, hp - amount), r = SI.hpStep(rec, { before: hp, after, amount, truth: 30 }); rec = r.rec; hp = after; if (r.bound) SI.addClue(c, "hp", 30, r.bound); } return rec; };
  const words = () => SI.clueWords("hp", c.clues.hp);
  kill(10, 13); assert.equal(words(), "HP more than 23");
  assert.deepEqual(kill(10, 13, 20), { dealt: 43, last: 20, clean: false }); assert.equal(words(), "HP 24 to 43");
  kill(28, 4); assert.equal(words(), "HP 29 to 32"); kill(29, 1); assert.equal(words(), "HP 30");
  const at = (rec, o) => SI.hpStep(rec, { before: 30, after: 20, amount: 10, truth: 30, ...o });
  for (const bad of [{ before: 25, after: 15 }, { temp: true }, { amount: NaN }, { amount: 12 }, { after: 0, amount: 12 }]) { const r = at(null, bad); assert.equal(r.bound, null, JSON.stringify(bad)); assert.equal(r.rec.clean, false); }
  const hurt = at(null).rec; assert.equal(hurt.clean, true);
  assert.equal(at(hurt, { healing: true }).rec.clean, false); assert.equal(at({ ...hurt, clean: false }, { before: 20, after: 10 }).bound, null, "unclean for good");
  assert.equal(at(hurt, { before: 24, after: 14 }).rec.clean, false, "it regenerated"); assert.equal(at(null, { healing: true }).rec, null); assert.equal(at(hurt, { before: 20, after: 20, amount: 0 }).rec, hurt, "a blow brought to nothing");
});
const dmgCard = (n, apps, name = "Rat 3") => `<section class="damage-taken">\n<span class="statements"><span class="target-name">${name}</span> takes ${n} damage.</span>${apps ? `<span class="iwr" data-visibility="gm" data-applications="${JSON.stringify(apps).replace(/"/g, "&quot;")}"><i></i></span>` : ""}<button type="button">9</button></section>`;
t("fights: PF2e's damage card is read safely, and an application finds its one entry", () => {
  assert.deepEqual(SI.statedNumbers(dmgCard(7)), [7]); assert.deepEqual(SI.statedNumbers("<p>12</p>"), []);
  assert.deepEqual(SI.parseApplications(dmgCard(7, [{ category: "weakness", type: "fire", adjustment: 5 }])), [{ category: "weakness", type: "fire", adjustment: 5 }]);
  for (const bad of ["", null, '<i data-applications="{oops"></i>', '<i data-applications="{}"></i>']) assert.deepEqual(SI.parseApplications(bad), []);
  const e = (type, applicationLabel = type, typeLabel = type) => ({ type, applicationLabel, typeLabel, label: `${applicationLabel} 5` });
  const attrs = { weaknesses: [e("fire")], resistances: [e("physical", "physical (except silver)", "physical"), e("cold")], immunities: [e("poison"), e("custom", "same", "same"), e("custom", "same", "same")] };
  const at = (category, type, o = {}) => SI.iwrMatch({ category, type, adjustment: -5, ...o }, attrs)?.entry.type ?? null;
  assert.equal(at("weakness", "fire"), "fire"); assert.equal(at("resistance", "physical (except silver)"), "physical"); assert.equal(at("immunity", "poison"), "poison");
  assert.equal(at("resistance", "cold", { ignored: true }), null); assert.equal(at("immunity", "poison", { adjustment: 0 }), null, "redirected: nothing was seen"); assert.equal(at("unaffected", "fire"), null); assert.equal(at("reduction", "fire"), null); assert.equal(at("immunity", "same"), null); assert.equal(at("weakness", "acid"), null);
  const lineAt = x => { const l = SI.iwrLine(S, x); return [l.sec, l.line.id]; }; assert.deepEqual(lineAt({ key: "weaknesses", entry: { type: "slashing" } }), ["weaknesses", "w-slashing"]); assert.deepEqual(lineAt({ key: "immunities", entry: { type: "unconscious" } }), ["resistances", "i-unconscious"]); assert.equal(SI.iwrLine(S, { key: "weaknesses", entry: { type: "fire" } }), null);
});
t("fights: only a hit that surely shows it strikes a lie through", () => {
  const roll = { amount: 8, total: 8, instances: [{ type: "fire", total: 6 }, { type: "slashing", total: 2 }, { type: "cold", total: 0, persistent: true }] };
  const lied = () => { const c = newCard({}); c.lies.weaknesses = { lines: [{ text: "Weakness: fire 5", type: "fire" }], by: "Bo", wrong: false }; c.lies.resistances = { lines: [{ text: "Resistance: cold 5", type: "cold" }], by: "Bo", wrong: false }; return c; };
  let c = lied(); assert.equal(NOW.settleFightLies(c, SI.dealtTypes(roll)), true); assert.equal(c.lies.weaknesses.wrong, true); assert.equal(c.lies.resistances.wrong, false, "cold never landed");
  const app = (category, adjustment) => [{ category, type: "x", adjustment }];
  for (const [o, why] of [[{ amount: 13, applications: app("weakness", 5) }, "a weakness did apply"], [{ amount: 3, applications: app("immunity", -5) }, "an immunity"], [{ amount: 11 }, "doesn't add up"], [{ amount: 0 }, "nothing landed"], [{ total: null }, "no roll"]]) { c = lied(); assert.equal(NOW.settleFightLies(c, SI.dealtTypes({ ...roll, ...o })), false, why); }
  const cold = { amount: 8, total: 8, instances: [{ type: "cold", total: 8 }] };
  c = lied(); assert.equal(NOW.settleFightLies(c, SI.dealtTypes({ ...cold, bypass: true })), false, "a bypassed resistance"); assert.equal(NOW.settleFightLies(c, SI.dealtTypes({ ...cold, amount: 4 })), true, "half damage"); assert.equal(c.lies.resistances.wrong, true);
  assert.ok(SI.dealtTypes({ amount: 3, sure: ["slashing"] }).types.has("physical"));
});
t("fights: clues catch a defences lie, and a new lie keeps to them", () => {
  assert.deepEqual(SI.liedNumbers("AC 20 (x); Fort +10, Ref -2, Will +15"), { ac: 20, fortitude: 10, reflex: -2, will: 15 }); assert.deepEqual(SI.liedNumbers("HP 63; Hardness 5"), { hp: 63 });
  const c = newCard({}); c.lies.defences = { lines: [{ text: "AC 20; Fort +10, Ref +12, Will +15" }, { text: "HP 63" }], by: "Bo", wrong: false };
  SI.addClue(c, "ac", 23, { lo: 19, hi: null }); assert.equal(NOW.settleFightLies(c), false);
  SI.addClue(c, "ac", 25, { lo: 24, hi: null }); assert.equal(NOW.settleFightLies(c), false, "two that differ: unsure");
  c.clues = {}; SI.addClue(c, "ac", 23, { lo: 21, hi: null }); assert.equal(NOW.settleFightLies(c), true); assert.equal(c.lies.defences.wrong, true);
  /* a lie told after the clues */
  const d = newCard({}); SI.addClue(d, "ac", 23, { lo: 22, hi: 25 }); SI.addClue(d, "hp", 90, { lo: 90, hi: 90 });
  const lie = lieLines(d, sec("defences"), facts, () => 0), n = SI.liedNumbers(lie[0].text).ac;
  assert.ok(n >= 22 && n <= 25 && n !== 23, lie[0].text); assert.deepEqual(lie[1], { id: "hp" }, "pinned: no false HP");
  SI.addClue(d, "ac", 23, { lo: 23, hi: 23 }); for (const [k, v] of Object.entries(facts.saves)) SI.addClue(d, k, v, { lo: v, hi: v });
  assert.equal(lieIsTruth(sec("defences"), lieLines(d, sec("defences"), facts, () => 0)), true);
  const e = newCard({}); SI.seeAttack(e, "k-fangs", { name: "Fangs", ranged: false }, [{ type: "piercing" }]);
  assert.equal(lieLines(e, sec("attacks"), facts, () => 0)[0].text, "Melee Fangs +14 (reach 10 feet), 2d6+7 piercing");
});
t("fights: what was seen on the card: partly, marked, replaced by the truth, cleared by Hide", () => {
  const c = newCard({});
  assert.equal(SI.seeAttack(c, "k-fangs", { name: "Fangs", ranged: false }), true); assert.equal(SI.seeAttack(c, "k-fangs", { name: "Fangs", ranged: false }), false);
  assert.deepEqual(SI.seenBits(c, "attacks"), [{ id: "seen-k-fangs", text: "Melee Fangs" }]);
  SI.seeAttack(c, "k-fangs", { name: "Fangs" }, SI.typesSeen([{ formula: "2d6+7", type: "piercing" }, { formula: "1d6", type: "fire", category: "persistent" }], [{ type: "fire", category: "persistent" }, { type: "cold" }, { type: "piercing" }]));
  assert.equal(SI.seenBits(c, "attacks")[0].text, "Melee Fangs, piercing plus persistent fire");
  assert.deepEqual(SI.typesSeen([{ type: "piercing" }], [{ type: "slashing" }]), [{ type: "slashing" }]);
  const v = sectionView(c, sec("attacks")); assert.equal(v.state, "partial"); assert.equal(v.lines.length, 0); assert.ok(!/16|2d6|reach/.test(JSON.stringify([v.bits, c])), "no bonus, dice or reach");
  assert.equal(partyState(c, "attacks", 1), "partial");
  SI.seeSpell(c, "s-x", "Fear"); SI.seeSpell(c, "s-x", "Heal"); assert.equal(SI.seeSpell(c, "s-x", "Fear"), false); assert.equal(SI.seenBits(c, "spells")[0].text, "Cast Fear, Heal");
  assert.equal(SI.seeLine(c, "abilities", "a-hydra-regeneration"), true); assert.equal(SI.seeLine(c, "abilities", "a-hydra-regeneration"), false); assert.equal(SI.bySight(c, "abilities", "a-hydra-regeneration"), true);
  recordSeen(c, S); assert.equal(c.seen.abilities.length, 1); assert.equal(c.total.abilities, 2); assert.equal(partyState(c, "abilities", 2), "partial"); assert.equal(c.identified, false);
  const [row] = rowsFor({ k: c }, false, SECTION_KEYS); assert.equal(row.name, "Unknown creature"); assert.equal(row.partial, 3); assert.equal(row.known, 0);
  c.known.attacks = "all"; assert.deepEqual(SI.seenBits(c, "attacks"), []); assert.equal(SI.seeAttack(c, "k-fangs", { name: "Fangs" }), false);
  SI.addClue(c, "ac", 23, { lo: 20, hi: null }); SI.addClue(c, "reflex", 12, { lo: 8, hi: null }); SI.addClue(c, "will", 10, { lo: 8, hi: 12 }); SI.addClue(c, "hp", 90, { lo: 24, hi: null });
  assert.deepEqual(SI.seenBits(c, "defences").map(b => b.text), ["AC 20 or more", "Ref +8 or more; Will +8 to +12", "HP more than 23"]);
  c.known.defences = ["hp"]; assert.equal(SI.seenBits(c, "defences").length, 2); SI.clearSight(c, "defences"); assert.deepEqual(c.clues, {});
});
t("fights: the player's section shows what was seen and nothing hidden", async () => {
  const c = newCard({ name: "Hydra" }); SI.seeAttack(c, "k-fangs", { name: "<b>Fangs", ranged: false }); SI.addClue(c, "ac", 23, { lo: 20, hi: 24 }); SI.seeLine(c, "abilities", "a-head-regrowth");
  const draw = Object.create(CARD.CardApp.prototype); draw.actor = {}; draw.picked = null; draw.sections = S;
  const html = S.map(s => draw.playerSection(c, s)).join("");
  assert.match(html, /Partly seen/); assert.ok(!/>Known</.test(html)); assert.equal(html.match(/rk-fought/g).length, 3); assert.match(html, /Seen in a fight/); assert.match(html, /&lt;b&gt;Fangs/); assert.match(html, /AC 20 to 24/);
  for (const hidden of ["Hydra", "23", "+16", "2d6", "slashing", "Reactive", "HP 90", "Regeneration"]) assert.ok(!html.includes(hidden), hidden);
  assert.match(draw.gmSection(c, sec("defences")), /data-gm="hide".*AC 23.*The party saw: AC 20 to 24/s);
});
/* the hooks, on made-up PF2e cards */
function fight({ hp = 20, started = true, hidden = false } = {}) {
  const g = goblin("fg", "Goblin Warrior"); uuids.set(SRC, { name: "Goblin Warrior" });
  g.system.attributes = { ac: { value: 15 }, hp: { value: hp, max: 20 } }; g.armorClass = { modifiers: [{ slug: "frightened", modifier: -2 }] };
  g.saves = { reflex: { mod: 7, modifiers: [{ slug: "base", modifier: 7 }] } };
  g.attributes = { weaknesses: [{ type: "fire", value: 5, label: "fire 5", applicationLabel: "fire", typeLabel: "fire" }], resistances: [], immunities: [] };
  g.itemTypes.melee = [{ id: "m1", name: "Dogslicer", isRanged: false, system: { traits: { value: [] }, range: {}, damageRolls: { a: { damage: "1d6", damageType: "slashing" } } } }];
  g.itemTypes.action = [{ id: "a1", type: "action", name: "Scuttle", system: { actionType: { value: "reaction" }, description: { value: "<p>It scuttles.</p>" } } }, { id: "a2", type: "action", name: "Secret Aura", system: { actionType: { value: "passive" }, description: { value: "" } } }];
  const items = [...g.itemTypes.melee, ...g.itemTypes.action]; g.items = { find: f => items.find(f), get: id => items.find(i => i.id === id) ?? null, filter: f => items.filter(f) };
  const token = { id: "T1", documentName: "Token", uuid: "Scene.S1.Token.T1", hidden, actor: g, texture: { src: "t.png" }, parent: { id: "S1", tokens: [] } };
  uuids.set(token.uuid, token);
  const combat = { started, flags: {}, combatants: [{ tokenId: "T1", sceneId: "S1" }], async update(u) { for (const [k, v] of Object.entries(u)) ((this.flags["angel-recall-knowledge"] ??= {}).hp ??= {})[k.split(".").pop()] = JSON.parse(JSON.stringify(v)); } };
  game.combats = [combat]; game.scenes = { some: () => false, active: null, get: () => ({ tokens: { get: id => (id === "T1" ? token : null) } }) }; game.messages = { contents: [] };
  game.pf2e.settings = { iwr: true, metagame: { results: true } };
  resetSettings({}); written.length = 0;
  let n = 0;
  const post = async (pf2e, o = {}) => { const m = { id: `M${++n}`, author: { isGM: true }, whisper: [], blind: false, speaker: { scene: "S1", token: "T1" }, content: "", rolls: [], flags: { pf2e }, ...o }; game.messages.contents.push(m); await WA.learnFrom(WA.readCard(m)); return m; };
  const blow = (amount, apps, o = {}) => { const h = g.system.attributes.hp, was = h.value; h.value = Math.max(0, was - amount); return post({ context: { type: "damage-taken", options: [] }, origin: { type: "weapon", uuid: "Actor.pc.Item.w" }, appliedDamage: { uuid: g.uuid, isHealing: false, updates: [{ path: "system.attributes.hp.value", value: was - h.value }] } }, { content: dmgCard(amount, apps), ...o }); };
  /* the damage roll behind the next blow: [[type, amount], ...] */
  const roll = (list, o = {}) => post({ context: { type: "damage-roll", messageMode: "public" }, origin: { type: "weapon", uuid: "Actor.pc.Item.w" } }, { rolls: [{ total: list.reduce((s, [, n]) => s + n, 0), instances: list.map(([type, total]) => ({ type, total })) }], speaker: {}, ...o });
  return { g, token, combat, post, blow, roll, card: () => cards()[KEY] };
}
const attackOn = (total, dc = 15) => [{ context: { type: "attack-roll", dc: { slug: "armor", value: dc }, target: { token: "Scene.S1.Token.T1" } } }, { rolls: [{ total }], speaker: {} }];
t("fights, the hooks: an attack against it, its Strike, its reaction, its save", async () => {
  const f = fight();
  await f.post(...attackOn(15)); await f.post(...attackOn(14));   /* AC 15 while frightened 2: the plain one is 17 */
  assert.equal(SI.clueWords("ac", f.card().clues.ac), "AC 17"); assert.equal(f.card().identified, false); assert.equal(f.card().name, "Goblin Warrior");
  const own = id => ({ uuid: `${f.g.uuid}.Item.${id}`, actor: f.g.uuid });
  await f.post({ context: { type: "attack-roll" }, origin: { ...own("m1"), type: "melee" } }, { rolls: [{ total: 9 }] });
  assert.equal(SI.seenBits(f.card(), "attacks")[0].text, "Melee Dogslicer");
  await f.post({ context: { type: "damage-roll" }, origin: { ...own("m1"), type: "melee" } }, { rolls: [{ instances: [{ type: "slashing", total: 4, componentTotal: () => 0 }] }] });
  assert.equal(SI.seenBits(f.card(), "attacks")[0].text, "Melee Dogslicer, slashing");
  await f.post({ origin: { ...own("a1"), type: "action" } });
  assert.deepEqual(f.card().known.reactions, ["re-scuttle"]); assert.equal(f.card().seen.reactions[0].desc.includes("scuttles"), true); assert.ok(!JSON.stringify(f.card()).includes("Aura"), "nothing unused");
  await f.post({ context: { type: "saving-throw" }, modifierName: "reflex", modifiers: [{ slug: "base", modifier: 7, enabled: true }] }, { rolls: [{ total: 19, dice: [{ total: 12 }] }] });
  assert.deepEqual(f.card().clues.reflex.map(({ lo, hi }) => [lo, hi]), [[-1, 18]]); assert.equal(SI.clueWords("reflex", f.card().clues.reflex), "", "kept, but too wide to say");
});
t("fights, the hooks: blows teach its weakness and its hit points; a spent one gives no more", async () => {
  const f = fight();
  await f.blow(12, [{ category: "weakness", type: "fire", adjustment: 5 }]);
  assert.equal(f.card().known.weaknesses, undefined); assert.deepEqual(SI.seenBits(f.card(), "weaknesses").map(b => b.text), ["Weakness: fire 5"]); assert.equal(SI.clueWords("hp", f.card().clues.hp), "HP more than 12");
  await f.blow(9); assert.equal(SI.clueWords("hp", f.card().clues.hp), "HP 13 to 21"); assert.deepEqual(f.combat.flags["angel-recall-knowledge"].hp.T1, { dealt: 21, last: 9, clean: false });
  const g = fight({ hp: 15 }); await g.blow(5); assert.equal(g.card(), undefined, "not at full HP when first hurt"); assert.equal(g.combat.flags["angel-recall-knowledge"].hp.T1.clean, false);
});
t("fights, the hooks: hidden, whispered, out of a fight, kept off, unseen or switched off teach nothing", async () => {
  const no = async (f, o = {}) => { const [a, b] = attackOn(15); await f.post(a, { ...b, ...o }); assert.deepEqual(cards(), {}); assert.equal(written.length, 0); };
  await no(fight({ hidden: true })); await no(fight({ started: false })); await no(fight(), { whisper: ["gm1"] }); await no(fight(), { blind: true });
  const off = fight(); off.g.flags["angel-recall-knowledge"].none = true; await no(off); delete off.g.flags["angel-recall-knowledge"].none;
  STUB.setSetting("angel-recall-knowledge.fights", false); await no(fight()); STUB.setSetting("angel-recall-knowledge.fights", true);
  const dark = fight(); game.pf2e.settings.metagame.results = false; await no(dark);
  const f = fight(), get = game.modules.get; globalThis.canvas = { scene: f.token.parent }; f.token.parent.tokens = [{ id: "PC", actor: { type: "character", hasPlayerOwner: true } }];
  try {
    let state = "undetected"; game.modules.get = id => (id === "pf2e-visioner" ? { active: true, api: { getVisibility: () => state } } : {});
    await no(f); state = "observed"; await f.post(...attackOn(15)); assert.ok(f.card());
    /* Toolbelt's anonymous ability card: nothing until the GM reveals it */
    const h = fight(); game.modules.get = id => (id === "pf2e-toolbelt" ? { active: true } : {}); STUB.setSetting("pf2e-toolbelt.anonymous.action", true);
    const m = await h.post({ origin: { uuid: `${h.g.uuid}.Item.a1`, type: "action" } }); assert.deepEqual(cards(), {});
    m.flags["pf2e-toolbelt"] = { anonymous: { revealed: true } }; STUB.hooks.updateChatMessage[0](m, { flags: { "pf2e-toolbelt": { anonymous: { revealed: true } } } }); await WA.learnFrom([]);
    assert.deepEqual(h.card().known.reactions, ["re-scuttle"]);
    /* a save in Toolbelt's Target Helper, with no card of its own; a private one says nothing */
    const save = { statistic: "reflex", value: 19, die: 12, private: false, modifiers: [{ slug: "base", modifier: 7, excluded: false }] };
    const th = { targets: ["Scene.S1.Token.T1"], saveVariants: { null: { saves: { T1: save } } } }, msg = { whisper: [], blind: false, flags: { "pf2e-toolbelt": { targetHelper: th } } };
    const gm = { isGM: true };
    assert.equal(WA.readTargetSaves(msg, th, gm).length, 1); assert.equal(WA.readTargetSaves(msg, th, { isGM: false }).length, 0, "D4: written there by a player"); save.private = true; assert.equal(WA.readTargetSaves(msg, th, gm).length, 0);
  } finally { game.modules.get = get; globalThis.canvas = null; }
});
t("fights: old cards get the new fields; Hide clears what was seen", async () => {
  const all = { k: { v: 2, known: {}, lies: {}, chars: {}, total: {}, seen: {}, head: "" } }; assert.equal(migrateCards(all), true); assert.equal(all.k.v, 3); assert.deepEqual([all.k.sight, all.k.clues], [{}, {}]);
  const f = fight(); await f.post(...attackOn(15)); await handleEdit({ op: "hide", kind: KEY, sec: "defences", targetUuid: f.g.uuid }); assert.deepEqual(f.card().clues, {});
});

/* ---- 0.4.0, review round 1 (docs/changes/0.4.0.md names each id) ---- */
const lied = (k, lines) => { const c = newCard({}); c.identified = true; c.lies[k] = { lines, by: "Bo", wrong: false }; return c; };
const CF = (c, k, f = facts, s = S) => applyAttempt(c, s, f, { key: "ash", name: "Ash", sec: k, degree: D.CF, now: 0, rng: () => 0 });
const drawing = (s = S, actor = {}) => { const d = Object.create(CARD.CardApp.prototype); return Object.assign(d, { kind: "k", actor, picked: null, sections: s, facts, asPlayer: true }); };
t("fights, D1: seen in a fight never reads Known, and a critical failure there still does", () => {
  const c = newCard({}); SI.seeLine(c, "reactions", "re-reactive-strike");
  assert.equal(sectionView(c, sec("reactions")).state, "partial"); assert.equal(partyState(c, "reactions", 1), "partial"); assert.equal(partyState(c, "reactions", 1, sec("reactions").lines), "partial");
  recordSeen(c, S); assert.equal(rowsFor({ k: c }, false, SECTION_KEYS)[0].known, 0);
  assert.match(drawing().playerSection(c, sec("reactions")), /Partly seen.*rk-smudge/s);
  /* a line rolled beside one seen: partly known; both rolled: known */
  const d = newCard({}); SI.seeLine(d, "abilities", "a-head-regrowth"); SI.knowLine(d, "abilities", "a-hydra-regeneration"); assert.match(drawing().playerSection(d, sec("abilities")), />Partly known</);
  delete d.sight.lines.abilities; assert.equal(sectionView(d, sec("abilities")).state, "all");
  /* a success and a critical failure (nothing false to say) both end in Known with no eye */
  const ok = applyAttempt(c, S, facts, { key: "ash", name: "Ash", sec: "reactions", degree: D.S, now: 0 }).card; c.identified = true;
  const cf = CF(c, "reactions"); assert.equal(cf.outcome.truthful, true); assert.equal(drawing().playerSection(cf.card, sec("reactions")), drawing().playerSection(ok, sec("reactions")));
});
t("fights, D2: a weakness, resistance or immunity is seen as its type and what the damage showed", () => {
  const res = (value, label = "all damage 5 (except force; double vs. non-magical)") => ({ id: "r-all-damage", text: `Resistance: ${label}`, data: { type: "all-damage", typeLabel: "all damage", value, label } });
  const c = newCard({}), see = (n, through, l = res(5)) => SI.seeIwr(c, "resistances", l, -n, through), said = () => SI.seenBits(c, "resistances").map(b => b.text).join("; ");
  see(3, false); assert.equal(said(), "Resistance: all damage, at least 3"); assert.equal(see(2, true), false); assert.equal(said(), "Resistance: all damage, at least 3");
  see(5, false); assert.equal(said(), "Resistance: all damage, at least 5", "all of it was taken: maybe more"); see(5, true); assert.equal(said(), "Resistance: all damage 5"); assert.equal(see(2, true), false); assert.equal(see(5, false), false);
  const d = newCard({}); SI.seeIwr(d, "resistances", res(5), -10, true); assert.equal(SI.seenBits(d, "resistances")[0].text, "Resistance: all damage", "doubled: never a wrong number");
  /* a creature of the same kind with a higher one: the bigger reduction is what they have seen */
  see(6, true, res(8)); assert.equal(said(), "Resistance: all damage, at least 6"); see(5, true); assert.equal(said(), "Resistance: all damage, at least 6");
  SI.seeIwr(c, "resistances", { id: "i-poison", data: { type: "poison", typeLabel: "poison", label: "poison (except x)" } }, -9, false); assert.match(said(), /; Immune to poison$/);
  SI.seeIwr(c, "weaknesses", { id: "w-physical", data: { type: "physical", typeLabel: "physical", value: 5, label: "physical 5 (except silver)" } }, 5, true); assert.deepEqual(SI.seenBits(c, "weaknesses").map(b => b.text), ["Weakness: physical 5"]);
  assert.ok(!/except|double|silver|force/.test(JSON.stringify(c)), "nothing of the way round it is kept"); assert.deepEqual(c.known, {});
  assert.equal(SI.iwrMatch({ category: "resistance", type: "fire", adjustment: -5, redirect: "cold" }, { resistances: [{ type: "fire", applicationLabel: "fire" }] }), null, "A7");
  c.known.weaknesses = "all"; assert.equal(SI.seeIwr(c, "weaknesses", { id: "w-physical", data: {} }, 5, true), false);
  SI.clearSight(c, "resistances"); assert.equal(said(), "");
});
t("fights, D2: PF2e's card, a resistance taken whole, then in part, then redirected", async () => {
  const e = (type, value) => ({ type, value, label: `${type} ${value} (except silver)`, applicationLabel: `${type} (except silver)`, typeLabel: type }), app = (type, adjustment, o = {}) => ({ category: "resistance", type: `${type} (except silver)`, adjustment, ignored: false, ...o });
  const f = fight({ hp: 20 }); f.g.attributes.resistances = [e("physical", 5), e("cold", 5)]; const said = () => SI.seenBits(f.card() ?? newCard({}), "resistances").map(b => b.text).join("; ");
  await f.post({ context: { type: "damage-taken" } }, { content: dmgCard(0, [app("physical", -4)]).replace("takes 0 damage", "takes no damage") }); assert.equal(said(), "Resistance: physical, at least 4");
  await f.blow(3, [app("cold", -5), { category: "immunity", type: "poison", adjustment: 0, redirect: "fire" }]); assert.equal(said(), "Resistance: physical, at least 4", "a redirect on the card");
  await f.roll([["slashing", 8]]); await f.blow(3, [app("physical", -5)]); assert.equal(said(), "Resistance: physical 5"); assert.ok(!JSON.stringify(f.card()).includes("silver"));
});
t("fights, D2: a lie told after it keeps to what they saw, with no eye", () => {
  const c = newCard({}); c.identified = true; SI.seeIwr(c, "weaknesses", sec("weaknesses").lines[0], 5, true);
  const { card } = CF(c, "weaknesses"), html = drawing().playerSection(card, sec("weaknesses"));
  assert.match(html, />Known</); assert.match(html, /Weakness: slashing 5/); assert.match(html, /Weakness: fire 5/); assert.ok(!html.includes("rk-fought")); assert.equal(NOW.settleFightLies(card), false);
  card.lies.weaknesses.wrong = true; assert.match(drawing().playerSection(card, sec("weaknesses")), /Partly seen.*Weakness: slashing 5.*Turned out wrong:<\/b> <s>Weakness: fire 5/s);
  /* a type seen in the other section is never lied about */
  const d = newCard({}); d.identified = true; SI.seeIwr(d, "resistances", sec("resistances").lines[0], -5, true); assert.ok(!CF(d, "weaknesses").card.lies.weaknesses.lines.some(l => l.type === "fire"));
  /* nor does a critical success spend its extra line on it while there is another */
  const b = newCard({}); SI.seeIwr(b, "weaknesses", sec("weaknesses").lines[0], 5, true); assert.equal(bonusLine(b, S, "lore").sec, "abilities"); for (const k of SECTION_KEYS) if (k !== "weaknesses") b.known[k] = "all"; assert.deepEqual(bonusLine(b, S, "lore"), { sec: "weaknesses", id: "w-slashing" });
  /* and seeing it later crosses out a lie there */
  const e = lied("weaknesses", [{ text: "Weakness: fire 5", type: "fire" }]); SI.seeIwr(e, "resistances", sec("resistances").lines[0], -5, false); assert.deepEqual(settleLies(e, 0, S), ["weaknesses"]);
});
t("fights, A1: a lie that left something out is crossed out when the fight shows it", () => {
  const spells = [{ name: "Arcane Innate Spells", item: "e1", dc: 20, attack: 12, ranks: [{ label: "1st", spells: ["Fear (×3)", "Heal"] }] }, { name: "Rituals", item: "rituals", dc: 18, attack: null, ranks: [{ label: "2nd", spells: ["Consecrate"] }] }];
  const f = { ...facts, spells }, s = buildSections(f), sp = s.find(x => x.key === "spells"), id = sp.lines[0].id;
  const blank = newCard({}); blank.identified = true;
  let c = CF(blank, "abilities").card; assert.equal(NOW.settleFightLies(c), false); SI.seeLine(c, "abilities", "a-head-regrowth"); assert.equal(NOW.settleFightLies(c), true);
  assert.match(drawing().playerSection(c, sec("abilities")), /Partly seen.*Head Regrowth.*rk-fought.*<s>Nothing notable<\/s>/s);
  c = CF(blank, "spells", f, s).card; SI.seeSpell(c, id, "Fear"); assert.equal(NOW.settleFightLies(c), true);
  /* told after Fear was seen: the lie says Fear is all it has, reads like a true line, and stands until another spell is cast */
  const b = newCard({}); b.identified = true; SI.seeSpell(b, id, "Fear"); c = CF(b, "spells", f, s).card;
  const html = drawing(s).playerSection(c, sp); assert.match(html, />Known<.*Arcane Innate Spells DC 18 attack \+10; 1st: Fear \(×3\)</s); assert.ok(!/rk-fought|Heal|Cast/.test(html));
  assert.equal(NOW.settleFightLies(c), false); SI.seeSpell(c, id, "Heal"); assert.equal(NOW.settleFightLies(c), true);
  /* something seen before on another of its kind, which this one hasn't, is no reason to catch it */
  const v = newCard({}); v.identified = true; SI.seeLine(v, "abilities", "a-web"); SI.seeAttack(v, "k-bow", { name: "Bow", ranged: true }); for (const k of ["abilities", "attacks"]) assert.equal(NOW.settleFightLies(CF(v, k).card, null, S), false, k);
  /* a weakness it doesn't list; a resistance bigger than it says */
  c = lied("weaknesses", [{ text: "Weakness: cold 5", type: "cold" }]); SI.seeIwr(c, "weaknesses", sec("weaknesses").lines[0], 5, true); assert.equal(NOW.settleFightLies(c), true);
  const all = { id: "r-all-damage", data: { type: "all-damage", typeLabel: "all damage", value: 10 } };
  c = lied("resistances", [{ text: "Resistance: all damage 7", type: "all-damage" }]); SI.seeIwr(c, "resistances", all, -7, false); assert.equal(NOW.settleFightLies(c), false); SI.seeIwr(c, "resistances", all, -8, false); assert.equal(NOW.settleFightLies(c), true);
});
t("fights, A2: a type that landed with nothing to it is never lied about", () => {
  const f = { ...facts, resistances: [], weaknesses: [], immunities: [] }, s = buildSections(f), c = newCard({}); c.identified = true;
  assert.equal(CF(c, "weaknesses", f, s).card.lies.weaknesses.lines[0].type, "fire");
  const hit = SI.dealtTypes({ amount: 9, total: 9, instances: [{ type: "fire", total: 9 }] });
  assert.equal(SI.notePlain(c, hit), true); assert.equal(SI.notePlain(c, hit), false); assert.equal(CF(c, "weaknesses", f, s).card.lies.weaknesses.lines[0].type, "cold"); assert.equal(CF(c, "resistances", f, s).card.lies.resistances.lines[0].type, "cold");
  SI.notePlain(c, { types: new Set(["cold"]), weak: true, resist: false }); assert.equal(CF(c, "weaknesses", f, s).card.lies.weaknesses.lines[0].type, "electricity"); assert.equal(CF(c, "resistances", f, s).card.lies.resistances.lines[0].type, "cold");
  /* a resistance turned round is held to it too: fire was seen to do no more */
  const g = newCard({}); g.identified = true; SI.notePlain(g, { types: new Set(["fire"]), weak: true, resist: false }); assert.notEqual(CF(g, "weaknesses").card.lies.weaknesses.lines[0].type, "fire");
  assert.equal(partyState(c, "weaknesses", 0), "hidden", "it shows nothing"); SI.clearSight(c, "weaknesses"); assert.equal(c.sight.plain.weak, undefined); assert.ok(c.sight.plain.resist.includes("fire"));
});
t("fights, A3: a Strike's own type that the lie gives otherwise crosses it out", () => {
  const blank = newCard({}); blank.identified = true;
  const c = CF(blank, "attacks").card, [l] = c.lies.attacks.lines; assert.deepEqual([l.line, l.types], ["k-fangs", ["slashing"]]);
  SI.seeAttack(c, "k-fangs", { name: "Fangs" }); assert.equal(NOW.settleFightLies(c, null, S), false);
  SI.seeAttack(c, "k-fangs", { name: "Fangs" }, [{ type: "cold" }]); assert.equal(NOW.settleFightLies(c, null, S), false, "not a type of its own: a rune's or a spell's");
  SI.seeAttack(c, "k-fangs", { name: "Fangs" }, [{ type: "piercing" }]); assert.equal(NOW.settleFightLies(c, null, S), true);
  /* a lie from before 0.4.0 doesn't say which attack a line is about */
  const old = lied("attacks", [{ text: "Melee Fangs +14, 2d6+7 slashing" }]); SI.seeAttack(old, "k-fangs", { name: "Fangs" }, [{ type: "piercing" }]); assert.equal(NOW.settleFightLies(old, null, S), false);
});
t("fights, A4: a number every variant rules out is caught", () => {
  const c = lied("defences", [{ text: "AC 14; Fort +9, Ref +5, Will +7" }]); c.clues = { ac: [{ k: "a", lo: 17, hi: 17 }, { k: "b", lo: 14, hi: 21 }] }; assert.equal(NOW.settleFightLies(c), false);
  c.clues.ac[1].lo = 19; assert.equal(NOW.settleFightLies(c), true);
});
t("fights, A5: the roll behind a damage card is the nearest public one, and only when nothing else explains it", async () => {
  const roll = (type, total, o = {}) => ({ open: true, total, instances: [{ type, total }], bypass: false, ...o }), base = { amount: 9, applications: [] }, types = (...r) => { const h = SI.provenHit(base, r); return h && [...h.types][0]; };
  assert.equal(types(roll("fire", 9), roll("cold", 4)), "fire"); assert.equal(types(roll("cold", 4), roll("fire", 9)), "fire"); assert.equal(types(roll("fire", 9), roll("fire", 18)), "fire");
  assert.equal(types(roll("fire", 9), roll("cold", 9)), undefined ?? null); assert.equal(types(roll("fire", 9, { open: false })), null); assert.equal(types(roll("fire", 9, { open: false }), roll("cold", 9)), null); assert.equal(types(), null);
  assert.equal(SI.provenHit(base, [roll("fire", 9), roll("fire", 9, { bypass: true })]).resist, false);
  /* through the chat: a roll after the card isn't behind it, and a blind one proves nothing */
  const say = async o => { const f = fight(); await f.post({ context: { type: "damage-roll", messageMode: "public" }, origin: { type: "weapon", uuid: "Actor.pc.Item.w" } }, { rolls: [{ total: 9, instances: [{ type: "cold", total: 9 }] }], ...o }); await f.blow(9); return f.card().sight.plain?.weak; };
  assert.ok((await say({})).includes("cold")); assert.equal(await say({ blind: true }), undefined);
  const f = fight(), m = await f.blow(9); game.messages.contents.push({ id: "later", whisper: [], blind: false, flags: { pf2e: { context: { type: "damage-roll" }, origin: { uuid: "Actor.pc.Item.w" } } }, rolls: [{ total: 9, instances: [{ type: "cold", total: 9 }] }] });
  f.g.system.attributes.hp.value = 11; assert.equal(WA.readCard(m)[0].hit, null);
});
t("fights, A8 and B1: a deleted fight costs nothing; a burst is one write, and nothing new is none", async () => {
  const f = fight(); f.combat.update = async () => { throw new Error("gone"); }; const warn = console.warn; console.warn = () => {};
  try { await f.blow(6, [{ category: "weakness", type: "fire", adjustment: 5 }]); } finally { console.warn = warn; }
  assert.deepEqual(SI.seenBits(f.card(), "weaknesses").map(b => b.text), ["Weakness: fire 5"]); assert.equal(SI.clueWords("hp", f.card().clues.hp), "HP more than 6");
  const g = fight(); let flags = 0; const up = g.combat.update; g.combat.update = async function (u) { flags++; await up.call(this, u); };
  await Promise.all([g.post(...attackOn(15)), g.blow(3), g.blow(4), g.post(...attackOn(14))]);
  assert.equal(written.length, 1); assert.equal(flags, 1); assert.deepEqual(g.combat.flags["angel-recall-knowledge"].hp.T1, { dealt: 7, last: 4, clean: true }); assert.equal(SI.clueWords("hp", g.card().clues.hp), "HP more than 7"); assert.equal(SI.clueWords("ac", g.card().clues.ac), "AC 17");
  await g.post(...attackOn(20)); assert.equal(written.length, 1, "nothing new: no write");
});
t("fights, A10: the GM's view says whose number each range is", () => {
  const list = [{ k: SI.clueKey("ac", 23), lo: 20, hi: 24 }, { k: SI.clueKey("ac", 27), lo: 26, hi: null }];
  assert.equal(SI.clueWords("ac", list, SI.clueKey("ac", 23)), "AC 20 to 24 (this one), or 26 or more (another of this kind)");
  const c = newCard({}); c.clues = { ac: [list[1]], hp: [{ k: SI.clueKey("hp", 90), lo: 24, hi: null }], will: [{ k: SI.clueKey("will", 10), lo: 8, hi: 12 }] };
  const d = drawing(); d.asPlayer = false; const gm = d.gmSection(c, sec("defences")); assert.match(gm, /AC 26 or more \(another of this kind\)/); assert.match(gm, /HP more than 23 \(this one\)/); assert.match(gm, /Will \+8 to \+12 \(this one\)/);
  assert.ok(!/this one|another of/.test(drawing().playerSection(c, sec("defences"))));
});
t("fights, B1: only a window whose card changed draws again, never over an open list, and a burst once", async () => {
  const wait = ms => new Promise(r => { setTimeout(r, ms); }), app = drawing(); let drew = 0, open = true, pressed = false;
  Object.assign(app, { rendered: true, element: { querySelector: q => (q === "button:active" ? (pressed ? {} : null) : { matches: () => open }) }, render() { drew++; this.drawn = this.cardSig(); } });
  resetSettings({ k: { v: 3 } }); app.drawn = app.cardSig(); open = false;
  app.redrawSoon(); await wait(300); assert.equal(drew, 0, "another card changed");
  resetSettings({ k: { v: 3, identified: true } }); for (let i = 0; i < 5; i++) app.redrawSoon(); assert.equal(drew, 1); await wait(300); assert.equal(drew, 1);
  open = true; app.redrawSoon({ force: true }); await wait(300); assert.equal(drew, 1, "the character list is open"); open = false; pressed = true; await wait(300); assert.equal(drew, 1, "a button is held"); pressed = false; await wait(300); assert.equal(drew, 2);
  await wait(300); for (let i = 0; i < 5; i++) app.redrawSoon({ force: true }); assert.equal(drew, 3, "R8a: the first at once"); await wait(300); assert.equal(drew, 4, "the rest of the burst once"); await wait(300); assert.equal(drew, 4);
  app.element.querySelector = q => (q === "button:active" ? null : { matches() { throw new Error("no :open"); } }); app.picking = true; assert.equal(app.inHand(), true); app.picking = false; assert.equal(app.inHand(), false);
  app.rendered = false; app.redrawSoon({ force: true }); await wait(300); assert.equal(drew, 4, "closed meanwhile");
  /* the list: only when a row changed */
  const L = await import("../../scripts/list.mjs"); globalThis.document ??= { querySelector: () => null }; globalThis.window ??= { innerWidth: 1600, innerHeight: 1000 }; foundry.applications.instances ??= new Map(); foundry.applications.api.ApplicationV2.prototype.position = { height: 1 }; resetSettings({ k: { ...newCard({ name: "Wolf" }), identified: true } });
  const l = L.openList(); let rows = 0; Object.assign(l, { rendered: true, render() { rows++; this._renderHTML(); } }); l.render();
  L.refreshList(); assert.equal(rows, 1); resetSettings({ k: { ...newCard({ name: "Wolf" }), identified: true, known: { lore: "all" } } }); L.refreshList(); assert.equal(rows, 2);
});
t("fights, B3 and D5: a hidden creature teaches; where Visioner can't be asked a creature counts as seen, and the console says so once", async () => {
  const f = fight(), get = game.modules.get, warn = console.warn, said = []; let state = "hidden", asked = 0; f.token.parent.tokens = [{ id: "PC", actor: { type: "character", hasPlayerOwner: true } }];
  game.modules.get = id => (id === "pf2e-visioner" ? { active: true, api: { getVisibility: () => { asked++; return state; } } } : {}); console.warn = (...a) => { said.push(a.join(" ")); };
  const again = () => { resetSettings({}); };
  try {
    globalThis.canvas = { scene: { id: "S1" } }; state = "unnoticed"; await f.post(...attackOn(15)); assert.equal(f.card(), undefined); state = "undetected"; await f.post(...attackOn(15)); assert.equal(f.card(), undefined);
    state = "hidden"; await f.post(...attackOn(15)); assert.ok(f.card()); assert.equal(said.length, 0);
    /* off the viewed scene, and with no canvas; never for a token that is hidden or in no fight */
    asked = 0; state = "undetected"; again(); globalThis.canvas = { scene: { id: "S2" } };
    f.token.hidden = true; await f.post(...attackOn(15)); assert.equal(f.card(), undefined); f.token.hidden = false; f.combat.started = false; await f.post(...attackOn(15)); assert.equal(f.card(), undefined); f.combat.started = true; assert.equal(said.length, 0);
    await f.post(...attackOn(15)); assert.ok(f.card()); again(); globalThis.canvas = null; await f.post(...attackOn(15)); assert.ok(f.card());
    assert.equal(asked, 0); assert.equal(said.length, 1); assert.match(said[0], /Visioner/);
  } finally { game.modules.get = get; console.warn = warn; globalThis.canvas = null; }
});
t("fights, D4: a player's own card teaches only by a check their character made", async () => {
  const player = { id: "u2", isGM: false }, own = f => ({ uuid: `${f.g.uuid}.Item.a1`, type: "action", actor: f.g.uuid });
  const f = fight(); await f.blow(5, null, { author: player }); await f.post({ origin: own(f) }, { author: player });
  await f.post({ context: { type: "saving-throw" }, modifierName: "reflex", modifiers: [{ slug: "base", modifier: 7, enabled: true }] }, { rolls: [{ total: 19, dice: [{ total: 12 }] }], author: player });
  await f.post({ context: { type: "attack-roll" }, origin: { uuid: `${f.g.uuid}.Item.m1`, type: "melee" } }, { rolls: [{ total: 9 }], author: player }); assert.equal(f.card(), undefined);
  const [a, b] = attackOn(15), pc = fakeActor({ id: "pc", name: "Ash", type: "character", testUserPermission: u => u === player }); actors.set("pc", pc);
  try {
    await f.post(a, { ...b, speaker: { actor: "nobody" }, author: player }); await f.post(a, { ...b, speaker: { actor: "pc" }, author: { id: "u3", isGM: false } }); await f.post(a, { ...b, author: null }); assert.equal(f.card(), undefined);
    await f.post(a, { ...b, speaker: { actor: "pc" }, author: player }); assert.ok(f.card());
  } finally { actors.delete("pc"); }
});
t("fights, B4 and B13: with its sheet gone the card still shows what was seen, and says what the eye means", () => {
  const c = newCard({ name: "Hydra" }); SI.knowLine(c, "defences", "hp"); SI.addClue(c, "ac", 23, { lo: 20, hi: 24 }); recordSeen(c, S);
  const kept = seenSections(c, S.map(s => ({ ...s, lines: [] }))), d = drawing(kept, null); d.facts = { name: "Hydra", head: "" };
  const html = d.playerSection(c, kept.find(s => s.key === "defences")); assert.match(html, /HP 90/); assert.match(html, /AC 20 to 24/); assert.match(html, /Partly known/);
  assert.match(d.cardHTML(c), /<\/section><\/div><p class="hint rk-note rk-seen-note"><i[^>]*><\/i> Seen in a fight<\/p>$/);
  assert.ok(!drawing().cardHTML(newCard({})).includes("rk-seen-note"));
  /* a lie with the sheet gone still has its true lines */
  const e = newCard({}); e.identified = true; SI.seeIwr(e, "weaknesses", sec("weaknesses").lines[0], 5, true); const l = CF(e, "weaknesses").card; recordSeen(l, S);
  assert.match(drawing(seenSections(l, S.map(s => ({ ...s, lines: [] }))), null).playerSection(l, seenSections(l, S).find(s => s.key === "weaknesses")), /slashing 5.*fire 5/s);
});
t("fights, B8: the kept words leave out what PF2e's chat card hides from players, and keep an action's DC", () => {
  assert.equal(plain('<p>Seen.</p><span data-visibility="gm">Secret</span><div class="x" data-visibility="owner">Owner</div>'), "Seen.");
  assert.equal(FA.openActDCs("a [[/act escape dc=20]]{Escape} b [[/act trip dc=9 show-dc=gm]] [[/r 1d6]]"), "a [[/act escape dc=20 show-dc=all]]{Escape} b [[/act trip dc=9 show-dc=gm]] [[/r 1d6]]");
});
t("fights, B10: an elite creature's texts are read only when the card holds an ability", async () => {
  const f = fight(), te = foundry.applications.ux.TextEditor.implementation, was = te.enrichHTML; let n = 0; te.enrichHTML = async h => { n++; return h.replace("It scuttles", "It scuttles, DC 22"); }; f.g.isElite = true;
  try {
    await f.post(...attackOn(15)); await f.blow(3); assert.equal(n, 0);
    await f.post({ origin: { uuid: `${f.g.uuid}.Item.a1`, type: "action" } }); assert.match(f.card().seen.reactions[0].desc, /DC 22/);
    await f.blow(3); assert.match(f.card().seen.reactions[0].desc, /DC 22/, "a later blow keeps the words");
    /* the GM shows the reactions while a blow is being read */
    for (let i = 0; i < 12; i++) { const h = fight(); h.g.isElite = true; const b = (async () => { for (let k = 0; k < i; k++) await null; await h.blow(3); })(); await Promise.all([handleEdit({ op: "show", kind: KEY, sec: "reactions", targetUuid: h.g.uuid }), b]); assert.match(h.card().seen.reactions[0].desc, /DC 22/); assert.ok(h.card().clues.hp); }
  } finally { te.enrichHTML = was; }
});
t("fights, B11: a creature a player owns is never anonymous", async () => {
  const f = fight(), get = game.modules.get; game.modules.get = id => (id === "pf2e-toolbelt" ? { active: true } : {}); STUB.setSetting("pf2e-toolbelt.anonymous.action", true); f.g.hasPlayerOwner = true;
  try { await f.post({ origin: { uuid: `${f.g.uuid}.Item.a1`, type: "action" } }); assert.deepEqual(f.card().known.reactions, ["re-scuttle"]); } finally { game.modules.get = get; }
});
t("fights, F1: after Forget or Hide a creature already hurt gives no more HP clues in that fight", async () => {
  for (const edit of [{ op: "forget" }, { op: "hide", sec: "defences" }]) {
    const f = fight(); await f.blow(9); assert.ok(f.card().clues.hp); await handleEdit({ kind: KEY, targetUuid: f.g.uuid, ...edit });
    assert.equal(f.combat.flags["angel-recall-knowledge"].hp.T1.clean, false); await f.blow(2); assert.equal(f.card()?.clues.hp, undefined, edit.op);
  }
  const f = fight(); await f.blow(9); await handleEdit({ kind: KEY, targetUuid: f.g.uuid, op: "hide", sec: "attacks" }); assert.equal(f.combat.flags["angel-recall-knowledge"].hp.T1.clean, true);
  await handleEdit({ kind: "another", op: "forget" }); assert.equal(f.combat.flags["angel-recall-knowledge"].hp.T1.clean, true);
});
t("fights, F2: the page check looks at the message mode, the target token and the origin", async () => {
  const { chatShapes } = await import("../../scripts/shapes.mjs"), one = pf2e => { game.messages = { contents: [{ content: "", rolls: [{ instances: [] }], flags: { pf2e } }] }; return chatShapes().odd; };
  assert.deepEqual(one({ context: { type: "damage-roll", messageMode: "public", target: { token: "Scene.S1.Token.T1" } }, origin: { uuid: "Actor.a.Item.b" } }), []);
  assert.equal(one({ context: { type: "damage-roll", messageMode: "roll", target: { token: "T1" } }, origin: {} }).length, 3);
});

/* ---- 0.4.0, review round 2 ---- */
t("fights, R1: a card written while its window is being drawn is drawn again", async () => {
  const f = fight(), wait = ms => new Promise(r => { setTimeout(r, ms); }); await f.post(...attackOn(15));
  const app = Object.assign(Object.create(CARD.CardApp.prototype), { kind: KEY, actor: f.g, picked: null, facts: null, asPlayer: true, rendered: true }); let last = Promise.resolve();
  app.render = function () { last = last.then(async () => { this.html = await this._renderHTML(); }); return last; };   /* one after another, as Foundry's */
  const first = app.render(); await null; const all = cards(); SI.addClue(all[KEY], "ac", 17, { lo: 17, hi: 17 }); all[KEY].chars.ash = { name: "Ash", failAt: 0 }; resetSettings(all);
  await first; assert.match(app.html, /AC 17 or less/); assert.notEqual(app.drawn, app.cardSig()); assert.notEqual(app.lastClockSig, app.clockSig());
  app.redrawSoon(); await wait(300); await last; assert.match(app.html, />AC 17 <i/); assert.equal(app.drawn, app.cardSig()); assert.equal(app.lastClockSig, app.clockSig());
  /* the creature itself changed while it was being read: read again the next time */
  let reads = 0; const at = Object.getOwnPropertyDescriptor(f.g, "attributes"); Object.defineProperty(f.g, "attributes", { configurable: true, get: () => { reads++; return at.value; } });
  app.stale(); const p = app.render(); await null; await null; app.stale(); await p; const once = reads; assert.ok(once > 0); await app.render(); assert.ok(reads > once, "read again"); const twice = reads; await app.render(); assert.equal(reads, twice);
});
t("fights, R1: a card or creature changed while its window first opens is drawn again too", async () => {
  globalThis.document ??= { querySelector: () => null }; globalThis.window ??= { innerWidth: 1600, innerHeight: 1000 }; foundry.applications.instances ??= new Map();
  const P = CARD.CardApp.prototype, own = Object.getOwnPropertyDescriptor(P, "render");
  P.render = function () { this.n = (this.n ?? 0) + 1; return (this.last = (this.last ?? Promise.resolve()).then(async () => { this.html = await this._renderHTML(); this.rendered = true; })); };
  try {
    for (const change of ["card", "creature", "nothing"]) {
      const f = fight(); await f.post(...attackOn(15)); const opening = CARD.openCard({ actor: f.g }); await null; await null;
      if (change === "card") { const all = cards(); SI.addClue(all[KEY], "ac", 17, { lo: 17, hi: 17 }); resetSettings(all); CARD.refreshCards({ changed: true }); }
      if (change === "creature") CARD.onActorChanged(f.g);
      const app = await opening; await app.last; assert.equal(app.n, change === "nothing" ? 1 : 2, change); assert.equal(app.drawn, app.cardSig()); assert.notEqual(app.loreSeen, null); if (change === "card") assert.match(app.html, /AC 17 \(this one\)/);
      foundry.applications.api.ApplicationV2.prototype._onClose ??= () => {}; app.rendered = false; app._onClose({});
    }
  } finally { if (own) Object.defineProperty(P, "render", own); else delete P.render; }
});
t("fights, R3: a resistance's number is exact only when the roll shows more got past it", async () => {
  const e = (type, value) => ({ type, value, label: `${type} ${value}`, applicationLabel: type, typeLabel: type }), app = (type, n) => ({ category: "resistance", type, adjustment: -n, ignored: false });
  const say = async (list, amount, apps, o) => { const f = fight({ hp: 20 }); f.g.attributes.resistances = [e("fire", 5), e("physical", 5), e("precision", 3), e("cold", 2)]; if (list) await f.roll(list, o); await f.blow(amount, apps); return SI.seenBits(f.card(), "resistances").map(b => b.text).join("; "); };
  assert.equal(await say([["fire", 9]], 4, [app("fire", 5)]), "Resistance: fire 5");
  assert.equal(await say([["slashing", 6], ["fire", 5]], 6, [app("fire", 5)]), "Resistance: fire, at least 5", "only the slashing got through");
  assert.equal(await say([["slashing", 6], ["fire", 7]], 8, [app("fire", 5)]), "Resistance: fire 5", "more fire than that was rolled");
  assert.equal(await say([["slashing", 9], ["fire", 5]], 4, [app("fire", 5), app("physical", 5)]), "Resistance: fire, at least 5; Resistance: physical 5");
  assert.equal(await say([["slashing", 9], ["piercing", 5], ["fire", 1]], 10, [app("physical", 5)]), "Resistance: physical, at least 5", "which of the two?");
  assert.equal(await say([["fire", 18]], 4, [app("fire", 5)]), "Resistance: fire 5", "half of it"); assert.equal(await say([["fire", 10]], 0, [app("fire", 5)]), "Resistance: fire, at least 5", "half of it, all taken");
  assert.equal(await say(null, 4, [app("fire", 5)]), "Resistance: fire, at least 5", "no roll to see"); assert.equal(await say([["fire", 9]], 4, [app("fire", 5)], { blind: true }), "Resistance: fire, at least 5");
  assert.equal(await say([["slashing", 9]], 6, [app("precision", 3)]), "Resistance: precision, at least 3", "the roll's card doesn't say how much was precision");
});
t("fights, R5: a check whose DC is far from the creature's teaches nothing; flanking and the like still do", async () => {
  const ac = async dc => { const f = fight(); await f.post(...attackOn(dc, dc)); return f.card() ? SI.clueWords("ac", f.card().clues.ac) : null; };   /* AC 15 now, 17 plain */
  assert.equal(await ac(15), "AC 17 or less"); assert.equal(await ac(13), "AC 17 or less", "flanked: PF2e puts off-guard on a copy only"); assert.equal(await ac(19), "AC 17 or less", "greater cover");
  for (const dc of [5, 10, 20, 30]) assert.equal(await ac(dc), null, `DC ${dc}`);
  const ref = async (dc, live) => { const f = fight(); if (live) f.g.saves.reflex.dc = { value: live }; await f.post({ context: { type: "skill-check", dc: { slug: "reflex", value: dc }, target: { token: "Scene.S1.Token.T1" } } }, { rolls: [{ total: dc }], speaker: {} }); return !!f.card(); };
  assert.equal(await ref(17), true); assert.equal(await ref(25), false); assert.equal(await ref(25, 25), true, "PF2e's own DC for it");
});
t("fights, R7: a Strike or ability of another of the kind, which the lie was never about, doesn't cross it out", () => {
  const blank = newCard({}); blank.identified = true; const s2 = buildSections({ ...facts, attacks: [...facts.attacks, { name: "Bow", bonus: 9, ranged: true, range: "", traits: [], damage: [{ formula: "1d6", type: "piercing" }], effects: [] }] });
  const bow = s2.find(x => x.key === "attacks").lines[1].id;
  let c = CF(blank, "attacks").card; SI.seeAttack(c, bow, { name: "Bow", ranged: true }, [{ type: "piercing" }]); assert.equal(NOW.settleFightLies(c, null, s2), false); SI.seeAttack(c, "k-fangs", { name: "Fangs" }, [{ type: "piercing" }]); assert.equal(NOW.settleFightLies(c, null, s2), true);
  c = CF(blank, "abilities").card; SI.seeLine(c, "abilities", "a-web"); assert.equal(NOW.settleFightLies(c), false); SI.seeLine(c, "abilities", "a-head-regrowth"); assert.equal(NOW.settleFightLies(c), true);
  c = CF(blank, "resistances").card; SI.seeIwr(c, "resistances", { id: "r-cold", data: { type: "cold", typeLabel: "cold", value: 5 } }, -5, true); assert.equal(NOW.settleFightLies(c), false); SI.seeIwr(c, "resistances", sec("resistances").lines[0], -5, true); assert.equal(NOW.settleFightLies(c), true);
});
t("fights, R8a: the GM's own change is on screen when it is done, a burst running or not", async () => {
  const f = fight(); await f.post(...attackOn(15)); const app = Object.assign(Object.create(CARD.CardApp.prototype), { kind: KEY, actor: f.g, rendered: true, render() { this.drawn = this.cardSig(); } }); app.drawn = app.cardSig();
  app.redrawSoon({ force: true });   /* a blow has just drawn it: 250 ms of waiting */
  await app.gmEdit("show", { sec: "lore" }); assert.equal(cards()[KEY].known.lore, "all"); assert.equal(app.drawn, app.cardSig());
});

/* ---- 0.4.0, the whole-module review ---- */
const NS = "angel-recall-knowledge", STORE = await import("../../scripts/store.mjs"), later = ms => new Promise(r => { setTimeout(r, ms); });
const onlyActors = async (f, ...keep) => { const was = [...actors]; actors.clear(); for (const a of keep) actors.set(a.id, a); try { await f(); } finally { actors.clear(); for (const [k, v] of was) actors.set(k, v); } };
/* a window as if on screen, kept in card.mjs's own list of open ones */
async function openWindow(open) {
  globalThis.document ??= { querySelector: () => null }; globalThis.window ??= { innerWidth: 1600, innerHeight: 1000 }; foundry.applications.instances ??= new Map();
  const P = CARD.CardApp.prototype, app = await open(); app.rendered = true; app.drawn = null; app.draws = 0; app.closed = 0;
  app.html = await app._renderHTML();
  app.render = async function () { this.draws++; this.html = await this._renderHTML(); };
  app.close = async function () { this.closed++; this.rendered = false; foundry.applications.api.ApplicationV2.prototype._onClose ??= () => {}; P._onClose.call(this, {}); };
  return app;
}
t("whole review, 1: a shared card isn't drawn from, or worded by, a creature that has its own card now", async () => {
  const plainOne = goblin("p1g", "Goblin Warrior"), w = goblin("w1", "Goblin Warrior"); uuids.set(SRC, plainOne); plainOne.name = "Goblin Warrior";
  await onlyActors(async () => {
    const card = { ...newCard({ name: "Goblin Warrior", ref: w.uuid }), src: SRC };
    assert.equal((await CARD.actorForCard(card, KEY)).id, "w1", "while it shares the card");
    await w.update({ [`flags.${NS}.kind`]: "own" }); w.name = "Lord Vex"; w.system.attributes = { ac: { value: 40 }, hp: { value: 300, max: 300 } };
    assert.equal((await CARD.actorForCard(card, KEY)).id, "p1g", "the compendium entry"); assert.equal(await CARD.actorForCard({ ...card, src: "" }, KEY), null);
    /* a GM's Show with no window's creature named: the entry's words, not Lord Vex's */
    resetSettings({ [KEY]: card }); assert.equal((await handleEdit({ op: "show", kind: KEY, sec: "defences" })).ok, true); assert.ok(!JSON.stringify(cards()[KEY].seen).includes("AC 40"));
    /* a try on another goblin names the card: the old one has no say any more */
    const g = goblin("w2", "Goblin Warrior B"), ash = fakeActor({ id: "ash1", name: "Ash", type: "character", skills: { nature: { label: "Nature", mod: 5, rank: 1, slug: "nature" } } }); uuids.set(ash.uuid, ash);
    resetSettings({ [KEY]: card }); assert.equal((await handleAttempt({ targetUuid: g.uuid, actorUuid: ash.uuid, section: "defences", statistic: "nature", total: 15, nat: 10 }, game.user)).ok, true);
    assert.equal(cards()[KEY].ref, g.uuid); assert.equal(cards()[KEY].name, "Goblin Warrior B"); assert.ok(!JSON.stringify(cards()[KEY].seen).includes("AC 40"));
  }, w);
  uuids.set(SRC, { name: "Goblin Warrior" });
});
t("whole review, 1: the card a creature leaves moves to another of its kind, or names nobody; its own card gets it back", async () => {
  uuids.set(SRC, { name: "Goblin Warrior" }); const w = goblin("w1", "Goblin Warrior"), g = goblin("w2", "Goblin Warrior B"), own = "Actor_w1";
  await onlyActors(async () => {
    resetSettings({ [KEY]: { ...newCard({ name: "Goblin Warrior", ref: w.uuid }), src: SRC, identified: true } }); written.length = 0;
    await STORE.onKindChanged(w); assert.equal(written.length, 0, "still its card: nothing to write");
    await w.update({ [`flags.${NS}.kind`]: "own" }); await STORE.onKindChanged(w); assert.equal(cards()[KEY].ref, g.uuid);
    actors.delete("w2"); const all = cards(); all[KEY].ref = w.uuid; all[own] = { ...newCard({ name: "Lord Vex", ref: w.uuid }), src: SRC }; resetSettings(all);
    await STORE.onKindChanged(w); assert.equal(cards()[KEY].ref, ""); assert.equal(cards()[own].ref, w.uuid);
    await w.update({ [`flags.${NS}.kind`]: SRC }); await STORE.onKindChanged(w); assert.equal(cards()[own].ref, "");
    await w.update({ [`flags.${NS}.kind`]: "own" }); await STORE.onKindChanged(w); assert.equal(cards()[own].ref, w.uuid, "own, shared, own again");
    /* a card that still named it when it was deleted doesn't get its words */
    const c = cards(); c[KEY].ref = w.uuid; c[KEY].known.defences = "all"; resetSettings(c); await onActorDeleted(w); assert.equal(cards()[KEY].ref, ""); assert.equal(cards()[KEY].seen?.defences?.length ?? 0, 0);
  }, w, g);
});
t("whole review, 1: a card open from What we know lets go of the creature, and shows what the party learned", async () => {
  uuids.set(SRC, { name: "Goblin Warrior" }); const w = goblin("w1", "Goblin Warrior");
  await onlyActors(async () => {
    const card = { ...newCard({ name: "Goblin Warrior", ref: w.uuid }), src: "", identified: true, known: { defences: "all" } }; recordSeen(card, S); resetSettings({ [KEY]: card });
    await w.update({ [`flags.${NS}.kind`]: SRC }); const app = await openWindow(() => CARD.openKind(KEY)); assert.equal(app.actor, w);
    await w.update({ [`flags.${NS}.kind`]: "own" }); CARD.onActorChanged(w); await later(350);
    assert.equal(app.actor, null); assert.equal(app.closed, 0); assert.match(app.html, /no longer here/); assert.match(app.html, /AC 23/); await app.close();
  }, w);
});
t("whole review, 2: crossing a lie out and removing it are two edits, and each one twice is the same as once", async () => {
  const K = "K", edit = (op, o = {}) => handleEdit({ op, kind: K, sec: "weaknesses", ...o }), lie = () => cards()[K].lies.weaknesses;
  resetSettings({ K: { ...newCard({ name: "Gone" }), lies: { weaknesses: { lines: [{ text: "Weakness: cold 5" }], by: "Bo", wrong: false } }, chars: { a: { name: "Ash", crit: true, failAt: 0, tries: 2, lastAt: 0 } } } });
  assert.equal((await edit("removeLie")).ok, true); assert.equal(lie().wrong, false, "a lie still believed isn't removed");
  for (let i = 0; i < 2; i++) { assert.equal((await edit("crossLie")).ok, true); assert.equal(lie().wrong, true); }
  for (let i = 0; i < 2; i++) { assert.equal((await edit("removeLie")).ok, true); assert.equal(lie(), undefined); }
  assert.equal((await edit("clearLie")).ok, false);
  /* Unlock twice: the harder DC stays */
  for (let i = 0; i < 2; i++) { assert.equal((await edit("unlock", { key: "a" })).ok, true); assert.deepEqual(cards()[K].chars.a, { name: "Ash", tries: 2, lastAt: 0 }); }
});
t("whole review, 3: the asking bar follows the asking character and the party", async () => {
  const w = goblin("w1", "Goblin Warrior"), nature = { label: "Nature", mod: 4, rank: 1, slug: "nature" }, pc = (id, name) => fakeActor({ id, name, type: "character", isOwner: true, skills: { nature }, itemTypes: { feat: [] } }), ash = pc("ash1", "Ash"), bo = pc("bo1", "Bo");
  await onlyActors(async () => {
    resetSettings({}); game.actors.party = { members: [ash] }; const app = await openWindow(() => CARD.openCard({ actor: w })); app.picked = "defences"; app.html = await app._renderHTML();
    assert.match(app.html, /Uncertain/);   /* +4 against DC 15 needs an 11; a 10 is where Confident starts */
    CARD.onActorChanged(ash); await later(350); assert.equal(app.draws, 0, "nothing the bar shows changed");
    nature.mod = 5; CARD.onActorChanged(ash); await later(350); assert.equal(app.draws, 1); assert.match(app.html, /Confident/);
    game.actors.party.members.push(bo); CARD.onActorChanged(fakeActor({ id: "party", name: "Party", type: "party" })); await later(350); assert.equal(app.draws, 2); assert.match(app.html, /<option value="bo1"/);
    bo.name = "Bodil"; CARD.onActorChanged(bo); await later(350); assert.equal(app.draws, 3); assert.match(app.html, /Bodil/);
    await later(600); assert.equal(app.draws, 3, "and then it is quiet"); await app.close();
  }, w, ash, bo).finally(() => { game.actors.party = null; });
});
t("whole review, 4: a window with neither card nor creature closes; one with a card stays", async () => {
  for (const known of [false, true]) {
    const w = goblin("w1", "Goblin Warrior");
    await onlyActors(async () => {
      resetSettings(known ? { [KEY]: { ...newCard({ name: "Goblin Warrior", ref: w.uuid }), src: "" } } : {}); uuids.set(SRC, { name: "Goblin Warrior" });
      const app = await openWindow(() => CARD.openCard({ actor: w })); actors.delete("w1"); uuids.delete(w.uuid); CARD.onActorChanged(w, { deleted: true }); await later(350);
      assert.equal(app.closed, known ? 0 : 1); if (known) { assert.match(app.html, /no longer here/); await app.close(); } assert.ok(!CARD.openCards().includes(app));
    }, w);
  }
});
t("whole review, 5: Lore typed while a save is on its way stays; the box keeps its scroll and height", async () => {
  const w = goblin("w1", "Goblin Warrior"), save = async more => {
    resetSettings({}); const app = Object.assign(Object.create(CARD.CardApp.prototype), { kind: KEY, actor: w, loreDirty: true, loreDraft: "One.", render() {} }), p = app.saveLore("One."); if (more) app.loreDraft = "One.\nTwo."; await p; assert.equal(cards()[KEY].lore, "One."); return [app.loreDirty, app.loreDraft];
  };
  assert.deepEqual(await save(false), [false, null]); assert.deepEqual(await save(true), [true, "One.\nTwo."]);
  const box = (o = {}) => ({ value: "", scrollTop: 0, style: { height: "" }, addEventListener() {}, ...o }), app = Object.assign(Object.create(CARD.CardApp.prototype), { kind: KEY, actor: w, wire() {} }), was = globalThis.document;
  const redraw = (from, to) => { let drawn = false; app._replaceHTML("", { querySelector: q => (q === "textarea[data-lore]" ? (drawn ? to : from) : null), querySelectorAll: () => [], contains: () => false, set innerHTML(h) { drawn = true; } }); return to; };
  globalThis.document = { ...was, activeElement: null };
  try { const b = redraw(box({ scrollTop: 40, style: { height: "300px" } }), box()); assert.deepEqual([b.scrollTop, b.style.height], [40, "300px"]); redraw(b, null); const c = redraw(null, box()); assert.deepEqual([c.scrollTop, c.style.height], [40, "300px"], "and through the players' view"); } finally { globalThis.document = was; }
});
t("whole review, 6: the GM who was asked is heard after another became the active one, and so is the one active now; nobody else is", async () => {
  const on = game.socket.on, emit = game.socket.emit, users = game.users; let hear, asked; game.socket.on = (_, f) => { hear = f; }; game.socket.emit = (_, m) => { asked = m; };
  const people = { g2: { id: "g2", isGM: true }, g3: { id: "g3", isGM: true }, g4: { id: "g4", isGM: true }, p1: { id: "p1", isGM: false } };
  try {
    STORE.registerSocket(); game.users = { ...users, get: id => people[id] ?? null, activeGM: { id: "g2", isSelf: false } };
    let got = null; const p = STORE.request("edit", {}, 200).then(r => { got = r; }), reply = (from, o = {}) => hear({ type: "reply", requestId: asked.requestId, userId: game.user.id, result: { ok: true, from }, ...o }, from);
    game.users.activeGM = { id: "g3", isSelf: false };
    for (const [from, o] of [["g4"], ["p1"], ["g2", { userId: "p1" }], ["g2", { requestId: "another" }], ["g3", { requestId: "another" }]]) { await reply(from, o); await later(0); assert.equal(got, null, from); }
    await reply("g2"); await p; assert.deepEqual(got, { ok: true, from: "g2" }); await reply("g2", { result: { ok: false } }); assert.equal(got.ok, true, "once");
    /* one who is no GM any more isn't heard: the wait runs out */
    game.users.activeGM = { id: "g2", isSelf: false }; people.g2.isGM = false; const q = STORE.request("edit", {}, 30); await reply("g2"); assert.match((await q).text, /didn't answer/);
    /* the GM active now, who did the work after the asked one left, is heard */
    people.g2.isGM = true; got = null; const r = STORE.request("edit", {}, 200).then(x => { got = x; }); game.users.activeGM = { id: "g3", isSelf: false }; await reply("g3"); await r; assert.deepEqual(got, { ok: true, from: "g3" });
  } finally { game.socket.on = on; game.socket.emit = emit; game.users = users; }
});
t("whole review, 7: with no sheet a section's name is plain words", () => {
  const c = newCard({ name: "Hydra" });
  for (const asPlayer of [true, false]) {
    const d = drawing(S, null); d.asPlayer = asPlayer; const draw = x => (asPlayer ? x.playerSection(c, sec("defences")) : x.gmSection(c, sec("defences")));
    assert.ok(!/data-ask|Ask about/.test(draw(d))); assert.match(draw(d), /Defences/); const e = drawing(); e.asPlayer = asPlayer; assert.match(draw(e), /<button[^>]*data-ask="defences"[^>]*aria-label="Ask about Defences/);
  }
});

t("0.4.1: the GM's status says what the party can see, the button what a press does", () => {
  const c = newCard({}), D0 = sec("defences"), gm = () => { const d = drawing(); d.asPlayer = false; return d.gmSection(c, D0); };
  const tools = h => [...h.matchAll(/<button[^>]*class="rk-tool"[^>]*data-gm="(\w+)"[^>]*data-tooltip="([^"]*)"[^>]*>(\w+)<\/button>/g)].map(m => m.slice(1));
  const SHOW = ["show", "Show the whole section to the party", "Show"], HIDE = ["hide", "Hide the whole section from the party", "Hide"];
  assert.match(gm(), /fa-eye-slash" inert><\/i> Hidden from party</); assert.deepEqual(tools(gm()), [SHOW]);
  c.known.defences = [D0.lines[0].id];
  assert.match(gm(), /fa-circle-half-stroke" inert><\/i> Partly shown</); assert.deepEqual(tools(gm()), [SHOW, HIDE]);
  c.known.defences = "all";
  assert.match(gm(), /fa-eye" inert><\/i> Shown to party</); assert.deepEqual(tools(gm()), [HIDE]);
  c.lies.defences = { by: "Ash", lines: [{ text: "AC 1" }] };
  assert.match(gm(), /Party believes a lie</);
  /* an eye means one thing on the card: the mark for a fight is another */
  assert.ok(!/fa-eye/.test(drawing().playerSection(c, D0)));
});
t("0.4.1: a hint is Foundry's hint everywhere", () => {
  for (const f of ["card.mjs", "list.mjs"]) for (const m of readFileSync(new URL(f, dir), "utf8").matchAll(/class="([^"]*rk-(?:note|sec-what|how)[^"]*)"/g)) assert.match(m[1], /^hint /, m[0]);
});
t("0.4.1: a window steps off a corner within 12 pixels", () => {
  const view = { width: 1600, height: 1000 }, want = { left: 100, top: 48, width: 400, height: 300 };
  assert.equal(freeSpot(want, [{ left: 111, top: 48 }], view).left, 136); assert.equal(freeSpot(want, [{ left: 112, top: 48 }], view).left, 100);
});

t("0.4.1, live: two questions of different widths, both in the middle: the second steps down", () => {
  const was = { inst: foundry.applications.instances, w: globalThis.window.innerWidth, h: globalThis.window.innerHeight }; let at = null;
  Object.assign(globalThis.window, { innerWidth: 1600, innerHeight: 1000 });
  const wide = { rendered: true, position: { left: 498, top: 405, width: "auto", height: "auto" }, element: { offsetWidth: 604, offsetHeight: 190 } };   /* as Foundry keeps it (live, 2026-12-23) */
  foundry.applications.instances = new Map([["a", wide]]);
  stepAside({ element: { offsetWidth: 538, offsetHeight: 190 }, position: { left: 531, top: 405 }, setPosition: p => { at = p; } });
  assert.deepEqual(at, { left: 567, top: 441 });
  Object.assign(globalThis.window, { innerWidth: was.w, innerHeight: was.h }); foundry.applications.instances = was.inst;
});
t("0.4.1, review: a change that lands while a window is being drawn again waits for it", async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms)), w = fakeActor({ id: "wr1", name: "Wolf" }); actors.set("wr1", w); uuids.set("Actor.wr1", w); let drew = 0;
  const app = await CARD.openCard({ actor: w }); clearTimeout(app.redrawTimer); app.redrawTimer = null; app.wants = null;
  Object.assign(app, { rendered: false, element: { querySelector: () => null }, facts, sections: S, render() { drew++; this.drawn = this.cardSig(); } }); app.drawn = app.cardSig();
  resetSettings({ [app.kind]: { ...newCard({ name: "Wolf" }), identified: true } }); CARD.refreshCards({ changed: true });
  await wait(300); assert.equal(drew, 0, "still being drawn"); app.rendered = true; await wait(300); assert.equal(drew, 1, "then it shows the change");
  await wait(300); assert.equal(drew, 1); app._onClose = null; app.rendered = false; app.element = null; app.redrawSoon({ force: true }); await wait(300); assert.equal(drew, 1, "closed: nothing waits"); assert.equal(app.wants, null);
});
t("0.4.1, review: a card opened from What we know moves to the creature's own card", async () => {
  const w = fakeActor({ id: "mv1", name: "Wolf", source: "Compendium.x.w" }); actors.set("mv1", w); uuids.set("Actor.mv1", w); let moved = 0, sawActor;
  const app = Object.assign(Object.create(CARD.CardApp.prototype), { kind: "Compendium_x_w", actor: w, follows: false, moveTo() { moved++; sawActor = this.actor; } });
  w.update = async d => { assert.equal(app.moving, true, "its own redraw leaves this window alone"); w.flags["angel-recall-knowledge"].kind = d["flags.angel-recall-knowledge.kind"]; };
  await app.setKind("own"); assert.equal(moved, 1); assert.equal(sawActor, w);
  w.update = async () => { throw new Error("no"); }; const e = console.error; console.error = () => {};
  try { await app.setKind("share"); } finally { console.error = e; } assert.equal(app.moving, false); assert.equal(moved, 1);
});
t("0.4.1, review: a Lore question goes with the player who asked, drawn or not", async () => {
  const L = await import("../../scripts/lore.mjs"), ST = await import("../../scripts/store.mjs"), D2 = foundry.applications.api.DialogV2, keep = [D2.wait, game.socket.on, game.users.get, globalThis.document], wait = ms => new Promise(r => setTimeout(r, ms)), made = []; let h;
  globalThis.document = { activeElement: null, body: {} };
  D2.wait = o => new Promise(res => { const a = { element: { querySelectorAll: () => [], contains: () => false, isConnected: false }, close() { a.closed = true; res(null); } }; made.push(a); setTimeout(() => o.render({}, a), 10); });
  game.socket.on = (n, f) => { h = f; }; game.users.get = id => ({ id, isGM: false, viewedScene: "s" }); ST.registerSocket(); L.registerLore();
  uuids.set("Actor.lq1", fakeActor({ id: "lq1", name: "H", type: "character", skills: { l: { slug: "l", label: "L", lore: true } }, testUserPermission: () => true }));
  uuids.set("T.lq", { documentName: "Token", uuid: "T.lq", hidden: false, parent: { id: "s" }, actor: fakeActor({ id: "lq2", name: "W", identificationDCs: { standard: { dc: 18 }, lore: [{ dc: 16 }, { dc: 13 }], skills: ["nature"] } }) });
  const ask = id => h({ type: "loreRequest", requestId: id, actorUuid: "Actor.lq1", targetUuid: "T.lq", slug: "l", section: "attacks" }, "p1");
  try {
    ask("a"); await wait(2); h({ type: "loreCancel", requestId: "a" }, "p1"); await wait(30); assert.equal(made[0]?.closed, true, "withdrawn before it was drawn");
    ask("b"); await wait(30); assert.ok(!made[1].closed); L.onUserConnection({ id: "p2" }, false); assert.ok(!made[1].closed); L.onUserConnection({ id: "p1" }, false); assert.equal(made[1].closed, true, "the asker left");
  } finally { [D2.wait, game.socket.on, game.users.get, globalThis.document] = keep; }
});

for (const [name, f] of tests) {
  try { await f(); n++; } catch (e) { failed.push(name); console.error(`FAIL: ${name}\n`, e); }
}
if (failed.length) { console.error(`${failed.length} unit test group(s) failed: ${failed.join("; ")}`); process.exit(1); }
console.log(`${n} unit test groups passed`);
