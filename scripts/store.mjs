/* The shared cards (one per kind of creature, kept for good: rk-6) and the one writer: the active GM's
 * page. Players' tries and GM edits from other pages reach it over the module's socket. */
import { ID, SOCKET, esc, safeKey, loreName } from "./ids.mjs";
import { newCard, applyAttempt, charState, dcFor, degreeOf, outcomeWords, settleLies, recordSeen, setLoreText, clockSetBack, migrateCards, CARD_VERSION, whisperWords, secretWords, settleFightLies, rowsFor } from "./rules.mjs";
import { clearSight, notePlain } from "./sight.mjs";
import { buildSections, sectionName, SECTION_KEYS } from "./sections.mjs";
import { readFacts, headOf } from "./facts.mjs";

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
export const plainName = n => String(n ?? "").trim().toLowerCase().replace(/^(elite|weak)\s+/, "");
/* the entry's name as a whole word or words of the creature's ("Giant Rat A" has "Giant Rat"; "Pirate
 * Captain" hasn't "Rat") (RK-2) */
export function namedFor(name, entryName) {
  const e = plainName(entryName);
  if (!e) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u").test(plainName(name));
}
export const sourceOf = actor => actor?._stats?.compendiumSource || baseActorOf(actor)?._stats?.compendiumSource || "";
export function kindOf(actor, isGM = game.user?.isGM, { ignoreFlag = false } = {}) {
  const base = baseActorOf(actor);
  const flag = ignoreFlag ? "" : actor?.getFlag?.(ID, "kind") || base?.getFlag?.(ID, "kind") || "";
  let src = flag && flag !== "own" ? flag : "";
  if (!flag) {
    const s = sourceOf(actor);
    const entry = s ? fromUuidSync(s, { strict: false }) : null;   /* a compendium index entry carries its name */
    /* still named for its entry ("Goblin Warrior A", "Elite Goblin Warrior") shares; renamed away ("Lord Vex")
     * doesn't. A page that can't read the entry's name (a player's may lack the compendium's index) never
     * guesses "shares": it opens the creature's own blank card until the GM's page settles it (RKS-1). */
    if (s && entry?.name ? namedFor(base?.name ?? actor?.name, entry.name) : s && isGM && !entry) src = s;
  }
  src ||= base?.uuid || actor?.uuid || "";
  return safeKey(src);
}
/* The GM's page settles a creature's card for good the first time it is used: the decision is kept as the
 * `kind` flag on its world actor, so a later rename doesn't move it and every page (a player's may lack
 * the compendium's index) reads the same card.
 * Before that, the active GM's page settles it for the time being (`auto`: a token made, a scene shown;
 * the flag `kindAuto` marks it), so a player's page never has to guess (RKS-1). That answer follows the
 * creature's name until the card is first used: a rename or a copy settles it again (`redo`), so a boss
 * renamed after it was placed still gets its own card (the 0.2.0 review's finding 1). */
export async function settleKind(actor, { auto = false, redo = false, fresh = false } = {}) {
  const base = baseActorOf(actor);
  const src = sourceOf(actor);
  if (!src || !base || base.pack || !game.actors.has(base.id)) return;
  const flag = base.getFlag(ID, "kind");
  /* `fresh`: a copy's flag came from the creature it was copied from; a GM's own choice (`kindBy`, or "own")
   * carries over, a share settled by first use is worked out again from the copy's own name */
  const firm = flag && !base.getFlag(ID, "kindAuto") && !(fresh && flag !== "own" && base.getFlag(ID, "kindBy") !== "gm");
  if (flag && (firm || (auto && !redo))) return;
  const kind = kindOf(actor, true, { ignoreFlag: true }) === safeKey(src) ? src : "own";
  if (flag === kind && !!base.getFlag(ID, "kindAuto") === auto) return;
  await base.update({ [`flags.${ID}.kind`]: kind, [`flags.${ID}.kindAuto`]: auto, [`flags.${ID}.-=kindBy`]: null }).catch(e => console.warn(`${ID} |`, e));
}
/* The active GM's page settles every creature on a scene as it is shown and as tokens are made, so the flag
 * is there before a player can target one (RKS-1). Only world actors with a compendium source and no flag. */
