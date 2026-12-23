/* Reads a PF2e creature into the plain facts sections.mjs builds the card from (Foundry side). */
import { ID } from "./ids.mjs";

/* The creature-type traits (PF2e's identification table): what "what it is" names, and the pool a
 * critical failure's false type comes from. */
export const CREATURE_TYPES = ["aberration", "animal", "astral", "beast", "celestial", "construct", "dragon", "dream", "elemental", "ethereal", "fey", "fiend", "fungus", "humanoid", "monitor", "ooze", "plant", "shade", "spirit", "time", "undead"];

/* Traits a critical failure's lie may add to "what it is": believable, never a creature type. */
export const FALSE_TRAITS = ["amphibious", "aquatic", "mindless", "fire", "cold", "earth", "air", "water"];

const loc = k => (k ? game.i18n.localize(k) : "");
const traitLabel = t => loc(CONFIG.PF2E.creatureTraits?.[t] ?? CONFIG.PF2E.npcAttackTraits?.[t] ?? CONFIG.PF2E.actionTraits?.[t]) || t;
/* text only, with the GM's secret blocks (`<section class="secret">`) left out, and what PF2e's chat card hides from players (0.4.0). Parsed, never inserted
 * into a live element, so nothing in the HTML (an image, an onerror) loads or runs (RKS-5). */
export const plain = html => {
  const doc = new DOMParser().parseFromString(String(html ?? ""), "text/html");
  for (const x of doc.querySelectorAll('.secret, [data-visibility="gm"], [data-visibility="owner"], [data-visibility="none"]')) x.remove();
  /* textContent puts nothing between two blocks ("</p><p>" with no space typed reads "reach.Critical Success"): a space at each block's end (0.2.2) */
  for (const x of doc.querySelectorAll("p, li, br, hr, div, h1, h2, h3, h4, h5, h6, tr, td, th, dt, dd")) x.after(" ");
  return (doc.body?.textContent ?? "").replace(/\s+/g, " ").trim();
};
/* PF2e's text links as words, for text read without enriching: a label wins ("@UUID[...]{Grab}" -> "Grab");
 * otherwise "@Damage[2d6[fire]]" -> "2d6 fire", "@Check[reflex|dc:24]" -> "DC 24 Reflex",
 * "@Template[cone|distance:30]" -> "30-foot cone", "[[/r 1d6]]" -> "1d6", a bare "@UUID[...]" -> the linked thing's name.
 * Brackets nest (a damage type inside a formula). */
const cap = w => (w ? w[0].toUpperCase() + w.slice(1) : w);
function linkWords(kind, body) {
  const parts = body.split("|"), head = parts[0], opt = Object.fromEntries(parts.slice(1).map(p => p.split(":")).map(([k, ...v]) => [k.trim(), v.length ? v.join(":").trim() : "true"]));
  /* commas inside a damage's own brackets are its categories ("persistent,fire"), outside them more damage */
  if (kind === "Damage") return head.replace(/\[([^\]]*)\]/g, (_, c) => ` ${c.replace(/,/g, " ")}`).replace(/,/g, " plus ").replace(/\s+/g, " ").trim();
  /* a DC that is a formula (resolve(...), @actor.level) is left out rather than printed raw */
  if (kind === "Check") return [/^\d+$/.test(opt.dc ?? "") ? `DC ${opt.dc}` : "", head.replace(/^type:/, "").split(/[,\s]+/).map(cap).join(" or "), opt.basic === "true" ? "(basic)" : ""].filter(Boolean).join(" ");
  if (kind === "Template") return `${opt.distance ? `${opt.distance}-foot ` : ""}${head.replace(/^type:/, "")}`.trim();
  /* a link with no words of its own shows the linked thing's name, as PF2e does; left out, "swap out  and ." (0.2.2) */
  if (kind === "UUID") { const last = head.split(".").pop() ?? ""; return globalThis.fromUuidSync?.(head, { strict: false })?.name ?? (/^[A-Za-z0-9]{16}$/.test(last) ? "" : last); }
  return "";
}
/* PF2e's shared texts ("@Localize[PF2E.NPC.Abilities.Glossary.Grab]", most of a creature's common abilities) put in place, links inside them
 * included, for text read without enriching: left as a link, the words kept on the card were empty (0.2.2) */
