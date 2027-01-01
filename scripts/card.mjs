/* The card window: one per kind of creature, the full stat block with every unknown section blurred
 * (rk-2); clicking a section is the question. The bar at the bottom asks (character, skill, roll); a GM
 * also has the GM's tools, folded at the top of the card (rk-7, rk-8, rk-11). Players and GMs share the same window class. */
import { ID, esc, safeKey, loreName } from "./ids.mjs";
import { readFacts, headOf } from "./facts.mjs";
import { buildSections, SECTIONS, SECTION_KEYS, sectionName, sectionHint } from "./sections.mjs";
import { newCard, charState, sectionView, partyState, seenSections, lostLines, activeLie, lineKnown, likelihood, dcFor, stepWord, REST_SECONDS } from "./rules.mjs";
import { bySight, seenBits } from "./sight.mjs";
import { refreshList } from "./list.mjs";
import { cardOf, kindOf, request, recallSkills, assuranceSkills, assuranceTotal, baseDC, charKey, resolveActor, isCardable, offCards, cardOff, sourceOf, baseActorOf, refOf, refActor } from "./store.mjs";
import { rollCheck } from "./roll.mjs";
import { requestLore, cancelLore } from "./lore.mjs";
import { openingPlace, rememberPlace, mapLeft } from "./place.mjs";

const LIKE = {
  confident: { like: "Confident", tip: "More likely than not to succeed." },
  uncertain: { like: "Uncertain", tip: "Can succeed, but more likely not." },
  unfamiliar: { like: "Unfamiliar", tip: "Untrained, or not likely to succeed." },
};
/* crossed swords, not an eye: on a GM's card an eye says the party can see a section (0.4.1) */
const FOUGHT = `<i class="fa-solid fa-swords rk-fought" role="img" aria-label="Seen in a fight" data-tooltip="Seen in a fight"></i>`;
/* what the mark means, in words, under a player's card that has one (a tooltip needs a mouse) */
const FOUGHT_NOTE = `<p class="hint rk-note rk-seen-note"><i class="fa-solid fa-swords" inert></i> Seen in a fight</p>`;
const REDRAW_MS = 250;
const apps = new Map();   /* kind -> open window */
let toolsOpen = false;    /* the GM tools stay as the GM left them, from one card to the next */

export function openCards() { return [...apps.values()]; }
/* `clock`: a redraw for the world clock only happens when what the window shows about rests and
 * follow-up DCs changes; `changed`: the cards were written, and only a window whose own card changed draws again (0.4.0) */
export function refreshCards({ clock = false, changed = false } = {}) {
  for (const a of apps.values()) {
    if (clock && a.clockSig() === a.lastClockSig) continue;   /* a window being drawn right now counts too: it draws again after (0.4.1) */
    a.redrawSoon({ force: !changed });
  }
}

/* The creature behind an open window changed (its sheet, its items, its flags) or was deleted: read it
 * again; a creature the GM now keeps off the cards closes on players' pages (RK-10). */
const sameCreature = (a, b) => !!a && !!b && (a === b || (baseActorOf(a)?.id && baseActorOf(a)?.id === baseActorOf(b)?.id) || a.uuid === b.uuid);
let listTimer = null;
export function onActorChanged(actor, { deleted = false } = {}) {
  /* a creature kept off the cards leaves a player's open list too (the 0.2.0 review's finding 12); a burst redraws once */
  clearTimeout(listTimer);
  listTimer = setTimeout(() => { refreshList(); refreshAsking(); }, 300);
  for (const app of apps.values()) {
    if (app.moving || !sameCreature(app.actor, actor)) continue;   /* `moving`: the GM is giving it another card in this window, which moves there itself (0.4.1) */
    app.stale();
    if (deleted && (app.actor === actor || baseActorOf(app.actor)?.id === actor.id)) { app.actor = null; app.token = null; }
    /* a card opened from "What we know" doesn't go with a creature that uses another card now: it is drawn from what it still has (0.4.0) */
    if (app.actor && !app.follows && kindOf(app.actor, true) !== app.kind) { app.actor = null; app.token = null; }
    if (app.actor && !game.user.isGM && offCards(app.actor)) { app.close(); continue; }
    app.redrawSoon({ force: true, follow: true });
  }
}

/* An asking character levelled, trained, was renamed, or joined or left the party: a window draws again when its asking bar would read
 * differently. After the burst, when Foundry has worked the actors out again (0.4.0). */
function refreshAsking() {
  for (const app of apps.values()) if (app.drawnAsk !== undefined && app.drawnAsk !== app.askHTML(cardOf(app.kind) ?? newCard({}))) app.redrawSoon({ force: true });
}

/* Open the card for a token or actor (a GM, or a player with a target). */
export async function openCard({ token = null, actor = null, roller = null, statistic = null, kind = null } = {}) {
  actor = token?.actor ?? actor;
  if (!isCardable(actor)) { ui.notifications.warn("Target one creature to recall knowledge about it."); return null; }
  kind ??= kindOf(actor);
  return showApp({ kind, actor, token, roller, statistic, follows: true });
}

async function showApp({ kind, actor, token = null, roller = null, statistic = null, follows = false }) {   /* "What we know" and the chat button name the card itself: it doesn't follow */
  let app = apps.get(kind);
  if (!app) { app = new CardApp({ kind, actor, token }); apps.set(kind, app); }
  else { app.actor = actor; app.token = token; app.stale(); }
  app.follows = follows;
  if (roller) app.charId = roller.id;
  if (statistic) app.choice = `skill:${statistic}`;
  await app.render({ force: true });
  if (app.rendered && !apps.has(kind)) apps.set(kind, app);   /* it was closing when it was asked for again: its closing took it off the list (0.4.1) */
  app.redrawSoon({ force: !!app.actor && app.loreSeen === null });   /* the card, or the creature, changed while it was opening: nothing redraws a window that isn't up yet (R1) */
  app.bringToFront?.();
  return app;
}

