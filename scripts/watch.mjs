/* Learning from fights, the Foundry part (0.4.0): the active GM's page reads each public PF2e chat card of a started fight and puts what the
 * table saw on the creature's shared card. It only reads: nothing of PF2e or another module is wrapped. The rules are in sight.mjs, the one
 * write in store.mjs (learnInFight). Everything about the creature at that moment is read in the hook itself, before anything is awaited. */
import { ID } from "./ids.mjs";
import { numbersOf, isTemp } from "./facts.mjs";
import { learnInFight, offCards } from "./store.mjs";
import { SAVES, mayTeach, dcKey, checkBound, saveBound, addClue, hpStep, parseApplications, statedNumbers, iwrMatch, iwrLine, dealtTypes, typesSeen, seeAttack, seeSpell, seeLine } from "./sight.mjs";

const TOOLBELT = "pf2e-toolbelt", VISIONER = "pf2e-visioner";
const warn = text => { console.warn(`${ID} | ${text}`); };
const active = id => !!game.modules.get(id)?.active;
const setting = (scope, key) => { try { return game.settings.get(scope, key); } catch { return null; } };

/* ---- who is meant, and may it teach (F-1) ---- */
const tokenAt = uuid => { const d = uuid ? fromUuidSync(uuid, { strict: false }) : null; return d?.documentName === "Token" ? d : null; };
const speakerToken = m => (m.speaker?.scene && m.speaker?.token ? game.scenes.get(m.speaker.scene)?.tokens.get(m.speaker.token) ?? null : null);
/* a fight is found by its combatants: one started the usual way is linked to no scene (traps) */
const fightOf = token => game.combats.find(c => c.started && c.combatants.some(x => x.tokenId === token.id && x.sceneId === token.parent?.id)) ?? null;
/* With PF2e Visioner on: does one of the party's characters see it? No character's token on the scene, or no answer: yes. */
function perceived(token) {
  const api = active(VISIONER) ? game.modules.get(VISIONER).api : null;
  if (typeof api?.getVisibility !== "function") return true;
  const party = new Set((game.actors.party?.members ?? []).map(a => a?.id));
  const eyes = [...(token.parent?.tokens ?? [])].filter(t => t.actor?.type === "character" && (party.size ? party.has(t.actor.id) : t.actor.hasPlayerOwner));
  if (!eyes.length) return true;
  try { return eyes.some(t => { const s = api.getVisibility(t.id, token.id); return !s || s === "observed" || s === "concealed"; }); } catch { return true; }
}
function teaches(token, message) {
  const actor = token?.actor;
  if (!actor || actor.type !== "npc") return false;
  return mayTeach({
    on: setting(ID, "fights"), type: actor.type, inFight: fightOf(token), hidden: token.hidden, offCards: offCards(actor), perceived: perceived(token),
    message: { whisper: message.whisper ?? [], blind: message.blind, mode: message.flags?.pf2e?.context?.messageMode ?? null },
  });
}

/* ---- the kinds of card; each answers a list of { token, learn, hit? } ---- */
/* the creature's own item a card came from */
function ownItem(token, f) {
  const uuid = String(f.origin?.uuid ?? "");
  return uuid.startsWith(`${token.actor.uuid}.Item.`) ? uuid.split(".Item.").pop() : null;
}
const lineOf = (sections, sec, item) => sections.find(s => s.key === sec)?.lines.find(l => l.item === item) ?? null;

/* a check against its AC or a save DC (F-4, F-5) */
function fromCheck(message, ctx) {
  const key = dcKey(ctx.dc?.slug), token = key && ctx.type !== "saving-throw" ? tokenAt(ctx.target?.token) : null;
  /* PF2e's "show results" off: the table doesn't see whether it hit */
  if (!token || game.pf2e?.settings?.metagame?.results === false || !teaches(token, message)) return [];
  const n = numbersOf(token.actor), plain = key === "ac" ? n.ac : n.saves[key];
  const bound = checkBound({ key, total: message.rolls?.[0]?.total, dc: Number(ctx.dc.value), plain });
  return bound ? [{ token, learn: card => addClue(card, key, plain, bound, warn) }] : [];
}

/* its own saving throw (F-5): `roll` { total, nat, mods } */
function fromSave(token, key, roll) {
  const stat = token.actor.saves?.[key], plain = numbersOf(token.actor).saves[key];
  if (!stat || plain == null) return [];
  const temp = isTemp(token.actor);
  const own = (stat.modifiers ?? []).filter(m => m.enabled !== false && !m.ignored && !temp(m)).map(m => ({ slug: m.slug, modifier: m.modifier }));
  const bound = saveBound({ ...roll, own, plain });
  return bound ? [{ token, learn: card => addClue(card, key, plain, bound, warn) }] : [];
}

