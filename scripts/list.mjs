/* "What we know": every card the party has, opened from the token controls' brain button or PF2e HUD's
 * Recall Knowledge button when nothing is targeted. Players see only cards they have learned something on; a GM sees every card. */
import { ID, esc } from "./ids.mjs";
import { cards, offCards } from "./store.mjs";
import { SECTIONS, SECTION_KEYS } from "./sections.mjs";
import { rowsFor } from "./rules.mjs";
import { openKind } from "./card.mjs";

let app = null;

/* a player doesn't get a row for a card whose creature the GM keeps off the cards (RK-10) */
function hiddenFromPlayers(c) {
  const a = c?.ref ? fromUuidSync(c.ref, { strict: false }) : null;
  return !!a && offCards(a);
}

class ListApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = { id: `${ID}-list`, classes: [`${ID}-list`], window: { title: "What we know", icon: "fa-solid fa-book-open", resizable: true }, position: { width: 420, height: 520 } };
  _renderHTML() {
    const all = cards();
    const gm = game.user.isGM;
    const rows = rowsFor(all, gm, SECTION_KEYS).filter(r => gm || !hiddenFromPlayers(all[r.kind]));
    if (!rows.length) return `<p>Nothing learned yet. Target a creature and press the brain button (or Recall Knowledge) to ask about it.</p>`;
    return rows.map(r => {
      const sub = `Known: ${r.known} of ${SECTIONS.length} sections${r.partial ? `, ${r.partial} in part` : ""}${gm ? `; ${r.tried} character${r.tried === 1 ? "" : "s"} tried` : ""}`;
      return `<div class="rk-row" data-kind="${esc(r.kind)}" role="button" tabindex="0">${r.img ? `<img src="${esc(r.img)}" alt="">` : ""}`
        + `<div><div><b>${esc(r.name)}</b></div><div class="rk-sub">${sub}</div></div></div>`;
    }).join("");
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