export function localized(html) {
  let t = String(html ?? "");
  for (let n = 0; n < 3 && t.includes("@Localize["); n++) t = t.replace(/@Localize\[([^\]]*)\]/g, (m, k) => { const w = game.i18n.localize(k.trim()); return w === k.trim() ? "" : w; });
  return t;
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
  const temp = isTemp(actor);
  return (stat?.modifiers ?? []).filter(m => m.enabled !== false && !m.ignored && temp(m)).reduce((a, m) => a + Number(m.modifier ?? 0), 0);
}
/* is a modifier one of those? */
export function isTemp(actor) {
  const effects = (actor?.items?.filter?.(i => i.type === "effect" || i.type === "condition") ?? []);
  /* a rule's modifier is labelled with the short name ("Heroism" from "Spell Effect: Heroism"); its source, a uuid
   * ending in the effect item's id, is what PF2e 8.7.2 gives (read live, 2026-12-18), the names are the fallback */
  const short = n => String(n).replace(/^[^:]+:\s*/, "").replace(/\s*\(.*\)$/, "");
  const slugs = new Set(effects.flatMap(i => i.slug ? [i.slug, i.slug.replace(/^(spell-|equipment-|other-)?effect-/, "")] : []));
  const names = new Set(effects.flatMap(i => i.name ? [i.name, short(i.name)] : []));
  const fromEffect = m => { const it = m.source ? actor?.items?.get?.(String(m.source).split(".").pop()) : null; return it ? ["effect", "condition"].includes(it.type) : slugs.has(m.slug) || names.has(m.label); };
  /* a raised shield's bonus comes from PF2e's own shield state, with no source (read live 2026-12-18) */
  return m => m.slug in (CONFIG.PF2E.conditionTypes ?? {}) || m.slug === "raised-shield" || fromEffect(m);
}
const steadyOf = (actor, stat, v) => (v == null ? v : Number(v) - tempPart(stat, actor));
/* the defences as the card shows them, read at once (also for a fight's clues, watch.mjs) */
export function numbersOf(actor) {
  const s = actor.system;
  return {
    ac: steadyOf(actor, actor.armorClass, s.attributes?.ac?.value),
    hp: steadyOf(actor, s.attributes?.hp, s.attributes?.hp?.max),   /* drained lowers PF2e's maximum: a modifier on it (0.2.2) */
    saves: Object.fromEntries(["fortitude", "reflex", "will"].map(k => [k, actor.saves?.[k] ? steadyOf(actor, actor.saves[k], actor.saves[k].mod) : null]).filter(([, v]) => v != null)),
  };
}

/* the plain damage types among an entry's exceptions (an exception can also be a definition of its own) */
const plainTypes = list => (list ?? []).filter(e => typeof e === "string");

/* What an effect or condition on the creature has given it for now (a spell's fire resistance, darkvision, a fly Speed, a trait, a size) is
 * taken back out too (0.2.2): PF2e writes each into the creature's own lists, naming the item it came from (`source`). `lent(x)`: x came
 * from an effect. A value of its own that an effect has raised goes back to the typed one. A trait and a size name no source, so the
 * effects' own rules are read. */
