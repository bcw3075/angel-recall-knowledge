/* The rules of a Recall Knowledge try on the shared card: DCs, degrees, the locks and the rest,
 * what a result reveals, and the lie a critical failure tells. Pure: no Foundry globals.
 *
 * degreeOf, likelihood and the lie's inversion (a false weakness from a resistance not yet known,
 * a false resistance from a weakness not yet known, a false creature type) are adapted from
 * PF2e Recall Knowledge Assistant 1.2.1 (https://github.com/gvach11/pf2e-recall-knowledge-assistant):
 *
 * MIT License
 *
 * Copyright (c) 2026 Vachna
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { SECTION_KEYS, sign, savesText, attackText } from "./sections.mjs";

/* rk-11, rk-13: a "short rest" is 10 minutes of world time (PF2e has no short rest). */
export const REST_SECONDS = 600;
/* GM Core: each follow-up is harder; after an incredibly hard one there is nothing more for now. */
export const STEPS = [["normal", 0], ["hard", 2], ["very-hard", 5], ["incredibly-hard", 10]];
export const STEP_WORDS = ["normal DC", "harder (hard)", "harder (very hard)", "harder (incredibly hard)"];
export const D = { CF: 0, F: 1, S: 2, CS: 3 };
export const DEGREE_WORDS = ["critical failure", "failure", "success", "critical success"];
/* A critical success's extra line comes from the best-known section still hidden (GM Core: the
 * best-known attributes first, a subtler detail on a critical success). Angel's order. */
export const BEST_KNOWN = ["weaknesses", "abilities", "resistances", "reactions", "attacks", "spells", "defences", "senses", "skills", "lore", "identity"];

export function degreeOf(total, dc, nat) {
  let d = total >= dc + 10 ? D.CS : total >= dc ? D.S : total <= dc - 10 ? D.CF : D.F;
  if (nat === 20) d = Math.min(D.CS, d + 1);
  else if (nat === 1) d = Math.max(D.CF, d - 1);
  return d;
}

/* Never a number: compare an average roll (modifier + 10) with the DC; untrained is always "unfamiliar". */
export function likelihood(mod, dc, trained) {
  if (!trained) return "unfamiliar";
  const margin = mod + 10 - dc;
  return margin >= 0 ? "confident" : margin > -10 ? "uncertain" : "unfamiliar";
}

export const dcFor = (base, step) => base + STEPS[Math.min(step, STEPS.length - 1)][1];

export function newCard({ name, img, ref }) {
  return { v: 1, name: name ?? "", img: img ?? "", ref: ref ?? "", identified: false, known: {}, lies: {}, chars: {}, lore: "" };
}

/* One character's standing on one card at world time `now`. */
export function charState(card, key, now) {
  const c = card?.chars?.[key] ?? {};
  const since = t => (t == null ? Infinity : now - t);
  const restLeft = c.failAt != null && since(c.failAt) >= 0 && since(c.failAt) < REST_SECONDS ? REST_SECONDS - since(c.failAt) : 0;
  const step = c.lastAt != null && since(c.lastAt) >= 0 && since(c.lastAt) < REST_SECONDS ? (c.tries ?? 0) : 0;
  return { resting: restLeft > 0, restLeft, crit: !!c.crit, step, exhausted: step >= STEPS.length };
}

export const lineKnown = (card, sec, id) => card.known?.[sec] === "all" || (Array.isArray(card.known?.[sec]) && card.known[sec].includes(id));
export const sectionAll = (card, sec) => card.known?.[sec] === "all";
export const activeLie = (card, sec) => (card.lies?.[sec] && !card.lies[sec].wrong ? card.lies[sec] : null);

function knowLine(card, sec, id) {
  if (card.known[sec] === "all") return;
  const a = Array.isArray(card.known[sec]) ? card.known[sec] : [];
  if (!a.includes(id)) a.push(id);
  card.known[sec] = a;
}

/* The best-known line of another section still hidden (skips sections holding a lie: a true line next
 * to a lie could give the lie away or contradict it). */
export function bonusLine(card, sections, excludeKey) {
  for (const key of BEST_KNOWN) {
    if (key === excludeKey || sectionAll(card, key) || activeLie(card, key)) continue;
    const s = sections.find(x => x.key === key);
    const line = s?.lines.find(l => !lineKnown(card, key, l.id));
    if (line) return { sec: key, id: line.id };
  }
  return null;
}

/* What the shared card shows a player for one section. */
export function sectionView(card, section) {
  const key = section.key;
  if (sectionAll(card, key)) {
    const lie = card.lies?.[key];
    return { state: "all", lines: section.lines, wrong: lie?.wrong ? lie.lines : null };
  }
  const lie = card.lies?.[key];
  if (lie && !lie.wrong) return { state: "all", lines: null, lieLines: lie.lines, wrong: null };
  const lines = section.lines.filter(l => lineKnown(card, key, l.id));
  /* every line learned one at a time (critical successes' extra lines) reads as known */
  const state = lines.length && lines.length === section.lines.length ? "all" : lines.length ? "partial" : "hidden";
  return { state, lines, wrong: lie?.wrong ? lie.lines : null };
}

