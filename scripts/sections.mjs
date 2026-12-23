/* The card's sections, built from a creature's plain facts (facts.mjs reads them from the actor).
 * Pure: no Foundry globals, so the unit tests run it in plain Node.
 * Every creature gets the same sections in the same order, so the number of blurred sections
 * says nothing about the creature; an empty section reads "Nothing notable" once it is known. */

export const SECTIONS = [
  ["identity", "What it is"],
  ["defences", "Defences"],
  ["weaknesses", "Weaknesses"],
  ["resistances", "Resistances and immunities"],
  ["abilities", "Abilities"],
  ["reactions", "Reactions"],
  ["attacks", "Attacks"],
  ["spells", "Spells"],
  ["senses", "Senses and movement"],
  ["skills", "Skills and languages"],
  ["lore", "Lore"],
];
export const SECTION_KEYS = SECTIONS.map(([k]) => k);
export const sectionName = key => (SECTIONS.find(([k]) => k === key) ?? [key, key])[1];

/* What each section holds, shown under its name so a player can find the question they want (0.1.2,
 * Rhea's choice 2026-12-05 after a player at the table couldn't find saves under Defences). The same
 * words for every creature, so they say nothing about this one. */
export const SECTION_HINTS = {
  identity: "name, kind, level, traits",
  defences: "AC, saves, HP",
  weaknesses: "damage that hurts it more",
  resistances: "damage that hurts it less",
  abilities: "special abilities and auras",
  reactions: "what it does when triggered",
  attacks: "Strikes: bonus and damage",
  spells: "spells it can cast",
  senses: "Perception, senses, speeds",
  skills: "skill bonuses, languages",
  lore: "the GM's own notes",
};
export const sectionHint = key => SECTION_HINTS[key] ?? "";