export function lentBy(actor) {
  const all = actor?.items?.filter?.(() => true) ?? [];
  const short = n => String(n).replace(/^[^:]+:\s*/, "").replace(/\s*\(.*\)$/, "");
  /* a stat block with a constant spell carries that spell's effect, and nothing typed ("Fly (Constant)": no fly Speed on the sheet): its own */
  const constant = new Set(all.filter(i => i.type === "spell" && /\(.*constant.*\)\s*$/i.test(i.name ?? "")).map(i => short(i.name)));
  const isEffect = i => (i.type === "effect" || i.type === "condition") && !constant.has(short(i.name));
  const effects = all.filter(isEffect), others = all.filter(i => !isEffect(i));
  /* only the rules at work now (an enlarged form that isn't on gives nothing); PF2e empties a live rule's list of types as it merges them
   * into the creature's, so the types are read from the item as saved */
  const active = r => { try { return typeof r.test === "function" ? r.test() : true; } catch { return true; } };
  const rulesOf = list => list.flatMap(i => {
    const saved = i._source?.system?.rules ?? i.system?.rules ?? [];
    return i.rules?.length ? i.rules.filter(r => r && !r.ignored && active(r)).map(r => ({ ...(saved[r.sourceIndex] ?? r), label: r.label })) : saved;
  });
  const rules = rulesOf(effects), ownRules = rulesOf(others);
  /* an effect is known by its name, its short name or its rule's own label; a name one of the creature's own abilities has too says nothing */
  const names = new Set([...effects.flatMap(i => (i.name ? [i.name, short(i.name)] : [])), ...rules.map(r => r.label).filter(Boolean)]);
  for (const i of others) if (i.name && i.type !== "spell") names.delete(i.name);   /* its spell "Fly" isn't an ability: cast, it is the effect */
  const src = actor?._source?.system ?? {};
  const lent = x => !!x?.source && names.has(x.source);
  const has = (v, t) => (Array.isArray(v) ? v.includes(t) : v === t);
  /* PF2e names only the last item that gave a type, so an entry named for an effect may still be the creature's own: typed on its sheet, or
   * given by an ability of its own. The highest of those; an ability's worked-out value ("@actor.level") can't be read here, so the shown
   * one stays. Undefined: only the effect gives it. */
  const best = (typed, given, shown) => {
    if (given.some(v => !Number.isFinite(Number(v)))) return shown;
    const vals = [...typed, ...given].map(Number).filter(Number.isFinite);
    return vals.length ? Math.max(...vals) : undefined;
  };
  const same = (a, b) => a.type === b.type && JSON.stringify(a.exceptions ?? []) === JSON.stringify(b.exceptions ?? []);
  const KEY = { weaknesses: "Weakness", resistances: "Resistance", immunities: "Immunity" };
  const relabel = (label, from, to) => (label && from != null && to != null ? String(label).replace(new RegExp(`\\b${from}\\b`), String(to)) : label);
  return {
    /* weaknesses, resistances, immunities */
    iwr: (key, list) => (list ?? []).flatMap(x => {
      if (!lent(x)) return [x];
      const typed = (src.attributes?.[key] ?? []).filter(o => same(o, x)), given = ownRules.filter(r => r.key === KEY[key] && has(r.type, x.type));
      if (key === "immunities") return typed.length || given.length ? [x] : [];
      const value = best(typed.map(o => o.value), given.map(r => r.value), x.value);
      return value === undefined ? [] : [{ type: x.type, value, label: relabel(x.label, x.value, value), typeLabel: x.typeLabel, exceptions: x.exceptions }];
    }),
    senses: list => (list ?? []).flatMap(x => {
      if (!lent(x) || ownRules.some(r => r.key === "Sense" && r.selector === x.type)) return [x];
      const typed = (src.perception?.senses ?? []).find(o => o.type === x.type);
      if (!typed) return [];
      /* PF2e's own words for the typed one: its range and how sharp it is */
      let label; try { label = typeof x.toObject === "function" ? new x.constructor({ type: typed.type, acuity: typed.acuity, range: typed.range, source: null }, { parent: x.parent }).label : null; } catch { label = null; }
      return [{ type: x.type, label: label ?? relabel(x.label, x.range, typed.range) }];
    }),
    speed: (k, v) => {
      if (!lent(v)) return v.value;
      const s = src.attributes?.speed ?? {}, typed = k === "land" ? s.value : (s.otherSpeeds ?? []).find(o => o.type === k)?.value;
      return best(typed ? [typed] : [], ownRules.filter(r => r.key === "BaseSpeed" && String(r.selector).replace(/-speed$/, "") === k).map(r => r.value), v.value) ?? 0;
    },
    traits: list => {
      const added = new Set(rules.filter(r => r.key === "ActorTraits").flatMap(r => r.add ?? []));
      const mine = new Set([...(src.traits?.value ?? []), ...ownRules.filter(r => r.key === "ActorTraits").flatMap(r => r.add ?? [])]);
      return list.filter(t => !added.has(t) || mine.has(t));
    },
    size: v => (rules.some(r => r.key === "CreatureSize") && !ownRules.some(r => r.key === "CreatureSize") ? src.traits?.size?.value ?? v : v),
  };
}

