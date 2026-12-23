/* A Lore skill needs the GM's yes (GM Core: an applicable Lore is easy or very easy). The player's page
 * asks the active GM over the socket; the GM's popup answers No, Easy or Very easy; a yes is granted
 * once, for that character, skill and creature (store.mjs checks it when the try arrives).
 *
 * Adapted from PF2e Recall Knowledge Assistant 1.2.1's lore-approval.js and lore-decision-prompt.js
 * (https://github.com/gvach11/pf2e-recall-knowledge-assistant):
 *
 * MIT License
 *
 * Copyright (c) 2026 Vachna
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { ID, SOCKET, esc, loreName } from "./ids.mjs";
import { onSocket, resolveActor, kindOf, baseDC, grantLore, cardOf, charKey, mayAsk } from "./store.mjs";
import { charState, dcFor } from "./rules.mjs";
import { sectionName } from "./sections.mjs";
import { stepAside } from "./place.mjs";

let pending = null;            /* player side: the one request this page waits on */
let own = null;                /* GM side: this page's own question */
const open = new Map();        /* GM side: requestId -> { senderId, close } */

/* A question that opens by itself leaves the keyboard where it was: Foundry gives it to the window's first button, so an Enter meant for
 * the chat answered "It doesn't" (0.4.1). Foundry looks for the focus after this callback, so what is left is done once it has. */
function leaveKeyboard() {
  const before = document.activeElement;
  return a => {
    const now = a.element.contains(document.activeElement) ? before : document.activeElement;
    const was = now?.closest?.("dialog, .dialog") && now.tagName === "BUTTON" ? null : now;   /* a question just answered is closing */
    for (const b of a.element.querySelectorAll("[autofocus]")) b.removeAttribute("autofocus");
    setTimeout(() => {
      if (!a.element?.isConnected) return;
      if (a.element.contains(document.activeElement)) { if (was?.isConnected && was !== document.body) was.focus({ preventScroll: true }); else document.activeElement.blur(); }
      stepAside(a);
    });
  };
}

function prompt({ charName, loreLabel, section, targetName, img, easy, veryEasy }) {
  const { DialogV2 } = foundry.applications.api;
  let app = null, gone = false;
  const ready = leaveKeyboard();
  const decision = DialogV2.wait({
    id: `${ID}-lore-${foundry.utils.randomID()}`,
    window: { title: "Does this Lore apply?", icon: "fa-solid fa-book" },
    classes: [ID, `${ID}-lore`],
    content: `<div class="${ID}-lore-body">${img ? `<img src="${esc(img)}" alt="">` : ""}<p><b>${esc(charName)}</b> wants to use <b>${esc(loreLabel)}</b> to recall ${section === sectionName("identity") ? `what <b>${esc(targetName)}</b> is` : `the ${esc(section.toLowerCase())} of <b>${esc(targetName)}</b>`}.</p></div><p class="hint ${ID}-lore-how">Easy: it touches on this creature. Very easy: it is about just this kind of creature.</p>`,
    buttons: [
      { action: "declined", label: "It doesn't" },
      { action: "easy", label: `Easy (DC ${easy})` },
      { action: "very-easy", label: `Very easy (DC ${veryEasy})` },
    ],
    rejectClose: false,
    render: (ev, a) => { app = a; if (gone) a.close(); else ready(a); },   /* `gone`: withdrawn before it was drawn (0.4.1) */
  }).then(r => r ?? "declined");
  return { decision, close: () => { gone = true; app?.close(); } };
}

function promptData({ roller, target, slug, section }) {
  const card = cardOf(kindOf(target, true));
  const step = card ? charState(card, charKey(roller), game.time.worldTime).step : 0;
  return {
    charName: roller.name, loreLabel: loreName(roller.skills?.[slug]?.label ?? slug), section: sectionName(section), targetName: target.name,
    img: target.prototypeToken?.texture?.src ?? target.img,
    easy: dcFor(baseDC(target, "easy"), step), veryEasy: dcFor(baseDC(target, "very-easy"), step),
  };
}

