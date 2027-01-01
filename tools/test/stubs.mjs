/* A thin stand-in for the Foundry and PF2e globals the module's files touch, so the unit tests can load
 * every script in plain Node (RK-6). Only what the tests use; each test sets the parts it needs. */
const escapeHTML = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* DOMParser: enough for `plain()`: elements found by a class or an attribute can be removed, the text read */
class FakeDoc {
  constructor(html) { this.html = html; }
  querySelectorAll(sel) {
    const doc = this, wants = sel.split(",").map(s => s.trim()).filter(s => /^[.[]/.test(s)).map(s => (s[0] === "." ? `class="${s.slice(1)}"` : s.slice(1, -1)));
    return wants.flatMap(w => [...this.html.matchAll(new RegExp(`<(\\w+)[^>]*${w}[^>]*>[\\s\\S]*?</\\1>`, "g"))]).map(m => ({ remove() { doc.html = doc.html.replace(m[0], ""); } }));
  }
  get body() { const doc = this; return { get textContent() { return doc.html.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"); } }; }
}
globalThis.DOMParser = class { parseFromString(html) { return new FakeDoc(html); } };

export const uuids = new Map();   /* what fromUuidSync answers */
globalThis.fromUuidSync = (uuid) => uuids.get(uuid) ?? null;
globalThis.fromUuid = async (uuid) => uuids.get(uuid) ?? null;

let settings = { "angel-recall-knowledge.cards": {}, "angel-recall-knowledge.takeOver": true, "angel-recall-knowledge.fights": true };
export const setSetting = (k, v) => { settings[k] = v; };
export const resetSettings = (cards = {}) => { settings["angel-recall-knowledge.cards"] = cards; };
export const written = [];
export const sent = [];

export const actors = new Map();
globalThis.game = {
  i18n: { localize: k => k },
  user: { id: "gm1", isGM: true, name: "GM" },
  users: { activeGM: { id: "gm1", isSelf: true }, get: () => null, some: () => false, filter: () => [] },
  settings: {
    get: (m, k) => structuredClone(settings[`${m}.${k}`]),
    set: async (m, k, v) => { settings[`${m}.${k}`] = structuredClone(v); written.push(k); return v; },
    register() {},
  },
  time: { worldTime: 0 },
  actors: { has: id => actors.has(id), get: id => actors.get(id), find: f => [...actors.values()].find(f), filter: f => [...actors.values()].filter(f), party: null },
  socket: { emit: (...a) => { sent.push(a); }, on() {} },
  modules: { get: () => ({}) },
  pf2e: { actions: { get: () => null } },
};
globalThis.foundry = {
  utils: { escapeHTML, deepClone: v => structuredClone(v), randomID: () => Math.random().toString(36).slice(2, 12) },
  applications: { api: { ApplicationV2: class { render() {} close() {} }, DialogV2: { confirm: async () => true, wait: async () => "declined" } }, ux: { TextEditor: { implementation: { enrichHTML: async h => h } } } },
};
export const hooks = {};   /* every handler of each hook of the module's own files */
globalThis.Hooks = { on(n, f) { (hooks[n] ??= []).push(f); }, once() {} };
globalThis.CONFIG = { PF2E: { conditionTypes: { frightened: "x", "off-guard": "x" }, weaknessTypes: { fire: "Fire", cold: "Cold" }, resistanceTypes: { fire: "Fire", cold: "Cold" }, attackEffects: { grab: "PF2E.Grab" }, creatureTraits: {}, actorSizes: {}, languages: {} } };
globalThis.ChatMessage = { implementation: { create: async () => ({}) }, getSpeaker: () => ({}), getWhisperRecipients: () => [] };
globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
globalThis.canvas = null;

/* a stand-in actor: flags, a uuid, and whatever the test gives it */
export function fakeActor({ id, name, type = "npc", source = "", flags = {}, ...rest }) {
  const a = {
    id, name, type, documentName: "Actor", uuid: `Actor.${id}`, _stats: { compendiumSource: source }, isToken: false, flags: { "angel-recall-knowledge": { ...flags } },
    getFlag(scope, key) { return this.flags[scope]?.[key]; },
    async setFlag(scope, key, v) { (this.flags[scope] ??= {})[key] = v; },
    async unsetFlag(scope, key) { delete this.flags[scope]?.[key]; },
    ...rest,
  };
  return a;
}
