/* The card window: one per kind of creature, the full stat block with every unknown section blurred
 * (rk-2); clicking a section is the question. The right side asks (character, skill, roll) and, for a
 * GM, holds the GM's tools (rk-7, rk-8, rk-11). Players and GMs share the same window class. */
import { ID, esc, safeKey } from "./ids.mjs";
import { readFacts, headOf } from "./facts.mjs";
import { buildSections, SECTIONS, sectionName, sectionHint } from "./sections.mjs";
import { newCard, charState, sectionView, partyState, seenSections, lostLines, activeLie, lineKnown, likelihood, dcFor, STEP_WORDS, STEPS, REST_SECONDS } from "./rules.mjs";
import { refreshList } from "./list.mjs";
import { cardOf, kindOf, request, recallSkills, assuranceSkills, assuranceTotal, baseDC, charKey, resolveActor, isCardable, offCards, sourceOf, baseActorOf, refOf } from "./store.mjs";
import { rollCheck } from "./roll.mjs";
import { requestLore, cancelLore } from "./lore.mjs";

const LIKE = { confident: "Confident", uncertain: "Uncertain", unfamiliar: "Unfamiliar" };
const apps = new Map();   /* kind -> open window */

export function openCards() { return [...apps.values()]; }
/* `clock`: a redraw for the world clock only happens when what the window shows about rests and
 * follow-up DCs changes (a redraw closes an open dropdown) */
export function refreshCards({ clock = false } = {}) {
  for (const a of apps.values()) {
    if (!a.rendered) continue;
    if (clock) { const sig = a.clockSig(); if (sig === a.lastClockSig) continue; }
    a.render();
  }
}

/* The creature behind an open window changed (its sheet, its items, its flags) or was deleted: read it
 * again; a creature the GM now keeps off the cards closes on players' pages (RK-10). */
const sameCreature = (a, b) => !!a && !!b && (a === b || (baseActorOf(a)?.id && baseActorOf(a)?.id === baseActorOf(b)?.id) || a.uuid === b.uuid);
let listTimer = null;
export function onActorChanged(actor, { deleted = false } = {}) {
  /* a creature kept off the cards leaves a player's open list too (the 0.2.0 review's finding 12); a burst redraws once */
  clearTimeout(listTimer);
  listTimer = setTimeout(refreshList, 300);
  for (const app of apps.values()) {
    if (!sameCreature(app.actor, actor)) continue;
    app.facts = null;
    if (deleted && (app.actor === actor || baseActorOf(app.actor)?.id === actor.id)) { app.actor = null; app.token = null; }
    if (app.actor && !game.user.isGM && offCards(app.actor)) { app.close(); continue; }
    /* a burst of changes (a turn's start, an effect running out) redraws once */
    clearTimeout(app.changeTimer);
    app.changeTimer = setTimeout(() => { if (!app.rendered) return; if (app.busy) { app.render(); return; } /* a roll or a Lore question is out: it moves when that ends */ app.follow().then(stay => { if (stay) app.render(); }).catch(e => console.error(`${ID} |`, e)); }, 300);
  }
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
  else { app.actor = actor; app.token = token; app.facts = null; }
  app.follows = follows;
  if (roller) app.charId = roller.id;
  if (statistic) app.choice = `skill:${statistic}`;
  await app.render({ force: true });
  app.bringToFront?.();
  return app;
}

/* The creature a card is drawn from: its world actor, else its compendium entry when the card is that
 * entry's own (a shared card); never another card's entry (a renamed boss's card isn't drawn from the plain
 * creature it was made from, RK-3). Null when neither can be read on this page. */
export async function actorForCard(card, kind) {
  const r = card?.ref ? await resolveActor(card.ref) : null;
  if (r) return r;
  return card?.src && safeKey(card.src) === kind ? resolveActor(card.src).catch(() => null) : null;
}

