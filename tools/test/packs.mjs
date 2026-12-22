/* Every creature in PF2e's own packs through the card (0.2.1): node tools/test/packs.mjs <pf2e repo>/packs/pf2e
 * Needs a copy of the PF2e repo, so it isn't part of the unit tests: run it after a PF2e update or a change to facts.mjs.
 * The expected words are counted from the pack's data, not taken from facts.mjs. A stand-in actor, so elite, weak and the
 * numbers PF2e prepares still need a look in Foundry. A third argument is another copy of the module, to compare with. */
import "./stubs.mjs";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [, , packs, other] = process.argv;
if (!packs) { console.error("usage: node tools/test/packs.mjs <pf2e repo>/packs/pf2e [another copy of the module]"); process.exit(2); }
const root = other ? pathToFileURL(`${other.replace(/\/$/, "")}/`).href : new URL("../../", import.meta.url).href;
const { readFacts } = await import(new URL("scripts/facts.mjs", root).href);
const { buildSections } = await import(new URL("scripts/sections.mjs", root).href);
const { lieLines, newCard } = await import(new URL("scripts/rules.mjs", root).href);
/* PF2e's own English words, for the shared texts abilities point to (0.2.2) */
const en = JSON.parse(readFileSync(join(packs, "../../static/lang/en.json"), "utf8"));
game.i18n.localize = k => { const v = String(k).split(".").reduce((o, p) => o?.[p], en); return typeof v === "string" ? v : k; };

const creatures = [];
(function walk(d) {
  for (const f of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, f.name);
    if (f.isDirectory()) walk(p);
    else if (f.name.endsWith(".json")) { const j = JSON.parse(readFileSync(p, "utf8")); if (j.type === "npc") creatures.push(j); }
  }
})(packs);

