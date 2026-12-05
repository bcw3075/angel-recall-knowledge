/* The shared cards (one per kind of creature, kept for good: rk-6) and the one writer: the active GM's
 * page. Players' tries and GM edits from other pages reach it over the module's socket. */
import { ID, SOCKET } from "./ids.mjs";
import { newCard, applyAttempt, charState, dcFor, degreeOf, outcomeWords, settleLies, DEGREE_WORDS, STEP_WORDS, STEPS } from "./rules.mjs";
import { buildSections, sectionName, SECTION_KEYS } from "./sections.mjs";
import { readFacts } from "./facts.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const isActiveGM = () => !!game.users.activeGM?.isSelf;

/* ---- what a card is keyed by ---- */
export function baseActorOf(actor) {
  if (!actor) return null;
  if (actor.isToken) return actor.token?.baseActor ?? game.actors.get(actor.token?.actorId) ?? actor;
  return actor;
}
/* One card per kind of creature: the compendium entry it came from, else its world actor. A creature
 * renamed away from its compendium entry (a boss made from a plain creature) gets its own card; elite
 * and weak share the plain one's ("Elite " and "Weak " are left out of the comparison). The flag
 * `angel-recall-knowledge.kind` overrides both: "own" for its own card, or any other key to share that
 * card (the GM tools set it). */
const plainName = n => String(n ?? "").trim().toLowerCase().replace(/^(elite|weak)\s+/, "");
export const sourceOf = actor => actor?._stats?.compendiumSource || baseActorOf(actor)?._stats?.compendiumSource || "";
export function kindOf(actor) {
  const base = baseActorOf(actor);
  const flag = actor?.getFlag?.(ID, "kind") || base?.getFlag?.(ID, "kind") || "";
  let src = flag && flag !== "own" ? flag : "";
  if (!flag) {
    const s = sourceOf(actor);
    const entry = s ? fromUuidSync(s) : null;   /* a compendium index entry carries its name */
    /* still named for its entry ("Goblin Warrior A", "Elite Goblin Warrior") shares; renamed away ("Lord Vex") doesn't */
    if (s && (!entry?.name || plainName(base?.name ?? actor?.name).includes(plainName(entry.name)))) src = s;
  }
  src ||= base?.uuid || actor?.uuid || "";
  return String(src).replace(/[^A-Za-z0-9_-]/g, "_");
}
/* The GM's page settles a creature's card once, the first time it is used: the decision is kept as the
 * `kind` flag on its world actor, so a later rename doesn't move it and every page (a player's may lack
 * the compendium's index) reads the same card. */
export async function settleKind(actor) {
  const base = baseActorOf(actor);
  const src = sourceOf(actor);
  if (!src || !base || base.pack || !game.actors.has(base.id) || base.getFlag(ID, "kind")) return;
  const safe = s => String(s).replace(/[^A-Za-z0-9_-]/g, "_");
  await base.setFlag(ID, "kind", kindOf(actor) === safe(src) ? src : "own").catch(e => console.warn(`${ID} |`, e));
}
/* A creature the GM keeps off the cards (disguised, secret): it acts exactly like a non-creature. */
export const offCards = actor => !!(actor?.getFlag?.(ID, "none") || baseActorOf(actor)?.getFlag?.(ID, "none"));
/* Only creatures (hazards are a later slice), and not ones the GM keeps off the cards (for players). */
export const isCardable = (actor, user = game.user) => actor?.type === "npc" && (user?.isGM || !offCards(actor));
export const refOf = actor => baseActorOf(actor)?.uuid ?? actor?.uuid ?? "";
export const charKey = actor => (actor?.isToken ? actor.token?.actorId : actor?.id) ?? "";

export async function resolveActor(uuid) {
  if (typeof uuid !== "string" || !uuid) return null;
  let doc = fromUuidSync(uuid);
  if (!doc?.documentName) doc = await fromUuid(uuid).catch(() => null);   /* a compendium uuid answers an index entry */
  return doc?.actor ?? (doc?.documentName === "Actor" ? doc : null);
}

/* ---- reading ---- */
export const cards = () => game.settings.get(ID, "cards") ?? {};
export const cardOf = kind => cards()[kind] ?? null;

