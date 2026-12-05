/* The roll itself goes through PF2e's own Recall Knowledge action, so every bonus PF2e knows is
 * carried, with its chat card switched off (it would show the DC and the degree). Only the total and
 * the d20 come back; the active GM's page works out the degree.
 *
 * The call (`message: { create: false }`, reading `results[0].roll`) follows
 * PF2e Recall Knowledge Assistant 1.2.1's roll.js (MIT, Copyright (c) 2026 Vachna; the full licence
 * notice is in rules.mjs and lore.mjs). */
import { ID } from "./ids.mjs";

export const MARK = `${ID}Roll`;

export async function rollCheck({ roller, target, slug, event }) {
  const action = game.pf2e?.actions?.get?.("recall-knowledge");
  if (!action) throw new Error("PF2e's Recall Knowledge action is missing");
  const results = await action.use({ statistic: slug, actors: [roller], target, event, message: { create: false }, [MARK]: true });
  const roll = results?.[0]?.roll;
  if (!roll || typeof roll.total !== "number") return null;   /* the player closed PF2e's roll dialog */
  const d20 = roll.terms?.find(t => t.faces === 20);
  const nat = d20?.results?.find(r => r.active !== false)?.result ?? null;
  return { total: roll.total, nat };
}