/* a Strike of its own, or that Strike's damage (F-2) */
function fromStrike(token, item, rolled) {
  return [{ token, learn: (card, sections) => {
    const line = lineOf(sections, "attacks", item);
    return line ? seeAttack(card, line.id, line.data, rolled.length ? typesSeen(line.data.damage, rolled) : []) : false;
  } }];
}
function rolledTypes(roll) {
  try {
    return (roll?.instances ?? []).flatMap(i => {
      if (i.persistent) return [{ type: i.type, category: "persistent" }];
      const part = ["splash", "precision"].filter(c => i.componentTotal(c) > 0), extra = part.reduce((s, c) => s + i.componentTotal(c), 0);
      return [...(i.total > extra || !part.length ? [{ type: i.type }] : []), ...part.map(category => ({ type: i.type, category }))];
    });
  } catch { return []; }
}

/* PF2e Toolbelt can keep a monster's ability and spell cards anonymous ("Is using an ability..") until the GM reveals them: the table saw no
 * words, so nothing is learned until then. A spell a party member has is shown at once. */
function shown(message, kind, item) {
  if (!active(TOOLBELT) || !setting(TOOLBELT, `anonymous.${kind}`) || message.flags?.[TOOLBELT]?.anonymous?.revealed) return true;
  if (kind !== "spell" || !item?.sourceId) return false;
  return (game.actors.party?.members ?? []).some(a => (a?.itemTypes?.spell ?? []).some(sp => {
    const e = sp.sourceId === item.sourceId ? sp.spellcasting : null;
    if (!e) return false;
    if (e.category !== "prepared") return true;
    return e.isFlexible ? !!sp.system?.location?.signature : Object.values(e.system?.slots ?? {}).some(s => Object.values(s?.prepared ?? {}).some(p => p?.id === sp.id));
  }));
}
/* its ability's card, or a spell it cast (F-2) */
function fromItem(message, f, ctx) {
  const token = speakerToken(message);
  if (!token?.actor || message.rolls?.length) return [];
  const id = ctx.type === "self-effect" ? ctx.item : ownItem(token, f), item = id ? token.actor.items.get(id) : null;
  if (!item) return [];
  if (item.type === "action" && (!ctx.type || ctx.type === "self-effect")) {
    if (!shown(message, "action", item) || !teaches(token, message)) return [];
    return [{ token, learn: (card, sections) => {
      for (const sec of ["abilities", "reactions"]) { const line = lineOf(sections, sec, id); if (line) return seeLine(card, sec, line.id); }
      return false;
    } }];
  }
  /* a spell only shown in chat makes the same card: a cast carries this option (traps) */
  if (item.type === "spell" && f.casting?.id && f.origin?.rollOptions?.includes("origin:action:slug:cast-a-spell")) {
    if (!shown(message, "spell", item) || !teaches(token, message)) return [];
    const entry = item.isRitual ? "rituals" : f.casting.id;
    return [{ token, learn: (card, sections) => { const line = lineOf(sections, "spells", entry); return line ? seeSpell(card, line.id, item.name) : false; } }];
  }
  return [];
}

/* the damage roll a damage card came from: the latest one of the same item */
function rollBehind(message, uuid) {
  const all = game.messages?.contents ?? [];
  for (let i = all.length - 1, n = 0; uuid && i >= 0 && n < 40; i--, n++) {
    const m = all[i], f = m.flags?.pf2e;
    if (m.id !== message.id && f?.context?.type === "damage-roll" && f.origin?.uuid === uuid) return m.rolls?.[0] ?? null;
  }
  return null;
}
/* PF2e's damage-taken card (F-3, F-6, F-8). It comes after the hit points are written; a hit brought to nothing has no `appliedDamage`. */
function fromDamage(message, f, ctx) {
  const token = speakerToken(message), actor = token?.actor, did = f.appliedDamage;
  if (!actor || (did && did.uuid !== actor.uuid) || !teaches(token, message)) return [];
  const content = message.content, truth = numbersOf(actor).hp, hp = actor.system.attributes?.hp ?? {}, after = Number(hp.value);
  const lost = path => Number((did?.updates ?? []).find(u => u.path === `system.attributes.hp.${path}`)?.value ?? 0);
  const temp = Number(hp.temp ?? 0) > 0 || lost("temp") !== 0, healing = !!did?.isHealing, said = statedNumbers(content), off = lost("value");
  /* what the table was told: more than it had left when it drops, so the card's own words say it */
  const amount = healing || !(off || temp) ? 0 : after > 0 ? (said.includes(off) ? off : NaN) : said.length === 1 ? said[0] : NaN;
  const out = { token, hp: { before: after + off, after, temp, amount, healing, truth } };
  if (healing) return [out];
  const applied = parseApplications(content), attrs = actor.attributes ?? {};
  const matched = applied.map(a => iwrMatch(a, attrs)).filter(Boolean).map(({ key, entry }) => ({ key, entry: { type: entry.type, label: entry.label } }));
  if (matched.length) out.learn = (card, sections) => matched.reduce((any, m) => { const l = iwrLine(sections, m); return (l && seeLine(card, l.sec, l.id)) || any; }, false);
  if (amount > 0 && game.pf2e?.settings?.iwr) {
    const sure = f.origin?.type === "condition" ? (ctx.options ?? []).map(o => /^damage:type:(.+)$/.exec(o)?.[1]).filter(Boolean) : [];
    const roll = sure.length ? null : rollBehind(message, f.origin?.uuid), by = roll?.options?.bypass;
    out.hit = dealtTypes({
      amount, applications: applied, sure, total: roll?.total ?? null, instances: (roll?.instances ?? []).map(i => ({ type: i.type, total: Number(i.total), persistent: !!i.persistent && !i.options?.evaluatePersistent })),
      bypass: !!(by?.resistance?.ignore?.length || by?.resistance?.redirect?.length || by?.immunity?.redirect?.length),
    });
  }
  return [out];
}