/* ---- the one writer ---- */
let queue = Promise.resolve();
function mutate(fn) {
  const run = queue.then(async () => {
    const all = foundry.utils.deepClone(cards());
    const r = await fn(all);
    if (r?.write !== false) await game.settings.set(ID, "cards", all);
    return r;
  });
  queue = run.catch(e => console.error(`${ID} |`, e));
  return run;
}

/* ---- DCs ---- */
export function baseDC(target, loreEase) {
  const ids = target?.identificationDCs;
  if (!ids) return null;
  if (loreEase) { const l = ids.lore ?? []; return (loreEase === "very-easy" ? l[1] : l[0])?.dc ?? null; }
  return ids.standard?.dc ?? null;
}
export const recallSkills = target => [...(target?.identificationDCs?.skills ?? [])];

export function assuranceSkills(actor) {
  return (actor?.itemTypes?.feat ?? []).filter(f => f.slug === "assurance").map(f => f.flags?.pf2e?.rulesSelections?.assurance).filter(Boolean);
}
/* Assurance: 10 + the proficiency bonus (its rule keeps only proficiency-type modifiers). */
export function assuranceTotal(actor, slug) {
  const stat = actor?.skills?.[slug];
  if (!stat) return null;
  const mods = stat.modifiers ?? stat.check?.modifiers ?? [];
  const prof = mods.filter(m => m.type === "proficiency" && m.enabled !== false && !m.ignored).reduce((a, m) => a + Number(m.modifier ?? m.value ?? 0), 0);
  return 10 + prof;
}

/* ---- Lore rulings the active GM granted (one use each) ---- */
const grants = new Map();
export function grantLore(requestId, info) { grants.set(requestId, { ...info, at: Date.now() }); }

/* ---- a try, on the active GM's page ---- */
export async function handleAttempt(data, user) {
  const target = await resolveActor(data?.targetUuid);
  const roller = await resolveActor(data?.actorUuid);
  if (!target || !isCardable(target, user)) return { ok: false, text: "That creature can't be found." };
  /* a player may ask about a creature they can see (a token not hidden), or one whose card the party already has */
  const tokenDoc = fromUuidSync(data.targetUuid);
  const isToken = tokenDoc?.documentName === "Token";
  if (!user.isGM && (isToken ? tokenDoc.hidden : !cardOf(kindOf(target)))) return { ok: false, text: "That creature can't be found." };
  const img = (isToken ? tokenDoc.texture?.src : null) ?? target.prototypeToken?.texture?.src ?? target.img;
  if (!roller || roller.type !== "character" || !(user.isGM || roller.testUserPermission(user, "OWNER"))) return { ok: false, text: "You don't own that character." };
  const sec = data.section;
  if (!SECTION_KEYS.includes(sec)) return { ok: false, text: "Unknown section." };
  const slug = String(data.statistic ?? "");
  await settleKind(target);
  const kind = kindOf(target);
  let loreEase = null;
  if (data.loreRequestId) {
    const g = grants.get(data.loreRequestId);
    grants.delete(data.loreRequestId);
    if (!g || g.userId !== user.id || g.actorUuid !== roller.uuid || g.slug !== slug || g.kind !== kind) return { ok: false, text: "The GM's Lore ruling wasn't found; ask again." };
    loreEase = g.ease;
  } else if (!recallSkills(target).includes(slug)) return { ok: false, text: "That skill can't recall this creature." };
  const base = baseDC(target, loreEase);
  if (base == null) return { ok: false, text: "This creature has no Recall Knowledge DC." };
  let total, nat = null;
  if (data.assurance) {
    if (!assuranceSkills(roller).includes(slug)) return { ok: false, text: "No Assurance for that skill." };
    total = assuranceTotal(roller, slug);
  } else {
    total = Number(data.total);
    nat = Number.isInteger(data.nat) && data.nat >= 1 && data.nat <= 20 ? data.nat : null;
  }
  if (!Number.isFinite(total)) return { ok: false, text: "No roll." };
  const now = game.time.worldTime;
  const key = charKey(roller);
  const r = await mutate(async all => {
    const card = all[kind] ?? newCard({ name: target.name, img, ref: refOf(target) });
    card.name = target.name; card.ref = refOf(target); card.src = sourceOf(target) || card.src || ""; if (isToken && img) card.img = img;
    const st = charState(card, key, now);
    const dc = dcFor(base, st.step);
    const degree = degreeOf(total, dc, nat);
    const facts = await readFacts(target, { lore: card.lore });
    const sections = buildSections(facts);
    const res = applyAttempt(card, sections, facts, { key, name: roller.name, sec: sec, degree, now });
    all[kind] = res.card;
    if (res.outcome.kind === "rest" || res.outcome.kind === "exhausted") return { write: false, res, dc, degree, st, card: res.card, sections };
    return { res, dc, degree, st, card: res.card, sections };
  });
  const o = r.res.outcome;
  const what = r.card.identified ? r.card.name : "this creature";
  const bonusName = o.bonus ? sectionName(o.bonus.sec) : null;
  const text = outcomeWords(o, roller.name, what, sectionName(sec), bonusName);
  if (o.kind !== "rest" && o.kind !== "exhausted") await postCards({ roller, target, kind, text, o, dc: r.dc, degree: r.degree, total, nat, slug, loreEase, assurance: !!data.assurance, step: r.st.step, sections: r.sections, card: r.card });
  return { ok: true, text, kind: o.kind === "lie" ? "truth" : o.kind === "locked" ? "nothing" : o.kind, cardKind: kind };
}