/* the pack's data as far as PF2e's prepared creature has the same shape */
function actorOf(src) {
  const items = src.items.map(i => {
    const it = { ...structuredClone(i), id: i._id, _source: i, slug: i.system.slug };
    if (i.type === "spell") Object.assign(it, { isCantrip: i.system.traits?.value?.includes("cantrip"), isRitual: !!i.system.ritual, rank: i.system.traits?.value?.includes("cantrip") ? 1 : (i.system.location?.heightenedLevel ?? i.system.level.value) });
    if (i.type === "melee") it.isRanged = !!i.system.range;
    if (i.type === "spellcastingEntry") it.statistic = { modifiers: [], dc: { value: Number(i.system.spelldc?.dc ?? 0) }, check: { mod: Number(i.system.spelldc?.value ?? 0) } };
    return it;
  });
  const system = structuredClone(src.system);
  return {
    id: src._id, name: src.name, type: "npc", uuid: `Actor.${src._id}`, _source: src, system, level: system.details.level.value, attributes: system.attributes,
    items: Object.assign(items, { get: id => items.find(i => i.id === id) }),
    itemTypes: Object.groupBy(items, i => i.type), getRollData: () => ({}),
    armorClass: { modifiers: [] }, perception: { mod: system.perception?.mod, modifiers: [] },
    saves: Object.fromEntries(["fortitude", "reflex", "will"].map(k => [k, { mod: system.saves[k].value, modifiers: [] }])),
    skills: Object.fromEntries(Object.entries(system.skills ?? {}).map(([k, s]) => [k, { label: k, mod: s.base, modifiers: [] }])),
  };
}
const words = t => String(t ?? "").replace(/<[^>]*>/g, " ").replace(/^[\s;,(]+|[\s)]+$/g, "").replace(/\s+/g, " ").trim();
const missing = {}, note = (kind, what) => { (missing[kind] ??= []).push(what); };
let checked = 0;
for (const src of creatures) {
  const facts = await readFacts(actorOf(src), { enrich: false }), built = buildSections(facts);
  /* every ability's words are kept, and no lie is one of the creature's own lines, whatever else the party knows (0.2.2) */
  for (const i of src.items.filter(x => x.type === "action" && words(x.system.description?.value))) { checked++; if (![...built[4].lines, ...built[5].lines].some(l => l.text.startsWith(i.name) && l.desc)) note("ability with no words", `${src.name}: ${i.name}`); }
  for (const s of built) for (const other of [{}, { weaknesses: "all", resistances: "all" }]) {
    checked++;
    const card = newCard({}); card.known = { ...other }; delete card.known[s.key];
    const lie = lieLines(card, s, facts);
    if (lie.some(x => x.text && s.lines.some(l => l.text === x.text))) note("lie that is true", `${src.name}: ${s.key}`);
    const wide = { physical: ["slashing", "piercing", "bludgeoning"], energy: ["acid", "cold", "electricity", "fire", "sonic", "force", "vitality", "void"] };
    for (const l of lie) if (l.text && l.type !== "all-damage" && ["weaknesses", "resistances"].includes(s.key) && facts[s.key].some(x => (x.type === "all-damage" || wide[x.type]?.includes(l.type)) && !(x.exceptions ?? []).includes(l.type))) note("lie a wide type makes true", `${src.name}: ${l.text}`);
    if ((s.key === "weaknesses" || s.key === "resistances") && !lie.length) note("no lie made up", `${src.name}: ${s.key}`);
  }
  const sections = Object.fromEntries(built.map(s => [s.key, s.lines.map(l => l.text)]));
  const want = (kind, sec, text) => { checked++; if (text && !sections[sec].some(l => l.includes(text))) note(kind, `${src.name}: ${text}`); };
  const ord = n => `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n] ?? "th"}`;
  for (const e of src.items.filter(i => i.type === "spellcastingEntry")) {
    const line = sections.spells.find(l => l.startsWith(e.name)) ?? "";
    const lines = sections.spells.filter(l => l.startsWith(e.name)).join(" || ");
    if (!Number(e.system.spelldc?.value) && / attack \+0/.test(line)) note("attack +0", src.name);
    if (!Number(e.system.spelldc?.dc) && / DC 0/.test(line)) note("DC 0", src.name);
    if (e.system.prepared?.value !== "prepared") continue;
    for (const [k, s] of Object.entries(e.system.slots ?? {})) {
      const r = Number(k.slice(4)), n = new Map();
      for (const p of s.prepared ?? []) { const sp = src.items.find(i => i._id === p.id); if (sp) n.set(sp.name, (n.get(sp.name) ?? 0) + 1); }
      for (const [name, times] of n) {
        checked++;
        const said = `${name}${times > 1 ? ` (×${times})` : ""}`;
        const part = lines.split(/; | \|\| /).filter(x => x.startsWith(`${r ? ord(r) : "Cantrips"}: `));
        if (!part.some(x => `, ${x.slice(x.indexOf(":") + 2)}, `.includes(`, ${said}, `))) note("prepared", `${src.name}: ${said} in ${k}`);
      }
    }
  }
  for (const sp of src.items.filter(i => i.type === "spell" && i.system.ritual)) want("ritual", "spells", sp.name);
  want("speed note", "senses", words(src.system.attributes?.speed?.details));
  want("AC note", "defences", words(src.system.attributes?.ac?.details));
  for (const k of ["fortitude", "reflex", "will"]) want("save note", "defences", words(src.system.saves?.[k]?.saveDetail));
  for (const s of Object.values(src.system.skills ?? {})) {
    want("skill note", "skills", words(s.note));
    for (const x of s.special ?? []) want("skill special", "skills", `${x.base >= 0 ? "+" : ""}${x.base} ${words(x.label)}`);
  }
}
for (const [k, l] of Object.entries(missing)) console.log(`${k}: ${l.length} missing, on ${new Set(l.map(x => x.split(":")[0])).size} creatures, e.g. ${l.slice(0, 4).join(" / ")}`);
console.log(`packs: ${creatures.length} creatures, ${checked} facts looked for, ${Object.values(missing).reduce((a, l) => a + l.length, 0)} missing`);
process.exit(Object.keys(missing).length ? 1 : 0);