/* The creature a card is drawn from: its world actor while that one uses this card, else its compendium entry when the card is that
 * entry's own (a shared card); never another card's entry (a renamed boss's card isn't drawn from the plain
 * creature it was made from, RK-3). Null when neither can be read on this page. */
export async function actorForCard(card, kind) {
  const r = await refActor(card, kind);
  if (r) return r;
  return card?.src && safeKey(card.src) === kind ? resolveActor(card.src).catch(() => null) : null;
}

export async function openKind(kind) {
  const card = cardOf(kind);
  if (!card) { ui.notifications.warn("That card was forgotten."); return null; }
  const actor = await actorForCard(card, kind);
  if ((actor && !isCardable(actor)) || (!game.user.isGM && cardOff(card))) { ui.notifications.warn("Target one creature to recall knowledge about it."); return null; }
  /* no sheet to read: the card as last seen, from what it kept (rk-6, kept for good) */
  return showApp({ kind, actor });
}

/* Who can ask: the party's characters (a GM: all of them; a player: their own); without a party, a
 * player's own characters, and for a GM every character a player owns (RK-11). Companions and familiars
 * outside the party aren't offered. */
function characters() {
  const party = (game.actors.party?.members ?? []).filter(a => a?.type === "character");
  const playerOwned = a => game.users.some(u => !u.isGM && a.testUserPermission(u, "OWNER"));
  let list = game.user.isGM
    ? (party.length ? [...party] : game.actors.filter(a => a.type === "character" && playerOwned(a)))
    : party.length ? party.filter(a => a.isOwner) : game.actors.filter(a => a.type === "character" && a.isOwner);
  for (const t of canvas?.tokens?.controlled ?? []) {
    const a = t.actor?.isToken ? game.actors.get(t.actor.token.actorId) ?? t.actor : t.actor;
    if (a?.type === "character" && a.isOwner && (!party.length || party.some(p => p.id === a.id)) && !list.some(x => x.id === a.id)) list.push(a);
  }
  return list.filter(Boolean);
}

function defaultChar(list) {
  const ctl = (canvas?.tokens?.controlled ?? []).map(t => t.actor?.id).find(id => list.some(a => a.id === id));
  return ctl ?? (list.some(a => a.id === game.user.character?.id) ? game.user.character.id : list[0]?.id ?? null);
}

const minutes = s => Math.max(1, Math.ceil(s / 60));

/* A GM edit through the active GM's page; a refusal, no answer or an error says so on screen (RK-13). */
async function gmRequest(data) {
  try {
    const r = await request("edit", data);
    if (!r?.ok) ui.notifications.warn(r?.text ?? "The GM's page refused that change.");
    return r;
  } catch (e) {
    console.error(`${ID} |`, e);
    ui.notifications.error("That change failed (the console says why).");
    return null;
  }
}

export class CardApp extends foundry.applications.api.ApplicationV2 {
  constructor({ kind, actor, token }) {
    super({ id: `${ID}-card-${kind}`, position: openingPlace("card", { left: mapLeft(), top: 48, width: 560, height: 640 }) });
    this.kind = kind; this.actor = actor; this.token = token;
    this.picked = null; this.charId = null; this.choice = null; this.message = null;
    this.busy = false; this.waitingLore = false; this.asPlayer = false; this.facts = null;
    this.toolsOpen = toolsOpen;
  }

  static DEFAULT_OPTIONS = { classes: [`${ID}-card`], window: { title: "Recall Knowledge", icon: "fa-solid fa-brain", resizable: true }, position: { width: 560, height: 640 } };

  /* Every redraw nobody at this window asked for comes through here (0.4.0): the first change draws at once, and what follows within
   * REDRAW_MS of it (a burst: a blow on six creatures, a turn's start) draws once at the end; never while the character list is open or a
   * button is held down, which a redraw would close or swallow. `force`: draw even when the card itself is as last drawn; `follow`: its
   * creature changed, so it may use another card now. */
  redrawSoon({ force = false, follow = false } = {}) {
    this.wants = { force: force || !!this.wants?.force, follow: follow || !!this.wants?.follow };
    if (!this.redrawTimer) this.redrawNow();
  }
  redrawLater() { this.redrawTimer ??= setTimeout(() => { this.redrawTimer = null; if (this.wants) this.redrawNow(); }, REDRAW_MS); }
  redrawNow() {
    /* not drawn yet, or closed: nothing to do. Foundry calls a window that is drawing again "not rendered" too: what changed meanwhile waits for it (0.4.1) */
    if (!this.rendered) {
      if (this.element && apps.get(this.kind) === this && (this.waits = (this.waits ?? 0) + 1) <= 40) { this.wants ??= {}; this.redrawLater(); } else this.wants = null;
      return;
    }
    this.waits = 0;
    if (this.inHand()) { this.wants ??= {}; this.redrawLater(); return; }
    if (!this.actor && !cardOf(this.kind)) { this.wants = null; this.close(); return; }   /* its creature is gone and nothing was kept: nothing to show (0.4.0) */
    /* a player's window about to be drawn from a creature kept off the cards, or from what was kept of one (0.4.2) */
    if (!this.actor && !game.user.isGM && cardOff(cardOf(this.kind))) { this.wants = null; this.close(); return; }
    const { force, follow } = this.wants ?? {};
    this.wants = null;
    if (!force && this.drawn === this.cardSig()) return;
    this.redrawLater();
    if (!follow || this.busy) { this.render(); return; }   /* a roll or a Lore question is out: it moves when that ends */
    this.follow().then(stay => { if (stay) this.render(); }).catch(e => console.error(`${ID} |`, e));
  }
  cardSig() { return JSON.stringify(cardOf(this.kind)); }
  /* the character list is open, or a button is being pressed. A browser that can't say whether a list is open: from the press that opens it
   * until a choice is made or it loses the focus */
  inHand() {
    const root = this.element, list = root?.querySelector?.("select[data-char]");
    if (root?.querySelector?.("button:active")) return true;
    if (!list) return false;
    try { return list.matches(":open"); } catch { return !!this.picking; }
  }