async function postCards({ roller, target, kind, text, o, dc, degree, total, nat, slug, loreEase, assurance, step, sections, card }) {
  const flags = { [ID]: { kind, card: true } };
  await ChatMessage.implementation.create({
    speaker: ChatMessage.getSpeaker({ actor: roller }),
    content: `<div class="${ID}-chat"><p>${esc(text)}</p><button type="button" class="${ID}-open" data-kind="${esc(kind)}"><i class="fa-solid fa-brain"></i> Open the card</button></div>`,
    flags,
  });
  const stat = roller.skills?.[slug]?.label ?? slug;
  const what = { truth: `revealed ${sectionName(o.sec)}${o.bonus ? ` and one line of ${sectionName(o.bonus.sec)}` : ""}`, lie: o.repeat ? `a critical failure on ${sectionName(o.sec)}, which the party already knows or already holds a lie about: nothing changed (shown to the party like a success)` : `told a lie about ${sectionName(o.sec)} (shown to the party like a success)`, nothing: degree === 0 ? "nothing (a critical failure before the creature was known); critical-failure lock until you Unlock" : "nothing; resting 10 minutes", locked: "nothing: this character is under a critical-failure lock (shown like a failure)" }[o.kind] ?? o.kind;
  const lie = o.kind === "lie" && !o.repeat ? card.lies?.[o.sec] : null;
  const lieText = lie ? lie.lines.map(l => l.text ?? sections.find(s => s.key === o.sec)?.lines.find(x => x.id === l.id)?.text).filter(Boolean).join(" / ") || "Nothing notable" : "";
  await ChatMessage.implementation.create({
    speaker: { alias: "Recall Knowledge" },
    whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id),
    content: `<div class="${ID}-chat ${ID}-gm"><p><b>${esc(roller.name)}</b> on <b>${esc(target.name)}</b>, asking about ${esc(sectionName(o.sec))}.</p>`
      + `<p>${esc(stat)}${assurance ? " (Assurance)" : ""} ${total}${nat != null ? ` (d20 ${nat})` : ""} vs DC ${dc} (${esc(STEP_WORDS[Math.min(step, STEPS.length - 1)])}${loreEase ? `, Lore ${loreEase.replace("-", " ")}` : ""}): <b>${esc(DEGREE_WORDS[degree])}</b>.</p>`
      + `<p>Result: ${esc(what)}.${lieText ? ` The lie: ${esc(lieText)}` : ""}</p><button type="button" class="${ID}-open" data-kind="${esc(kind)}"><i class="fa-solid fa-brain"></i> Open the card</button>`
      + (degree === 0 || o.kind === "locked" ? ` <button type="button" class="${ID}-unlock" data-kind="${esc(kind)}" data-key="${esc(charKey(roller))}"><i class="fa-solid fa-unlock"></i> Unlock ${esc(roller.name)}</button>` : "") + `</div>`,
    flags,
  });
}

