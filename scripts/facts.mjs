/* Reads a PF2e creature into the plain facts sections.mjs builds the card from (Foundry side). */
import { ID } from "./ids.mjs";

/* The creature-type traits (PF2e's identification table): what "what it is" names, and the pool a
 * critical failure's false type comes from. */
export const CREATURE_TYPES = ["aberration", "animal", "astral", "beast", "celestial", "construct", "dragon", "dream", "elemental", "ethereal", "fey", "fiend", "fungus", "humanoid", "monitor", "ooze", "plant", "shade", "spirit", "time", "undead"];

/* Traits a critical failure's lie may add to "what it is": believable, never a creature type. */
export const FALSE_TRAITS = ["amphibious", "aquatic", "mindless", "fire", "cold", "earth", "air", "water"];

const loc = k => (k ? game.i18n.localize(k) : "");
const traitLabel = t => loc(CONFIG.PF2E.creatureTraits?.[t] ?? CONFIG.PF2E.npcAttackTraits?.[t] ?? CONFIG.PF2E.actionTraits?.[t]) || t;
/* text only, with the GM's secret blocks (`<section class="secret">`) left out */
const plain = html => { const d = document.createElement("div"); d.innerHTML = String(html ?? ""); for (const x of d.querySelectorAll(".secret")) x.remove(); return (d.textContent ?? "").replace(/\s+/g, " ").trim(); };
const ordinal = n => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

/* The creature's steady numbers: what it is, not how it is doing right now. PF2e's prepared numbers
 * carry its conditions (frightened, off-guard, sickened: modifiers whose slug is a condition, read live
 * 2026-12-05); those are taken back out. Elite and weak stay in (PF2e folds them into the base). */
const condPart = stat => (stat?.modifiers ?? []).filter(m => m.enabled !== false && !m.ignored && m.slug in (CONFIG.PF2E.conditionTypes ?? {})).reduce((a, m) => a + Number(m.modifier ?? 0), 0);
const steady = (stat, v) => (v == null ? v : Number(v) - condPart(stat));

async function enrich(html, actor) {
  if (!html) return "";
  const TE = foundry.applications.ux.TextEditor.implementation;
  try { return await TE.enrichHTML(html, { rollData: actor.getRollData?.(), secrets: false, relativeTo: actor }); }
  catch (e) { console.warn(`${ID} | enrich failed`, e); return html; }
}

function actionsWord(item) {
  const t = item.system.actionType?.value;
  if (t === "action") { const n = item.system.actions?.value; return n ? `${n} action${n > 1 ? "s" : ""}` : "action"; }
  if (t === "free") return "free action";
  if (t === "reaction") return "reaction";
  return null;
}

function speedsOf(actor) {
  const sp = actor.system.movement?.speeds;
  const out = [];
  if (sp) {
    for (const [k, v] of Object.entries(sp)) {
      if (!v || k === "travel" || !v.value) continue;
      out.push(k === "land" ? `${v.value} feet` : `${k} ${v.value} feet`);
    }
    return out;
  }
  const s = actor.system.attributes?.speed;
  if (s?.value) out.push(`${s.value} feet`);
  for (const o of s?.otherSpeeds ?? []) if (o?.value) out.push(`${o.type} ${o.value} feet`);
  return out;
}

