/* The module's id and socket channel, and two tiny helpers every file uses. */
export const ID = "angel-recall-knowledge";
export const SOCKET = `module.${ID}`;
/* Foundry's own escaping (a Foundry global, read only when called) */
export const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
/* a uuid made safe to be a key of the `cards` setting */
export const safeKey = s => String(s ?? "").replace(/[^A-Za-z0-9_-]/g, "_");

/* a Lore skill's name with the word in it: PF2e names one made by hand as it was typed ("Warfare") */
export const loreName = label => (/\blore\b/i.test(label ?? "") ? label : `${label} Lore`);
