/* Unit tests for the pure logic: node tools/test/unit.mjs */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { buildSections, SECTION_KEYS, SECTION_HINTS, attackText, damageText, slugOf, textKey } from "../../scripts/sections.mjs";
import { degreeOf, likelihood, dcFor, newCard, charState, applyAttempt, sectionView, lieLines, bonusLine, outcomeWords, lieValue, settleLies, REST_SECONDS, D, BEST_KNOWN } from "../../scripts/rules.mjs";

let n = 0; const t = (name, f) => { try { f(); n++; } catch (e) { console.error(`FAIL: ${name}`); throw e; } };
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
  assert.deepEqual(lie, [{ id: "name" }, { text: "Traits: Beast, Amphibious" }]);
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

console.log(`${n} unit test groups passed`);
