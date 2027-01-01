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
import { lineKnown, knowLine, seeLine, bySight, seenBits, seenTypes, lieNumber, liedNumbers, cluesDeny } from "./sight.mjs";
import { SECTION_KEYS, sign, savesText, attackText, spellText, acText, speedText, skillsText, textKey } from "./sections.mjs";

/* rk-11, rk-13: a "short rest" is 10 minutes of world time (PF2e has no short rest). */
export const REST_SECONDS = 600;
/* GM Core: each follow-up is harder; after an incredibly hard one there is nothing more for now. */
export const STEPS = [["normal", 0], ["hard", 2], ["very-hard", 5], ["incredibly-hard", 10]];
export const STEP_WORDS = ["", "hard", "very hard", "incredibly hard"];   /* GM Core's words; the normal DC has none */
export const stepWord = step => STEP_WORDS[Math.min(step, STEP_WORDS.length - 1)];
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

/* The card's data version: 2 since 0.2.0 (`total`, `seen` and `head`), 3 since 0.4.0 (`sight` and `clues`, sight.mjs); see migrateCards. */
export const CARD_VERSION = 3;

export function newCard({ name, img, ref }) {
  return { v: CARD_VERSION, name: name ?? "", img: img ?? "", ref: ref ?? "", identified: false, known: {}, lies: {}, chars: {}, lore: "", total: {}, seen: {}, head: "", sight: {}, clues: {} };
}

/* Old cards keep working: run once on the active GM's page at `ready`. Returns true when anything changed.
 * v1 to v2: the new fields start empty (filled the next time the card's creature is read) and the fields
 * nothing read are dropped (a lie's `at` and `wrongAt`, a character's `critAt`).
 * v2 to v3: nothing has been seen in a fight yet. */
export function migrateCards(all) {
  let changed = false;
  for (const c of Object.values(all ?? {})) {
    if (!c || typeof c !== "object" || (c.v ?? 1) >= CARD_VERSION) continue;
    c.total ??= {}; c.seen ??= {}; c.head ??= ""; c.sight ??= {}; c.clues ??= {};
    for (const l of Object.values(c.lies ?? {})) { delete l.at; delete l.wrongAt; }
    for (const ch of Object.values(c.chars ?? {})) delete ch.critAt;
    c.v = CARD_VERSION; changed = true;
  }
  return changed;
}

/* One character's standing on one card at world time `now`. A clock set back to before a try counts as
 * no time gone by (a rest set at 1000 still has its 10 minutes when the clock reads 900). */
export function charState(card, key, now) {
  const c = card?.chars?.[key] ?? {};
  const since = t => (t == null ? Infinity : Math.max(0, now - t));
  const restLeft = c.failAt != null && since(c.failAt) < REST_SECONDS ? REST_SECONDS - since(c.failAt) : 0;
  const step = c.lastAt != null && since(c.lastAt) < REST_SECONDS ? (c.tries ?? 0) : 0;
  return { resting: restLeft > 0, restLeft, crit: !!c.crit, step, exhausted: step >= STEPS.length };
}

export { lineKnown };
export const sectionAll = (card, sec) => card.known?.[sec] === "all";
export const activeLie = (card, sec) => (card.lies?.[sec] && !card.lies[sec].wrong ? card.lies[sec] : null);


/* The best-known line of another section still hidden (skips sections holding a lie: a true line next
 * to a lie could give the lie away or contradict it). A weakness or resistance a fight has already shown comes last: its line would add
 * little (0.4.0). */
export function bonusLine(card, sections, excludeKey) {
  const shown = (key, id) => (key === "weaknesses" || key === "resistances") && !!card.sight?.parts?.[key]?.[id];
  for (const again of [false, true]) for (const key of BEST_KNOWN) {
    if (key === excludeKey || sectionAll(card, key) || activeLie(card, key)) continue;
    const s = sections.find(x => x.key === key);
    const line = s?.lines.find(l => !lineKnown(card, key, l.id) && shown(key, l.id) === again);
    if (line) return { sec: key, id: line.id };
  }
  return null;
}

