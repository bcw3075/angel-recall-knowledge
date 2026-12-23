/* Learning from fights, the pure part: what a public chat card teaches the shared card. No Foundry globals,
 * so the unit tests run it in plain Node; watch.mjs reads the cards and calls it.
 * On a card: `sight.lines` ({ section: [line ids] }: whole lines learned by sight, also in `known`),
 * `sight.parts` ({ section: { [line id]: part } }: lines only partly seen; a part is { name, ranged, types } for an attack, { spells } for
 * spells, { type, label, value } for a weakness, { type, label, n, exact } for a resistance, { type, label, immune } for an immunity),
 * `sight.plain` ({ weak: [types], resist: [types] }: damage types that landed with no weakness, or with no resistance or immunity: only kept
 * so that no lie names one) and `clues` ({ ac, fortitude, reflex, will, hp: [{ k, lo, hi }] }: the numbers as ranges). */
import { sign, textKey } from "./sections.mjs";

/* ---- what the party knows of a line ---- */
export const lineKnown = (card, sec, id) => card.known?.[sec] === "all" || (Array.isArray(card.known?.[sec]) && card.known[sec].includes(id));
export function knowLine(card, sec, id) {
  card.known ??= {};
  if (card.known[sec] === "all") return;
  const a = Array.isArray(card.known[sec]) ? card.known[sec] : [];
  if (!a.includes(id)) a.push(id);
  card.known[sec] = a;
}

/* ---- which cards teach (F-1: only what the table saw) ---- */
const PRIVATE = ["gm", "blind", "self", "gmroll", "blindroll", "selfroll"];
export const isPublic = ({ whisper = [], blind = false, mode = null } = {}) => !whisper.length && !blind && !PRIVATE.includes(mode);
/* `trusted`: written by someone who could really have made that card (D4), so a player can't forge one */
export function mayTeach({ on, message, type, inFight, hidden, offCards, trusted = true }) {
  return !!on && !!trusted && isPublic(message) && type === "npc" && !!inFight && !hidden && !offCards;
}

/* ---- numbers as clues (F-4 to F-7) ---- */
export const SAVES = ["fortitude", "reflex", "will"];
/* which number a check's DC slug is about ("armor", "ac", "reflex", "reflex-dc"), else null */
export function dcKey(slug) {
  const s = String(slug ?? "").replace(/-dc$/, "");
  return s === "ac" || s === "armor" ? "ac" : SAVES.includes(s) ? s : null;
}
/* A check against the creature's DC. `plain` is its steady number (AC, or a save's bonus): the bound moves by
 * the margin, so off-guard, cover or a raised shield never give a wrong number; a natural 20 or 1 moves the
 * degree, never the margin. */
export function checkBound({ key, total, dc, plain }) {
  if (![total, dc, plain].every(Number.isFinite)) return null;
  const base = key === "ac" ? 0 : 10;                 /* a save DC is 10 plus the bonus */
  const eq = total - (dc - (plain + base)) - base;
  return total >= dc ? { lo: null, hi: eq } : { lo: eq + 1, hi: null };
}
/* Is a check card's DC one the creature could really have now (`live`)? One far from it is made up (review R5). PF2e works a check's DC out on a
 * passing copy of the creature (roll-context/base.ts), so a real one can differ a little: flanking (off-guard, -2) is only on that copy, and so
 * is what a feat, a spell or an item does to a single attack. 4 is room for off-guard and a -2 together, or for greater cover; a rarer, bigger
 * change teaches nothing. */
const DC_SLACK = 4;
export const nearDC = (dc, live) => Number.isFinite(dc) && Number.isFinite(live) && Math.abs(dc - live) <= DC_SLACK;
/* The creature's own save: the table sees the total, so its bonus is 1 to 20 less. `own`: the modifiers that make
 * up its plain bonus; every other one at work in the roll is taken off. Null unless that lands exactly on it. */
