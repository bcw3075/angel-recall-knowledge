/* The ways in (E7, one button): the token controls' brain button, PF2e HUD's Recall Knowledge button and
 * PF2e's own Recall Knowledge action all open the card when one creature is targeted (world setting
 * `takeOver`; the brain button always does). With nothing targeted the brain button opens "What we know". */
import { ID } from "./ids.mjs";
import { openCard } from "./card.mjs";
import { openList } from "./list.mjs";
import { MARK } from "./roll.mjs";
import { isCardable } from "./store.mjs";

const creatureTargets = () => [...game.user.targets].filter(t => isCardable(t.actor));

export function openFromTargets({ roller = null, statistic = null, quiet = false } = {}) {
  const t = creatureTargets();
  if (t.length === 1) { openCard({ token: t[0].document, roller, statistic }); return true; }
  if (t.length > 1) { ui.notifications.warn("Target just one creature to recall knowledge about it."); return true; }
  if (!quiet) openList();
  return false;
}

export function controlHook() {
  Hooks.on("getSceneControlButtons", controls => {
    const tokens = controls.tokens ?? controls.token;
    if (!tokens?.tools) return;
    tokens.tools[`${ID}-recall`] = { name: `${ID}-recall`, title: "Recall Knowledge (target a creature; nothing targeted: what we know)", icon: "fa-solid fa-brain", button: true, order: 95, visible: true, onChange: () => { openFromTargets(); } };
  });
}

/* PF2e HUD's sidebar button (`data-action="roll-statistic-action"`, `data-key="recall-knowledge"`) rolls by
 * itself; a click caught on the way down opens the card instead when one creature is targeted. */
export function hudHook() {
  document.addEventListener("click", ev => {
    const b = ev.target?.closest?.('[data-action="roll-statistic-action"][data-key="recall-knowledge"]');
    if (!b || ev.altKey || !game.settings.get(ID, "takeOver") || creatureTargets().length !== 1) return;   /* Alt-click: PF2e HUD's own roll */
    ev.preventDefault(); ev.stopImmediatePropagation();
    const uuid = b.closest("[data-actor-uuid]")?.dataset.actorUuid;
    const hudActor = uuid ? fromUuidSync(uuid) : null;
    const roller = hudActor?.type === "character" ? hudActor : null;
    openFromTargets({ roller, statistic: b.dataset.statistic ?? null });
  }, true);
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
