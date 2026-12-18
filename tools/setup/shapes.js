// Page check "shapes" (.modtools.json pageChecks): the PF2e and PF2e HUD names the module leans on, the
// same list as scripts/shapes.mjs (checked at `ready` on the active GM's page). Run it with the bridge's
// run_script on target "bridge" after any PF2e or PF2e HUD update, before a player meets a moved name.
const m = await import(`/modules/angel-recall-knowledge/scripts/shapes.mjs?${Date.now()}`);
const miss = m.missingShapes();
const hud = game.modules.get("pf2e-hud")?.active ? ["persistent.selection", "persistent.savedActor"].filter(k => { try { game.settings.get("pf2e-hud", k); return false; } catch { return true; } }) : [];
return { missing: miss, pf2eHudSettingsMissing: hud, pf2e: game.system.version, hud: game.modules.get("pf2e-hud")?.version ?? null };