/* What the party has learned is told in exact numbers (rk-4), but PF2e takes the DCs out of a creature's text on a player's page unless its
 * "Show DCs" setting is on: each check link says that its DC is for everyone, unless its author kept it for the GM; an action link
 * (`[[/act escape dc=20]]`) can't say so, so there the DC follows as plain words. `hidden`: this page's PF2e would take them out. (0.2.1) */
export function withDCs(html, hidden) {
  return String(html ?? "")
    .replace(/@Check\[((?:[^[\]]|\[[^\]]*\])*)\]/g, (m, body) => (/\|showDC:(?!owner\b)/.test(body) ? m : `@Check[${body.replace(/\|showDC:owner\b/, "")}|showDC:all]`))
    .replace(/\[\[\/act [^\]]*?\bdc=(\d+)[^\]]*\]\](?:\{[^}]*\})?/g, (m, dc, at, all) =>
      /* not twice, when its label or the words after it say it already */
      hidden && !/\bshow-dc=(?!all)/.test(m) && !new RegExp(`\\{[^}]*\\b${dc}\\b`).test(m) && !new RegExp(`^\\s*\\(?DC ${dc}\\b`).test(all.slice(at + m.length)) ? `${m} (DC ${dc})` : m);
}
/* On a GM's page PF2e marks an action link's DC as the GM's own when "Show DCs" is off, and `plain` leaves such marks out of the words the card
 * keeps: said to be for everyone instead, unless its author chose (0.4.0). */