  get gmView() { return game.user.isGM && !this.asPlayer; }
  /* drawn from what the card kept: its creature's sheet can't be read on this page (RK-3) */
  get asSeen() { return !this.actor; }

  /* its creature changed: read it again. A reading already under way may be of the creature as it was (`reads`), so it isn't kept past its own drawing */
  stale() { this.facts = null; this.reads = (this.reads ?? 0) + 1; }

  async _renderHTML() {
    /* `sig` is the card this draws: it may be written again while the creature is read (R1) */
    const kept = cardOf(this.kind), sig = JSON.stringify(kept), card = kept ?? newCard({ name: this.actor?.name }), reads = this.reads;
    if (!this.actor) this.actor = await actorForCard(card, this.kind);
    if (!this.actor) {
      this.facts = { name: card.name, head: card.head };
      this.sections = seenSections(card, SECTIONS.map(([key, name]) => ({ key, name, lines: [] })));
      this.loreSeen = null;
    } else if (!this.facts || this.loreSeen !== (card.lore ?? "")) {
      this.facts = await readFacts(this.actor, { lore: card.lore });
      this.facts.head = headOf(this.facts);
      this.sections = buildSections(this.facts);
      this.loreSeen = this.reads === reads ? card.lore ?? "" : null;
    }
    this.lastClockSig = this.clockSig(card);
    this.drawn = sig;
    return `<div class="rk-wrap">${this.cardHTML(card)}${this.footHTML(card)}</div>`;
  }

  _replaceHTML(html, content) {
    const top = content.querySelector(".rk-card")?.scrollTop ?? 0;
    const skills = content.querySelector(".rk-choices")?.scrollTop ?? 0;
    const inSight = () => { const c = content.querySelector(".rk-card"), p = c?.querySelector(".rk-sec.rk-picked"); return !!p && p.getBoundingClientRect().bottom <= c.getBoundingClientRect().bottom + 1; };
    const seen = inSight();   /* the picked section, before the redraw */
    const opened = [...content.querySelectorAll("details[open]")].map(d => d.dataset.line);
    /* the GM's unsaved Lore and the caret survive a redraw (the clock redraws open cards) */
    const ta = content.querySelector("textarea[data-lore]");
    /* kept on the window, so "See it as the players do", which has no Lore box, doesn't lose it (0.2.2) */
    const draft = this.loreDirty ? { value: this.loreDraft ?? ta?.value ?? "", focus: !!ta && document.activeElement === ta, start: ta?.selectionStart, end: ta?.selectionEnd } : null;
    /* the box's own scroll and the height the GM dragged it to, kept the same way (0.4.0) */
    if (ta) this.loreBox = { top: ta.scrollTop, height: ta.style.height };
    /* and so does keyboard focus on any control (RK-19): found again by its data attributes */
    const act = content.contains(document.activeElement) && document.activeElement !== ta ? document.activeElement : null;
    const focusSel = act ? ["data-ask", "data-choice", "data-gm", "data-gm-tools", "data-char", "data-roll", "data-as-player", "data-kind-set", "data-off", "data-lore-save", "data-cancel-lore"].map(a => (act.hasAttribute(a) ? `[${a}${act.getAttribute(a) ? `="${CSS.escape(act.getAttribute(a))}"` : ""}]${act.dataset.sec ? `[data-sec="${CSS.escape(act.dataset.sec)}"]` : ""}${act.dataset.key ? `[data-key="${CSS.escape(act.dataset.key)}"]` : ""}` : null)).find(Boolean) ?? (act.matches("summary") && act.parentElement.dataset.line ? `details[data-line="${CSS.escape(act.parentElement.dataset.line)}"] > summary` : null) : null;
    content.innerHTML = html;
    for (const d of content.querySelectorAll("details")) if (opened.includes(d.dataset.line)) d.open = true;
    const nta = content.querySelector("textarea[data-lore]");
    if (draft && nta) { nta.value = draft.value; if (draft.focus) { nta.focus(); nta.setSelectionRange(draft.start, draft.end); } }
    if (nta && this.loreBox) { nta.style.height = this.loreBox.height; nta.scrollTop = this.loreBox.top; }
    /* the pressed control may be gone (Show becomes Hide): the picked section's ask button instead */
    if (focusSel) [focusSel, `[data-ask="${CSS.escape(this.picked ?? act?.dataset?.sec ?? "")}"]`, "[data-as-player]"].map(q => content.querySelector(q)).find(el => el && !el.disabled)?.focus({ preventScroll: true });
    const c = content.querySelector(".rk-card"); if (c) c.scrollTop = top;
    const s = content.querySelector(".rk-choices"); if (s) s.scrollTop = skills;
    /* the bar at the bottom grows with a pick or an answer: the section it is about stays in sight */
    const p = this.showPicked || (seen && !inSight()) ? content.querySelector(".rk-sec.rk-picked") : null; this.showPicked = false;
    if (p && c) {   /* only the card scrolls: scrollIntoView would move Foundry's page too when the window hangs off the screen */
      const box = c.getBoundingClientRect(), at = p.getBoundingClientRect(), up = at.top - box.top - 8, down = at.bottom - box.bottom;
      if (up < 0 || at.height > box.height) c.scrollTop += up; else if (down > 0) c.scrollTop += down;
    }
    this.wire(content);
  }

