// Page check "shapes" (.modtools.json pageChecks): the PF2e and PF2e HUD names the module leans on, the
// same list as scripts/shapes.mjs (checked at `ready` on the active GM's page). Run it with the bridge's
// run_script on target "bridge" after any PF2e or PF2e HUD update, before a player meets a moved name.
// `chatCards` (0.4.0): the kinds of PF2e chat card learning from fights reads, counted in the last 300, and what looks odd in them.
const m = await import(`/modules/angel-recall-knowledge/scripts/shapes.mjs?${Date.now()}`);
const miss = m.missingShapes();
const chat = m.chatShapes();
const toolbelt = game.modules.get("pf2e-toolbelt")?.active ? ["anonymous.action", "anonymous.spell", "targetHelper.enabled"].filter(k => { try { game.settings.get("pf2e-toolbelt", k); return false; } catch { return true; } }) : [];
const visioner = game.modules.get("pf2e-visioner")?.active ? typeof game.modules.get("pf2e-visioner").api?.getVisibility === "function" : null;
const hud = game.modules.get("pf2e-hud")?.active ? ["persistent.selection", "persistent.savedActor"].filter(k => { try { game.settings.get("pf2e-hud", k); return false; } catch { return true; } }) : [];
return { missing: miss, pf2eHudSettingsMissing: hud, toolbeltSettingsMissing: toolbelt, visionerSees: visioner, chatCards: chat, pf2e: game.system.version, hud: game.modules.get("pf2e-hud")?.version ?? null };