export async function readFacts(actor, { lore = "" } = {}) {
  const s = actor.system;
  const traits = [...(s.traits?.value ?? [])];
  const weakT = CONFIG.PF2E.weaknessTypes ?? {}, resT = CONFIG.PF2E.resistanceTypes ?? {};
  const attrs = actor.attributes ?? s.attributes ?? {};
  const items = actor.itemTypes ?? {};
  const actions = items.action ?? [];
  const abilities = [], reactions = [];
  for (const a of actions) {
    const entry = { name: a.name, actions: actionsWord(a), traits: (a.system.traits?.value ?? []).map(traitLabel), html: await enrich(a.system.description?.value, actor) };
    (a.system.actionType?.value === "reaction" ? reactions : abilities).push(entry);
  }
  const effectName = e => actor.items.find(i => i.slug === e)?.name ?? loc(CONFIG.PF2E.attackEffects?.[e]) ?? e;
  /* a strike's bonus from PF2e's prepared strike (elite and weak included), else the item's own; an elite's
   * or weak creature's damage moves by 2 (PF2e's adjustment; the items keep the plain numbers) */
  const strikeOf = m => (s.actions ?? []).find(a => a.item?.id === m.id);
  const dmgAdj = actor.isElite ? 2 : actor.isWeak ? -2 : 0;
  const adjFormula = f => {
    if (!dmgAdj || !f) return f;
    const m = String(f).match(/^(.*?)\s*([+-])\s*(\d+)\s*$/);
    const n = m ? (m[2] === "-" ? -1 : 1) * Number(m[3]) + dmgAdj : dmgAdj;
    const head = m ? m[1] : String(f);
    return n ? `${head}${n > 0 ? "+" : "-"}${Math.abs(n)}` : head;
  };
  const attacks = (items.melee ?? []).map(m => {
    const t = m.system.traits?.value ?? [];
    const reach = t.find(x => /^reach-\d+/.test(x));
    const inc = m.system.range?.increment, max = m.system.range?.max;
    const st = strikeOf(m);
    return {
      name: m.name, bonus: st?.totalModifier != null ? steady(st, st.totalModifier) : Number(m.system.bonus?.value ?? 0), ranged: !!m.isRanged,
      range: m.isRanged && inc ? `range increment ${inc} feet` : m.isRanged && max ? `range ${max} feet` : reach ? `reach ${reach.split("-")[1]} feet` : "",
      traits: t.filter(x => !/^reach-\d+/.test(x) && !/^range-/.test(x)).map(traitLabel),
      damage: Object.values(m.system.damageRolls ?? {}).map((d, i) => ({ formula: i === 0 ? adjFormula(d.damage) : d.damage, type: d.damageType })),
      effects: (m.system.attackEffects?.value ?? []).map(effectName),
    };
  });
  const spells = (items.spellcastingEntry ?? []).map(e => {
    const list = (items.spell ?? []).filter(sp => sp.system.location?.value === e.id);
    const byRank = new Map();
    for (const sp of list) { const r = sp.isCantrip ? 0 : Number(sp.rank ?? sp.system.level?.value ?? 1); if (!byRank.has(r)) byRank.set(r, []); byRank.get(r).push(sp.name); }
    const ranks = [...byRank.keys()].sort((a, b) => b - a).map(r => ({ label: r === 0 ? "Cantrips" : ordinal(r), spells: byRank.get(r) }));
    const stat = e.statistic;   /* prepared (elite and weak included), else the entry's own numbers */
    return { name: e.name, dc: stat?.dc?.value != null ? steady(stat.dc, stat.dc.value) : e.system.spelldc?.dc ?? null, attack: stat?.check?.mod != null ? steady(stat.check, stat.check.mod) : e.system.spelldc?.value ?? null, ranks };
  });
  const per = actor.perception ?? null;
  const senses = (s.perception?.senses ?? []).map(x => x.label ?? x.type).filter(Boolean);
  if (s.perception?.details) senses.push(plain(s.perception.details));
  const skillKeys = Object.keys(actor._source?.system?.skills ?? {});
  const skills = skillKeys.map(k => ({ label: actor.skills?.[k]?.label ?? k, mod: actor.skills?.[k] ? steady(actor.skills[k], actor.skills[k].mod) : s.skills?.[k]?.base ?? 0 }));
  const langs = (s.details?.languages?.value ?? []).map(l => loc(CONFIG.PF2E.languages?.[l]) || l);
  if (s.details?.languages?.details) langs.push(plain(s.details.languages.details));
  const about = plain(s.details?.publicNotes).slice(0, 600);
  return {
    name: actor.name, level: actor.level ?? s.details?.level?.value ?? 0, hazard: actor.type === "hazard",
    size: loc(CONFIG.PF2E.actorSizes?.[s.traits?.size?.value]) || "",
    rarity: s.traits?.rarity ?? "common",
    types: traits.filter(t => CREATURE_TYPES.includes(t)).map(traitLabel),
    traits: traits.map(traitLabel),
    falseTraits: FALSE_TRAITS.filter(t => !traits.includes(t)).map(traitLabel),
    about,
    ac: steady(actor.armorClass, s.attributes?.ac?.value), hp: s.attributes?.hp?.max, hpDetails: s.attributes?.hp?.details ?? "", hardness: s.attributes?.hardness?.value ?? 0,
    saves: Object.fromEntries(["fortitude", "reflex", "will"].map(k => [k, actor.saves?.[k] ? steady(actor.saves[k], actor.saves[k].mod) : null]).filter(([, v]) => v != null)),
    allSaves: s.attributes?.allSaves?.value ?? "",
    weaknesses: (attrs.weaknesses ?? []).map(w => ({ type: w.type, value: w.value, label: w.label ?? `${w.type} ${w.value}`, typeLabel: w.typeLabel ?? w.type, invertible: w.type in resT })),
    resistances: (attrs.resistances ?? []).map(r => ({ type: r.type, value: r.value, label: r.label ?? `${r.type} ${r.value}`, typeLabel: r.typeLabel ?? r.type, invertible: r.type in weakT })),
    immunities: (attrs.immunities ?? []).map(i => ({ type: i.type, label: i.label ?? i.type, typeLabel: i.typeLabel ?? i.type, invertible: i.type in weakT })),
    abilities, reactions, attacks, spells,
    perception: per ? steady(per, per.mod) : s.perception?.mod ?? null, senses, speeds: speedsOf(actor),
    skills, languages: langs,
    lore: String(lore ?? "").split(/\n+/).map(x => x.trim()).filter(Boolean),
  };
}