/* Every made-up line about a section that has turned out wrong: an older lie's stay beside a newer one's (0.2.2). */
export const pastLines = (card, key) => { const l = card.lies?.[key]; return l ? [...(l.past ?? []), ...(l.wrong ? l.lines : [])] : []; };

/* What the shared card shows a player for one section. */
export function sectionView(card, section) {
  const key = section.key;
  if (sectionAll(card, key)) {
    const lie = card.lies?.[key];
    return { state: "all", lines: section.lines, wrong: lie?.wrong ? pastLines(card, key) : null };
  }
  const lie = card.lies?.[key];
  if (lie && !lie.wrong) return { state: "all", lines: null, lieLines: lie.lines, wrong: lie.past?.length ? lie.past : null };   /* nothing seen in a fight stands beside it: a section known by a roll has no eye marks, so one would give the lie away (0.4.0) */
  const lines = section.lines.filter(l => lineKnown(card, key, l.id));
  /* every line learned one at a time (critical successes' extra lines) reads as known; one only seen in a fight never does (D1, 0.4.0) */
  const all = lines.length && lines.length === section.lines.length && !lines.some(l => bySight(card, key, l.id)), bits = all ? [] : seenBits(card, key);
  const state = all ? "all" : lines.length || bits.length ? "partial" : "hidden";
  return { state, lines, bits, wrong: lie?.wrong ? pastLines(card, key) : null };
}

/* The one answer to "does the party know this section?", the same as the player's card shows it:
 * "all" (known whole, every line learned one at a time, or an active lie, which reads as known),
 * "partial" or "hidden". `lineCount` is the section's number of lines (the sections when the creature is
 * read, else the count kept on the card); unknown (null) reads a list of lines as "partial", and so does a line only seen in a fight. */
export function partyState(card, key, lineCount = null, lines = null) {
  if (sectionAll(card, key) || activeLie(card, key)) return "all";
  const a = Array.isArray(card.known?.[key]) ? card.known[key] : [];
  /* a line learned on its own that the creature no longer has doesn't count: the player's card doesn't show it (0.2.2) */
  const has = lines ? lines.filter(l => a.includes(l.id)).length : a.length && card.seen?.[key] ? card.seen[key].length : a.length;
  if (!has) return seenBits(card, key).length ? "partial" : "hidden";   /* seen in a fight, in part (0.4.0) */
  return lineCount != null && has >= lineCount && !(lines ? lines.map(l => l.id) : a).some(id => bySight(card, key, id)) ? "all" : "partial";
}

/* Keep on the card what the party knows, in words (rk-6, kept for good: the card can still be drawn when
 * its creature's sheet is gone, RK-3), and each section's number of lines (for the counts). Only lines the
 * party knows are kept; an ability's description is kept as plain text (`desc`). `head` is the line under
 * the name ("Huge · Beast · Creature 6"), kept once the creature is identified. Changes `c` in place. */
export function recordSeen(c, sections, head = "") {
  c.total = {}; c.seen = {};
  for (const s of sections ?? []) {
    c.total[s.key] = s.lines.length;
    const lines = s.lines.filter(l => lineKnown(c, s.key, l.id)).map(l => (l.desc ? { id: l.id, text: l.text, desc: l.desc } : { id: l.id, text: l.text }));
    /* none left of what it learned: kept as none, so the counts agree with the card */
    if (lines.length || c.known?.[s.key]?.length) c.seen[s.key] = lines;
  }
  c.head = c.identified ? String(head ?? "") : "";
  return c;
}

/* The sections as last seen, from the card alone (its creature's sheet is gone): only what the party knew. */
export function seenSections(c, sections) {
  return sections.map(s => {
    const kept = c.seen?.[s.key];
    /* known, but learned before 0.2.0 and never read since: say so rather than "Nothing notable" */
    /* the placeholder takes a known line's id, so a section learned line by line still shows it (review round 2, N5) */
    const k = c.known?.[s.key];
    if (kept === undefined && (k === "all" || k?.length)) return { ...s, lines: [{ id: k === "all" ? "not-kept" : k[0], text: "The party learned this, but its words weren't kept." }] };
    return { ...s, lines: (kept ?? []).map(l => ({ ...l, html: l.desc ? `<p>${escText(l.desc)}</p>` : undefined })) };
  });
}
/* How many of a section's lines went with the creature's sheet: it had more than the card kept (0.2.2). */
export function lostLines(c, section) {
  return Math.max(0, (Number(c.total?.[section.key]) || 0) - section.lines.length);
}
const escText = s => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