export function saveBound({ total, nat, mods, own, plain }) {
  if (![total, nat, plain].every(Number.isFinite)) return null;
  const left = [...(own ?? [])];
  let extra = 0;
  for (const m of mods ?? []) {
    if (m.enabled === false || m.ignored || m.excluded) continue;
    const i = left.findIndex(o => o.slug === m.slug && Number(o.modifier) === Number(m.modifier));
    if (i >= 0) left.splice(i, 1); else extra += Number(m.modifier) || 0;
  }
  const eq = total - extra;
  return eq - nat === plain ? { lo: eq - 20, hi: eq - 1 } : null;
}
export const fits = (b, n) => (b.lo == null || n >= b.lo) && (b.hi == null || n <= b.hi);
/* Bounds only ever narrow. They can't cross: every bound kept has the variant's own number in it (addClue). */
export function narrow(list, k, { lo = null, hi = null }) {
  const out = (list ?? []).map(v => ({ ...v })), old = out.find(v => v.k === k), v = old ?? { k, lo: null, hi: null };
  const was = JSON.stringify(v);
  if (!old) out.push(v);
  if (lo != null) v.lo = v.lo == null ? lo : Math.max(v.lo, lo);
  if (hi != null) v.hi = v.hi == null ? hi : Math.min(v.hi, hi);
  return { list: out, changed: JSON.stringify(v) !== was };
}
/* Put one bound on the card; `truth` is the creature's plain number: it keys the variant (F-7), and a bound that
 * leaves it out is thrown away (never used to tidy a range). True when the card changed. */
export function addClue(card, key, truth, bound, warn = () => {}) {
  if (!bound || !Number.isFinite(truth) || card.known?.defences === "all" || lineKnown(card, "defences", key === "hp" ? "hp" : "ac")) return false;
  if (!fits(bound, truth)) { warn(`a ${key} clue didn't fit the creature and was left out`); return false; }
  const r = narrow(card.clues?.[key], clueKey(key, truth), bound);
  if (r.changed) (card.clues ??= {})[key] = r.list;
  return r.changed;
}
const NAME = { ac: "AC", fortitude: "Fort", reflex: "Ref", will: "Will", hp: "HP" };
/* "AC 16 to 18", "AC 17", "Will +4 or more", "HP more than 23", "AC 17, or 19 to 21 (they differ)". `own`, for the GM's view: the key of the
 * number of the creature the card is open for, so each range says whose it is ("AC 17 (this one), or 19 to 21 (another of this kind)") */
export const clueKey = (key, n) => textKey(`${key}:${n}`);
/* A save's range too wide to tell the table anything ("Will -5 to +14", from one roll of its own): kept and narrowed, but not said until it is
 * SAVE_SPAN wide or less. Everything that asks whether there is a clue to show goes by the words (seenBits), so this is the one place. */
const SAVE_SPAN = 10;
export const tooWide = (key, { lo, hi }) => SAVES.includes(key) && lo != null && hi != null && hi - lo > SAVE_SPAN;
export function clueWords(key, list, own = null) {
  const n = x => (SAVES.includes(key) ? sign(x) : String(x));
  const at = v => v.lo ?? v.hi;
  const said = [...(list ?? [])].filter(v => at(v) != null && !tooWide(key, v)).sort((a, b) => at(a) - at(b)).map(v =>
    (v.lo === v.hi ? n(v.lo) : v.hi == null ? (key === "hp" ? `more than ${v.lo - 1}` : `${n(v.lo)} or more`) : v.lo == null ? `${n(v.hi)} or less` : `${n(v.lo)} to ${n(v.hi)}`) + (own === null ? "" : v.k === own ? " (this one)" : " (another of this kind)"));
  const words = [...new Set(said)];
  return words.length ? `${NAME[key]} ${words.join(", or ")}${words.length > 1 && own === null ? " (they differ)" : ""}` : "";
}

/* ---- hit points (F-6) ---- */
/* One damage card for one token. `rec`: { dealt, last, clean } so far in this fight (null: not hurt yet); `before`
 * and `after` its HP around the blow, `amount` the damage the card stated (NaN: couldn't be read), `truth` its
 * plain maximum. A token is clean while the damage the table saw is exactly what it has lost from full: healing,
 * temporary HP or an HP change by any other path makes it unclean for good. */
export function hpStep(rec, { before, after, temp = false, amount, healing = false, truth }) {
  if (rec && !rec.clean) return { rec, bound: null };
  const was = rec ?? { dealt: 0, last: 0, clean: true };
  if (healing || amount === 0) return { rec: rec && healing ? { ...rec, clean: false } : rec ?? null, bound: null };
  const foul = { rec: { ...was, clean: false }, bound: null };
  if (temp || ![before, after, amount, truth].every(Number.isFinite) || amount < 0 || before !== truth - was.dealt) return foul;
  const dealt = was.dealt + amount;
  if (after > 0 ? truth - after !== dealt : dealt < truth) return foul;
  /* once down it is done: whatever stands up again isn't at full HP */
  return { rec: { dealt, last: amount, clean: after > 0 }, bound: after > 0 ? { lo: dealt + 1, hi: null } : { lo: was.dealt + 1, hi: dealt } };
}