  _onPosition(position) { super._onPosition(position); rememberPlace(this, "card", position); }

  _onClose(options) { super._onClose(options); this.moving = false; if (apps.get(this.kind) === this) apps.delete(this.kind); if (this.waitingLore) cancelLore(); }

  /* ---- the card ---- */
  cardHTML(card) {
    const named = this.gmView || card.identified;
    const f = this.facts;
    const title = named ? f.name : "Unknown creature";
    const sub = named ? f.head || "" : "Level ?";
    const hint = this.asSeen ? "This creature's sheet is no longer here. This is what the party learned." : "";
    const body = `<div class="rk-card">${this.gmView ? this.gmToolsHTML(card) : ""}${this.sections.map(s => (this.gmView ? this.gmSection(card, s) : this.playerSection(card, s))).join("")}</div>`;
    return `<header class="rk-head"><h2>${esc(title)}</h2><span class="rk-sub">${esc(sub)}</span></header>${hint ? `<p class="hint rk-note">${esc(hint)}</p>` : ""}`
      + body + (!this.gmView && body.includes(FOUGHT) ? FOUGHT_NOTE : "");
  }

  /* `seen`: learned by watching it fight (0.4.0) */
  lineHTML(l, cls = "", seen = false) {
    const mark = seen ? ` ${FOUGHT}` : "";
    if (l.html) return `<details class="${cls}" data-line="${esc(l.id)}"><summary>${esc(l.text)}${mark}</summary><div class="rk-desc">${l.html}</div></details>`;
    return `<div class="rk-line ${cls}">${esc(l.text)}${mark}</div>`;
  }

  /* one section's frame: its name is the button that asks (RK-19: a section holds other controls, so it
   * isn't a button itself; clicking anywhere on it still asks); plain words when its sheet is gone and nothing can be asked (0.4.0). `mark`: the status's icon; `tools`: the GM's
   * Show and Hide, each in its own place at the right edge */
  sectionShell(s, status, body, { mark = "", tools = "", note = "" } = {}) {
    const hint = sectionHint(s.key);
    const picked = this.picked === s.key && !this.asSeen;
    const name = `<span class="rk-sec-name">${esc(s.name)}${hint && !this.gmView ? ` <span class="hint rk-sec-what">${esc(hint)}</span>` : ""}</span>`;   /* a GM reads what is in it below */
    return `<section class="rk-sec${picked ? " rk-picked" : ""}${this.asSeen ? " rk-plain" : ""}" data-sec="${s.key}"><div class="rk-sec-head">`
      + (this.asSeen ? `<div class="rk-ask">${name}</div>` : `<button type="button" class="rk-ask" data-ask="${s.key}" aria-pressed="${picked}" aria-label="Ask about ${esc(s.name)}${hint ? `: ${esc(hint)}` : ""}">${name}</button>`)
      + `<span class="rk-sec-status"${note ? ` data-tooltip="${esc(note)}"` : ""}>${mark}${esc(status)}</span>${tools}</div>${body}</section>`;
  }

  /* what the party sees of a section; drawn from the kept card, "partly known" comes from its counts */
  viewOf(card, s) {
    const v = sectionView(card, s);
    /* the kept lines are only the known ones, so "every line known" needs the kept count */
    if (this.asSeen && card.known?.[s.key] !== "all" && !v.lieLines) v.state = partyState(card, s.key, card.total?.[s.key] ?? null);
    /* and what was seen in part still shows (0.4.0) */
    if (this.asSeen && !v.lieLines && v.state !== "all") v.bits = seenBits(card, s.key);
    return v;
  }

  playerSection(card, s) {
    const v = this.viewOf(card, s);
    const eyed = l => this.lineHTML(l, "", bySight(card, s.key, l.id)), bits = (v.bits ?? []).map(l => this.lineHTML(l, "", true)).join("");
    const status = v.state === "all" ? "Known" : v.state !== "partial" ? "Unknown" : v.lines.some(l => !bySight(card, s.key, l.id)) ? "Partly known" : "Partly seen";
    const none = `<div class="rk-line">Nothing notable.</div>`;
    let body;
    if (v.lieLines) {
      const lines = v.lieLines.map(l => (l.id ? s.lines.find(x => x.id === l.id) : { text: l.text })).filter(Boolean);
      body = lines.map(l => this.lineHTML(l)).join("") || none;
      if (v.wrong) body += this.wrongHTML(s, v.wrong);
    } else if (v.state === "all") {
      body = (s.lines.length ? s.lines.map(eyed).join("") : none) + (v.wrong ? this.wrongHTML(s, v.wrong) : "");
    } else {
      body = v.lines.map(eyed).join("") + bits + `<div class="rk-smudge" aria-hidden="true"><i></i><i></i><i></i><i></i></div>` + (v.wrong ? this.wrongHTML(s, v.wrong) : "");
    }
    return this.sectionShell(s, status, body);
  }

  wrongHTML(s, lines) {
    let texts = lines.map(l => l.text).filter(Boolean);   /* the made-up lines; the true ones it kept show as they are */
    /* a lie that only left things out said there was nothing (more) to know: struck only when it did leave something out */
    const kept = new Set(lines.map(l => l.id).filter(Boolean));
    if (!texts.length && s.lines.some(l => !kept.has(l.id))) texts = [kept.size ? "Nothing more notable" : "Nothing notable"];
    return texts.map(t => `<div class="rk-wrong"><b>Turned out wrong:</b> <s>${esc(t)}</s></div>`).join("");
  }