/* ---- the lie (rk-7, rk-11): believable, never contradicting a line the party already knows ---- */
const COMMON_TYPES = ["fire", "cold", "electricity", "acid", "sonic", "slashing", "piercing", "bludgeoning"];
/* GM Core's minimum weakness and resistance by level, -1 to 24 (Building Creatures, "Immunities,
 * Weaknesses, and Resistances", read on Archives of Nethys 2026-12-05). */
const IWR_MIN = [1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
export const lieValue = level => IWR_MIN[Math.min(25, Math.max(0, Math.round(Number(level ?? 0)) + 1))];
const SWAP = { piercing: "slashing", slashing: "bludgeoning", bludgeoning: "piercing", fire: "cold", cold: "fire", electricity: "acid", acid: "electricity", sonic: "force", force: "sonic", poison: "acid", mental: "sonic", spirit: "force", vitality: "void", void: "vitality" };
const pick = (a, rng) => (a.length ? a[Math.floor(rng() * a.length) % a.length] : undefined);

/* Lines of a lie: { id } for a true line the party knows, { text } for a false one. */
export function lieLines(card, section, facts, rng = Math.random) {
  const key = section.key;
  const known = section.lines.filter(l => lineKnown(card, key, l.id)).map(l => ({ id: l.id }));
  const unknown = section.lines.filter(l => !lineKnown(card, key, l.id));
  const fake = [];
  const present = new Set([...(facts.weaknesses ?? []), ...(facts.resistances ?? []), ...(facts.immunities ?? [])].map(x => x.type));
  /* a type the party knows anything true about (in either section) is never used for a lie */
  const toldOf = type => lineKnown(card, "weaknesses", `w-${type}`) || lineKnown(card, "resistances", `r-${type}`) || lineKnown(card, "resistances", `i-${type}`);
  if (key === "weaknesses") {
    const inv = (facts.resistances ?? []).filter(r => r.invertible && !toldOf(r.type));
    const r = pick(inv, rng);
    if (r) fake.push({ text: `Weakness: ${r.typeLabel ?? r.type} ${r.value ?? lieValue(facts.level)}`, type: r.type });
    else { const t = pick(COMMON_TYPES.filter(x => !present.has(x)), rng); if (t) fake.push({ text: `Weakness: ${t} ${lieValue(facts.level)}`, type: t }); }
  } else if (key === "resistances") {
    const inv = (facts.weaknesses ?? []).filter(w => w.invertible && !toldOf(w.type));
    const w = pick(inv, rng);
    if (w) fake.push({ text: `Resistance: ${w.typeLabel ?? w.type} ${w.value}`, type: w.type });
    else if (!unknown.length) { /* nothing hidden: the lie is only what is known */ }
    else { const t = pick(COMMON_TYPES.filter(x => !present.has(x)), rng); if (t) fake.push({ text: `Resistance: ${t} ${lieValue(facts.level)}`, type: t }); }
  } else {
    for (const l of unknown) {
      const d = l.data ?? {};
      if (key === "defences" && l.id === "ac") {
        const saves = { ...(d.saves ?? {}) };
        const order = ["fortitude", "reflex", "will"].filter(s => saves[s] != null).sort((a, b) => saves[a] - saves[b]);
        if (order.length >= 2) { const lo = order[0], hi = order[order.length - 1]; [saves[lo], saves[hi]] = [saves[hi], saves[lo]]; }
        fake.push({ text: [`AC ${Number(d.ac) - 3}`, savesText(saves), d.allSaves].filter(Boolean).join("; ") });
      } else if (key === "defences" && l.id === "hp") {
        fake.push({ text: `HP ${Math.max(1, Math.round(Number(d.hp) * 0.7))}${d.hardness ? `; Hardness ${d.hardness}` : ""}` });
      } else if (key === "attacks") {
        fake.push({ text: attackText({ ...d, bonus: Number(d.bonus) - 2, damage: (d.damage ?? []).map(p => ({ ...p, type: SWAP[p.type] ?? p.type })) }) });
      } else if (key === "senses" && l.id === "perception") {
        fake.push({ text: `Perception ${sign(Number(d.perception) - 3)}` });
      } else if (key === "senses" && l.id === "speed") {
        fake.push({ text: `Speed ${(d.speeds ?? []).slice(0, 1).join(", ")}` });
      } else if (key === "skills" && l.id === "skills") {
        fake.push({ text: `Skills: ${(d.skills ?? []).map(s => `${s.label} ${sign(Number(s.mod) - 3)}`).join(", ")}` });
      } else if (key === "identity" && l.id === "traits") {
        /* a false trait that isn't a creature type: the header and the name line show the types */
        const t = pick((facts.falseTraits ?? []).filter(x => !(d.traits ?? []).includes(x)), rng);
        const words = [d.rarity && d.rarity !== "common" ? d.rarity[0].toUpperCase() + d.rarity.slice(1) : null, ...(d.traits ?? []), t].filter(Boolean);
        fake.push({ text: `Traits: ${words.join(", ")}` });
      }
      /* abilities, reactions, spells, languages, lore, about: left out (the lie says there is nothing more) */
    }
  }
  return [...known, ...fake];
}

/* A lie about weaknesses or resistances that the truth now contradicts (the party has since learned
 * something true about that damage type in the other section) is crossed out: "turned out wrong".
 * Only a line the creature really has counts (a known section is "all", which says nothing about types
 * it doesn't have). Changes `c` in place; returns the sections it crossed out. */
export function settleLies(c, now, sections) {
  const has = (k, id) => !!sections?.find(s => s.key === k)?.lines.some(l => l.id === id) && lineKnown(c, k, id);
  const told = type => has("weaknesses", `w-${type}`) || has("resistances", `r-${type}`) || has("resistances", `i-${type}`);
  const out = [];
  for (const k of ["weaknesses", "resistances"]) {
    const lie = activeLie(c, k);
    if (lie && lie.lines.some(l => l.type && told(l.type))) { lie.wrong = true; lie.wrongAt = now; out.push(k); }
  }
  return out;
}

/* Apply one finished try. Returns the new card (a copy) and what happened.
 * outcome.kind: "truth" (a success), "lie" (a critical failure after identification: shown exactly
 * like a success), "nothing" (a failure, or a critical failure before identification), "locked"
 * (a critically failed character's later try: shown exactly like a failure), "rest" or "exhausted"
 * (refused; nothing rolled should reach here). */
export function applyAttempt(card, sections, facts, { key, name, sec, degree, now, rng = Math.random }) {
  if (!SECTION_KEYS.includes(sec)) throw new Error(`unknown section ${sec}`);
  const c = JSON.parse(JSON.stringify(card));
  c.known ??= {}; c.lies ??= {}; c.chars ??= {};
  const st = charState(c, key, now);
  const ch = (c.chars[key] ??= {});
  ch.name = name;
  if (st.resting) return { card, outcome: { kind: "rest", sec } };
  if (st.exhausted) return { card, outcome: { kind: "exhausted", sec } };
  const counted = () => { ch.tries = st.step + 1; ch.lastAt = now; };
  if (st.crit) { ch.failAt = now; return { card: c, outcome: { kind: "locked", sec } }; }
  if (degree >= D.S) {
    const identifiedNow = !c.identified;
    c.identified = true;
    knowLine(c, "identity", "name");
    c.known[sec] = "all";
    if (c.lies[sec] && !c.lies[sec].wrong) { c.lies[sec].wrong = true; c.lies[sec].wrongAt = now; }
    let bonus = null;
    if (degree === D.CS) { bonus = bonusLine(c, sections, sec); if (bonus) knowLine(c, bonus.sec, bonus.id); }
    settleLies(c, now, sections);
    counted();
    return { card: c, outcome: { kind: "truth", sec, bonus, identifiedNow, degree } };
  }
  if (degree === D.F) { ch.failAt = now; return { card: c, outcome: { kind: "nothing", sec, degree } }; }
  /* critical failure */
  ch.crit = true; ch.critAt = now;
  if (!c.identified) { ch.failAt = now; return { card: c, outcome: { kind: "nothing", sec, degree } }; }
  const section = sections.find(s => s.key === sec);
  /* already known (whole, or every line one at a time) or already holding a lie: no new lie */
  const repeat = sectionAll(c, sec) || !!activeLie(c, sec) || (section.lines.length > 0 && section.lines.every(l => lineKnown(c, sec, l.id)));
  if (!repeat) c.lies[sec] = { lines: lieLines(c, section, facts, rng), by: name, at: now, wrong: false };
  counted();
  return { card: c, outcome: { kind: "lie", sec, degree, repeat } };
}

/* What the player is told (the lie and a locked try read exactly like a success and a failure). */
export function outcomeWords(o, who, what, sectionName, bonusName) {
  if (o.kind === "truth" || o.kind === "lie") {
    const more = o.kind === "truth" && o.bonus && bonusName ? `, and a little about its ${bonusName.toLowerCase()}` : "";
    /* "What it is" reads as a clause: "Ash recalls what the Hydra is" */
    if (o.sec === "identity") return `${who} recalls what ${what} is${more}.`;
    return `${who} recalls ${what}'s ${sectionName.toLowerCase()}${more}.`;
  }
  if (o.kind === "exhausted") return `${who} has recalled all they can about ${what} for now.`;
  if (o.kind === "rest") return `${who} needs a rest before trying again.`;
  return `${who} can't recall anything certain about ${what}.`;
}
