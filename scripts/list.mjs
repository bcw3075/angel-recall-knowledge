/* "What we know": every card the party has, opened from the token controls' brain button or PF2e HUD's
 * Recall Knowledge button when nothing is targeted. Players see only cards they have learned something on; a GM sees every card. */
import { ID } from "./ids.mjs";
import { cards } from "./store.mjs";
import { SECTIONS } from "./sections.mjs";
import { openKind } from "./card.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
let app = null;

export function rowsFor(all, isGM) {
  return Object.entries(all).map(([kind, c]) => {
    const known = SECTIONS.filter(([k]) => c.known?.[k] === "all" || (c.lies?.[k] && !c.lies[k].wrong)).length;
    const partial = SECTIONS.filter(([k]) => Array.isArray(c.known?.[k]) && c.known[k].length).length;
    const any = known + partial > 0 || c.identified;
    if (!isGM && !any) return null;
    return { kind, name: isGM || c.identified ? c.name : "Unknown creature", img: c.img, known, partial, tried: Object.keys(c.chars ?? {}).length };
  }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}

class ListApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = { id: `${ID}-list`, classes: [`${ID}-list`], window: { title: "What we know", icon: "fa-solid fa-book-open", resizable: true }, position: { width: 420, height: 520 } };
  async _renderHTML() {
    const rows = rowsFor(cards(), game.user.isGM);
    if (!rows.length) return `<p>Nothing learned yet. Target a creature and press the brain button (or Recall Knowledge) to ask about it.</p>`;
    return rows.map(r => `<div class="rk-row" data-kind="${esc(r.kind)}" role="button" tabindex="0">${r.img ? `<img src="${esc(r.img)}" alt="">` : ""}<div><div><b>${esc(r.name)}</b></div><div class="rk-sub">Known: ${r.known} of ${SECTIONS.length} sections${r.partial ? `, ${r.partial} in part` : ""}${game.user.isGM ? `; ${r.tried} character${r.tried === 1 ? "" : "s"} tried` : ""}</div></div></div>`).join("");
  }
  _replaceHTML(html, content) {
    content.innerHTML = html;
    for (const row of content.querySelectorAll("[data-kind]")) {
      const go = () => { openKind(row.dataset.kind); };
      row.addEventListener("click", go);
      row.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); } });
    }
  }
  _onClose(o) { super._onClose(o); app = null; }
}

export function openList() { app ??= new ListApp(); app.render({ force: true }); return app; }
export function refreshList() { if (app?.rendered) app.render(); }