export async function settleScene(scene = canvas?.scene) {
  if (!isActiveGM() || !scene) return;
  const seen = new Set();
  for (const t of scene.tokens ?? []) {
    const a = t.actor;
    const base = baseActorOf(a);
    if (a?.type !== "npc" || !base || seen.has(base.id)) continue;
    seen.add(base.id);
    await settleKind(a, { auto: true });
  }
}

/* Who may ask about a creature (a try or a Lore question): a GM always; a player only about a creature that
 * has a card for them (not kept off the cards), and a token that isn't hidden and is on the scene they are
 * looking at, or a creature whose card the party already has (RKS-3, RKS-6). */
export function mayAsk(target, targetUuid, user) {
  if (!target || !isCardable(target, user)) return false;
  if (user.isGM) return true;
  const tokenDoc = fromUuidSync(targetUuid, { strict: false });
  if (tokenDoc?.documentName === "Token") return !tokenDoc.hidden && tokenDoc.parent?.id === user.viewedScene;
  return !!cardOf(kindOf(target, true));
}
/* A creature hidden from the players (0.4.3): its token is. Asked about without a token (its card opened from the list): one of its tokens is, none
 * is in sight on a scene the players are on, and they know nothing of its card: no row for it, and no try of theirs on it that was answered in public. */
function unseen(target, tokenDoc) {
  if (tokenDoc) return !!tokenDoc.hidden;
  const id = baseActorOf(target)?.id ?? target.id, of = scene => (scene?.tokens ?? []).filter(t => t.actorId === id);
  const shown = new Set([game.scenes?.active?.id, ...game.users.filter(u => u.active && !u.isGM).map(u => u.viewedScene)]);
  if (!game.scenes?.some(s => of(s).some(t => t.hidden)) || game.scenes.some(s => shown.has(s.id) && of(s).some(t => !t.hidden))) return false;
  const kind = kindOf(target, true), card = cardOf(kind);
  return !card || cardOff(card) || !(Object.keys(card.chars ?? {}).length || rowsFor({ [kind]: card }, false, SECTION_KEYS).length);
}
/* A creature the GM keeps off the cards (disguised, secret): it acts exactly like a non-creature. */
export const offCards = actor => !!(actor?.getFlag?.(ID, "none") || baseActorOf(actor)?.getFlag?.(ID, "none"));
/* Only creatures (hazards are a later slice), and not ones the GM keeps off the cards (for players). */
export const isCardable = (actor, user = game.user) => actor?.type === "npc" && (user?.isGM || !offCards(actor));
/* Is this card one of a creature the GM keeps off the cards, so no player gets a row for it or may open it (RK-10)? With its creature gone, as it was
 * when it left (`off`, 0.4.2): its name must not come back into the players' list because the GM deleted it. */
export function cardOff(card) {
  const a = card?.ref ? fromUuidSync(card.ref, { strict: false }) : null;
  return a ? offCards(a) : !!card?.off;
}
/* a creature's picture when no token of its is at hand (a random token image is a pattern, not a picture) */
const pictureOf = a => { const src = a?.prototypeToken?.texture?.src; return src && !src.includes("*") ? src : a?.img; };
/* A card out of the players' sight because of the creature it is named after, now used by another one that isn't kept off: it becomes that one's (0.4.2). */
function freeCard(card, actor, img = null) {
  if (!actor || actor.pack || offCards(actor) || !cardOff(card)) return;
  card.name = actor.name; card.ref = refOf(actor); card.img = img ?? pictureOf(actor); delete card.off;
}
export const refOf = actor => baseActorOf(actor)?.uuid ?? actor?.uuid ?? "";
export const charKey = actor => (actor?.isToken ? actor.token?.actorId : actor?.id) ?? "";

export async function resolveActor(uuid) {
  if (typeof uuid !== "string" || !uuid) return null;
  let doc = fromUuidSync(uuid);
  if (!doc?.documentName) doc = await fromUuid(uuid).catch(() => null);   /* a compendium uuid answers an index entry */
  return doc?.actor ?? (doc?.documentName === "Actor" ? doc : null);
}

/* The creature a card names (`ref`), while it still uses that card: one the GM has given its own card since (or that moved to another for
 * any other reason) is no longer what the old card is drawn from (0.4.0). */