export async function openKind(kind) {
  const card = cardOf(kind);
  if (!card) { ui.notifications.warn("That card was forgotten."); return null; }
  const actor = await actorForCard(card, kind);
  if (actor && !isCardable(actor)) { ui.notifications.warn("Target one creature to recall knowledge about it."); return null; }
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

class CardApp extends foundry.applications.api.ApplicationV2 {
  constructor({ kind, actor, token }) {
    super({ id: `${ID}-card-${kind}` });
    this.kind = kind; this.actor = actor; this.token = token;
    this.picked = null; this.charId = null; this.choice = null; this.message = null;
    this.busy = false; this.waitingLore = false; this.asPlayer = false; this.facts = null;
  }

  static DEFAULT_OPTIONS = { classes: [`${ID}-card`], window: { title: "Recall Knowledge", icon: "fa-solid fa-brain", resizable: true }, position: { width: 900, height: 720 } };

  get gmView() { return game.user.isGM && !this.asPlayer; }
  /* drawn from what the card kept: its creature's sheet can't be read on this page (RK-3) */
  get asSeen() { return !this.actor; }

  async _renderHTML() {
    const card = cardOf(this.kind) ?? newCard({ name: this.actor?.name });
    if (!this.actor) this.actor = await actorForCard(card, this.kind);
    if (!this.actor) {
      this.facts = { name: card.name, head: card.head };
      this.sections = seenSections(card, SECTIONS.map(([key, name]) => ({ key, name, lines: [] })));
      this.loreSeen = null;
    } else if (!this.facts || this.loreSeen !== (card.lore ?? "")) {
      this.facts = await readFacts(this.actor, { lore: card.lore });
      this.facts.head = headOf(this.facts);
      this.sections = buildSections(this.facts);
      this.loreSeen = card.lore ?? "";
    }
    this.lastClockSig = this.clockSig();
    return `<div class="rk-wrap">${this.cardHTML(card)}<aside class="rk-side">${this.sideHTML(card)}</aside></div>`;
  }

  _replaceHTML(html, content) {
    const top = content.querySelector(".rk-card")?.scrollTop ?? 0;
    const side = content.querySelector(".rk-side")?.scrollTop ?? 0;
    const opened = [...content.querySelectorAll("details[open]")].map(d => d.dataset.line);
    /* the GM's unsaved Lore and the caret survive a redraw (the clock redraws open cards) */
    const ta = content.querySelector("textarea[data-lore]");
    /* kept on the window, so "See it as the players do", which has no Lore box, doesn't lose it (0.2.2) */
    const draft = this.loreDirty ? { value: this.loreDraft ?? ta?.value ?? "", focus: !!ta && document.activeElement === ta, start: ta?.selectionStart, end: ta?.selectionEnd } : null;
    /* and so does keyboard focus on any control (RK-19): found again by its data attributes */
    const act = content.contains(document.activeElement) && document.activeElement !== ta ? document.activeElement : null;
    const focusSel = act ? ["data-ask", "data-choice", "data-gm", "data-char", "data-roll", "data-as-player", "data-kind-set", "data-off", "data-lore-save", "data-cancel-lore"].map(a => (act.hasAttribute(a) ? `[${a}${act.getAttribute(a) ? `="${CSS.escape(act.getAttribute(a))}"` : ""}]${act.dataset.sec ? `[data-sec="${CSS.escape(act.dataset.sec)}"]` : ""}${act.dataset.key ? `[data-key="${CSS.escape(act.dataset.key)}"]` : ""}` : null)).find(Boolean) : null;
    content.innerHTML = html;
    for (const d of content.querySelectorAll("details")) if (opened.includes(d.dataset.line)) d.open = true;
    const nta = content.querySelector("textarea[data-lore]");
    if (draft && nta) { nta.value = draft.value; if (draft.focus) { nta.focus(); nta.setSelectionRange(draft.start, draft.end); } }
    /* the pressed control may be gone (Show becomes Hide): the picked section's ask button instead */
    if (focusSel) (content.querySelector(focusSel) ?? content.querySelector(`[data-ask="${CSS.escape(this.picked ?? act?.dataset?.sec ?? "")}"]`))?.focus({ preventScroll: true });
    const c = content.querySelector(".rk-card"); if (c) c.scrollTop = top;
    const s = content.querySelector(".rk-side"); if (s) s.scrollTop = side;
    this.wire(content);
  }

  _onClose(options) { super._onClose(options); if (apps.get(this.kind) === this) apps.delete(this.kind); if (this.waitingLore) cancelLore(); }

  /* ---- the card ---- */
  cardHTML(card) {
    const named = this.gmView || card.identified;
    const f = this.facts;
    const title = named ? f.name : "Unknown creature";
    const sub = named ? f.head || "" : "Level ?";
    const hint = this.asSeen ? "This creature's sheet is no longer here: the card shows what the party learned, as last seen."
      : this.gmView ? "GM view: everything shows. A tick marks what the party knows; grey lines are still hidden from them." : "Click a blurred section to ask about it.";
    return `<div class="rk-card"><div class="rk-head"><h1>${esc(title)}</h1><span>${esc(sub)}</span></div><p class="rk-hint">${esc(hint)}</p>`
      + `${this.sections.map(s => (this.gmView ? this.gmSection(card, s) : this.playerSection(card, s))).join("")}</div>`;
  }

  lineHTML(l, cls = "") {
    if (l.html) return `<details class="${cls}" data-line="${esc(l.id)}"><summary>${esc(l.text)}</summary><div class="rk-desc">${l.html}</div></details>`;
    return `<div class="rk-line ${cls}">${esc(l.text)}</div>`;
  }

  /* one section's frame: its name is the button that asks (RK-19: a section holds other controls, so it
   * isn't a button itself; clicking anywhere on it still asks) */
  sectionShell(s, status, body) {
    const hint = sectionHint(s.key);
    const picked = this.picked === s.key;
    return `<section class="rk-sec${picked ? " rk-picked" : ""}" data-sec="${s.key}">`
      + `<div class="rk-sec-head"><button type="button" class="rk-ask" data-ask="${s.key}" aria-pressed="${picked}" aria-label="Ask about ${esc(s.name)}${hint ? `: ${esc(hint)}` : ""}">`
      + `<span class="rk-sec-name">${esc(s.name)}${hint ? ` <span class="rk-sec-what">${esc(hint)}</span>` : ""}</span></button>`
      + `<span class="rk-sec-status">${esc(status)}</span></div>${body}</section>`;
  }

  /* what the party sees of a section; drawn from the kept card, "partly known" comes from its counts */
  viewOf(card, s) {
    const v = sectionView(card, s);
    /* the kept lines are only the known ones, so "every line known" needs the kept count */
    if (this.asSeen && card.known?.[s.key] !== "all" && !v.lieLines) v.state = partyState(card, s.key, card.total?.[s.key] ?? null);
    return v;
  }

  playerSection(card, s) {
    const v = this.viewOf(card, s);
    const status = v.state === "all" ? "Known" : v.state === "partial" ? "Partly known" : "Unknown";
    const none = `<div class="rk-line">Nothing notable.</div>`;
    let body;
    if (v.lieLines) {
      const lines = v.lieLines.map(l => (l.id ? s.lines.find(x => x.id === l.id) : { text: l.text })).filter(Boolean);
      body = lines.length ? lines.map(l => this.lineHTML(l)).join("") : none;
      if (v.wrong) body += this.wrongHTML(s, v.wrong);
    } else if (v.state === "all") {
      body = (s.lines.length ? s.lines.map(l => this.lineHTML(l)).join("") : none) + (v.wrong ? this.wrongHTML(s, v.wrong) : "");
    } else {
      body = v.lines.map(l => this.lineHTML(l)).join("") + `<div class="rk-smudge" aria-hidden="true"><div style="width:92%"></div><div style="width:74%"></div></div>` + (v.wrong ? this.wrongHTML(s, v.wrong) : "");
    }
    return this.sectionShell(s, status, body);
  }

  wrongHTML(s, lines) {
    let texts = lines.map(l => l.text).filter(Boolean);   /* the made-up lines; the true ones it kept show as they are */
    /* a lie that only left things out said there was nothing (more) to know: struck only when it did leave something out */
    const kept = new Set(lines.map(l => l.id).filter(Boolean));
    if (!texts.length && s.lines.some(l => !kept.has(l.id))) texts = [kept.size ? "Nothing more notable" : "Nothing notable"];
    return texts.map(t => `<div class="rk-wrong"><s>${esc(t)}</s> turned out wrong</div>`).join("");
  }

  gmSection(card, s) {
    /* the party's state exactly as the player's card shows it (RK-5) */
    const state = this.asSeen ? partyState(card, s.key, card.total?.[s.key] ?? null) : partyState(card, s.key, s.lines.length, s.lines);
    const lie = card.lies?.[s.key];
    const active = activeLie(card, s.key);
    const status = active ? "Party believes a lie" : state === "all" ? "Party knows" : state === "partial" ? "Party knows part" : "Hidden from party";
    let body = s.lines.length ? s.lines.map(l => this.lineHTML(l, lineKnown(card, s.key, l.id) ? "rk-known" : "rk-hidden")).join("") : `<div class="rk-line ${state === "all" ? "rk-known" : "rk-hidden"}">Nothing notable.</div>`;
    /* the sheet is gone: what the party hadn't learned isn't kept, which isn't "nothing" */
    const lost = this.asSeen && state !== "all" ? lostLines(card, s) : 0;
    if (lost) body = `${s.lines.length ? body : ""}<div class="rk-line rk-hidden">${lost === 1 ? "One line" : `${lost} lines`} the party hadn't learned went with the creature's sheet.</div>`;
    if (lie) {
      const lines = lie.lines.map(l => (l.id ? s.lines.find(x => x.id === l.id)?.text : l.text)).filter(Boolean);
      body += `<div class="rk-lie">${lie.wrong ? "Crossed out for the party (turned out wrong)" : `The party believes (a lie from ${esc(lie.by)}'s critical failure)`}: ${esc(lines.join(" / ") || "Nothing notable.")}${lie.past?.length ? ` (struck through before: ${esc(lie.past.map(l => l.text).join(" / "))})` : ""} `
        + `<button type="button" class="rk-small" data-gm="clearLie" data-sec="${s.key}">${lie.wrong ? "Remove the crossed-out lines" : "Cross the lie out"}</button></div>`;
    }
    if (s.key === "lore") body += `<textarea data-lore aria-label="Lore" placeholder="Your own lore for this kind of creature: one fact a line. Players learn it like any other section.">${esc(card.lore ?? "")}</textarea><div class="rk-gmbar"><button type="button" class="rk-small" data-lore-save>Save the Lore</button></div>`;
    /* Hide whenever the party has anything there, lines learned one at a time included (RK-5) */
    const canHide = sectionAllOrSome(card, s.key);
    const canShow = card.known?.[s.key] !== "all" && !this.asSeen;   /* nothing to show without the creature's words */
    body += `<div class="rk-gmbar">${canShow ? `<button type="button" class="rk-small" data-gm="show" data-sec="${s.key}">Show to the party</button>` : ""}`
      + `${canHide ? `<button type="button" class="rk-small" data-gm="hide" data-sec="${s.key}">Hide from the party</button>` : ""}</div>`;
    return this.sectionShell(s, status, body);
  }

  /* ---- the asking side ---- */
  sideHTML(card) {
    let out = `<h2>Recall Knowledge</h2>`;
    if (game.user.isGM) out += `<label class="rk-check"><input type="checkbox" data-as-player ${this.asPlayer ? "checked" : ""}> See it as the players do</label>`;
    out += `<div class="rk-box">${this.askHTML(card)}</div>`;
    if (this.message) out += `<div class="rk-box rk-result" role="status">${esc(this.message)}</div>`;
    if (this.gmView) out += this.gmToolsHTML(card);
    return out;
  }

  askHTML(card) {
    if (this.asSeen) return `<p>This creature's sheet is no longer here, so nobody can ask about it now. Meet it again to ask more.</p>`;
    if (!this.picked) return `<p>Pick a section on the card. That section is your question.</p><p class="rk-muted">A success shows the whole section to the party (and its name); a critical success a little more.</p>`;
    const list = characters();
    if (!list.some(a => a.id === this.charId)) this.charId = defaultChar(list);
    const roller = game.actors.get(this.charId);
    let h = `<p>Asking about: <b>${esc(sectionName(this.picked))}</b>${sectionHint(this.picked) ? ` (${esc(sectionHint(this.picked))})` : ""}</p>`;
    const pickedSec = this.sections.find(s => s.key === this.picked);
    if (pickedSec && sectionView(card, pickedSec).state === "all") h += `<p class="rk-muted">The party already has this section. Asking again only helps if you doubt it.</p>`;
    if (!list.length) return h + `<p>You have no character to ask with.</p>`;
    h += `<select data-char aria-label="Character">${list.map(a => `<option value="${a.id}" ${a.id === this.charId ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select>`;
    if (!roller) return h;
    const st = charState(card, charKey(roller), game.time.worldTime);
    if (st.resting) return h + `<p>${esc(roller.name)} can't recall anything more about this creature until they rest (about ${minutes(st.restLeft)} more minute${minutes(st.restLeft) > 1 ? "s" : ""} of game time).</p>`;
    if (st.exhausted) return h + `<p>${esc(roller.name)} has recalled all they can about this creature for now. After a rest (${REST_SECONDS / 60} minutes of game time) the DC is back to normal.</p>`;
    const base = baseDC(this.actor);
    const dc = base == null ? null : dcFor(base, st.step);
    const skills = recallSkills(this.actor).map(slug => {
      const stat = roller.skills?.[slug];
      return { v: `skill:${slug}`, label: stat?.label ?? slug, like: dc == null ? "" : LIKE[likelihood(stat?.mod ?? 0, dc, (stat?.rank ?? 0) >= 1)] };
    });
    const lores = Object.values(roller.skills ?? {}).filter(s => s.lore).map(s => ({ v: `lore:${s.slug}`, label: s.label, like: "GM decides" }));
    const assur = assuranceSkills(roller).filter(s => recallSkills(this.actor).includes(s)).map(s => ({ v: `assurance:${s}`, label: `Assurance (${roller.skills?.[s]?.label ?? s})`, like: `result ${assuranceTotal(roller, s)}` }));
    const choices = [...skills, ...assur, ...lores];
    if (!choices.some(c => c.v === this.choice)) this.choice = null;
    h += `<p class="rk-muted">${st.step ? `This try is ${esc(STEP_WORDS[Math.min(st.step, STEPS.length - 1)])}.` : "The DC stays secret; the skills say how sure you feel."}</p>`;
    h += `<div class="rk-choices">${choices.map(c => `<button type="button" class="rk-choice ${c.v === this.choice ? "rk-on" : ""}" data-choice="${esc(c.v)}" aria-pressed="${c.v === this.choice}"><span>${esc(c.label)}</span><span class="rk-like">${esc(c.like)}</span></button>`).join("") || `<p>No skill of ${esc(roller.name)} fits this creature.</p>`}</div>`;
    if (this.waitingLore) h += `<p>Waiting for the GM to rule on the Lore… <button type="button" class="rk-small" data-cancel-lore>Cancel</button></p>`;
    h += `<button type="button" class="rk-go" data-roll ${!this.choice || this.busy || !game.users.activeGM ? "disabled" : ""}>${this.busy ? "Recalling…" : "Recall Knowledge"}</button>`;
    if (!game.users.activeGM) h += `<p class="rk-muted">Needs a GM online.</p>`;
    return h;
  }

  gmToolsHTML(card) {
    const now = game.time.worldTime;
    const chars = Object.entries(card.chars ?? {});
    let h = `<div class="rk-box"><p><b>GM tools</b></p>`;
    /* counted exactly as the player's card shows it (RK-5) */
    const knownCount = this.sections.filter(s => (this.asSeen ? partyState(card, s.key, card.total?.[s.key] ?? null) : partyState(card, s.key, s.lines.length, s.lines)) === "all").length;
    h += `<p class="rk-muted">The party knows ${knownCount} of ${SECTIONS.length} sections${card.identified ? " and the creature's name" : "; it isn't identified yet"}.</p>`;
    if (!chars.length) h += `<p class="rk-muted">Nobody has tried yet.</p>`;
    for (const [key, ch] of chars) {
      const st = charState(card, key, now);
      const words = [st.crit ? "critical-failure lock (their tries read as failures)" : null, st.resting ? `resting, about ${minutes(st.restLeft)} min left` : null, st.step ? `next try ${STEP_WORDS[Math.min(st.step, STEPS.length - 1)]}` : null].filter(Boolean);
      h += `<div class="rk-char"><span><b>${esc(ch.name ?? key)}</b>: ${esc(words.join("; ") || "free to try")}</span><div class="rk-gmbar">`
        + (st.crit ? `<button type="button" class="rk-small" data-gm="unlock" data-key="${esc(key)}">Unlock</button>` : "")
        + (st.resting && !st.crit ? `<button type="button" class="rk-small" data-gm="endRest" data-key="${esc(key)}">End the rest</button>` : "")
        + (st.step ? `<button type="button" class="rk-small" data-gm="resetTries" data-key="${esc(key)}">Back to the normal DC</button>` : "")
        + `</div></div>`;
    }
    h += `<div class="rk-gmbar">${this.asSeen ? "" : `<button type="button" class="rk-small" data-gm="showAll">Show everything (a creature they know)</button>`}<button type="button" class="rk-small" data-gm="restAll">The party rests 10 minutes (every card)</button></div>`;
    /* which card this creature uses, and keeping it off the cards (only with its sheet) */
    if (!this.asSeen) {
      const own = this.actorFlag("kind") === "own";
      const src = sourceOf(this.actor);
      const srcName = src ? fromUuidSync(src, { strict: false })?.name : null;
      const shared = src && kindOf(this.actor) === safeKey(src);
      h += `<p class="rk-muted">${shared ? `This card is shared by every ${esc(srcName ?? "creature from the same compendium entry")}.` : src ? `${esc(this.actor.name)} has its own card${own ? "" : " (renamed from its compendium entry)"}.` : "This creature has its own card."}</p><div class="rk-gmbar">`
        + (shared ? `<button type="button" class="rk-small" data-kind-set="own">Give it its own card</button>` : src ? `<button type="button" class="rk-small" data-kind-set="share">Share the ${esc(srcName ?? "compendium")} card</button>` : "")
        + `</div><label class="rk-check"><input type="checkbox" data-off ${offCards(this.actor) ? "checked" : ""}> Keep it off the cards (disguised or secret: players get no card for it)</label>`;
    }
    h += `<div class="rk-gmbar"><button type="button" class="rk-small" data-gm="forget">Forget this card</button></div></div>`;
    return h;
  }

  /* ---- input ---- */
  wire(root) {
    const ask = key => { this.picked = key; this.message = null; this.render(); };
    for (const el of root.querySelectorAll("section.rk-sec[data-sec]")) {
      /* a click anywhere on a section asks, except on a control or an ability's text inside it */
      el.addEventListener("click", ev => { if (ev.target.closest("summary, details .rk-desc, button, textarea, input, select, a")) return; ask(el.dataset.sec); });
    }
    for (const b of root.querySelectorAll("[data-ask]")) b.addEventListener("click", ev => { ev.stopPropagation(); ask(b.dataset.ask); });
    root.querySelector("select[data-char]")?.addEventListener("change", ev => { this.charId = ev.target.value; this.choice = null; this.message = null; this.render(); });
    for (const b of root.querySelectorAll("[data-choice]")) b.addEventListener("click", () => { this.choice = b.dataset.choice; this.render(); });
    root.querySelector("[data-roll]")?.addEventListener("click", ev => { this.roll(ev); });
    root.querySelector("[data-cancel-lore]")?.addEventListener("click", () => { cancelLore(); });
    root.querySelector("[data-as-player]")?.addEventListener("change", ev => { this.asPlayer = ev.target.checked; this.render(); });
    for (const b of root.querySelectorAll("[data-gm]")) b.addEventListener("click", ev => { ev.stopPropagation(); this.gmEdit(b.dataset.gm, b.dataset); });
    root.querySelector("textarea[data-lore]")?.addEventListener("input", ev => { this.loreDirty = true; this.loreDraft = ev.target.value; });
    for (const b of root.querySelectorAll("[data-kind-set]")) b.addEventListener("click", ev => { ev.stopPropagation(); this.setKind(b.dataset.kindSet); });
    root.querySelector("input[data-off]")?.addEventListener("change", ev => { this.setOff(ev.target.checked); });
    root.querySelector("[data-lore-save]")?.addEventListener("click", ev => { ev.stopPropagation(); this.saveLore(root.querySelector("textarea[data-lore]")?.value ?? ""); });
  }

  /* the token it was opened for while that token still exists, else the actor */
  targetUuid() { return this.actor ? (this.token && fromUuidSync(this.token.uuid, { strict: false }) ? this.token.uuid : null) ?? refOf(this.actor) : null; }
  actorFlag(f) { return baseActorOf(this.actor)?.getFlag?.(ID, f); }
  clockSig() {
    const card = cardOf(this.kind);
    const now = game.time.worldTime;
    return JSON.stringify(Object.keys(card?.chars ?? {}).map(k => { const s = charState(card, k, now); return [k, s.resting ? minutes(s.restLeft) : 0, s.step]; }));
  }
  img() { return this.token?.texture?.src ?? this.actor?.prototypeToken?.texture?.src ?? this.actor?.img; }

  async gmEdit(op, data) {
    if (op === "forget") {
      if (!cardOf(this.kind)) { ui.notifications.info("This creature has no card yet: nothing to forget."); return; }
      const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: "Forget this card?" }, content: "<p>Everything the party learned about this kind of creature, its lies and every lock go. Your Lore text goes too.</p>", rejectClose: false });
      if (!ok) return;
    }
    if (!(await this.follow())) return;
    await gmRequest({ op, kind: this.kind, key: data.key, sec: data.sec, targetUuid: this.targetUuid(), img: this.img() });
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
    try {
      /* the GM's own choice is firm at once: a later first use must not settle it again (review round 2, N1) */
      /* `kindBy`: the GM chose it, so a copy keeps the choice too (review round 3, R3-1) */
      await base.update({ [`flags.${ID}.kind`]: how === "own" ? "own" : sourceOf(this.actor), [`flags.${ID}.kindAuto`]: false, [`flags.${ID}.kindBy`]: "gm" });
    } catch (e) { console.error(`${ID} |`, e); ui.notifications.error("That change failed (the console says why)."); return; }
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
    if (r?.ok) { this.loreDirty = false; this.loreDraft = null; ui.notifications.info("Lore saved."); this.render(); }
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
      this.message = res?.text ?? null;
      if (res?.cardKind && res.cardKind !== this.kind) { await this.moveTo(res.cardKind); return; }
    } catch (e) {
      console.error(`${ID} |`, e);
      this.message = "The roll failed (the console says why).";
    } finally {
      this.busy = false; this.waitingLore = false;
      if (this.rendered && (await this.follow())) this.render();
    }
  }
}

/* the party has something in a section (known whole, lines one at a time, or a lie it believes) */
const sectionAllOrSome = (card, key) => card.known?.[key] === "all" || (Array.isArray(card.known?.[key]) && card.known[key].length > 0) || !!card.lies?.[key];