/* ---- PF2e's damage-taken card ---- */
const unescape = s => s.replace(/&quot;|&#0*34;|&#x0*22;/gi, '"').replace(/&#0*39;|&#x0*27;|&apos;/gi, "'").replace(/&#x0*3d;|&#0*61;/gi, "=").replace(/&#x0*60;|&#0*96;/gi, "`").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
/* the weaknesses, resistances and immunities PF2e applied; [] when there are none or they can't be read */
export function parseApplications(content) {
  const m = /\sdata-applications=(?:"([^"]*)"|'([^']*)')/.exec(String(content ?? ""));
  if (!m) return [];
  try { const a = JSON.parse(unescape(m[1] ?? m[2])); return Array.isArray(a) ? a.filter(x => x && typeof x === "object") : []; } catch { return []; }
}
/* the numbers in the card's own sentence ("takes 7 damage"), the creature's name left out */
export function statedNumbers(content) {
  const t = String(content ?? ""), i = t.indexOf("statements");
  if (i < 0) return [];
  const said = t.slice(t.indexOf(">", i) + 1).split(/<span[^>]*\biwr\b|<button|<section/)[0].replace(/<span[^>]*\btarget-name\b[^>]*>[^<]*<\/span>/g, " ").replace(/<[^>]*>/g, " ");
  return (said.match(/\d+/g) ?? []).map(Number);
}
const LISTS = { weakness: "weaknesses", resistance: "resistances", immunity: "immunities" };
/* Which of the creature's own entries an application names (F-3). PF2e writes a label: the one with exceptions and
 * no value (`applicationLabel`), only the type (`typeLabel`), or an immunity's whole `label` (iwr.ts). Two that
 * read the same: nothing is learned. Nor from a redirected one: another entry than the one named took the damage. */
export function iwrMatch(app, attrs) {
  const key = LISTS[app?.category];
  if (!key || app.ignored || app.redirect || !Number(app.adjustment)) return null;
  for (const p of ["applicationLabel", "typeLabel", "label"]) {
    const hit = (attrs?.[key] ?? []).filter(x => x[p] === app.type);
    if (hit.length) return hit.length === 1 ? { key, entry: hit[0] } : null;
  }
  return null;
}
/* that entry's line on the card: { sec, line }, or null (one an effect lent it isn't on the card) */
export function iwrLine(sections, { key, entry }) {
  const sec = key === "weaknesses" ? "weaknesses" : "resistances", prefix = { weaknesses: "w-", resistances: "r-", immunities: "i-" }[key];
  let lines = (sections.find(s => s.key === sec)?.lines ?? []).filter(l => l.id.startsWith(prefix) && l.data?.type === entry.type);
  if (lines.length > 1) lines = lines.filter(l => l.data.label === entry.label);
  return lines.length === 1 ? { sec, line: lines[0] } : null;
}

/* how a damage roll became the stated amount: whole, doubled or halved, plus what was applied; undefined when it can't have */
const timesOf = ({ amount, applications = [], total = null }) => {
  const adj = applications.reduce((s, a) => s + (Number(a.adjustment) || 0), 0);
  return [1, 2, 0.5].find(m => Number.isFinite(total) && Math.floor(total * m) + adj === amount);
};
const WIDE = { physical: ["slashing", "piercing", "bludgeoning"], energy: ["acid", "cold", "electricity", "fire", "force", "sonic", "vitality", "void"] };
/* What a hit proves about types (F-8): the damage types that surely landed, and whether a weakness (`weak`) or a
 * resistance (`resist`) to them would surely have shown. Null when anything is unsure: the roll doesn't add up to
 * what the card stated, or an immunity was in it. `sure`: types known without the roll (persistent damage). */
export function dealtTypes({ amount, applications = [], instances = [], total = null, bypass = false, sure = [] }) {
  if (!(amount > 0) || applications.some(a => a.category === "immunity" || a.category === "unaffected")) return null;
  const types = new Set(sure);
  if (!types.size) {
    const by = timesOf({ amount, applications, total });
    if (!by) return null;
    for (const i of instances) if (!i.persistent && i.total * by >= 1) types.add(i.type);
  }
  for (const [w, list] of Object.entries(WIDE)) if (list.some(x => types.has(x))) types.add(w);
  if (types.size) types.add("all-damage");
  return { types, weak: !applications.some(a => a.category === "weakness"), resist: !bypass && !applications.some(a => a.category === "resistance") };
}

/* What a damage card proves when the roll behind it isn't certain: `rolls`, the item's rolls before the card, the nearest first ({ open: the
 * table saw it, total, instances, bypass }). Rolls that could each explain the amount and differ in their types prove nothing, nor does one
 * nobody saw. */
