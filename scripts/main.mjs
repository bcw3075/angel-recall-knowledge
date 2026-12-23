/* Recall Knowledge: settings, hooks and the API. */
import { ID } from "./ids.mjs";
import { injectStyle } from "./style.mjs";
import { registerSocket, request, cards, cardOf, kindOf, handleAttempt, resolveActor, settleKind, settleScene, onActorDeleted, onKindChanged, onClockBack, migrate } from "./store.mjs";
import { registerLore, onUserConnection } from "./lore.mjs";
import { openCard, openKind, refreshCards, openCards, onActorChanged } from "./card.mjs";
import { openList, refreshList } from "./list.mjs";
import { controlHook, hudHook, wrapAction, openFromTargets } from "./entry.mjs";
import { readFacts } from "./facts.mjs";
import { buildSections } from "./sections.mjs";
import { missingShapes } from "./shapes.mjs";
import "./watch.mjs";   /* learning from fights: its own hooks (0.4.0) */

let timeTimer = null;

Hooks.once("init", () => {
  game.settings.register(ID, "cards", { scope: "world", config: false, type: Object, default: {}, onChange: () => { refreshCards({ changed: true }); refreshList(); } });
  game.settings.register(ID, "places", { scope: "client", config: false, type: Object, default: {} });   /* where this browser keeps the windows (place.mjs) */
  game.settings.register(ID, "takeOver", {
    name: "Open the card from PF2e's own Recall Knowledge", hint: "With one creature targeted, PF2e's Recall Knowledge action and PF2e HUD's Recall Knowledge button open this module's card instead of rolling on their own; with nothing targeted, PF2e HUD's button opens What we know. Hold Alt while clicking to roll the usual check instead.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(ID, "fights", {
    name: "Learn from fights", hint: "In a fight, what a creature is seen to do and what its public rolls and damage show goes on its card, marked with crossed swords.",
    scope: "world", config: true, type: Boolean, default: true,
  });
});

Hooks.once("setup", controlHook);

Hooks.once("ready", () => {
  injectStyle();
  registerSocket();
  registerLore();
  hudHook();
  wrapAction();
  game.modules.get(ID).api = {
    open: (tokenOrActor, opts = {}) => openCard({ ...(tokenOrActor?.documentName === "Token" ? { token: tokenOrActor } : tokenOrActor?.document?.documentName === "Token" ? { token: tokenOrActor.document } : { actor: tokenOrActor }), ...opts }),
    openFromTargets, openKind, list: openList, openCards,
    cards, card: cardOf, kindOf,
    sections: async actor => buildSections(await readFacts(actor, { lore: cardOf(kindOf(actor))?.lore })),
    edit: data => request("edit", data),
    /* GM only: a try as if a player made it (tests): { targetUuid, actorUuid, section, statistic, total, nat, assurance } */
    attempt: data => (game.user.isGM ? (game.users.activeGM?.isSelf ? handleAttempt(data, game.user) : request("attempt", data)) : null),
    resolveActor,
  };
  if (game.users.activeGM?.isSelf) {
    migrate().then(() => onClockBack()).catch(e => console.error(`${ID} |`, e));
    /* PF2e and PF2e HUD names the module leans on: one warning when one has moved */
    const missing = missingShapes();
    if (missing.length) {
      console.warn(`${ID} | PF2e names not found: ${missing.join(", ")}`);
      ui.notifications.warn(`Recall Knowledge: PF2e's ${missing.join(", ")} has moved; the card may show less.`);
    }
  }
});

Hooks.on("userConnected", (user, connected) => { onUserConnection(user, connected); refreshCards(); });
Hooks.on("updateWorldTime", (now, delta) => { if (delta < 0) onClockBack(-delta, now).catch(e => console.error(`${ID} |`, e)); if (timeTimer) return; timeTimer = setTimeout(() => { timeTimer = null; refreshCards({ clock: true }); }, 500); });

/* an open card follows its creature (RK-10) */
Hooks.on("updateActor", (actor, change) => {
  /* HP alone changes nothing the card shows: no redraw (a redraw closes an open dropdown) */
  const keys = Object.keys(foundry.utils.flattenObject(change ?? {})).filter(k => k !== "_id" && !k.startsWith("_stats"));
  if (keys.length && keys.every(k => /^system\.attributes\.hp\.(value|temp|tempsource|sp)\b/.test(k))) return;
  onActorChanged(actor);
  /* it may use another card now: the one it left moves on (0.4.0) */
  if (change?.name !== undefined || change?.flags?.[ID]) onKindChanged(actor).catch(e => console.error(`${ID} |`, e));
  /* a creature renamed before its card was first used is settled again (RKS-1, the 0.2.0 review's finding 1) */
  if (change?.name !== undefined && game.users.activeGM?.isSelf) settleKind(actor, { auto: true, redo: true }).catch(e => console.error(`${ID} |`, e));
});
/* a new actor (a copy, an import) has never been used itself: a copied shared choice settles again from its own name (review round 2, N2) */
Hooks.on("createActor", actor => { if (game.users.activeGM?.isSelf && actor.type === "npc") settleKind(actor, { auto: true, redo: true, fresh: true }).catch(e => console.error(`${ID} |`, e)); });
Hooks.on("deleteActor", actor => { onActorChanged(actor, { deleted: true }); onActorDeleted(actor).catch(e => console.error(`${ID} |`, e)); });
for (const h of ["createItem", "updateItem", "deleteItem"]) Hooks.on(h, item => { if (item.parent?.documentName === "Actor") onActorChanged(item.parent); });

/* the active GM's page settles which card each creature uses before a player can target it (RKS-1) */
Hooks.on("canvasReady", cv => { settleScene(cv?.scene).catch(e => console.error(`${ID} |`, e)); });
Hooks.on("createToken", token => { if (game.users.activeGM?.isSelf && token.actor?.type === "npc") settleKind(token.actor, { auto: true }).catch(e => console.error(`${ID} |`, e)); });

Hooks.on("renderChatMessageHTML", (message, html) => {
  /* only the module's own cards, written by a GM's page (RKS-2): a player's message can't carry these buttons */
  if (!message?.getFlag?.(ID, "card") || !message.author?.isGM) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  for (const b of root?.querySelectorAll?.(`.${ID}-open`) ?? []) b.addEventListener("click", ev => { ev.preventDefault(); openKind(b.dataset.kind); });
  /* the GM whisper's Unlock (a critical-failure lock, rk-11) */
  for (const b of root?.querySelectorAll?.(`.${ID}-unlock`) ?? []) {
    if (!game.user.isGM) { b.remove(); continue; }
    b.addEventListener("click", async ev => {
      ev.preventDefault();
      try {
        const r = await request("edit", { op: "unlock", kind: b.dataset.kind, key: b.dataset.key });
        if (r?.ok) ui.notifications.info("Unlocked."); else ui.notifications.warn(r?.text ?? "The GM's page refused the Unlock.");
      } catch (e) { console.error(`${ID} |`, e); ui.notifications.error("The Unlock failed (the console says why)."); }
    });
  }
});