export function textKey(s) {
  let h = 5381;
  for (const ch of String(s)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
  return h.toString(36);
}
export const sign = n => (Number(n) >= 0 ? `+${Number(n)}` : `${Number(n)}`);
export const slugOf = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
const list = a => (a ?? []).filter(Boolean).join(", ");

/* "2d6+7 piercing plus 1d6 persistent fire" from [{formula, type, category}]: PF2e's damage category
 * (persistent, splash, precision) goes before the type (RK-4) */
export function damageText(parts) {
  return (parts ?? []).map(p => [String(p.formula).replace(/\s+/g, ""), p.category, p.type].filter(Boolean).join(" ")).join(" plus ");
}

export function attackText(a) {
  const range = a.range ? ` (${a.range})` : "";
  const traits = a.traits?.length ? ` [${list(a.traits)}]` : "";
  const dmg = damageText(a.damage);
  const fx = a.effects?.length ? ` plus ${list(a.effects)}` : "";
  return `${a.ranged ? "Ranged" : "Melee"} ${a.name} ${sign(a.bonus)}${range}${traits}${dmg ? `, ${dmg}` : ""}${fx}`;
}

/* "Fort +9 (+11 vs. Grapple or Shove), Ref +5, Will +7": `notes` are the stat block's own words beside a save */
export function savesText(saves, notes = {}) {
  return ["fortitude", "reflex", "will"].filter(s => saves?.[s] != null).map(s => `${{ fortitude: "Fort", reflex: "Ref", will: "Will" }[s]} ${sign(saves[s])}${notes?.[s] ? ` (${notes[s]})` : ""}`).join(", ");
}
export const acText = (ac, note) => `AC ${ac}${note ? ` (${note})` : ""}`;
/* "Athletics +4 (+6 to Swim)", "Crafting +9 (Repair only)"; `by` moves every number (a lie's) */
export function skillsText(skills, by = 0) {
  return `Skills: ${list((skills ?? []).map(s => {
    const more = [...(s.special ?? []).map(x => `${sign(Number(x.mod) + by)} ${x.label}`), s.note].filter(Boolean).join("; ");
    return `${s.label} ${sign(Number(s.mod) + by)}${more ? ` (${more})` : ""}`;
  }))}`;
}
/* "Speed 25 feet, swim 15 feet; swamp stride" */
export const speedText = (speeds, note) => `Speed ${[list(speeds), note].filter(Boolean).join("; ")}`;

export function spellText(e) {
  const head = [e.name, e.dc != null ? `DC ${e.dc}` : null, e.attack != null ? `attack ${sign(e.attack)}` : null].filter(Boolean).join(" ");
  const ranks = (e.ranks ?? []).map(r => `${r.label}: ${list(r.spells)}`).join("; ");
  return ranks ? `${head}; ${ranks}` : head;
}

/* facts -> [{ key, name, lines: [{ id, text, html?, data?, item? }] }]; `item`: the id of the creature's item the line is about (0.4.0) */
export function buildSections(f) {
  const out = {};
  const add = (key, id, text, extra = {}) => { (out[key] ??= []).push({ id, text, ...extra }); };

  const kind = [f.size, list(f.types) || "creature"].filter(Boolean).join(" ");
  add("identity", "name", `${f.name}: ${kind}, ${f.hazard ? "hazard" : "creature"} ${f.level}`);
  const traitWords = [f.rarity && f.rarity !== "common" ? cap(f.rarity) : null, ...(f.traits ?? [])].filter(Boolean);
  if (traitWords.length) add("identity", "traits", `Traits: ${list(traitWords)}`, { data: { traits: f.traits ?? [], rarity: f.rarity } });
  if (f.about) add("identity", "about", f.about);

  const def = [acText(f.ac, f.acNote), savesText(f.saves, f.saveNotes), f.allSaves].filter(Boolean).join("; ");
  add("defences", "ac", def, { data: { ac: f.ac, acNote: f.acNote, saves: f.saves, allSaves: f.allSaves } });
  if (f.hp != null) add("defences", "hp", `HP ${f.hp}${f.hpDetails ? ` (${f.hpDetails})` : ""}${f.hardness ? `; Hardness ${f.hardness}` : ""}`, { data: { hp: f.hp, hpDetails: f.hpDetails, hardness: f.hardness } });

  for (const w of f.weaknesses ?? []) add("weaknesses", `w-${w.type}`, `Weakness: ${w.label}`, { data: w });
  for (const r of f.resistances ?? []) add("resistances", `r-${r.type}`, `Resistance: ${r.label}`, { data: r });
  for (const i of f.immunities ?? []) add("resistances", `i-${i.type}`, `Immune to ${i.label}`, { data: i });

  const ability = (key, prefix, a) => add(key, `${prefix}-${slugOf(a.name)}`, `${a.name}${a.actions ? ` (${a.actions})` : ""}${a.traits?.length ? ` [${list(a.traits)}]` : ""}`, { html: a.html ?? "", desc: a.desc ?? "", item: a.item });
  for (const a of f.abilities ?? []) ability("abilities", "a", a);
  for (const a of f.reactions ?? []) ability("reactions", "re", a);
  for (const a of f.attacks ?? []) add("attacks", `k-${slugOf(a.name)}`, attackText(a), { data: a, item: a.item });
  for (const e of f.spells ?? []) add("spells", `s-${slugOf(e.name)}`, spellText(e), { data: e, item: e.item });

  if (f.perception != null) add("senses", "perception", `Perception ${sign(f.perception)}${f.senses?.length ? `; ${list(f.senses)}` : ""}`, { data: { perception: f.perception, senses: f.senses } });
  if (f.speeds?.length || f.speedNote) add("senses", "speed", speedText(f.speeds, f.speedNote), { data: { speeds: f.speeds, note: f.speedNote } });

  if (f.skills?.length) add("skills", "skills", skillsText(f.skills), { data: { skills: f.skills } });
  if (f.languages?.length) add("skills", "languages", `Languages: ${list(f.languages)}`);

  /* keyed by the text itself, so adding or removing a line never moves what the party knows */
  for (const text of f.lore ?? []) add("lore", `l-${textKey(text)}`, text);

  /* unique ids within a section (two abilities with one name) */
  for (const lines of Object.values(out)) {
    const seen = new Map();
    for (const l of lines) { const n = seen.get(l.id) ?? 0; seen.set(l.id, n + 1); if (n) l.id = `${l.id}-${n + 1}`; }
  }
  return SECTIONS.map(([key, name]) => ({ key, name, lines: out[key] ?? [] }));
}