  gmSection(card, s) {
    /* the party's state exactly as the player's card shows it (RK-5) */
    const state = this.asSeen ? partyState(card, s.key, card.total?.[s.key] ?? null) : partyState(card, s.key, s.lines.length, s.lines);
    const lie = card.lies?.[s.key];
    const active = activeLie(card, s.key);
    const [status, icon] = active ? ["Party believes a lie", "fa-solid fa-triangle-exclamation"] : state === "all" ? ["Shown to party", "fa-solid fa-eye"] : state === "partial" ? ["Partly shown", "fa-solid fa-circle-half-stroke"] : ["Hidden from party", "fa-solid fa-eye-slash"];
    let body = s.key === "lore" && !s.lines.length ? "" : s.lines.length ? s.lines.map(l => this.lineHTML(l, lineKnown(card, s.key, l.id) ? "rk-known" : "rk-hidden", bySight(card, s.key, l.id))).join("") : `<div class="rk-line ${state === "all" && !active ? "rk-known" : "rk-hidden"}">Nothing notable.</div>`;
    /* the sheet is gone: what the party hadn't learned isn't kept, which isn't "nothing" */
    const lost = this.asSeen && state !== "all" ? lostLines(card, s) : 0;
    if (lost) body = `${s.lines.length ? body : ""}<div class="rk-line rk-hidden">${lost === 1 ? "One line" : `${lost} lines`} the party hadn't learned went with the creature's sheet.</div>`;
    /* what the party has only seen part of, under the true lines, each range saying whether it is about this creature (0.4.0) */
    const bits = seenBits(card, s.key, this.asSeen ? null : this.facts);
    if (bits.length) body += bits.map(b => this.lineHTML({ ...b, text: `The party saw: ${b.text}` }, "rk-known", true)).join("");
    if (lie) {
      const lines = lie.lines.map(l => (l.id ? s.lines.find(x => x.id === l.id)?.text : l.text)).filter(Boolean);
      body += `<div class="rk-lie">${lie.wrong ? "Crossed out for the party" : `A lie the party believes, from ${esc(lie.by)}'s critical failure`}: ${esc(lines.join(" / ") || "Nothing notable.")}${lie.past?.length ? ` (struck through before: ${esc(lie.past.map(l => l.text).join(" / "))})` : ""} `
        + `<button type="button" data-gm="${lie.wrong ? "removeLie" : "crossLie"}" data-sec="${s.key}">${lie.wrong ? "Remove the crossed-out lines" : "Cross the lie out"}</button></div>`;
    }
    if (s.key === "lore") body += `<p class="hint rk-note">Your own lore for this kind of creature, one fact a line. Players learn it like any other section.</p><textarea data-lore aria-label="Lore">${esc(card.lore ?? "")}</textarea><div class="rk-gmbar"><button type="button" data-lore-save>Save the Lore</button></div>`;
    /* Hide whenever the party has anything there, lines learned one at a time included (RK-5) */
    const canHide = sectionAllOrSome(card, s.key);
    const canShow = card.known?.[s.key] !== "all" && !this.asSeen;   /* nothing to show without the creature's words */
    /* one press each, in fixed places: one that doesn't apply leaves its place empty */
    const tool = (on, op, label, words) => (on ? `<button type="button" class="rk-tool" data-gm="${op}" data-sec="${s.key}" data-tooltip="${words}" aria-label="${words}: ${esc(s.name)}">${label}</button>` : `<span class="rk-gap"></span>`);
    const tools = tool(canShow, "show", "Show", "Show the whole section to the party") + tool(canHide, "hide", "Hide", "Hide the whole section from the party");
    return this.sectionShell(s, status, body, { mark: `<i class="${icon}" inert></i> `, tools, note: state === "partial" && !active ? "The party knows the ticked lines; the grey ones are still hidden. Crossed swords mark what they saw in a fight." : "" });
  }

  /* ---- the asking side ---- */
  footHTML(card) {
    let out = "";
    if (game.user.isGM) {
      const all = SECTION_KEYS.every(k => card.known?.[k] === "all");
      const why = this.asSeen ? "This creature's sheet is no longer here, so there is nothing more to show." : all ? "The party already knows every section." : "Show every section to the party (a creature they already know)";
      out += `<div class="rk-gmfoot"><label class="rk-check"><input type="checkbox" data-as-player ${this.asPlayer ? "checked" : ""}> See it as the players do</label>`
        + (this.gmView ? `<span data-tooltip="${esc(why)}"><button type="button" data-gm="showAll" ${this.asSeen || all ? "disabled" : ""}>Show all to the party</button></span>` : "") + `</div>`;
    }
    this.drawnAsk = this.askHTML(card);
    return `<footer class="rk-foot">${out}${this.drawnAsk}</footer>`;
  }

  /* the last line of the asking bar: what to know on the left, the button always in the same corner */
  goHTML(words, label = "Roll", ready = false) {
    return `<div class="rk-gobar"><p class="hint rk-note">${words}</p><button type="button" class="rk-go" data-roll ${ready ? "" : "disabled"}>${esc(label)}</button></div>`;
  }

