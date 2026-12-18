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
  }
  return miss;
}
