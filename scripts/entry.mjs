/* The ways in (E7, one button): the token controls' brain button, PF2e HUD's Recall Knowledge button and
 * PF2e's own Recall Knowledge action all open the card when one creature is targeted (world setting
 * `takeOver`; the brain button always does). With nothing targeted the brain button and PF2e HUD's button
 * open "What we know" (PF2e HUD's with a "target a creature" note); PF2e's own action rolls as PF2e does. */
import { ID } from "./ids.mjs";
import { openCard } from "./card.mjs";
import { openList } from "./list.mjs";
import { MARK } from "./roll.mjs";
import { isCardable } from "./store.mjs";

const creatureTargets = () => [...game.user.targets].filter(t => isCardable(t.actor));

export function openFromTargets({ roller = null, statistic = null, quiet = false, hint = false } = {}) {
  const t = creatureTargets();
  if (t.length === 1) { openCard({ token: t[0].document, roller, statistic }); return true; }
  if (t.length > 1) { ui.notifications.warn("Target just one creature to recall knowledge about it."); return true; }
  if (!quiet) {
    if (hint) ui.notifications.info("Target a creature first to recall knowledge about it.");
    openList();
  }
  return false;
}

/* Where the brain button sits (Rhea, 2026-12-22): a GM's in Encounter Builder's group ("Fights") when it is there, else, and for
 * every player, in Token Controls. Registered at `setup`, after Encounter Builder's own handler, so its group is there to join. */
export function controlHook() {
  Hooks.on("getSceneControlButtons", controls => {
    const fights = game.user.isGM && controls.encounters?.visible !== false && controls.encounters?.tools ? controls.encounters : null;
    const group = fights ?? controls.tokens;
    if (!group?.tools) return;
    group.tools[`${ID}-recall`] = { name: `${ID}-recall`, title: "Recall Knowledge", icon: "fa-solid fa-brain", button: true, order: fights ? 4 : 95, visible: true, onChange: () => { openFromTargets(); } };
  });
}

/* PF2e HUD's sidebar button (`data-action="roll-statistic-action"`, `data-key="recall-knowledge"`) rolls by
 * itself; a click caught on the way down opens the card instead when one creature is targeted, warns when
 * several are, and opens "What we know" with a "target a creature first" note when nothing is targeted (0.1.1: falling
 * through to PF2e HUD's own seven-skill roll confused players at the table). */
export function hudHook() {
  document.addEventListener("click", ev => {
    const b = ev.target?.closest?.('[data-action="roll-statistic-action"][data-key="recall-knowledge"]');
    if (!b || ev.altKey || !game.settings.get(ID, "takeOver")) return;   /* Alt-click: PF2e HUD's own roll */
    const hudActor = hudActorOf(b);
    /* with no creature targeted, PF2e HUD keeps its own roll on an NPC's panel (a GM rolling for a monster)
     * and when only something without a card is targeted (a hazard) */
    if (!creatureTargets().length && (game.user.targets.size || (hudActor && hudActor.type !== "character"))) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    const roller = hudActor?.type === "character" ? hudActor : null;
    openFromTargets({ roller, statistic: b.dataset.statistic ?? null, hint: true });
  }, true);
}

/* Whose panel the button is on: an actor uuid on the panel if there is one; PF2e HUD's persistent panel in its
 * "manual" mode shows the actor it saved (client setting `persistent.savedActor`, PF2e HUD 2.57.1); otherwise
 * the controlled token's actor (the persistent panel in its other modes follows the selection). */
function hudActorOf(b) {
  const uuid = b.closest("[data-actor-uuid]")?.dataset.actorUuid;
  if (uuid) return fromUuidSync(uuid) ?? null;
  if (b.closest('[data-hud="persistent"]')) {
    try {
      if (game.settings.get("pf2e-hud", "persistent.selection") === "manual") {
        const saved = game.settings.get("pf2e-hud", "persistent.savedActor");
        const a = saved ? fromUuidSync(saved) : null;
        if (a) return a;
      }
    } catch { /* PF2e HUD without these settings: fall back to the selection */ }
  }
  return canvas.tokens?.controlled?.[0]?.actor ?? null;
}

/* PF2e's own action (the sheet, macros, inline links): our own roll carries MARK and goes through. */
export function wrapAction() {
  const action = game.pf2e?.actions?.get?.("recall-knowledge");
  if (!action || action[`${ID}Wrapped`]) return false;
  const original = action.use;
  action.use = async function (options = {}) {
    /* Alt held: PF2e's own roll (a Recall Knowledge about something other than the targeted creature) */
    if (options?.[MARK] || options?.event?.altKey || !game.settings.get(ID, "takeOver") || creatureTargets().length !== 1) return original.call(this, options);
    const actors = Array.isArray(options.actors) ? options.actors : options.actors ? [options.actors] : [];
    const roller = actors.find(a => a?.type === "character") ?? null;
    openFromTargets({ roller, statistic: typeof options.statistic === "string" ? options.statistic : null });
    return [];
  };
  action[`${ID}Wrapped`] = true;
  return true;
}