export function provenHit(base, rolls) {
  const could = (rolls ?? []).map(r => ({ open: r.open, hit: dealtTypes({ ...base, ...r }) })).filter(x => x.hit), first = could.find(x => x.open)?.hit;
  const types = h => [...h.types].sort().join();
  if (!first || could.some(x => types(x.hit) !== types(first))) return null;
  return { ...first, resist: could.every(x => x.hit.resist) };
}

/* Could the table work a resistance out from the damage roll it saw (R3)? `app`: the resistance as applied, `type`: its own. Yes when it is the
 * only one on the card and one damage type landed, or when its own type is one single amount in the roll, and that amount was bigger than the
 * reduction. Every roll that explains the stated amount must say so (`base`, `rolls`: as for provenHit), and one of them in the open. A resistance
 * to a part of the damage (precision, a critical hit's extra) never: the roll's card doesn't say how much that part was. */
export function gotPast(base, rolls, app, type) {
  if (type === "precision" || type === "critical-hits") return false;
  const by = Math.abs(Number(app.adjustment) || 0), all = (base.applications ?? []).filter(a => a.category === "resistance" && Number(a.adjustment));
  const takes = t => type === t || type === "all-damage" || !!WIDE[type]?.includes(t);
  const could = (rolls ?? []).map(r => ({ open: r.open, times: timesOf({ ...base, total: r.total }), list: r.instances ?? [] })).filter(r => r.times);
  return could.some(r => r.open) && could.every(({ times, list }) => {
    const hit = list.filter(i => !i.persistent && i.total * times >= 1), own = hit.filter(i => takes(i.type));
    const one = all.length === 1 && hit.length === 1 ? hit[0] : all.filter(a => a.type === app.type).length === 1 && own.length === 1 ? own[0] : null;
    return !!one && Math.floor(one.total * times) > by;
  });
}

/* ---- what it used (F-2) ---- */
/* the attack's own damage types among those rolled, in the stat block's order; what was rolled when none is its own (versatile) */
export function typesSeen(own, rolled) {
  const same = (a, b) => a.type === b.type && (a.category ?? "") === (b.category ?? "");
  const mine = (own ?? []).filter(p => (rolled ?? []).some(r => same(p, r)));
  return (mine.length ? mine : rolled ?? []).map(p => ({ type: p.type, ...(p.category ? { category: p.category } : {}) })).filter((p, i, a) => a.findIndex(x => same(x, p)) === i);
}
const typeWords = types => (types ?? []).map(p => [p.category, p.type].filter(Boolean).join(" ")).join(" plus ");
export const partText = (sec, p) => (sec === "spells" ? `Cast ${p.spells.join(", ")}`
  : sec === "weaknesses" ? `Weakness: ${p.label}${p.value ? ` ${p.value}` : ""}`
  : sec === "resistances" ? (p.immune ? `Immune to ${p.label}` : `Resistance: ${p.label}${p.n ? (p.exact ? ` ${p.n}` : `, at least ${p.n}`) : ""}`)
  : `${p.ranged ? "Ranged" : "Melee"} ${p.name}${p.types?.length ? `, ${typeWords(p.types)}` : ""}`);

export function seeAttack(card, id, { name, ranged }, types = []) {
  if (lineKnown(card, "attacks", id)) return false;
  const all = ((card.sight ??= {}).parts ??= {}).attacks ??= {}, was = JSON.stringify(all[id]);
  all[id] = { name, ranged: !!ranged, types: typesSeen(null, [...(all[id]?.types ?? []), ...types]) };
  return JSON.stringify(all[id]) !== was;
}
export function seeSpell(card, id, name) {
  if (!name || lineKnown(card, "spells", id)) return false;
  const p = (((card.sight ??= {}).parts ??= {}).spells ??= {})[id] ??= { spells: [] };
  if (p.spells.includes(name)) return false;
  p.spells.push(name);
  return true;
}
/* A weakness, resistance or immunity PF2e applied (D2): its type and what the damage showed, never the line's exceptions or what doubles it.
 * `n`: how much it changed the damage; `through`: the roll shows that more than that was dealt, so the table can work the reduction out
 * (gotPast). A change that isn't the line's own number (doubled against this damage, or raised by a spell) shows the type and no number. */