/* "What we know": one row per card. A player sees a card once the party knows anything on it (its name
 * only once identified); `known` and `partial` count sections exactly as the player's card shows them. */
export function rowsFor(all, isGM, sectionKeys) {
  return Object.entries(all ?? {}).map(([kind, c]) => {
    const states = sectionKeys.map(k => partyState(c, k, c.total?.[k] ?? null));
    const known = states.filter(s => s === "all").length;
    const partial = states.filter(s => s === "partial").length;
    if (!isGM && known + partial === 0 && !c.identified) return null;
    return { kind, name: isGM || c.identified ? c.name : "Unknown creature", img: c.img, known, partial, tried: Object.keys(c.chars ?? {}).length };
  }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/* ---- the lie (rk-7, rk-11): believable, never contradicting a line the party already knows ---- */
const COMMON_TYPES = ["fire", "cold", "electricity", "acid", "sonic", "slashing", "piercing", "bludgeoning"];
/* GM Core's minimum weakness and resistance by level, -1 to 24 (Building Creatures, "Immunities,
 * Weaknesses, and Resistances", read on Archives of Nethys 2026-12-05). */
const IWR_MIN = [1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
export const lieValue = level => IWR_MIN[Math.min(25, Math.max(0, Math.round(Number(level ?? 0)) + 1))];
const SWAP = { piercing: "slashing", slashing: "bludgeoning", bludgeoning: "piercing", fire: "cold", cold: "fire", electricity: "acid", acid: "electricity", sonic: "force", force: "sonic", poison: "acid", mental: "sonic", spirit: "force", vitality: "void", void: "vitality" };
/* the wide types and what each takes in (PF2e's own groups): "resistance to physical" is a resistance to slashing too */
const WIDE = { physical: ["slashing", "piercing", "bludgeoning"], energy: ["acid", "cold", "electricity", "fire", "force", "sonic", "vitality", "void"] };
const covers = (list, type) => (list ?? []).some(x => x.type === type || ((x.type === "all-damage" || WIDE[x.type]?.includes(type)) && !(x.exceptions ?? []).includes(type)));
const pick = (a, rng) => (a.length ? a[Math.floor(rng() * a.length) % a.length] : undefined);

/* Lines of a lie: { id } for a true line the party knows, { text } for a false one. */
export function lieLines(card, section, facts, rng = Math.random) {
  const key = section.key;
  /* a weakness, resistance or immunity a fight has shown stands in the lie as the true line, as after a success (0.4.0) */
  const seen = id => (key === "weaknesses" || key === "resistances") && !!card.sight?.parts?.[key]?.[id];
  const known = section.lines.filter(l => lineKnown(card, key, l.id) || seen(l.id)).map(l => ({ id: l.id }));   /* (kept as known once the lie is told, applyAttempt) */
  const unknown = section.lines.filter(l => !lineKnown(card, key, l.id));
  const fake = [];
  /* a wide type counts where it would make the lie true; "resists all damage" and "weak to fire" can both be so, and only one is a lie */
  const exact = (list, type) => (list ?? []).some(x => x.type === type);
  const present = { has: type => covers(facts[key], type) || exact(facts.weaknesses, type) || exact(facts.resistances, type) || covers(facts.immunities, type) };
  /* a type the party knows anything true about (in either section) is never used for a lie */
  /* (only a line it really has: a section known whole says yes to any id, and then no lie was ever made up, 0.2.2) */
  const hasIt = (list, type) => (list ?? []).some(x => x.type === type);
  const shown = new Set([...seenTypes(card, "weaknesses"), ...seenTypes(card, "resistances")]);
  /* nor one that has landed in a fight with no weakness (or no resistance) to it: they would know better (0.4.0) */
  const plain = new Set(card.sight?.plain?.[key === "weaknesses" ? "weak" : "resist"] ?? []);
  const toldOf = type => shown.has(type) || (hasIt(facts.weaknesses, type) && lineKnown(card, "weaknesses", `w-${type}`)) || (hasIt(facts.resistances, type) && lineKnown(card, "resistances", `r-${type}`)) || (hasIt(facts.immunities, type) && lineKnown(card, "resistances", `i-${type}`));
  /* lies about this section already struck through: the next one says something else */
  const before = pastLines(card, key), n = before.length ? 1 + (card.lies?.[key]?.past?.length ?? 0) : 0;
  /* nor a type another lie on this card already names (active or crossed out): two lies never put
   * "Weakness: fire" and "Resistance: fire" side by side (RK-1) */
  const used = new Set(Object.entries(card.lies ?? {}).flatMap(([, l]) => [...(l?.lines ?? []), ...(l?.past ?? [])]).map(l => l.type).filter(Boolean));
  const free = t => !toldOf(t) && !used.has(t) && !plain.has(t);
  const madeUp = word => { const t = pick(COMMON_TYPES.filter(x => !present.has(x) && free(x)), rng); if (t) fake.push({ text: `${word}: ${t} ${lieValue(facts.level)}`, type: t }); return !!t; };
  /* weak or resistant to everything: no type would be false, so the lie is a wrong number (0.2.2) */
  const wrongNumber = (word, id) => { for (const x of facts[key] ?? []) if (x.type === "all-damage" && !lineKnown(card, key, id + x.type) && !seen(id + x.type)) fake.push({ text: `${word}: ${x.typeLabel ?? x.type} ${Number(x.value) > 3 + n ? Number(x.value) - 3 - n : Number(x.value) + 3 + n}`, type: x.type }); };
  if (key === "weaknesses") {
    const inv = (facts.resistances ?? []).filter(r => r.invertible && free(r.type) && !covers(facts.weaknesses, r.type)); /* weak and resistant to one type: that would be true (0.2.2) */
    const r = pick(inv, rng);
    if (r) fake.push({ text: `Weakness: ${r.typeLabel ?? r.type} ${r.value ?? lieValue(facts.level)}`, type: r.type });
    else if (!madeUp("Weakness")) wrongNumber("Weakness", "w-");
  } else if (key === "resistances") {
    const inv = (facts.weaknesses ?? []).filter(w => w.invertible && free(w.type) && !covers(facts.resistances, w.type));
    const w = pick(inv, rng);
    if (w) fake.push({ text: `Resistance: ${w.typeLabel ?? w.type} ${w.value}`, type: w.type });
    /* nothing to turn round: a made-up resistance, as for weaknesses (RK-16: "Nothing notable" would be true) */
    else if (!madeUp("Resistance")) wrongNumber("Resistance", "r-");
  } else {
    for (const l of unknown) {
      const d = l.data ?? {};
      if (key === "defences" && l.id === "ac") {
        const saves = { ...(d.saves ?? {}) };
        const order = ["fortitude", "reflex", "will"].filter(s => saves[s] != null).sort((a, b) => saves[a] - saves[b]);
        if (order.length >= 2) { const lo = order[0], hi = order[order.length - 1]; [saves[lo], saves[hi]] = [saves[hi], saves[lo]]; }
        /* never a number the party's own clues rule out (0.4.0) */
        const num = (k, want, truth) => lieNumber(want, truth, card.clues?.[k], before.map(b => liedNumbers(b.text)[k]));
        for (const s of Object.keys(saves)) saves[s] = num(s, Number(saves[s]), Number(d.saves[s]));
        const ac = num("ac", Number(d.ac) + (Number(d.ac) > 5 + n ? -3 - n : 3 + n), Number(d.ac));
        /* the clues have pinned everything: the true line, as they know it */
        if (ac === Number(d.ac) && Object.keys(saves).every(s => saves[s] === Number(d.saves[s]))) fake.push({ id: l.id });
        else fake.push({ text: [acText(ac), savesText(saves), d.allSaves].filter(Boolean).join("; ") });
      } else if (key === "defences" && l.id === "hp") {
        const low = Math.round(Number(d.hp) * 0.7) - n;
        const hp = lieNumber(low < 1 || low === Number(d.hp) ? Number(d.hp) + 4 + n : low, Number(d.hp), card.clues?.hp, before.map(b => liedNumbers(b.text).hp));
        fake.push(hp === Number(d.hp) ? { id: l.id } : { text: `HP ${hp}${d.hardness ? `; Hardness ${d.hardness}` : ""}` });
      } else if (key === "attacks") {
        const struck = (card.sight?.parts?.attacks?.[l.id]?.types ?? []).map(p => p.type);   /* they have been hit by it: those types stay true (0.4.0) */
        const damage = (d.damage ?? []).map(p => (struck.includes(p.type) ? p : { ...p, type: SWAP[p.type] ?? p.type }));
        fake.push({ text: attackText({ ...d, bonus: Number(d.bonus) - 2 - n, damage }), line: l.id, types: damage.map(p => p.type) });   /* `line`, `types`: what a fight can catch it by (0.4.0) */
      } else if (key === "spells" && card.sight?.parts?.spells?.[l.id]?.spells.length) {
        /* they have seen it cast some of these: the lie says those are all it has, its numbers 2 lower, in the same words as a true line (0.4.0) */
        const cast = card.sight.parts.spells[l.id].spells, by = 2 + n, less = v => (v == null ? null : Number(v) - by);
        const ranks = (d.ranks ?? []).map(r => ({ ...r, spells: r.spells.filter(s => cast.includes(s) || cast.includes(s.replace(/ \(×\d+\)$/, ""))) })).filter(r => r.spells.length);
        fake.push({ text: spellText({ name: d.name, dc: less(d.dc), attack: less(d.attack), ranks }), line: l.id, spells: [...cast] });
      } else if (key === "senses" && l.id === "perception") {
        fake.push({ text: `Perception ${sign(Number(d.perception) - 3 - n)}` });
      } else if (key === "senses" && l.id === "speed") {
        /* only its first speed; a creature with one speed gets it 10 feet slower (RK-16: else the lie is the truth), a later lie 5 more */
        const sp = (d.speeds ?? []).slice(0, 1), by = 10 + 5 * n;
        if (n || (d.speeds ?? []).length === 1) sp[0] = String(sp[0]).replace(/(\d+) feet/, (m, ft) => `${Number(ft) - by >= 5 ? Number(ft) - by : Number(ft) + by} feet`);
        if (sp.length) fake.push({ text: speedText(sp) }); /* the true note beside it would be a truth in a lie (0.2.1) */
      } else if (key === "skills" && l.id === "skills") {
        fake.push({ text: skillsText((d.skills ?? []).map(({ note, ...s }) => s), -3 - n) });   /* the true note beside it left out, as for AC and Speed (0.2.2) */
      } else if (key === "identity" && l.id === "traits") {
        /* a false trait that isn't a creature type: the header and the name line show the types */
        const t = pick((facts.falseTraits ?? []).filter(x => !(d.traits ?? []).includes(x) && !before.some(l => l.trait === x)), rng);
        /* every false trait is already real: leave its last trait out instead (RK-16) */
        const all = [...(d.traits ?? [])];
        const real = !t && all.length >= 2 ? all.slice(0, -1) : all;
        /* where it would really stand: a stat block's traits are in order, so one at the end gave the lie away (0.2.2) */
        const said = t ? [...real, t].sort((a, b) => String(a).localeCompare(String(b))) : real;
        const words = [d.rarity && d.rarity !== "common" ? d.rarity[0].toUpperCase() + d.rarity.slice(1) : null, ...said].filter(Boolean);
        fake.push({ text: `Traits: ${words.join(", ")}`, ...(t ? { trait: t } : {}) });
      }
      /* abilities, reactions, spells, languages, lore, about: left out (the lie says there is nothing more) */
    }
  }
  /* never a line already struck through as wrong */
  return [...known, ...fake.filter(f => f.id || !before.some(l => l.text === f.text))];
}

/* The GM changed the card's Lore text: what the party knows of it stays with the lines it learned (0.2.2). A line added to Lore the party
 * already knew whole is new, so it waits to be learned instead of showing at once; a line changed in its own place (the same number of
 * lines) is the same line reworded and stays known. Changes `c` in place. */
export function setLoreText(c, text) {
  const split = t => String(t ?? "").split(/\n+/).map(x => x.trim()).filter(Boolean), id = t => `l-${textKey(t)}`;
  const was = split(c.lore), now = split(text), k = c.known?.lore;
  c.lore = String(text ?? "");
  /* a lie about Lore keeps the true lines the party knew: they follow the rewording, and a deleted one goes */
  const lie = c.lies?.lore, moved = new Map(was.map((t, i) => [id(t), now.includes(t) ? id(t) : was.length === now.length && !was.includes(now[i]) ? id(now[i]) : null]));
  if (lie) lie.lines = lie.lines.filter(l => !l.id || moved.get(l.id)).map(l => (l.id ? { ...l, id: moved.get(l.id) } : l));
  if (k === undefined || (k === "all" && now.every(t => was.includes(t)))) return c;
  const knew = i => k === "all" || k.includes(id(was[i]));
  const keep = now.filter((t, i) => { const at = was.indexOf(t); return at >= 0 ? knew(at) : was.length === now.length && !now.includes(was[i]) && knew(i); }).map(id);
  if (k === "all" && keep.length === now.length) return c;
  if (keep.length) c.known.lore = [...new Set(keep)]; else delete c.known.lore;
  return c;
}

/* The world clock was set back by `back` seconds: a rest or a harder DC still running has as long left as before, and one that had already
 * ended stays ended. Else a stamp from before the change would last until the clock had caught up again (days, after a calendar change).
 * `back` unknown (the change was made while the module was off): a stamp later than now starts from now. Changes the cards in place; true
 * when anything changed. (0.2.2) */
export function clockSetBack(all, now, back = null) {
  let changed = false;
  for (const c of Object.values(all ?? {})) for (const ch of Object.values(c?.chars ?? {})) for (const k of ["failAt", "lastAt"]) {
    if (ch[k] == null || (back === null && !(ch[k] > now))) continue;
    if (back !== null && now + back - ch[k] >= REST_SECONDS) delete ch[k]; else ch[k] = back === null ? now : Math.min(now, ch[k] - back);
    changed = true;
  }
  return changed;
}

/* A "lie" that says exactly what the section truly says (a section the creature has nothing in, or nothing
 * false left to tell): it is the truth, and is recorded as such (RK-16). */
export function lieIsTruth(section, lines) {
  const said = (lines ?? []).map(l => (l.id ? section.lines.find(x => x.id === l.id)?.text : l.text)).filter(Boolean).sort();
  const truth = section.lines.map(l => l.text).sort();
  return said.length === truth.length && said.every((t, i) => t === truth[i]);
}

/* A lie about weaknesses or resistances that the truth now contradicts (the party has since learned
 * something true about that damage type in the other section) is crossed out: "turned out wrong".
 * Only a line the creature really has counts (a known section is "all", which says nothing about types
 * it doesn't have). Changes `c` in place; returns the sections it crossed out. */
export function settleLies(c, now, sections) {
  const has = (k, id) => !!sections?.find(s => s.key === k)?.lines.some(l => l.id === id) && lineKnown(c, k, id);
  const told = type => has("weaknesses", `w-${type}`) || has("resistances", `r-${type}`) || has("resistances", `i-${type}`);
  /* seen in a fight, in the other section (its own section: settleFightLies) */
  const seen = { weaknesses: seenTypes(c, "resistances"), resistances: seenTypes(c, "weaknesses") };
  const out = [];
  for (const k of ["weaknesses", "resistances"]) {
    const lie = activeLie(c, k);
    if (lie && lie.lines.some(l => l.type && (told(l.type) || seen[k].includes(l.type)))) { lie.wrong = true; out.push(k); }
  }
  return out;
}

/* A lie the fight itself disproves (F-8, 0.4.0): damage of a made-up weakness's or resistance's own type landed and PF2e applied no such
 * thing (`hit`, from sight.mjs's dealtTypes); the clues rule out a number of a defences lie; it was seen to have something the lie leaves out
 * (a lie says "this is all there is"); or a Strike dealt a type of its own that the lie gives otherwise. `sections`: the creature's, for that
 * last one. A lie told before 0.4.0 doesn't say which attack a line is about: that one stands. Changes `c` in place; true when one was
 * crossed out. A line the creature the lie was told of never had (another of its kind has one Strike more, seen before or after) is no reason
 * either: the lie wasn't about it (`of`: that section's line ids; a lie told before 0.4.0 hasn't it). */
const about = (lie, id) => !lie.of || lie.of.includes(id);
export function settleFightLies(c, hit = null, sections = null) {
  const wrong = [], leftOut = {
    attacks: (l, p, id) => {
      const own = (sections?.find(s => s.key === "attacks")?.lines.find(x => x.id === id)?.data?.damage ?? []).map(d => d.type);
      return p.types.some(({ type }) => own.includes(type) && !l.types.includes(type));   /* a type not its own (versatile, a rune's) proves nothing */
    },
    spells: (l, p) => p.spells.some(s => !l.spells.includes(s)),
    weaknesses: (l, p) => p.value != null && p.value !== lastNumber(l.text),
    resistances: (l, p) => !!p.immune || (p.exact ? p.n !== lastNumber(l.text) : p.n > lastNumber(l.text)),
  };
  for (const k of ["abilities", "reactions"]) if (activeLie(c, k) && (c.sight?.lines?.[k] ?? []).some(id => about(c.lies[k], id) && !c.lies[k].lines.some(l => l.id === id))) wrong.push(k);
  for (const [k, denies] of Object.entries(leftOut)) {
    const lie = activeLie(c, k);
    if (!lie || (k === "attacks" && lie.lines.some(l => l.text && !l.line))) continue;
    for (const [id, p] of Object.entries(c.sight?.parts?.[k] ?? {})) {
      if (!about(lie, id) || lie.lines.some(l => l.id === id)) continue;
      const l = lie.lines.find(x => x.line === id || (x.text && p.type && x.type === p.type));
      if (!l || denies(l, p, id)) { wrong.push(k); break; }
    }
  }
  for (const [k, on] of [["weaknesses", hit?.weak], ["resistances", hit?.resist]]) if (on && activeLie(c, k)?.lines.some(l => l.text && l.type && hit.types.has(l.type))) wrong.push(k);
  if (activeLie(c, "defences")?.lines.some(l => l.text && cluesDeny(c.clues, l.text))) wrong.push("defences");
  for (const k of wrong) c.lies[k].wrong = true;
  return wrong.length > 0;
}
const lastNumber = text => Number(/(\d+)\D*$/.exec(String(text ?? ""))?.[1] ?? NaN);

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
    const identifiedNow = !c.identified, believed = SECTION_KEYS.filter(k => activeLie(c, k));
    c.identified = true;
    knowLine(c, "identity", "name");
    c.known[sec] = "all";
    if (c.lies[sec] && !c.lies[sec].wrong) c.lies[sec].wrong = true;
    let bonus = null;
    if (degree === D.CS) { bonus = bonusLine(c, sections, sec); if (bonus) knowLine(c, bonus.sec, bonus.id); }
    settleLies(c, now, sections);
    counted();
    return { card: c, outcome: { kind: "truth", sec, bonus, identifiedNow, exposed: believed.filter(k => !activeLie(c, k)), degree } };
  }
  if (degree === D.F) { ch.failAt = now; return { card: c, outcome: { kind: "nothing", sec, degree } }; }
  /* critical failure */
  ch.crit = true;
  if (!c.identified) { ch.failAt = now; return { card: c, outcome: { kind: "nothing", sec, degree } }; }
  const section = sections.find(s => s.key === sec);
  /* already known (whole, or every line one at a time) or already holding a lie: no new lie */
  const repeat = sectionAll(c, sec) || !!activeLie(c, sec) || (section.lines.length > 0 && section.lines.every(l => lineKnown(c, sec, l.id) && !bySight(c, sec, l.id)));   /* one they have only seen in a fight reads "Partly seen": it must turn "Known", as after a success (D1) */
  let truthful = false;
  if (!repeat) {
    const lines = lieLines(c, section, facts, rng);
    /* nothing false to tell: the party is told the truth, and it is recorded as the truth */
    const old = pastLines(c, sec);
    /* the last lie only left things out and has turned out wrong: there is no second one to tell that the struck line doesn't deny, so nothing comes to mind (0.2.2) */
    if (c.lies[sec]?.wrong && !lines.some(l => l.text)) { ch.failAt = now; return { card: c, outcome: { kind: "nothing", sec, degree, noLie: true } }; }
    if (lieIsTruth(section, lines)) { truthful = true; c.known[sec] = "all"; settleLies(c, now, sections); }
    else c.lies[sec] = { lines, by: name, wrong: false, of: section.lines.map(l => l.id), ...(old.some(l => l.text) ? { past: old.filter(l => l.text) } : {}) };
    /* a true line it tells (one the fight had shown in part, or pinned) is one they now know, from the fight: kept in words, and once the lie is
     * out the section still reads "Partly seen" */
    if (c.lies[sec]?.lines === lines) for (const l of lines) if (l.id) seeLine(c, sec, l.id);
  }
  counted();
  return { card: c, outcome: { kind: "lie", sec, degree, repeat, truthful } };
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

/* who rolled what against which DC, and how it went */
function rollWords({ who, target, section, stat, total, nat, dc, step, degree, loreEase }) {
  const hard = `${stepWord(step) ? `, ${stepWord(step)}` : ""}${loreEase ? ` (${loreEase.replace("-", " ")} Lore)` : ""}`;
  return `${who} on ${target}, ${section}: ${stat} ${total}${nat != null ? ` (d20 ${nat})` : ""} vs DC ${dc}${hard}: ${DEGREE_WORDS[degree]}.`;
}

/* The GM's whisper about a try: what to say at the table first, then who rolled what, then what follows from it. */
export function whisperWords({ o, who, target, section, bonus = "", lie = "", stat, total, nat = null, dc, step = 0, degree, loreEase = null, exposed = [] }) {
  const shown = [section, o.identifiedNow && o.sec !== "identity" ? "the creature's name" : "", bonus ? `one line of ${bonus}` : ""].filter(Boolean);
  const lead = o.kind === "truth" ? `Shown to the party: ${shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0]}.`
    : o.kind !== "lie" ? "Tell them: nothing certain."
    : o.repeat ? "Tell them: nothing new."
    : o.truthful ? `Shown to the party: ${section}.` : `Tell them this lie: ${lie}`;
  const roll = rollWords({ who, target, section, stat, total, nat, dc, step, degree, loreEase });
  const lock = `${who} is locked out of this creature until you unlock them.`;
  const note = o.kind === "truth" ? (exposed.length ? `They now see that what they believed about ${exposed.join(" and ")} was wrong.` : "")
    : o.kind === "locked" ? `${who} is under a critical-failure lock: every try reads as a failure until you unlock them.`
    : o.kind === "lie" ? (o.repeat ? `The party already knows this section, or already holds a lie about it. They see it as a success. ${lock}` : o.truthful ? `There was nothing false to say, so they were told the truth. ${lock}` : `The party sees it as a success. ${lock}`)
    : o.noLie ? `The last lie there has already turned out wrong, so no new one was told. ${lock}`
    : degree === 0 ? `The creature isn't known yet, so no lie was told. ${lock}` : `${who} can try again after resting 10 minutes.`;
  return { lead, roll, note };
}

/* A GM's try on a creature the players aren't to know of: for the GMs only (0.4.2). `why`: "is kept off the cards" or "is hidden" (0.4.3); `answer` is the line in the card's window. */
export function secretWords({ why = "is kept off the cards", who, target, section, stat, total, nat = null, dc, step = 0, degree, loreEase = null }) {
  return {
    lead: `Only you see this: ${target} ${why}.`,
    roll: rollWords({ who, target, section, stat, total, nat, dc, step, degree, loreEase }),
    note: "The players were told nothing, and its card hasn't changed.",
    answer: `${who}: ${DEGREE_WORDS[degree]}. ${target} ${why}, so only you see this and its card hasn't changed.`,
  };
}