export function readCard(message) {
  const f = message.flags?.pf2e ?? {}, ctx = f.context ?? {};
  if (ctx.type === "damage-taken") return fromDamage(message, f, ctx);
  if (ctx.type === "saving-throw") {
    const token = speakerToken(message), key = SAVES.find(k => k === f.modifierName) ?? null, r = message.rolls?.[0];
    return token && key && r && teaches(token, message) ? fromSave(token, key, { total: r.total, nat: r.dice?.[0]?.total ?? null, mods: f.modifiers }) : [];
  }
  const out = fromCheck(message, ctx);
  if ((ctx.type === "attack-roll" || ctx.type === "damage-roll") && f.origin?.type === "melee") {
    const token = speakerToken(message), item = token?.actor ? ownItem(token, f) : null;
    if (item && teaches(token, message)) out.push(...fromStrike(token, item, ctx.type === "damage-roll" ? rolledTypes(message.rolls?.[0]) : []));
  }
  return out.length ? out : fromItem(message, f, ctx);
}

/* PF2e Toolbelt's Target Helper rolls a target's save inside the spell's own card: its flag keeps the total, the die, the modifiers at work and
 * whether it was private, and players see the total there */
export function readTargetSaves(message, change) {
  const h = message.flags?.[TOOLBELT]?.targetHelper, out = [];
  if (!h || h.private) return out;
  for (const [v, variant] of Object.entries(change?.saveVariants ?? {})) for (const id of Object.keys(variant?.saves ?? {})) {
    const save = h.saveVariants?.[v]?.saves?.[id], uuid = [...(h.targets ?? []), ...(h.splashTargets ?? [])].find(u => String(u).endsWith(`.Token.${id}`)), token = tokenAt(uuid);
    if (!save || save.private || !SAVES.includes(save.statistic) || !token || !teaches(token, message)) continue;
    out.push(...fromSave(token, save.statistic, { total: Number(save.value), nat: Number(save.die), mods: save.modifiers }));
  }
  return out;
}

/* ---- one at a time, in the order the cards came ---- */
let queue = Promise.resolve();
export function learnFrom(found) {
  for (const x of found) {
    const fight = x.hp ? fightOf(x.token) : null, { token } = x, actor = token.actor, img = token.texture?.src;
    queue = queue.then(async () => {
      let learn = x.learn ?? (() => false), clue = false;
      if (fight && Number.isFinite(x.hp.truth)) {
        const was = fight.flags?.[ID]?.hp?.[token.id] ?? null, { rec, bound } = hpStep(was, x.hp), before = learn;
        if (rec && JSON.stringify(rec) !== JSON.stringify(was)) await fight.update({ [`flags.${ID}.hp.${token.id}`]: rec }, { render: false });
        clue = !!bound;
        if (bound) learn = (card, sections) => { const a = before(card, sections), b = addClue(card, "hp", x.hp.truth, bound, warn); return a || b; };
      }
      if (x.learn || x.hit || clue) await learnInFight({ actor, img, learn, hit: x.hit ?? null });
    }).catch(e => { console.error(`${ID} |`, e); });
  }
  return queue;
}

const mine = () => !!game.users?.activeGM?.isSelf;
Hooks.on("createChatMessage", message => {
  if (!mine()) return;
  try { learnFrom(readCard(message)); } catch (e) { console.error(`${ID} |`, e); }
});
Hooks.on("updateChatMessage", (message, change) => {
  const c = change?.flags?.[TOOLBELT];
  if (!c || !mine()) return;
  try {
    if (c.anonymous?.revealed) learnFrom(fromItem(message, message.flags?.pf2e ?? {}, message.flags?.pf2e?.context ?? {}));
    if (c.targetHelper?.saveVariants) learnFrom(readTargetSaves(message, c.targetHelper));
  } catch (e) { console.error(`${ID} |`, e); }
});