export function seeIwr(card, sec, line, n, through) {
  if (lineKnown(card, sec, line.id)) return false;
  const all = ((card.sight ??= {}).parts ??= {})[sec] ??= {}, p = all[line.id], was = JSON.stringify(p), d = line.data ?? {}, own = Number(d.value);
  const by = Math.abs(Number(n) || 0), base = { type: d.type, label: d.typeLabel ?? d.type };
  if (line.id.startsWith("i-")) all[line.id] = { ...base, immune: true };
  else if (sec === "weaknesses") all[line.id] = { ...base, value: by === own ? by : p?.value ?? null };
  else {
    const at = by <= own ? by : 0, most = Math.max(p?.n ?? 0, at);
    all[line.id] = { ...base, n: most, exact: most === at && at === own && !!through || (!!p?.exact && most === p.n) };
  }
  return JSON.stringify(all[line.id]) !== was;
}
/* damage types the party has seen a weakness (`sec` "weaknesses"), or a resistance or immunity ("resistances") to */
export const seenTypes = (card, sec) => Object.values(card.sight?.parts?.[sec] ?? {}).map(p => p.type);
/* damage that landed with nothing to it: remembered, so no later lie names that type (`hit`: dealtTypes) */
export function notePlain(card, hit) {
  let any = false;
  for (const [k, on, sec] of [["weak", hit?.weak, "weaknesses"], ["resist", hit?.resist, "resistances"]]) {
    if (!on || card.known?.[sec] === "all") continue;
    const had = card.sight?.plain?.[k] ?? [], more = [...hit.types].filter(t => !had.includes(t));
    if (more.length) { ((card.sight ??= {}).plain ??= {})[k] = [...had, ...more]; any = true; }
  }
  return any;
}
/* a whole line learned by sight: known like a critical success's extra line, and marked */
export function seeLine(card, sec, id) {
  if (lineKnown(card, sec, id)) return false;
  knowLine(card, sec, id);
  const a = ((card.sight ??= {}).lines ??= {})[sec] ??= [];
  if (!a.includes(id)) a.push(id);
  return true;
}

/* ---- on the card ---- */
export const bySight = (card, sec, id) => card.known?.[sec] !== "all" && !!card.sight?.lines?.[sec]?.includes(id) && lineKnown(card, sec, id);
/* a section's partly seen lines and clues, in words, that no known line already says: [{ id, text }]. `nums` ({ ac, saves, hp }), for the
 * GM's view: this creature's own numbers, so each range says whose it is */
export function seenBits(card, sec, nums = null) {
  if (card.known?.[sec] === "all") return [];
  if (sec === "defences") {
    const c = card.clues ?? {}, own = k => clueKey(k, k === "ac" || k === "hp" ? nums[k] : nums.saves?.[k]), w = k => clueWords(k, c[k], nums ? own(k) : null);
    return [["ac", "ac", w("ac")], ["ac", "saves", SAVES.map(w).filter(Boolean).join("; ")], ["hp", "hp", w("hp")]]
      .filter(([line, , text]) => text && !lineKnown(card, sec, line)).map(([, id, text]) => ({ id: `clue-${id}`, text }));
  }
  return Object.entries(card.sight?.parts?.[sec] ?? {}).filter(([id]) => !lineKnown(card, sec, id)).map(([id, p]) => ({ id: `seen-${id}`, text: partText(sec, p) }));
}
/* Hide: what was seen of a section goes too */
export function clearSight(card, sec) {
  delete card.sight?.lines?.[sec]; delete card.sight?.parts?.[sec];
  if (sec === "weaknesses") delete card.sight?.plain?.weak;
  if (sec === "resistances") delete card.sight?.plain?.resist;
  if (sec === "defences") card.clues = {};
}

/* ---- lies and clues ---- */
/* the numbers a made-up defences line gives, read from its own words */
export function liedNumbers(text) {
  const out = {};
  for (const [k, w] of Object.entries(NAME)) { const m = new RegExp(`(?:^|[;,]\\s*)${w} ([+-]?\\d+)`).exec(String(text ?? "")); if (m) out[k] = Number(m[1]); }
  return out;
}
/* A lie's number that doesn't contradict a clue the party has: `want`, else the nearest false one the clues allow,
 * else the truth (they have pinned it). `avoid`: numbers already struck through. */
export function lieNumber(want, truth, list, avoid = []) {
  if (!list?.length || want === truth) return want;
  const ok = n => n !== truth && !avoid.includes(n) && list.some(v => fits(v, n));
  for (let d = 0; d <= Math.abs(want - truth) + 40; d++) for (const n of [want + d, want - d]) if (ok(n)) return n;
  return truth;
}
/* the clues rule out a number a line of text gives, for every variant the party has a clue about */
export const cluesDeny = (clues, text) => Object.entries(liedNumbers(text)).some(([k, n]) => clues?.[k]?.length && clues[k].every(v => !fits(v, n)));