/* Player (or GM) side: resolves "easy" | "very-easy" (with requestId) | "declined" | "cancelled" | "unavailable". */
export async function requestLore({ roller, target, targetUuid, slug, section }) {
  const gm = game.users.activeGM;
  if (!gm) return { decision: "unavailable" };
  const requestId = foundry.utils.randomID();
  if (gm.isSelf) {
    if (baseDC(target, "easy") == null) return { decision: "unavailable" };
    /* Cancel on the card, or closing it, closes this page's own popup too (0.2.2: it did nothing for a GM asking) */
    cancelLore();
    const p = prompt(promptData({ roller, target, slug, section })), mine = own = { close: p.close, withdrawn: false };
    const d = await p.decision;
    if (own === mine) own = null;
    if (mine.withdrawn) return { decision: "cancelled" };
    if (d === "easy" || d === "very-easy") grantLore(requestId, { userId: game.user.id, actorUuid: roller.uuid, slug, kind: kindOf(target, true), ease: d });
    return { decision: d, requestId };
  }
  cancelLore();
  /* no ruling in 5 minutes: the question lapses (the GM's page may have closed its popup) */
  const decision = new Promise(resolve => { pending = { requestId, gmId: gm.id, resolve, timer: setTimeout(() => { if (pending?.requestId === requestId) { pending = null; game.socket.emit(SOCKET, { type: "loreCancel", requestId }); resolve("unavailable"); } }, 300000) }; });
  game.socket.emit(SOCKET, { type: "loreRequest", requestId, actorUuid: roller.uuid, targetUuid, slug, section });
  return { decision: await decision, requestId };
}

export function cancelLore() {
  if (own) { const o = own; own = null; o.withdrawn = true; o.close(); }
  if (!pending) return;
  game.socket.emit(SOCKET, { type: "loreCancel", requestId: pending.requestId });
  const p = pending; pending = null; clearTimeout(p.timer); p.resolve("cancelled");
}
/* the GM asked left or reloaded (its popup is gone), or another GM took over: the question lapses, and the
 * GM asked (if still there) is told, so its popup closes (RK-14) */
export function onUserConnection(user, connected) {
  /* the player who asked is gone: nobody waits for the ruling (0.4.1) */
  if (!connected) for (const [id, e] of open) if (e.senderId === user?.id) { open.delete(id); e.close(); }
  if (pending && ((user?.id === pending.gmId && !connected) || game.users.activeGM?.id !== pending.gmId)) {
    const p = pending; pending = null; clearTimeout(p.timer);
    game.socket.emit(SOCKET, { type: "loreCancel", requestId: p.requestId });
    p.resolve("unavailable");
  }
}

export function registerLore() {
  onSocket("loreReply", (msg, senderId) => {
    if (!pending || msg.userId !== game.user.id || msg.requestId !== pending.requestId) return;
    if (senderId !== game.users.activeGM?.id) return;
    if (!["easy", "very-easy", "declined", "unavailable"].includes(msg.decision)) return;
    const p = pending; pending = null; clearTimeout(p.timer); p.resolve(msg.decision);
  });
  onSocket("loreCancel", (msg, senderId) => {
    const e = open.get(msg.requestId);
    if (!e || e.senderId !== senderId) return;
    open.delete(msg.requestId); e.close();
  });
  onSocket("loreRequest", async (msg, senderId) => {
    if (!game.users.activeGM?.isSelf) return;
    const refuse = () => { game.socket.emit(SOCKET, { type: "loreReply", requestId: msg.requestId, userId: senderId, decision: "unavailable" }); };
    try {
      const sender = game.users.get(senderId);
      const roller = await resolveActor(msg.actorUuid);
      const target = await resolveActor(msg.targetUuid);
      if (!sender || !roller?.testUserPermission(sender, "OWNER") || !target) { refuse(); return; }
      if (roller.skills?.[msg.slug]?.lore !== true) { refuse(); return; }
      /* the same test as a try: a creature with a card for that player, a token not hidden (RKS-6), and a
       * creature with a Lore DC at all (RK-14: no "Easy (DC 0)") */
      if (!mayAsk(target, msg.targetUuid, sender)) { refuse(); return; }
      if (baseDC(target, "easy") == null) { refuse(); return; }
      /* one open question per player: a new one closes the older popup (RKS-6) */
      for (const [id, e] of open) if (e.senderId === senderId) { open.delete(id); e.close(); }
      const p = prompt(promptData({ roller, target, slug: msg.slug, section: msg.section }));
      open.set(msg.requestId, { senderId, close: p.close });
      const d = await p.decision;
      if (!open.delete(msg.requestId)) return;   /* withdrawn: its popup closing is no ruling */
      if (d === "easy" || d === "very-easy") grantLore(msg.requestId, { userId: senderId, actorUuid: roller.uuid, slug: msg.slug, kind: kindOf(target, true), ease: d });
      game.socket.emit(SOCKET, { type: "loreReply", requestId: msg.requestId, userId: senderId, decision: d });
    } catch (e) {
      /* an error answers at once, never a 5-minute wait (RK-14) */
      console.error(`${ID} |`, e);
      open.delete(msg.requestId);
      refuse();
    }
  });
}