  askHTML(card) {
    const said = this.message ? `<p class="rk-result" role="status">${esc(this.message)}</p>` : "";
    /* no sheet, so nobody can roll: no button that could never work */
    if (this.asSeen) return `${said}<p class="hint rk-note">${SECTION_KEYS.every(k => card.known?.[k] === "all") ? "The party knows everything here." : "Nobody can ask about it now. Meet it again to ask more."}</p>`;
    if (!this.picked) return said + this.goHTML(`<span class="rk-lead" data-tooltip="A success shows the whole section to the party, and the creature's name. A critical success shows a little more.">Pick a section to ask about it. <i class="fa-solid fa-circle-info" inert></i></span>`);
    const list = characters();
    if (!list.some(a => a.id === this.charId)) this.charId = defaultChar(list);
    const roller = game.actors.get(this.charId);
    const as = list.length > 1 ? `<select data-char aria-label="Character">${list.map(a => `<option value="${a.id}" ${a.id === this.charId ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select>` : list.length ? `<b>${esc(list[0].name)}</b>` : "";
    let h = `${said}<div class="rk-asking"><span>Ask about <b>${esc(sectionName(this.picked))}</b>${as ? " as" : ""}</span>${as}</div>`;
    if (!list.length || !roller) return h + this.goHTML("You have no character to ask with.");
    const pickedSec = this.sections.find(s => s.key === this.picked);
    const known = pickedSec && sectionView(card, pickedSec).state === "all" ? "The party already has this section. Asking again only helps if you doubt it." : "";
    if (known) h += `<p class="hint rk-note">${known}</p>`;
    const st = charState(card, charKey(roller), game.time.worldTime);
    if (st.resting) return h + this.goHTML(`${esc(roller.name)} can't recall anything more about this creature until they rest (about ${minutes(st.restLeft)} more minute${minutes(st.restLeft) > 1 ? "s" : ""} of game time).`);
    if (st.exhausted) return h + this.goHTML(`${esc(roller.name)} has recalled all they can about this creature for now. After a rest (${REST_SECONDS / 60} minutes of game time) the DC is back to normal.`);
    const base = baseDC(this.actor);
    const dc = base == null ? null : dcFor(base, st.step);
    const name = slug => roller.skills?.[slug]?.label ?? slug;
    const skills = recallSkills(this.actor).map(slug => {
      const stat = roller.skills?.[slug];
      return { v: `skill:${slug}`, label: name(slug), go: `Roll ${name(slug)}`, ...(dc == null ? { like: "" } : LIKE[likelihood(stat?.mod ?? 0, dc, (stat?.rank ?? 0) >= 1)]) };
    });
    const lores = Object.values(roller.skills ?? {}).filter(s => s.lore).map(s => ({ v: `lore:${s.slug}`, label: loreName(s.label), go: game.users.activeGM?.isSelf ? "Rule on the Lore" : "Ask the GM", like: "GM decides", tip: "The GM says first whether this Lore applies." }));
    const assur = assuranceSkills(roller).filter(s => recallSkills(this.actor).includes(s)).map(s => ({ v: `assurance:${s}`, label: `Assurance (${name(s)})`, go: `Use Assurance (${name(s)})`, like: `Result ${assuranceTotal(roller, s)}` }));
    const choices = [...skills, ...assur, ...lores];
    const choice = choices.find(c => c.v === this.choice);
    if (!choice) this.choice = null;
    if (!choices.length) return h + this.goHTML(`No skill of ${esc(roller.name)} fits this creature.`);
    h += `<div class="rk-choices">${choices.map(c => `<button type="button" class="rk-choice" data-choice="${esc(c.v)}" aria-pressed="${c.v === this.choice}" ${c.tip && !(c.v === this.choice && c.v.startsWith("lore:")) ? `data-tooltip="${esc(c.tip)}"` : ""} ${this.busy ? "disabled" : ""}><span>${esc(c.label)}</span><span class="rk-like">${esc(c.like)}</span></button>`).join("")}</div>`;
    if (this.waitingLore) return h + this.goHTML(`Waiting for the GM to rule on the Lore… <button type="button" data-cancel-lore>Cancel</button>`, choice?.go);
    const words = !game.users.activeGM ? "Needs a GM online." : this.busy ? "Recalling…"
      : `${choice ? "" : "Pick a skill. "}${st.step ? `Asked before, so this DC is ${stepWord(st.step)}.` : choice?.v.startsWith("lore:") ? "The GM says first whether this Lore applies." : "The DC stays secret."}`;
    return h + this.goHTML(words, choice?.go, !!choice && !this.busy && !!game.users.activeGM);
  }

  gmToolsHTML(card) {
    const now = game.time.worldTime;
    const chars = Object.entries(card.chars ?? {});
    let h = "";
    /* counted exactly as the player's card shows it (RK-5) */
    const knownCount = this.sections.filter(s => (this.asSeen ? partyState(card, s.key, card.total?.[s.key] ?? null) : partyState(card, s.key, s.lines.length, s.lines)) === "all").length;
    const locked = chars.filter(([key]) => charState(card, key, now).crit).map(([key, ch]) => ch.name ?? key);
    const sum = [`${knownCount} of ${SECTIONS.length} sections known`, card.identified ? "" : "not identified", locked.length ? `${locked.join(", ")} locked out` : ""].filter(Boolean).join(", ");
    if (!chars.length) h += `<p class="hint rk-note">Nobody has tried yet.</p>`;
    for (const [key, ch] of chars) {
      const st = charState(card, key, now);
      const words = [st.crit ? "locked out by a critical failure" : null, st.resting ? `resting ${minutes(st.restLeft)} more min` : null, st.step ? `next try ${stepWord(st.step)}` : null].filter(Boolean);
      h += `<div class="rk-char"><span><b>${esc(ch.name ?? key)}</b>: ${esc(words.join(", ") || "free to try")}</span><div class="rk-gmbar">`
        + (st.crit ? `<button type="button" data-gm="unlock" data-key="${esc(key)}" data-tooltip="Until you do, every try of theirs fails and reads as an ordinary failure.">Unlock</button>` : "")
        + (st.resting && !st.crit ? `<button type="button" data-gm="endRest" data-key="${esc(key)}">End the rest</button>` : "")
        + (st.step ? `<button type="button" data-gm="resetTries" data-key="${esc(key)}" data-tooltip="Their next try is back at the normal DC.">Reset the DC</button>` : "")
        + `</div></div>`;
    }
    h += `<div class="rk-gmbar"><button type="button" data-gm="restAll" data-tooltip="On every card: ends each character's rest and puts their DCs back to normal. Locks stay.">Rest the party 10 minutes</button></div>`;
    /* which card this creature uses, and keeping it off the cards (only with its sheet) */
    if (!this.asSeen) {
      const own = this.actorFlag("kind") === "own";
      const src = sourceOf(this.actor);
      const srcName = src ? fromUuidSync(src, { strict: false })?.name : null;
      const shared = src && kindOf(this.actor) === safeKey(src);
      if (src) h += `<div class="rk-char"><span class="hint rk-note">${shared ? `This card is shared by every ${esc(srcName ?? "creature from the same compendium entry")}.` : src ? `${esc(this.actor.name)} has its own card${own ? "" : " (renamed from its compendium entry)"}.` : ""}</span><div class="rk-gmbar">`
        + (shared ? `<button type="button" data-kind-set="own">Give it its own card</button>` : src ? `<button type="button" data-kind-set="share">Use the shared ${esc(srcName ?? "compendium")} card</button>` : "")
        + `</div></div>`;
      h += `<label class="rk-check"><input type="checkbox" data-off ${offCards(this.actor) ? "checked" : ""}> Keep this creature off the cards <span class="hint rk-note">Players get no card for it.</span></label>`;
    }
    h += `<div class="rk-gmbar rk-apart"><button type="button" data-gm="forget"><i class="fa-solid fa-trash" inert></i> Forget this card</button></div>`;
    return `<details class="rk-tools" ${this.toolsOpen ? "open" : ""}><summary data-gm-tools><b>GM tools</b> <span class="rk-sub">${esc(sum)}</span></summary><div class="rk-toolbox">${h}</div></details>`;
  }

  /* ---- input ---- */
  wire(root) {
    const ask = key => { if (this.asSeen || (key === this.picked && (this.busy || this.message))) return;   /* Enter held on Roll goes on to the section's button: it must not wipe the answer (0.4.1) */
      this.picked = key; this.message = null; this.showPicked = true; this.render(); };
    const tools = root.querySelector("details.rk-tools");
    tools?.addEventListener("toggle", () => { this.toolsOpen = toolsOpen = tools.open; });
    for (const el of root.querySelectorAll("section.rk-sec[data-sec]")) {
      /* a click anywhere on a section asks, except on a control or an ability's text inside it */
      el.addEventListener("click", ev => { if (ev.target.closest("summary, details .rk-desc, .rk-gap, .rk-tools, button, textarea, input, select, a")) return; ask(el.dataset.sec); });
    }
    for (const b of root.querySelectorAll("[data-ask]")) b.addEventListener("click", ev => { ev.stopPropagation(); ask(b.dataset.ask); });
    root.querySelector("select[data-char]")?.addEventListener("change", ev => { this.picking = false; this.charId = ev.target.value; this.choice = null; this.message = null; this.render(); });
    const who = root.querySelector("select[data-char]");
    this.picking = false;
    for (const e of ["mousedown", "keydown"]) who?.addEventListener(e, ev => { this.picking = e === "mousedown" || [" ", "Enter", "ArrowDown", "ArrowUp"].includes(ev.key); });
    who?.addEventListener("blur", () => { this.picking = false; });
    for (const b of root.querySelectorAll("[data-choice]")) b.addEventListener("click", () => { this.choice = b.dataset.choice; this.render(); });
    root.querySelector("[data-roll]")?.addEventListener("click", ev => { this.roll(ev); });
    root.querySelector("[data-cancel-lore]")?.addEventListener("click", () => { cancelLore(); });
    root.querySelector("[data-as-player]")?.addEventListener("change", ev => { this.asPlayer = ev.target.checked; this.render(); });
    /* the second click of a double-click does nothing: the redraw may have put another button under the mouse (0.4.0) */
    const once = act => ev => { ev.stopPropagation(); if (ev.detail < 2) act(); };
    for (const b of root.querySelectorAll("[data-gm]")) b.addEventListener("click", once(() => this.gmEdit(b.dataset.gm, b.dataset)));
    root.querySelector("textarea[data-lore]")?.addEventListener("input", ev => { this.loreDirty = true; this.loreDraft = ev.target.value; });
    for (const b of root.querySelectorAll("[data-kind-set]")) b.addEventListener("click", once(() => this.setKind(b.dataset.kindSet)));
    root.querySelector("input[data-off]")?.addEventListener("change", ev => { this.setOff(ev.target.checked); });
    root.querySelector("[data-lore-save]")?.addEventListener("click", once(() => this.saveLore(root.querySelector("textarea[data-lore]")?.value ?? "")));
  }

  /* the token it was opened for while that token still exists, else the actor */
  targetUuid() { return this.actor ? (this.token && fromUuidSync(this.token.uuid, { strict: false }) ? this.token.uuid : null) ?? refOf(this.actor) : null; }
  actorFlag(f) { return baseActorOf(this.actor)?.getFlag?.(ID, f); }
  clockSig(card = cardOf(this.kind)) {
    const now = game.time.worldTime;
    return JSON.stringify(Object.keys(card?.chars ?? {}).map(k => { const s = charState(card, k, now); return [k, s.resting ? minutes(s.restLeft) : 0, s.step]; }));
  }
  img() { return this.token?.texture?.src ?? this.actor?.prototypeToken?.texture?.src ?? this.actor?.img; }

  async gmEdit(op, data) {
    if (op === "forget") {
      if (!cardOf(this.kind)) { ui.notifications.info("This creature has no card yet: nothing to forget."); return; }
      const name = cardOf(this.kind).name;
      const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: `Forget ${name}?`, icon: "fa-solid fa-trash" }, position: { width: 420 },
        content: `<p>Everything the party learned about <b>${esc(name)}</b> goes, with its lies, every lock and your Lore text. This can't be undone.</p>`,
        yes: { label: "Forget it", icon: "fa-solid fa-trash" }, no: { label: "Keep it" }, rejectClose: false,
      });
      if (!ok) return;
    }
    if (!(await this.follow())) return;
    await gmRequest({ op, kind: this.kind, key: data.key, sec: data.sec, targetUuid: this.targetUuid(), img: this.img() });
    this.redrawNow();   /* what the GM just did shows at once, also in the middle of a burst (R8a) */
  }
  /* a window opened for a creature (not for a card from "What we know") stays with the creature: renamed before its card's first use, it has
   * another card now, and the window moves there. False: it moved, and nothing was changed on the old one (0.2.2). */
  async follow() {
    if (!this.follows || !this.actor || kindOf(this.actor) === this.kind) return true;
    await this.moveTo();
    if (game.user.isGM) ui.notifications.info("This creature uses another card now; here it is.");
    return false;
  }

  /* the window closes and opens again on another card of its creature: the question, and unsaved Lore, move with it */
  async moveTo(kind) {
    const { token, actor, loreDirty, loreDraft } = this, keep = { asPlayer: this.asPlayer, picked: this.picked, charId: this.charId, choice: this.choice, message: this.message };
    await this.close();
    const app = await openCard({ token, actor, ...(kind ? { kind } : {}) });
    if (app) { Object.assign(app, keep, loreDirty ? { loreDirty, loreDraft } : {}); app.render(); }
    return app;
  }

  /* own card / share the compendium entry's: a flag on the world actor; the window reopens on the new card */
  async setKind(how) {
    const base = baseActorOf(this.actor);
    if (!base?.setFlag) return;
    this.moving = true;
    try {
      /* the GM's own choice is firm at once: a later first use must not settle it again (review round 2, N1) */
      /* `kindBy`: the GM chose it, so a copy keeps the choice too (review round 3, R3-1) */
      await base.update({ [`flags.${ID}.kind`]: how === "own" ? "own" : sourceOf(this.actor), [`flags.${ID}.kindAuto`]: false, [`flags.${ID}.kindBy`]: "gm" });
    } catch (e) { this.moving = false; console.error(`${ID} |`, e); ui.notifications.error("That change failed (the console says why)."); return; }
    await this.moveTo();
  }

  async setOff(on) {
    const base = baseActorOf(this.actor);
    if (!base?.setFlag) return;
    try { if (on) await base.setFlag(ID, "none", true); else await base.unsetFlag(ID, "none"); }
    catch (e) { console.error(`${ID} |`, e); ui.notifications.error("That change failed (the console says why)."); }
    this.render();
  }

  async saveLore(text) {
    if (!(await this.follow())) return;
    const r = await gmRequest({ op: "setLore", kind: this.kind, text, targetUuid: this.targetUuid(), img: this.img() });
    /* what was typed while the save was on its way is still unsaved (0.4.0) */
    if (r?.ok) { if ((this.loreDraft ?? text) === text) { this.loreDirty = false; this.loreDraft = null; } ui.notifications.info("Lore saved."); this.render(); }
  }

  async roll(ev) {
    if (this.busy || !this.choice || !this.picked || !this.actor) return;
    const roller = game.actors.get(this.charId);
    if (!roller) return;
    if (!game.users.activeGM) { this.message = "Recall Knowledge needs a GM online."; this.render(); return; }
    const [how, slug] = this.choice.split(":");
    const base = { targetUuid: this.targetUuid(), actorUuid: roller.uuid, section: this.picked, statistic: slug };
    this.busy = true; this.message = null; this.render();
    try {
      let res;
      if (how === "lore") {
        this.waitingLore = true; this.render();
        const { decision, requestId } = await requestLore({ roller, target: this.actor, targetUuid: base.targetUuid, slug, section: this.picked });
        this.waitingLore = false; this.render();   /* the ruling is in: no more "Waiting for the GM" */
        if (decision === "easy" || decision === "very-easy") {
          const r = await rollCheck({ roller, target: this.actor, slug, event: ev });
          res = r ? await request("attempt", { ...base, ...r, loreRequestId: requestId }) : { text: "The roll was cancelled." };
        } else res = { text: { declined: "The GM says that Lore doesn't apply here. Try another skill.", cancelled: "The Lore question was withdrawn.", unavailable: "No GM is online to rule on the Lore, or that Lore can't be used here." }[decision] ?? "No ruling." };
      } else if (how === "assurance") {
        res = await request("attempt", { ...base, assurance: true });
      } else {
        const r = await rollCheck({ roller, target: this.actor, slug, event: ev });
        res = r ? await request("attempt", { ...base, ...r }) : { text: "The roll was cancelled." };
      }
      this.message = res?.text ?? null; this.showPicked = true;
      if (res?.cardKind && res.cardKind !== this.kind) { await this.moveTo(res.cardKind); return; }
    } catch (e) {
      console.error(`${ID} |`, e);
      this.message = "The roll failed (the console says why).";
    } finally {
      this.busy = false; this.waitingLore = false;
      if (apps.get(this.kind) === this && (await this.follow())) this.render();   /* still open; "rendered" is false while it draws, too (0.4.1) */
    }
  }
}

/* the party has something in a section (known whole, lines one at a time, or a lie it believes) */
const sectionAllOrSome = (card, key) => card.known?.[key] === "all" || (Array.isArray(card.known?.[key]) && card.known[key].length > 0) || !!card.lies?.[key] || seenBits(card, key).length > 0;