/* ---- GM edits (rk-7 clear a lie, rk-8 the Lore section, rk-11 Unlock) ---- */
export async function handleEdit({ op, kind, key, sec, text }) {
  return mutate(async all => {
    /* the party rests 10 minutes: every rest ends and every DC is back to normal, on every card (locks stay) */
    if (op === "restAll") {
      for (const c of Object.values(all)) for (const ch of Object.values(c.chars ?? {})) { delete ch.failAt; delete ch.tries; delete ch.lastAt; }
      return { ok: true };
    }
    const card = all[kind];
    if (!card) return { write: false, ok: false };
    const ch = key ? card.chars?.[key] : null;
    if (op === "unlock" && ch) { delete ch.crit; delete ch.critAt; delete ch.failAt; }
    else if (op === "endRest" && ch) delete ch.failAt;
    else if (op === "resetTries" && ch) { delete ch.tries; delete ch.lastAt; }
    /* clearing a lie crosses it out for the party ("turned out wrong"); a crossed-out one can then be removed */
    else if (op === "clearLie" && SECTION_KEYS.includes(sec) && card.lies?.[sec]) { if (card.lies[sec].wrong) delete card.lies[sec]; else { card.lies[sec].wrong = true; card.lies[sec].wrongAt = game.time.worldTime; } }
    else if (op === "show" && SECTION_KEYS.includes(sec)) {
      card.known[sec] = "all"; if (card.lies?.[sec]) card.lies[sec].wrong = true; if (sec === "identity") card.identified = true;
      const actor = (card.ref ? await resolveActor(card.ref) : null) ?? (card.src ? await resolveActor(card.src) : null);
      if (actor) settleLies(card, game.time.worldTime, buildSections(await readFacts(actor, { lore: card.lore })));
    }
    /* a creature the party already knows well: every section at once */
    else if (op === "showAll") { for (const k of SECTION_KEYS) { card.known[k] = "all"; if (card.lies?.[k]) card.lies[k].wrong = true; } card.identified = true; }
    else if (op === "hide" && SECTION_KEYS.includes(sec)) { delete card.known[sec]; if (sec === "identity") card.identified = false; }
    else if (op === "setLore") card.lore = String(text ?? "").slice(0, 8000);
    else if (op === "forget") delete all[kind];
    else return { write: false, ok: false };
    return { ok: true };
  });
}

/* A card for a creature nobody has tried yet (the GM's Lore can be written before the fight). */
export async function ensureCard(target, img) {
  await settleKind(target);
  const kind = kindOf(target);
  if (cardOf(kind)) return kind;
  await mutate(async all => { all[kind] ??= { ...newCard({ name: target.name, img: img ?? target.img, ref: refOf(target) }), src: sourceOf(target) }; });
  return kind;
}

/* ---- the socket ---- */
const waiting = new Map();
export function request(type, data, timeoutMs = 30000) {
  if (isActiveGM()) return route({ type, data }, game.user);
  if (!game.users.activeGM) return Promise.resolve({ ok: false, text: "Recall Knowledge needs a GM online." });
  const requestId = foundry.utils.randomID();
  return new Promise(resolve => {
    const timer = setTimeout(() => { waiting.delete(requestId); resolve({ ok: false, text: "The GM's page didn't answer." }); }, timeoutMs);
    waiting.set(requestId, r => { clearTimeout(timer); resolve(r); });
    game.socket.emit(SOCKET, { type, data, requestId });
  });
}

async function route(msg, user) {
  if (msg.type === "attempt") return handleAttempt(msg.data, user);
  if (msg.type === "edit") return user.isGM ? handleEdit(msg.data) : { ok: false };
  if (msg.type === "ensure") { const t = user.isGM ? await resolveActor(msg.data?.targetUuid) : null; return t ? { ok: true, kind: await ensureCard(t, msg.data?.img) } : { ok: false }; }
  return { ok: false };
}

const handlers = new Map();
export const onSocket = (type, fn) => { handlers.set(type, fn); };

export function registerSocket() {
  game.socket.on(SOCKET, async (msg, senderId) => {
    if (msg?.type === "reply") { if (msg.userId === game.user.id) waiting.get(msg.requestId)?.(msg.result); waiting.delete(msg.requestId); return; }
    if (handlers.has(msg?.type)) { handlers.get(msg.type)(msg, senderId); return; }
    if (!isActiveGM()) return;
    const user = game.users.get(senderId);
    if (!user) return;
    let result;
    try { result = await route(msg, user); } catch (e) { console.error(`${ID} |`, e); result = { ok: false, text: "Something went wrong on the GM's page." }; }
    game.socket.emit(SOCKET, { type: "reply", requestId: msg.requestId, userId: senderId, result });
  });
}