export const openActDCs = html => String(html ?? "").replace(/\[\[(\/act [^\]]*?\bdc=\d+[^\]]*)\]\]/g, (m, body) => (/\bshow-dc=/.test(body) ? m : `[[${body} show-dc=all]]`));
async function enrich(html, actor) {
  if (!html) return "";
  html = withDCs(html, !game.user.isGM && !game.pf2e?.settings?.metagame?.dcs);
  if (game.user.isGM) html = openActDCs(html);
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

function speedsOf(actor, steady, own) {
  const sp = actor.system.movement?.speeds;
  const out = [];
  if (sp) {
    for (const [k, v] of Object.entries(sp)) {
      if (!v || k === "travel" || !v.value) continue;
      const base = own.speed(k, v);
      if (!base) continue;   /* a Speed only a spell gives it */
      const n = Math.max(5, base === v.value ? steady(v, base) : base);   /* a creature slowed by a spell shows its own speed (RK-9) */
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

/* The same name twice in one rank ("Howling Blizzard" prepared in two slots) is said once, "(×2)", as PF2e's stat blocks do. */
function tally(names) {
  const n = new Map();
  for (const x of names) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].map(([x, k]) => (k > 1 && !/\(×\d+\)$/.test(x) ? `${x} (×${k})` : x));
}
/* The spells of one entry by rank (0 for cantrips): [{ label, spells }]. A prepared caster's are read from its slots, the rank being the
 * slot's (Dispel Magic in a 4th-rank slot is a 4th-rank spell, twice prepared is there twice; the spell itself keeps its lowest rank);
 * a used slot still counts (what it is, not how it is doing). An entry with no slot filled, and every other kind, reads each spell's own
 * rank; a spontaneous caster's ranks say how many slots it has. (0.2.1) */
function ranksOf(e, all) {
  const list = all.filter(sp => sp.system.location?.value === e.id);
  const kind = e.system.prepared?.value, slots = e.system.slots ?? {}, byRank = new Map();
  const put = (r, name) => { if (!byRank.has(r)) byRank.set(r, []); byRank.get(r).push(name); };
  const slotted = kind === "prepared" ? Object.entries(slots).flatMap(([k, s]) => Object.values(s?.prepared ?? {}).map(p => [Number(k.replace(/^slot/, "")), list.find(sp => sp.id === p?.id)])).filter(([r, sp]) => sp && Number.isFinite(r)) : [];
  for (const [r, sp] of slotted) put(r, sp.name);
  if (!slotted.length) for (const sp of list) put(sp.isCantrip ? 0 : Number(sp.rank ?? sp.system.level?.value ?? 1), spellName(sp, kind === "innate"));
  const many = r => { const n = kind === "spontaneous" && r > 0 ? Number(slots[`slot${r}`]?.max ?? 0) : 0; return n > 0 ? ` (${n} slot${n > 1 ? "s" : ""})` : ""; };
  const out = [...byRank.keys()].sort((a, b) => b - a).map(r => ({ label: r === 0 ? "Cantrips" : `${ordinal(r)}${many(r)}`, spells: tally(byRank.get(r)) }));
  /* in its book but in no slot (Vordakai's Eclipse Burst): it knows it and can't cast it today */
  const shown = new Set(slotted.map(([, sp]) => sp.name)), spare = slotted.length ? list.filter(sp => !shown.has(sp.name)).map(sp => sp.name) : [];
  if (spare.length) out.push({ label: "Not prepared", spells: tally(spare) });
  return out;
}

/* A stat block's own words beside a number ("all-around vision", "(+11 vs. traps)", "swamp stride"), as plain text without the brackets
 * or the ";" they were typed with. */
const besides = t => {
  const w = unlink(plain(t)).replace(/^[;,\s]+/, "").trim();
  return /^\([^()]*\)$/.test(w) ? w.slice(1, -1).trim() : w;
};

/* `enrich: false` skips the descriptions' enriching (the GM's page working out a try needs only the line
 * ids, the text and the numbers, RK-18); their plain text (`desc`) is still read, unless `words: false` (a fight's cards mostly need the
 * numbers alone, and an elite or weak creature's texts are always enriched, 0.4.0). */
export async function readFacts(actor, { lore = "", enrich: doEnrich = true, words = true } = {}) {
  const s = actor.system;
  const own_ = lentBy(actor);
  /* an elite or weak creature's DCs and damage are only adjusted when its text is enriched (traps doc), so its words are always read that way (0.2.2) */
  const adjusted = !!(actor.isElite || actor.isWeak || s.attributes?.adjustment);
  const steady = (stat, v) => steadyOf(actor, stat, v), nums = numbersOf(actor);
  const traits = own_.traits([...(s.traits?.value ?? [])]);
  const weakT = CONFIG.PF2E.weaknessTypes ?? {}, resT = CONFIG.PF2E.resistanceTypes ?? {};
  const attrs = actor.attributes ?? s.attributes ?? {};
  const items = actor.itemTypes ?? {};
  const actions = items.action ?? [];
  const described = await Promise.all(actions.map(async a => {
    if (!words) return { a, html: "", desc: "" };
    const raw = a.system.description?.value ?? "";
    const html = doEnrich || adjusted ? await enrich(raw, actor) : "";
    return { a, html: doEnrich ? html : "", desc: cutText(html ? plain(html) : unlink(plain(localized(raw))), 1500) };
  }));
  const abilities = [], reactions = [];
  for (const { a, html, desc } of described) {
    const entry = { item: a.id, name: a.name, actions: actionsWord(a), traits: (a.system.traits?.value ?? []).map(traitLabel), html, desc };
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
      item: m.id, name: m.name, bonus: st?.totalModifier != null ? steady(st, st.totalModifier) : Number(m.system.bonus?.value ?? 0), ranged: !!m.isRanged,
      range: m.isRanged && inc ? `range increment ${inc} feet` : m.isRanged && max ? `range ${max} feet` : reach ? `reach ${reach.split("-")[1]} feet` : "",
      traits: t.filter(x => !/^reach-\d+/.test(x) && !/^range-/.test(x)).map(traitLabel),
      /* `category`: persistent, splash or precision (read live 2026-12-18: "category": "persistent") (RK-4) */
      damage: Object.values(m.system.damageRolls ?? {}).map(d => ({ formula: d.damage, type: d.damageType, ...(d.category ? { category: d.category } : {}) })),
      effects: (m.system.attackEffects?.value ?? []).map(effectName),
    };
  });
  const source = actor._source?.system ?? {};
  const spells = (items.spellcastingEntry ?? []).map(e => {
    const ranks = ranksOf(e, items.spell ?? []);
    const stat = e.statistic;   /* prepared (elite and weak included), else the entry's own numbers */
    /* a stat block that gives no spell attack (or no DC) keeps a 0 there, which PF2e still prepares as a number: left out, not "+0" (0.2.1) */
    const typed = (e._source ?? e).system?.spelldc, has = k => actor.type !== "npc" || !typed || !!Number(typed[k]);
    return {
      item: e.id, name: e.name, ranks,
      dc: !has("dc") ? null : stat?.dc?.value != null ? steady(stat.dc, stat.dc.value) : e.system.spelldc?.dc ?? null,
      attack: !has("value") ? null : stat?.check?.mod != null ? steady(stat.check, stat.check.mod) : e.system.spelldc?.value ?? null,
    };
  });
  /* rituals belong to no spellcasting entry: PF2e keeps them under "rituals", their DC on the creature (0.2.1) */
  const rituals = (items.spell ?? []).filter(sp => (sp.isRitual ?? !!sp.system.ritual) || sp.system.location?.value === "rituals");
  if (rituals.length) {
    const byRank = new Map();
    for (const sp of rituals) { const r = Number(sp.rank ?? sp.system.level?.value ?? 1); byRank.set(r, [...(byRank.get(r) ?? []), sp.name]); }
    spells.push({ item: "rituals", name: "Rituals", dc: Number(s.spellcasting?.rituals?.dc) || null, attack: null, ranks: [...byRank.keys()].sort((a, b) => b - a).map(r => ({ label: ordinal(r), spells: tally(byRank.get(r)) })) });
  }
  const per = actor.perception ?? null;
  const senses = own_.senses(s.perception?.senses).map(x => x.label ?? x.type).filter(Boolean);
  if (s.perception?.vision === false) senses.unshift(loc("PF2E.Actor.Creature.Sense.NoVision").toLowerCase()); /* as its stat block says (0.2.2) */
  if (s.perception?.details) senses.push(plain(s.perception.details));
  /* the creature's own skills and its Lores (RK-7: an NPC's Lore is a lore item, only in the prepared
   * `actor.skills`, with `lore: true`, read live 2026-12-18); untrained skills PF2e adds are left out */
  const own = new Set(Object.keys(actor._source?.system?.skills ?? {}));
  /* its special bonuses ("+6 to Swim") and note ("Repair only"), as the stat block prints them (0.2.1): each keeps its distance from
     the skill's typed number, so elite and weak move it too; one that applies right now is not in the plain bonus */
  const skillOf = (k, label, now, st) => {
    const typed = source.skills?.[k] ?? s.skills?.[k] ?? {}, base = Number(typed.base ?? 0);
    const on = (st?.modifiers ?? []).filter(m => m.slug === "variant" && m.enabled && !m.ignored).reduce((a, m) => a + Number(m.modifier ?? 0), 0);
    const mod = now - on;
    const special = (typed.special ?? []).filter(x => x?.label && Number.isFinite(Number(x.base))).map(x => ({ label: besides(x.label), mod: mod + Number(x.base) - base }));
    const note = besides(typed.note);
    return { label, mod, ...(special.length ? { special } : {}), ...(note ? { note } : {}) };
  };
  const prepared = Object.entries(actor.skills ?? {}).filter(([k, st]) => own.has(k) || st?.lore === true);
  const skills = prepared.length
    ? prepared.map(([k, st]) => skillOf(k, st.label ?? k, steady(st, st.mod), st))
    : [...own].map(k => skillOf(k, k, s.skills?.[k]?.base ?? 0));
  const langs = (s.details?.languages?.value ?? []).map(l => loc(CONFIG.PF2E.languages?.[l]) || l);
  if (s.details?.languages?.details) langs.push(plain(s.details.languages.details));
  /* enriched first: PF2e's notes carry links (@UUID[...]) that read as raw text otherwise (seen live 0.1.0) */
  const notes = s.details?.publicNotes;
  const about = cutText(doEnrich ? plain(await enrich(notes, actor)) : unlink(plain(localized(notes))), 600);
  return {
    name: actor.name, level: actor.level ?? s.details?.level?.value ?? 0, hazard: actor.type === "hazard",
    size: loc(CONFIG.PF2E.actorSizes?.[own_.size(s.traits?.size?.value)]) || "",
    rarity: s.traits?.rarity ?? "common",
    types: traits.filter(t => CREATURE_TYPES.includes(t)).map(traitLabel),
    traits: traits.map(traitLabel),
    falseTraits: FALSE_TRAITS.filter(t => !traits.includes(t)).map(traitLabel),
    about,
    ac: nums.ac, hp: nums.hp, hpDetails: s.attributes?.hp?.details ?? "", hardness: s.attributes?.hardness?.value ?? 0,
    saves: nums.saves,
    acNote: besides(source.attributes?.ac?.details ?? s.attributes?.ac?.details),
    saveNotes: Object.fromEntries(["fortitude", "reflex", "will"].map(k => [k, besides((source.saves?.[k] ?? s.saves?.[k])?.saveDetail)]).filter(([, v]) => v)),
    allSaves: s.attributes?.allSaves?.value ?? "",
    weaknesses: own_.iwr("weaknesses", attrs.weaknesses).map(w => ({ type: w.type, value: w.value, label: w.label ?? `${w.type} ${w.value}`, exceptions: plainTypes(w.exceptions), typeLabel: w.typeLabel ?? w.type, invertible: w.type in resT })),
    resistances: own_.iwr("resistances", attrs.resistances).map(r => ({ type: r.type, value: r.value, label: r.label ?? `${r.type} ${r.value}`, exceptions: plainTypes(r.exceptions), typeLabel: r.typeLabel ?? r.type, invertible: r.type in weakT })),
    immunities: own_.iwr("immunities", attrs.immunities).map(i => ({ type: i.type, label: i.label ?? i.type, exceptions: plainTypes(i.exceptions), typeLabel: i.typeLabel ?? i.type, invertible: i.type in weakT })),
    abilities, reactions, attacks, spells,
    perception: per ? steady(per, per.mod) : s.perception?.mod ?? null, senses, speeds: speedsOf(actor, steady, own_),
    speedNote: besides(source.attributes?.speed?.details ?? s.attributes?.speed?.details),
    skills, languages: langs,
    lore: String(lore ?? "").split(/\n+/).map(x => x.trim()).filter(Boolean),
  };
}

/* The line under the name ("Huge · Beast · Creature 6"), kept on the card once identified. */
export const headOf = f => [f.size, ...(f.types ?? []), `${f.hazard ? "Hazard" : "Creature"} ${f.level}`].filter(Boolean).join(" · ");
