/* The module's id and socket channel, and two tiny helpers every file uses. */
export const ID = "angel-recall-knowledge";
export const SOCKET = `module.${ID}`;
/* Foundry's own escaping (a Foundry global, read only when called) */
export const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
/* a uuid made safe to be a key of the `cards` setting */
export const safeKey = s => String(s ?? "").replace(/[^A-Za-z0-9_-]/g, "_");
