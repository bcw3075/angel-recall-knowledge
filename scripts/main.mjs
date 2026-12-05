/* Recall Knowledge: settings, hooks and the API. */
import { ID } from "./ids.mjs";
import { injectStyle } from "./style.mjs";
import { registerSocket, request, cards, cardOf, kindOf, handleAttempt, resolveActor } from "./store.mjs";
import { registerLore, onUserConnection } from "./lore.mjs";
import { openCard, openKind, refreshCards, openCards } from "./card.mjs";
import { openList, refreshList } from "./list.mjs";
import { controlHook, hudHook, wrapAction, openFromTargets } from "./entry.mjs";
import { readFacts } from "./facts.mjs";
import { buildSections } from "./sections.mjs";

let timeTimer = null;

Hooks.once("init", () => {
  game.settings.register(ID, "cards", { scope: "world", config: false, type: Object, default: {}, onChange: () => { refreshCards(); refreshList(); } });
  game.settings.register(ID, "takeOver", {
    name: "Open the card from PF2e's own Recall Knowledge", hint: "With one creature targeted, PF2e's Recall Knowledge action and PF2e HUD's Recall Knowledge button open this module's card instead of rolling on their own; with nothing targeted, PF2e HUD's button opens What we know. Hold Alt while clicking to roll the usual check instead.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  controlHook();
});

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
});

Hooks.on("userConnected", (user, connected) => { onUserConnection(user, connected); refreshCards(); });
Hooks.on("updateWorldTime", () => { if (timeTimer) return; timeTimer = setTimeout(() => { timeTimer = null; refreshCards({ clock: true }); }, 500); });
Hooks.on("renderChatMessageHTML", (message, html) => {
  const root = html instanceof HTMLElement ? html : html?.[0];
  for (const b of root?.querySelectorAll?.(`.${ID}-open`) ?? []) b.addEventListener("click", ev => { ev.preventDefault(); openKind(b.dataset.kind); });
  /* the GM whisper's Unlock (a critical-failure lock, rk-11) */
  for (const b of root?.querySelectorAll?.(`.${ID}-unlock`) ?? []) {
    if (!game.user.isGM) { b.remove(); continue; }
    b.addEventListener("click", async ev => { ev.preventDefault(); const r = await request("edit", { op: "unlock", kind: b.dataset.kind, key: b.dataset.key }); if (r?.ok) ui.notifications.info("Unlocked."); });
  }
});
