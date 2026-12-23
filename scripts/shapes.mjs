/* The names in PF2e and PF2e HUD the module leans on, which those projects don't promise to keep
 * ("Holding up through Foundry and PF2e updates" in the code review). Checked once at `ready` on the
 * active GM's page; the same list is the page check `tools/setup/shapes.js`. */
export function missingShapes() {
  const miss = [];
  const has = (ok, name) => { try { if (!ok()) miss.push(name); } catch { miss.push(name); } };
  has(() => typeof game.pf2e?.actions?.get?.("recall-knowledge")?.use === "function", "Recall Knowledge action");
  for (const t of ["creatureTraits", "actorSizes", "languages", "conditionTypes", "weaknessTypes", "resistanceTypes", "attackEffects"]) has(() => CONFIG.PF2E?.[t] && typeof CONFIG.PF2E[t] === "object", `CONFIG.PF2E.${t}`);
  const npc = game.actors?.find(a => a.type === "npc");
  if (npc) {
    has(() => npc.identificationDCs?.standard?.dc != null && Array.isArray(npc.identificationDCs.skills), "identificationDCs");
    has(() => npc.system.movement?.speeds || npc.system.attributes?.speed, "speeds");
    has(() => Array.isArray(npc.system.actions), "NPC strikes (system.actions)");
    /* learning from fights (0.4.0) */
    has(() => Array.isArray(npc.saves?.reflex?.modifiers) && Number.isFinite(npc.saves.reflex.mod), "saves' modifiers");
    has(() => ["weaknesses", "resistances", "immunities"].every(k => Array.isArray(npc.attributes[k])), "attributes' weaknesses, resistances and immunities");
    has(() => game.actors.filter(a => a.type === "npc").flatMap(a => [...a.attributes.weaknesses, ...a.attributes.resistances]).slice(0, 40).every(x => typeof x.type === "string" && typeof x.applicationLabel === "string" && typeof x.typeLabel === "string"), "weakness and resistance labels");
  }
  has(() => typeof game.pf2e.settings.metagame.results === "boolean" && typeof game.pf2e.settings.iwr === "boolean", "pf2e.settings (metagame.results, iwr)");
  return miss;
}

/* The chat cards that learning from fights reads (0.4.0), for the page check only: how many of each kind the chat holds, and what looks
 * wrong in them. An empty chat proves nothing, so it isn't part of the warning at `ready`. */
export function chatShapes() {
  const seen = { "attack-roll": 0, "saving-throw": 0, "damage-roll": 0, "damage-taken": 0, iwr: 0 }, odd = new Set();
  for (const m of (game.messages?.contents ?? []).slice(-300)) {
    const f = m.flags?.pf2e, c = f?.context;
    if (!c?.type || !(c.type in seen)) continue;
    seen[c.type]++;
    if (["attack-roll", "saving-throw", "damage-roll"].includes(c.type) && !["public", "gm", "blind", "self", "ic"].includes(c.messageMode)) odd.add(`${c.type} message mode: ${c.messageMode}`);
    if (c.target && !/^Scene\.\w+\.Token\.\w+$/.test(c.target.token ?? "")) odd.add(`${c.type} target token: ${c.target.token}`);
    if (f.origin && typeof f.origin.uuid !== "string") odd.add(`${c.type} origin without a uuid`);
    if (c.type === "attack-roll" && c.target && !["armor", "ac", "fortitude", "reflex", "will"].includes(String(c.dc?.slug ?? "").replace(/-dc$/, ""))) odd.add(`attack roll DC slug: ${c.dc?.slug}`);
    if (c.type === "saving-throw" && (!["fortitude", "reflex", "will"].includes(f.modifierName) || !Array.isArray(f.modifiers))) odd.add(`saving throw: modifierName ${f.modifierName}, modifiers ${typeof f.modifiers}`);
    if (c.type === "damage-roll" && !Array.isArray(m.rolls?.[0]?.instances)) odd.add("damage roll without instances");
    if (c.type === "damage-taken") {
      if (!m.content.includes("statements")) odd.add("damage taken without statements");
      if (m.content.includes("data-applications")) seen.iwr++;
      if (f.appliedDamage && !Array.isArray(f.appliedDamage.updates)) odd.add("appliedDamage without updates");
    }
  }
  return { seen, odd: [...odd] };
}