export async function refActor(card, kind) {
  const a = card?.ref ? await resolveActor(card.ref) : null;
  return a && kindOf(a, true) === kind ? a : null;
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

/* the world clock went back (or was back at the world's start): on the active GM's page only */
export async function onClockBack(back = null, now = game.time.worldTime) {
  if (!isActiveGM() || !clockSetBack(foundry.utils.deepClone(cards()), now, back)) return;
  await mutate(async all => ({ write: clockSetBack(all, now, back) }));
}

/* ---- DCs ---- */
export function baseDC(target, loreEase) {
  const ids = target?.identificationDCs;
  if (!ids) return null;
  if (loreEase) { const l = ids.lore ?? []; return (loreEase === "very-easy" ? l[1] : l[0])?.dc ?? null; }
  return ids.standard?.dc ?? null;
}
/* A creature with no creature-type trait (a troll that is only "giant, troll") names no skill in PF2e, so nobody could ask with one: every
 * skill Recall Knowledge has, at its normal DC (0.2.2). */
export const RECALL_SKILLS = ["arcana", "crafting", "medicine", "nature", "occultism", "religion", "society"];
export const recallSkills = target => { const s = target?.identificationDCs?.skills ?? []; return target?.identificationDCs && !s.length ? [...RECALL_SKILLS] : [...s]; };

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

/* ---- Lore rulings the active GM granted (one use each, good for 10 real minutes: RK-14) ---- */
const grants = new Map();
export const GRANT_MS = 10 * 60 * 1000;
export function grantLore(requestId, info) {
  const now = Date.now();
  for (const [id, g] of grants) if (now - g.at > GRANT_MS) grants.delete(id);
  grants.set(requestId, { ...info, at: now });
}
function takeGrant(requestId) {
  const g = grants.get(requestId);
  grants.delete(requestId);
  return g && Date.now() - g.at <= GRANT_MS ? g : null;
}

/* Is this creature's elite or weak copy (PF2e's adjustment; elite and weak share the plain one's card)? */
const adjusted = a => !!(a?.isElite || a?.isWeak || a?.system?.attributes?.adjustment);
/* Which creature a shared card is drawn from and named after (RK-12): the one it already names while that
 * one still exists and uses this card, unless the new one is the plain creature (no elite or weak, named exactly as its
 * compendium entry) and the old one isn't. The same world actor always updates (the GM renamed it).
 * Answers { take, old }: `old` is the creature the card stays with when `take` is false. */
async function prefer(card, target, kind) {
  const ref = refOf(target);
  if (!card.ref || card.ref === ref) return { take: true };
  const old = await refActor(card, kind);
  if (!old) return { take: true };
  /* a creature kept off the cards never lends its name to a card another one uses, nor keeps it there (0.4.2) */
  if (offCards(target) !== offCards(old)) return offCards(old) ? { take: true } : { take: false, old };
  const entry = fromUuidSync(sourceOf(target), { strict: false });
  const plain = a => !adjusted(a) && !!entry?.name && plainName(baseActorOf(a)?.name ?? a?.name) === plainName(entry.name);
  return plain(target) && !plain(old) ? { take: true } : { take: false, old };
}

/* ---- a try, on the active GM's page ---- */
export async function handleAttempt(data, user) {
  const target = await resolveActor(data?.targetUuid);
  const roller = await resolveActor(data?.actorUuid);
  if (!target || !isCardable(target, user)) return { ok: false, text: "That creature can't be found." };
  /* a player may ask about a creature they can see (a token not hidden), or one whose card the party already has */
  const tokenDoc = fromUuidSync(data.targetUuid, { strict: false });
  const isToken = tokenDoc?.documentName === "Token";
  /* ...and a token only on the scene that player is looking at (RKS-3) */
  if (!mayAsk(target, data.targetUuid, user)) return { ok: false, text: "That creature can't be found." };
  const img = (isToken ? tokenDoc.texture?.src : null) ?? target.prototypeToken?.texture?.src ?? target.img;
  if (!roller || roller.type !== "character" || !(user.isGM || roller.testUserPermission(user, "OWNER"))) return { ok: false, text: "You don't own that character." };
  const sec = data.section;
  if (!SECTION_KEYS.includes(sec)) return { ok: false, text: "Unknown section." };
  const slug = String(data.statistic ?? "");
  /* only a GM gets this far with one kept off the cards (0.4.2) or hidden (0.4.3): the try stays with the GM */
  const secret = offCards(target) ? "is kept off the cards" : user.isGM && unseen(target, isToken ? tokenDoc : null) ? "is hidden" : "";
  if (!secret) await settleKind(target);
  const kind = kindOf(target, true);
  let loreEase = null;
  if (data.loreRequestId) {
    const g = takeGrant(data.loreRequestId);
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
  if (secret) return secretTry({ why: secret, roller, target, kind, sec, base, key, now, total, nat, slug, loreEase, assurance: !!data.assurance });
  /* the creature is read before the one write queue, without enriching its descriptions (RK-18) */
  const facts = await readFacts(target, { lore: cardOf(kind)?.lore ?? "", enrich: false });
  const had = !!cardOf(kind);
  const pick = await prefer(cardOf(kind) ?? {}, target, kind);
  const preferIt = pick.take;
  /* the words kept on the card come from the creature it is named after (the 0.2.0 review's finding 7) */
  const seenFacts = preferIt ? facts : await readFacts(pick.old, { lore: cardOf(kind)?.lore ?? "", enrich: false });
  const r = await mutate(async all => {
    const made = !had && all[kind] ? await prefer(all[kind], target, kind) : null;   /* another try made the card while this one was read */
    const card = all[kind] ?? newCard({ name: target.name, img, ref: refOf(target) });
    if (made ? made.take : preferIt) { freeCard(card, target, img); card.name = target.name; card.ref = refOf(target); delete card.off; if (isToken && img) card.img = img; }
    card.src = sourceOf(target) || card.src || "";
    const st = charState(card, key, now);
    const dc = dcFor(base, st.step);
    const degree = degreeOf(total, dc, nat);
    /* the Lore may have changed while the creature was read */
    const f = (card.lore ?? "") === facts.lore.join("\n") ? facts : { ...facts, lore: String(card.lore ?? "").split(/\n+/).map(x => x.trim()).filter(Boolean) };
    const sections = buildSections(f);
    const res = applyAttempt(card, sections, f, { key, name: roller.name, sec: sec, degree, now });
    if (res.card !== card) {
      const sf = seenFacts === facts ? f : { ...seenFacts, lore: f.lore };
      recordSeen(res.card, sf === f ? sections : buildSections(sf), headOf(sf));
    }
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

/* A GM's try on a creature kept off the cards (0.4.2) or hidden (0.4.3): for the players it isn't there, so nothing is said in public chat and its card, which
 * another creature may share, learns nothing and locks nobody. The GMs alone get the roll and its degree. */
async function secretTry({ why, roller, target, kind, sec, base, key, now, total, nat, slug, loreEase, assurance }) {
  const { step } = charState(cardOf(kind) ?? newCard({}), key, now), dc = dcFor(base, step), degree = degreeOf(total, dc, nat);
  const w = secretWords({ why, who: roller.name, target: target.name, section: sectionName(sec), stat: statName(roller, slug, assurance), total, nat, dc, step, degree, loreEase });
  await ChatMessage.implementation.create({
    speaker: { alias: "Recall Knowledge" },
    whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id),
    content: `<div class="${ID}-chat ${ID}-gm"><p><b>${esc(w.lead)}</b></p><p>${esc(w.roll)}</p><p class="${ID}-note">${esc(w.note)}</p></div>`,
    flags: { [ID]: { kind, card: true } },
  });
  return { ok: true, text: w.answer, kind: "secret", cardKind: kind };
}
function statName(roller, slug, assurance) {
  const skill = roller.skills?.[slug], label = skill?.label ?? slug;
  return `${skill?.lore ? loreName(label) : label}${assurance ? " (Assurance)" : ""}`;
}

async function postCards({ roller, target, kind, text, o, dc, degree, total, nat, slug, loreEase, assurance, step, sections, card }) {
  const flags = { [ID]: { kind, card: true } };
  await ChatMessage.implementation.create({
    speaker: ChatMessage.getSpeaker({ actor: roller }),
    content: `<div class="${ID}-chat"><p>${esc(text)}</p><div class="${ID}-buttons"><button type="button" class="${ID}-open" data-kind="${esc(kind)}"><i class="fa-solid fa-brain"></i> Open the card</button></div></div>`,
    flags,
  });
  const lie = o.kind === "lie" && !o.repeat ? card.lies?.[o.sec] : null;
  const lieText = lie ? lie.lines.map(l => l.text ?? sections.find(s => s.key === o.sec)?.lines.find(x => x.id === l.id)?.text).filter(Boolean).join(" / ") || "Nothing notable." : "";
  const w = whisperWords({ o, who: roller.name, target: target.name, section: sectionName(o.sec), bonus: o.bonus ? sectionName(o.bonus.sec) : "", lie: lieText, stat: statName(roller, slug, assurance), total, nat, dc, step, degree, loreEase, exposed: (o.exposed ?? []).map(sectionName) });
  await ChatMessage.implementation.create({
    speaker: { alias: "Recall Knowledge" },
    whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id),
    content: `<div class="${ID}-chat ${ID}-gm"><p><b>${esc(w.lead)}</b></p><p>${esc(w.roll)}</p>${w.note ? `<p class="${ID}-note">${esc(w.note)}</p>` : ""}`
      + `<div class="${ID}-buttons"><button type="button" class="${ID}-open" data-kind="${esc(kind)}"><i class="fa-solid fa-brain"></i> Open the card</button>`
      + (degree === 0 || o.kind === "locked" ? ` <button type="button" class="${ID}-unlock" data-kind="${esc(kind)}" data-key="${esc(charKey(roller))}"><i class="fa-solid fa-unlock"></i> Unlock ${esc(roller.name)}</button>` : "") + `</div></div>`,
    flags,
  });
}

/* ---- GM edits (rk-7 clear a lie, rk-8 the Lore section, rk-11 Unlock) ---- */
/* The creature a card is drawn from: the actor named in the edit (the window's), else its world actor while it uses this card,
 * else its compendium entry when the card is that entry's own (a shared card). */
async function cardActor(card, kind, targetUuid) {
  const t = targetUuid ? await resolveActor(targetUuid) : null;
  if (t) return t;
  const r = await refActor(card, kind);
  if (r) return r;
  return card?.src && safeKey(card.src) === kind ? resolveActor(card.src) : null;
}

/* `targetUuid` and `img` (from the window) let an edit on a creature with no card yet make the card in the
 * same write (RK-13); Forget never makes one. */
export async function handleEdit({ op, kind, key, sec, text, targetUuid, img }) {
  if (op === "restAll") {
    return mutate(async all => {
      /* the party rests 10 minutes: every rest ends and every DC is back to normal, on every card (locks stay) */
      for (const c of Object.values(all)) for (const ch of Object.values(c.chars ?? {})) { delete ch.failAt; delete ch.tries; delete ch.lastAt; }
      return { ok: true };
    });
  }
  if (op === "hide" && sec === "defences" || op === "forget") await spoilHp(kind);
  if (op === "forget") return mutate(async all => (all[kind] ? (delete all[kind], { ok: true }) : { write: false, ok: false, text: "That card was already forgotten." }));
  if (!["unlock", "endRest", "resetTries", "crossLie", "removeLie", "show", "showAll", "hide", "setLore"].includes(op)) return { ok: false, text: "Unknown edit." };
  /* the creature is read once, outside the write queue (RK-18) */
  const actor = await cardActor(cardOf(kind), kind, targetUuid);
  if (!cardOf(kind) && !actor) return { ok: false, text: "That creature's card can't be found." };
  /* Show needs the creature's words to show (the 0.2.0 review's finding 2) */
  if ((op === "show" || op === "showAll") && !actor) return { ok: false, text: "This creature's sheet can't be read here, so there is nothing to show." };
  if (actor) await settleKind(actor);
  const lore = op === "setLore" ? String(text ?? "").slice(0, 8000) : cardOf(kind)?.lore ?? "";
  const pick = actor && cardOf(kind) ? await prefer(cardOf(kind), actor, kind) : { take: true };   /* the words kept are the creature's it is named after, as for a try (0.2.2) */
  const facts = actor ? await readFacts(pick.take ? actor : pick.old, { lore, enrich: false }) : null;
  return mutate(async all => {
    if (!all[kind] && !actor) return { write: false, ok: false, text: "That creature's card can't be found." };
    const card = (all[kind] ??= { ...newCard({ name: actor.name, img: img ?? actor.img, ref: refOf(actor) }), src: sourceOf(actor) });
    freeCard(card, actor, img);
    const ch = key ? card.chars?.[key] : null;
    if (op === "unlock" && ch) { delete ch.crit; delete ch.failAt; }
    else if (op === "endRest" && ch) delete ch.failAt;
    else if (op === "resetTries" && ch) { delete ch.tries; delete ch.lastAt; }
    /* a lie is crossed out for the party ("turned out wrong"); a crossed-out one can then be removed. Two edits, so pressing one twice never does the other (0.4.0) */
    else if (op === "crossLie" && SECTION_KEYS.includes(sec) && card.lies?.[sec]) card.lies[sec].wrong = true;
    else if (op === "removeLie" && SECTION_KEYS.includes(sec) && card.lies?.[sec]?.wrong) delete card.lies[sec];
    else if (op === "show" && SECTION_KEYS.includes(sec)) { card.known[sec] = "all"; if (card.lies?.[sec]) card.lies[sec].wrong = true; if (sec === "identity") card.identified = true; }
    /* a creature the party already knows well: every section at once */
    else if (op === "showAll") { for (const k of SECTION_KEYS) { card.known[k] = "all"; if (card.lies?.[k]) card.lies[k].wrong = true; } card.identified = true; }
    else if (op === "hide" && SECTION_KEYS.includes(sec)) { delete card.known[sec]; delete card.lies?.[sec]; /* a lie there, believed or struck through, would still show (0.2.2) */ clearSight(card, sec); if (sec === "identity") card.identified = false; }
    else if (op === "setLore") setLoreText(card, lore);
    else if (["unlock", "endRest", "resetTries", "crossLie", "removeLie", "show", "hide"].includes(op)) { /* nothing to change (already so): still a fine answer */ }
    if (facts) {
      const sections = buildSections(facts);
      if (op === "show" || op === "showAll") settleLies(card, game.time.worldTime, sections);
      recordSeen(card, sections, headOf(facts));
    }
    return { ok: true };
  });
}

/* What a fight has just shown (0.4.0, watch.mjs), on the active GM's page: `list` holds what every chat card waiting in the queue taught, in order,
 * [{ actor, img, learn, hit }]: `learn(card, sections)` changes the card and answers whether it did, and `hit` says what a blow proves about lies.
 * One write for them all (every page redraws at each write), and none when nothing changed. The same card a try would use, made if there is none;
 * the creature isn't named by it. */
function applyLesson(card, sections, { learn, hit }) {
  const learned = !!learn?.(card, sections);
  if (learned) settleLies(card, game.time.worldTime, sections);
  const caught = settleFightLies(card, hit, sections), plain = notePlain(card, hit);
  return learned || caught || plain;
}
/* a card whose kept words include an ability's needs the creature's texts read too; enriching them (elite and weak) is the dear part */
const needsWords = card => ["abilities", "reactions"].some(k => card?.known?.[k]?.length);
const loreLines = card => String(card?.lore ?? "").split(/\n+/).map(x => x.trim()).filter(Boolean);
export async function learnInFight(list) {
  if (!isActiveGM()) return;
  const oops = e => { console.error(`${ID} |`, e); };
  const trials = new Map(), read = new Map(), work = [];
  const factsOf = async (actor, words = false) => {
    const had = read.get(actor);
    if (had && (had.words || !words)) return had;
    const f = { words, facts: await readFacts(actor, { enrich: false, words }) };
    read.set(actor, f);
    return f;
  };
  /* most cards teach nothing new: tried on a copy first, so they neither write nor count as the card's first use */
  for (const x of list) {
    try {
      const { facts } = await factsOf(x.actor), kind = kindOf(x.actor, true);
      if (!trials.has(kind)) trials.set(kind, foundry.utils.deepClone(cardOf(kind) ?? newCard({})));
      if (applyLesson(trials.get(kind), buildSections(facts), x)) work.push({ ...x, facts, trial: trials.get(kind) });
    } catch (e) { oops(e); }
  }
  if (!work.length) return;
  for (const actor of new Set(work.map(w => w.actor))) await settleKind(actor);
  /* the creature each card's kept words come from: the one it is named after, as for a try */
  const keeper = new Map();
  for (const w of work) {
    w.kind = kindOf(w.actor, true);
    const card = cardOf(w.kind), first = work.find(o => o.kind === w.kind), pick = await prefer(card ?? { ref: refOf(first.actor) }, w.actor, w.kind);
    const who = pick.take ? w.actor : pick.old;
    keeper.set(w.kind, who);
    await factsOf(who, needsWords(card) || needsWords(w.trial));
  }
  await mutate(async all => {
    const changed = new Set();
    for (const { actor, img, facts, kind, learn, hit } of work) {
      try {
        const card = all[kind] ?? { ...newCard({ name: actor.name, img: img ?? actor.img, ref: refOf(actor) }), src: sourceOf(actor) };
        if (!applyLesson(card, buildSections({ ...facts, lore: loreLines(card) }), { learn, hit })) continue;   /* the Lore may have changed while the creature was read */
        freeCard(card, actor, img);
        all[kind] = card;
        changed.add(kind);
      } catch (e) { oops(e); }
    }
    if (!changed.size) return { write: false };
    for (const kind of changed) {
      const { facts } = await factsOf(keeper.get(kind), needsWords(all[kind]));   /* read already, unless a try taught the card an ability meanwhile */
      recordSeen(all[kind], buildSections({ ...facts, lore: loreLines(all[kind]) }), headOf(facts));
    }
    return { ok: true };
  });
}
/* Forgotten or hidden numbers must not come back with the next blow: every creature of that card already hurt in a running fight gives no more
 * HP clues in that fight (its count, watch.mjs, is marked unclean). One not hurt yet starts from its full HP, so it still teaches. */
async function spoilHp(kind) {
  for (const c of game.combats ?? []) {
    const hp = c.flags?.[ID]?.hp ?? {}, up = {};
    for (const x of c.combatants ?? []) {
      const rec = hp[x.tokenId], actor = x.token?.actor ?? game.scenes?.get(x.sceneId)?.tokens?.get(x.tokenId)?.actor;
      if (rec?.clean && (!actor || kindOf(actor, true) === kind)) up[`flags.${ID}.hp.${x.tokenId}`] = { ...rec, clean: false };
    }
    if (Object.keys(up).length) try { await c.update(up, { render: false }); } catch (e) { console.warn(`${ID} |`, e); }
  }
}

/* A card whose own creature has left it goes to another world actor that uses it. One kept off the cards leaves neither its name nor its picture
 * there, and with nobody to take the card over it stays out of the players' sight (0.4.2). */
function passOn(card, kind, actor) {
  const users = game.actors.filter(a => a.id !== actor.id && a.type === "npc" && kindOf(a, true) === kind), other = users.find(a => !offCards(a)) ?? users[0];
  card.ref = other?.uuid ?? "";
  card.off = offCards(actor);
  if (card.off && other) { card.name = other.name; card.img = pictureOf(other); }
}
/* A creature's world actor deleted: a card that is drawn from it moves to another world actor of the same
 * kind, else keeps its compendium entry and what the party learned (RK-3). Active GM's page only. */
export async function onActorDeleted(actor) {
  if (!isActiveGM() || !actor) return;
  const uuid = actor.uuid;
  const hit = Object.entries(cards()).filter(([, c]) => c?.ref === uuid);
  if (!hit.length) return;
  /* the words are kept from the creature as it leaves (the 0.2.0 review's finding 3) */
  const read = {};
  for (const [kind, c] of hit) if (kindOf(actor, true) === kind) read[kind] = await readFacts(actor, { lore: c.lore ?? "", enrich: false }).catch(() => null);
  await mutate(async all => {
    for (const [kind] of hit) {
      const c = all[kind];
      if (!c) continue;
      const f = read[kind];
      if (f) recordSeen(c, buildSections(f), headOf(f));
      passOn(c, kind, actor);
    }
  });
}
/* A creature now uses another card (the GM tools' choice, a rename before first use): the card it left moves on the same way (0.4.0). Its words
 * aren't read again: the creature may be somebody else by now. A card it comes to that nothing can be drawn from (its own, left and taken
 * up again) gets it back. Active GM's page only. */
export async function onKindChanged(actor) {
  if (!isActiveGM() || actor?.type !== "npc" || actor.isToken || actor.pack) return;
  const uuid = actor.uuid, kind = kindOf(actor, true), here = cardOf(kind);
  const left = Object.entries(cards()).filter(([k, c]) => k !== kind && c?.ref === uuid).map(([k]) => k);
  const back = !!here && !(await cardActor(here, kind));
  if (!left.length && !back) return;
  await mutate(async all => {
    let write = false;
    for (const k of left) if (all[k]?.ref === uuid && kindOf(actor, true) !== k) { passOn(all[k], k, actor); write = true; }
    if (back && all[kind] && kindOf(actor, true) === kind && !(await refActor(all[kind], kind))) { all[kind].ref = uuid; write = true; }
    return { write };
  });
}

/* Old cards keep working (`v`, RK "Holding up through updates"): once, on the active GM's page. Each old
 * card's creature is read, when it still can be, so the card keeps the party's knowledge in words from now
 * on (the 0.2.0 review's finding 3). */
export async function migrate() {
  if (!isActiveGM()) return;
  const old = Object.entries(cards()).filter(([, c]) => c && (c.v ?? 1) < CARD_VERSION);
  if (!old.length) return;
  const read = {};
  for (const [kind, c] of old) {
    const a = await cardActor(c, kind).catch(() => null);
    if (a) read[kind] = await readFacts(a, { lore: c.lore ?? "", enrich: false }).catch(() => null);
  }
  await mutate(async all => {
    migrateCards(all);
    for (const [kind, f] of Object.entries(read)) if (all[kind] && f) recordSeen(all[kind], buildSections(f), headOf(f));
  });
}

/* ---- the socket ---- */
const waiting = new Map();   /* requestId -> { gmId: the GM asked, done } */
export function request(type, data, timeoutMs = 30000) {
  if (isActiveGM()) return route({ type, data }, game.user);
  if (!game.users.activeGM) return Promise.resolve({ ok: false, text: "Recall Knowledge needs a GM online." });
  const requestId = foundry.utils.randomID();
  return new Promise(resolve => {
    const timer = setTimeout(() => { waiting.delete(requestId); resolve({ ok: false, text: "The GM's page didn't answer." }); }, timeoutMs);
    waiting.set(requestId, { gmId: game.users.activeGM.id, done: r => { clearTimeout(timer); waiting.delete(requestId); resolve(r); } });
    game.socket.emit(SOCKET, { type, data, requestId });
  });
}

async function route(msg, user) {
  if (msg.type === "attempt") return handleAttempt(msg.data, user);
  if (msg.type === "edit") return user.isGM ? handleEdit(msg.data) : { ok: false };
  return { ok: false };
}

const handlers = new Map();
export const onSocket = (type, fn) => { handlers.set(type, fn); };

export function registerSocket() {
  game.socket.on(SOCKET, async (msg, senderId) => {
    /* a reply counts only from the GM who was asked or the one active now (RKS-4): the active GM can change while a request is out (0.4.0) */
    if (msg?.type === "reply") {
      const w = msg.userId === game.user.id ? waiting.get(msg.requestId) : null;
      if (w && (senderId === w.gmId || senderId === game.users.activeGM?.id) && game.users.get(senderId)?.isGM) w.done(msg.result);
      return;
    }
    if (handlers.has(msg?.type)) { handlers.get(msg.type)(msg, senderId); return; }
    if (!isActiveGM()) return;
    const user = game.users.get(senderId);
    if (!user) return;
    let result;
    try { result = await route(msg, user); } catch (e) { console.error(`${ID} |`, e); result = { ok: false, text: "Something went wrong on the GM's page." }; }
    game.socket.emit(SOCKET, { type: "reply", requestId: msg.requestId, userId: senderId, result });
  });
}
