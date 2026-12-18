/* Reads a PF2e creature into the plain facts sections.mjs builds the card from (Foundry side). */
import { ID } from "./ids.mjs";

/* The creature-type traits (PF2e's identification table): what "what it is" names, and the pool a
 * critical failure's false type comes from. */
export const CREATURE_TYPES = ["aberration", "animal", "astral", "beast", "celestial", "construct", "dragon", "dream", "elemental", "ethereal", "fey", "fiend", "fungus", "humanoid", "monitor", "ooze", "plant", "shade", "spirit", "time", "undead"];

/* Traits a critical failure's lie may add to "what it is": believable, never a creature type. */
export const FALSE_TRAITS = ["amphibious", "aquatic", "mindless", "fire", "cold", "earth", "air", "water"];

const loc = k => (k ? game.i18n.localize(k) : "");
const traitLabel = t => loc(CONFIG.PF2E.creatureTraits?.[t] ?? CONFIG.PF2E.npcAttackTraits?.[t] ?? CONFIG.PF2E.actionTraits?.[t]) || t;
/* text only, with the GM's secret blocks (`<section class="secret">`) left out. Parsed, never inserted
 * into a live element, so nothing in the HTML (an image, an onerror) loads or runs (RKS-5). */
export const plain = html => {
  const doc = new DOMParser().parseFromString(String(html ?? ""), "text/html");
  for (const x of doc.querySelectorAll(".secret")) x.remove();
  return (doc.body?.textContent ?? "").replace(/\s+/g, " ").trim();
};
/* PF2e's text links as words, for text read without enriching: a label wins ("@UUID[...]{Grab}" -> "Grab");
 * otherwise "@Damage[2d6[fire]]" -> "2d6 fire", "@Check[reflex|dc:24]" -> "DC 24 Reflex",
 * "@Template[cone|distance:30]" -> "30-foot cone", "[[/r 1d6]]" -> "1d6", a bare "@UUID[...]" -> "".
 * Brackets nest (a damage type inside a formula). */
