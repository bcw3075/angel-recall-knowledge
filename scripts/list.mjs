/* "What we know": every card the party has, opened from the token controls' brain button or PF2e HUD's
 * Recall Knowledge button when nothing is targeted. Players see only cards they have learned something on; a GM sees every card. */
import { ID, esc } from "./ids.mjs";
import { cards, offCards } from "./store.mjs";
import { SECTIONS, SECTION_KEYS } from "./sections.mjs";
import { rowsFor } from "./rules.mjs";
import { openKind } from "./card.mjs";
import { openingPlace, rememberPlace, sizedByHand, mapLeft } from "./place.mjs";

let app = null;

/* a player doesn't get a row for a card whose creature the GM keeps off the cards (RK-10) */
function hiddenFromPlayers(c) {
  const a = c?.ref ? fromUuidSync(c.ref, { strict: false }) : null;
  return !!a && offCards(a);
}

function shownRows() {
  const all = cards(), gm = game.user.isGM;
  return rowsFor(all, gm, SECTION_KEYS).filter(r => gm || !hiddenFromPlayers(all[r.kind]));
}

const rowsHeight = () => Math.min(520, 90 + 57 * Math.max(1, shownRows().length));

class ListApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = { id: `${ID}-list`, classes: [`${ID}-list`], window: { title: "What we know", icon: "fa-solid fa-book-open", resizable: true }, position: { width: 420, height: 520 } };
  /* beside where a card opens, so opening one from the list doesn't cover it; as tall as its rows until someone sizes it */
  constructor() {
    super({ position: openingPlace("list", { left: mapLeft() + 572, top: 48, width: 420, height: rowsHeight() }) });
    if (!sizedByHand("list")) this.fitted = Math.round(this.position.height);
  }
  _onPosition(position) { super._onPosition(position); rememberPlace(this, "list", position); }
  /* a creature learned about while the list is open makes room for its row */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const height = rowsHeight();
    if (!this.fitted || height === this.fitted || Math.round(this.position.height) !== this.fitted) return;
    this.fitted = height;
    this.setPosition({ height });
  }
  _renderHTML() {
    const gm = game.user.isGM;
    const rows = shownRows();
    this.drawn = JSON.stringify(rows);
    if (!rows.length) return `<p class="rk-empty">Nothing learned yet.</p>`;
    return rows.map(r => {
      const sub = `${r.known} of ${SECTIONS.length} sections known${r.partial ? `, ${r.partial} in part` : ""}${gm ? `, ${r.tried ? `${r.tried} character${r.tried === 1 ? "" : "s"} tried` : "nobody tried"}` : ""}`;
      return `<button type="button" class="rk-row" data-kind="${esc(r.kind)}">${r.img ? `<img src="${esc(r.img)}" alt="">` : `<i class="fa-solid fa-paw" inert></i>`}`
        + `<span class="rk-what"><b>${esc(r.name)}</b><span class="rk-sub">${esc(sub)}</span></span></button>`;
    }).join("");
  }
  _replaceHTML(html, content) {
    const top = content.querySelector(".rk-rows")?.scrollTop ?? 0;
    const at = content.contains(document.activeElement) ? document.activeElement.dataset.kind : null;
    content.innerHTML = `<p class="rk-how">To ask about a creature, target it and press Recall Knowledge.</p><div class="rk-rows">${html}</div>`;
    content.querySelector(".rk-rows").scrollTop = top;
    for (const img of content.querySelectorAll("img")) img.addEventListener("error", () => { const i = document.createElement("i"); i.className = "fa-solid fa-paw"; i.inert = true; img.replaceWith(i); });   /* its picture is gone from the server */
    for (const row of content.querySelectorAll("[data-kind]")) {
      row.addEventListener("click", () => { openKind(row.dataset.kind); });
      if (row.dataset.kind === at) row.focus({ preventScroll: true });
    }
  }
  _onClose(o) { super._onClose(o); app = null; }
}

export function openList() { app ??= new ListApp(); app.render({ force: true }); return app; }
/* only when a row changed: in a fight the cards change at most hits, a row far less often (0.4.0) */
export function refreshList() { if (app?.rendered && app.drawn !== JSON.stringify(shownRows())) app.render(); }