const cap = w => (w ? w[0].toUpperCase() + w.slice(1) : w);
function linkWords(kind, body) {
  const parts = body.split("|"), head = parts[0], opt = Object.fromEntries(parts.slice(1).map(p => p.split(":")).map(([k, ...v]) => [k.trim(), v.length ? v.join(":").trim() : "true"]));
  /* commas inside a damage's own brackets are its categories ("persistent,fire"), outside them more damage */
  if (kind === "Damage") return head.replace(/\[([^\]]*)\]/g, (_, c) => ` ${c.replace(/,/g, " ")}`).replace(/,/g, " plus ").replace(/\s+/g, " ").trim();
  /* a DC that is a formula (resolve(...), @actor.level) is left out rather than printed raw */
  if (kind === "Check") return [/^\d+$/.test(opt.dc ?? "") ? `DC ${opt.dc}` : "", head.replace(/^type:/, "").split(/[,\s]+/).map(cap).join(" or "), opt.basic === "true" ? "(basic)" : ""].filter(Boolean).join(" ");
  if (kind === "Template") return `${opt.distance ? `${opt.distance}-foot ` : ""}${head.replace(/^type:/, "")}`.trim();
  return "";
}
export function unlink(t) {
  t = String(t ?? "");
  let out = "", i = 0;
  while (i < t.length) {
    const m = /^@(\w+)\[/.exec(t.slice(i, i + 40));
    if (m) {
      let j = i + m[0].length, depth = 1;
      while (j < t.length && depth) { if (t[j] === "[") depth++; else if (t[j] === "]") depth--; j++; }
      if (depth) { out += t.slice(i); break; }   /* never closed: keep the text as it is */
      const body = t.slice(i + m[0].length, j - 1);
      let label = null;
      if (t[j] === "{") { const k = t.indexOf("}", j); if (k > 0) { label = t.slice(j + 1, k); j = k + 1; } }
      out += label ?? linkWords(m[1], body);
      i = j; continue;
    }
    if (t.startsWith("[[", i)) {
      const k = t.indexOf("]]", i);
      if (k > 0) {
        let j = k + 2, label = null;
        if (t[j] === "{") { const e = t.indexOf("}", j); if (e > 0) { label = t.slice(j + 1, e); j = e + 1; } }
        out += label ?? t.slice(i + 2, k).replace(/^\/\w+\s*/, "").replace(/#.*$/, "").trim();
        i = j; continue;
      }
    }
    out += t[i++];
  }
  return out.replace(/\s+/g, " ").replace(/\s+([.,;:)])/g, "$1").replace(/\(\s+/g, "(").trim();
}
/* cut at the last sentence end (else the last space) before `max`, with "…" when anything was cut (RK-20) */
export function cutText(t, max = 600) {
  t = String(t ?? "");
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  const end = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  if (end > max * 0.5) return `${head.slice(0, end + 1)} …`;
  const sp = head.lastIndexOf(" ");
  return `${(sp > 0 ? head.slice(0, sp) : head).replace(/[,;:]$/, "")}…`;
}
const ordinal = n => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

/* The creature's steady numbers: what it is, not how it is doing right now (RK-9, Angel's rule for 0.2.0).
 * PF2e's prepared numbers carry what is happening to it now; these modifiers are taken back out:
 * - a condition (frightened, off-guard, sickened: a modifier whose slug is a condition, read live 2026-12-05);
 * - a modifier from an effect on the creature (a raised shield, cover, a spell's effect): its `source` names
 *   an effect or condition item, or its slug or label is that item's (PF2e names a rule's modifier after its
 *   item). A base modifier's `source` is null; an effect rule's is the effect item's uuid (both read live
 *   2026-12-18). A modifier with no way to tell is kept: its own abilities' bonuses and elite and weak always stay in. */
export function tempPart(stat, actor) {
  const effects = (actor?.items?.filter?.(i => i.type === "effect" || i.type === "condition") ?? []);
  /* a rule's modifier is labelled with the short name ("Heroism" from "Spell Effect: Heroism"); its source, a uuid
   * ending in the effect item's id, is what PF2e 8.7.2 gives (read live, 2026-12-18), the names are the fallback */
  const short = n => String(n).replace(/^[^:]+:\s*/, "").replace(/\s*\(.*\)$/, "");
  const slugs = new Set(effects.flatMap(i => i.slug ? [i.slug, i.slug.replace(/^(spell-|equipment-|other-)?effect-/, "")] : []));
  const names = new Set(effects.flatMap(i => i.name ? [i.name, short(i.name)] : []));
  const fromEffect = m => { const it = m.source ? actor?.items?.get?.(String(m.source).split(".").pop()) : null; return it ? ["effect", "condition"].includes(it.type) : slugs.has(m.slug) || names.has(m.label); };
  /* a raised shield's bonus comes from PF2e's own shield state, with no source (read live 2026-12-18) */
  const temp = m => m.slug in (CONFIG.PF2E.conditionTypes ?? {}) || m.slug === "raised-shield" || fromEffect(m);
  return (stat?.modifiers ?? []).filter(m => m.enabled !== false && !m.ignored && temp(m)).reduce((a, m) => a + Number(m.modifier ?? 0), 0);
}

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

function speedsOf(actor, steady) {
  const sp = actor.system.movement?.speeds;
  const out = [];
  if (sp) {
    for (const [k, v] of Object.entries(sp)) {
      if (!v || k === "travel" || !v.value) continue;
      const n = Math.max(5, steady(v, v.value));   /* a creature slowed by a spell shows its own speed (RK-9) */
      out.push(k === "land" ? `${n} feet` : `${k} ${n} feet`);
    }
    return out;
  }
  const s = actor.system.attributes?.speed;
  if (s?.value) out.push(`${s.value} feet`);
  for (const o of s?.otherSpeeds ?? []) if (o?.value) out.push(`${o.type} ${o.value} feet`);
  return out;
}

/* An innate spell's uses ("×3"; read live 2026-12-18, PF2e 8.7.2: `system.location.uses` {value, max} on an
 * innate entry's spell, max 1 for a once-a-day spell; at will and constant are in PF2e's own spell names,
 * "Heal (At Will)", "Truesight (Constant)", and cantrips are at will) (RK-17) */
function spellName(sp, innate) {
  const max = Number(sp.system.location?.uses?.max ?? 0);
  return innate && !sp.isCantrip && max > 1 && !/\(/.test(sp.name) ? `${sp.name} (×${max})` : sp.name;
}

/* `enrich: false` skips the descriptions' enriching (the GM's page working out a try needs only the line
 * ids, the text and the numbers, RK-18); their plain text (`desc`) is still read. */
export async function readFacts(actor, { lore = "", enrich: doEnrich = true } = {}) {
  const s = actor.system;
  const steady = (stat, v) => (v == null ? v : Number(v) - tempPart(stat, actor));
  const traits = [...(s.traits?.value ?? [])];
  const weakT = CONFIG.PF2E.weaknessTypes ?? {}, resT = CONFIG.PF2E.resistanceTypes ?? {};
  const attrs = actor.attributes ?? s.attributes ?? {};
  const items = actor.itemTypes ?? {};
  const actions = items.action ?? [];
  const described = await Promise.all(actions.map(async a => {
    const raw = a.system.description?.value ?? "";
    const html = doEnrich ? await enrich(raw, actor) : "";
    return { a, html, desc: cutText(doEnrich ? plain(html) : unlink(plain(raw)), 1500) };
  }));
  const abilities = [], reactions = [];
  for (const { a, html, desc } of described) {
    const entry = { name: a.name, actions: actionsWord(a), traits: (a.system.traits?.value ?? []).map(traitLabel), html, desc };
    (a.system.actionType?.value === "reaction" ? reactions : abilities).push(entry);
  }
  /* an effect with no item and no PF2e name still shows, by its own slug (RK-8) */
  const effectName = e => actor.items.find(i => i.slug === e)?.name || loc(CONFIG.PF2E.attackEffects?.[e]) || e;
  /* a strike's bonus from PF2e's prepared strike (elite and weak included; the item keeps the plain
   * bonus), else the item's own; its damage rolls are already adjusted (read live 2026-12-05) */
  const strikeOf = m => (s.actions ?? []).find(a => a.item?.id === m.id);
  const attacks = (items.melee ?? []).map(m => {
    const t = m.system.traits?.value ?? [];
    const reach = t.find(x => /^reach-\d+/.test(x));
    const inc = m.system.range?.increment, max = m.system.range?.max;
    const st = strikeOf(m);
    return {
      name: m.name, bonus: st?.totalModifier != null ? steady(st, st.totalModifier) : Number(m.system.bonus?.value ?? 0), ranged: !!m.isRanged,
      range: m.isRanged && inc ? `range increment ${inc} feet` : m.isRanged && max ? `range ${max} feet` : reach ? `reach ${reach.split("-")[1]} feet` : "",
      traits: t.filter(x => !/^reach-\d+/.test(x) && !/^range-/.test(x)).map(traitLabel),
      /* `category`: persistent, splash or precision (read live 2026-12-18: "category": "persistent") (RK-4) */
      damage: Object.values(m.system.damageRolls ?? {}).map(d => ({ formula: d.damage, type: d.damageType, ...(d.category ? { category: d.category } : {}) })),
      effects: (m.system.attackEffects?.value ?? []).map(effectName),
    };
  });
  const spells = (items.spellcastingEntry ?? []).map(e => {
    const innate = e.system.prepared?.value === "innate";
    const list = (items.spell ?? []).filter(sp => sp.system.location?.value === e.id);
    const byRank = new Map();
    for (const sp of list) { const r = sp.isCantrip ? 0 : Number(sp.rank ?? sp.system.level?.value ?? 1); if (!byRank.has(r)) byRank.set(r, []); byRank.get(r).push(spellName(sp, innate)); }
    const ranks = [...byRank.keys()].sort((a, b) => b - a).map(r => ({ label: r === 0 ? "Cantrips" : ordinal(r), spells: byRank.get(r) }));
    const stat = e.statistic;   /* prepared (elite and weak included), else the entry's own numbers */
    return { name: e.name, dc: stat?.dc?.value != null ? steady(stat.dc, stat.dc.value) : e.system.spelldc?.dc ?? null, attack: stat?.check?.mod != null ? steady(stat.check, stat.check.mod) : e.system.spelldc?.value ?? null, ranks };
  });
  const per = actor.perception ?? null;
  const senses = (s.perception?.senses ?? []).map(x => x.label ?? x.type).filter(Boolean);
  if (s.perception?.details) senses.push(plain(s.perception.details));
  /* the creature's own skills and its Lores (RK-7: an NPC's Lore is a lore item, only in the prepared
   * `actor.skills`, with `lore: true`, read live 2026-12-18); untrained skills PF2e adds are left out */
  const own = new Set(Object.keys(actor._source?.system?.skills ?? {}));
  const prepared = Object.entries(actor.skills ?? {}).filter(([k, st]) => own.has(k) || st?.lore === true);
  const skills = prepared.length
    ? prepared.map(([k, st]) => ({ label: st.label ?? k, mod: steady(st, st.mod) }))
    : [...own].map(k => ({ label: k, mod: s.skills?.[k]?.base ?? 0 }));
  const langs = (s.details?.languages?.value ?? []).map(l => loc(CONFIG.PF2E.languages?.[l]) || l);
  if (s.details?.languages?.details) langs.push(plain(s.details.languages.details));
  /* enriched first: PF2e's notes carry links (@UUID[...]) that read as raw text otherwise (seen live 0.1.0) */
  const notes = s.details?.publicNotes;
  const about = cutText(doEnrich ? plain(await enrich(notes, actor)) : unlink(plain(notes)), 600);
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
    perception: per ? steady(per, per.mod) : s.perception?.mod ?? null, senses, speeds: speedsOf(actor, steady),
    skills, languages: langs,
    lore: String(lore ?? "").split(/\n+/).map(x => x.trim()).filter(Boolean),
  };
}

/* The line under the name ("Huge · Beast · Creature 6"), kept on the card once identified. */
export const headOf = f => [f.size, ...(f.types ?? []), `${f.hazard ? "Hazard" : "Creature"} ${f.level}`].filter(Boolean).join(" · ");
