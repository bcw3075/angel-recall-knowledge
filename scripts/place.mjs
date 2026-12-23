/* Where the module's windows open: at the left of the map the first time, then where this browser last had
 * them (place and size), and never exactly over another window. Foundry v14's windows don't remember
 * their place themselves. */
import { ID } from "./ids.mjs";

const TITLE_BAR = 36;   /* Foundry's --header-height */
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 12;
const round = p => ({ left: Math.round(p.left), top: Math.round(p.top), width: Math.round(p.width), height: Math.round(p.height) });

/* the first free column of the map: beside the scene controls */
export const mapLeft = () => Math.round((document.querySelector("#scene-controls")?.getBoundingClientRect().right || 90) + 12);

/* `taken`: the { left, top } of every window already open. Steps by a title bar until the spot is free,
 * inside the screen. */
export function freeSpot(want, taken, view) {
  const width = Math.min(want.width, view.width), height = Math.min(want.height, view.height);
  const fit = p => ({ left: Math.max(0, Math.min(p.left, view.width - width)), top: Math.max(0, Math.min(p.top, view.height - height)) });
  const first = fit(want), free = p => !taken.some(t => near(t.left, p.left) && near(t.top, p.top));
  /* down and right; from the corner of the screen, up and left */
  for (const way of [1, -1]) for (let i = 0; i < 40; i++) {
    const at = fit({ left: first.left + way * i * TITLE_BAR, top: first.top + way * i * TITLE_BAR });
    if (free(at)) return { ...at, width, height };
  }
  return { ...first, width, height };   /* the window fills the screen: nowhere to step */
}

export function openingPlace(key, first) {
  const saved = game.settings.get(ID, "places")?.[key];
  return freeSpot({ ...first, ...saved }, taken(), { width: window.innerWidth, height: window.innerHeight });
}
/* where the other open windows are; Foundry's older ones (many of PF2e's) are in `ui.windows` */
const openWindows = self => [...foundry.applications.instances.values(), ...Object.values(ui.windows ?? {})].filter(a => a !== self && a.rendered && a.hasFrame !== false);
const taken = self => openWindows(self).map(a => a.position);

/* A question Foundry has put in the middle of the screen steps off another window's corner too: two players' Lore questions opened exactly
 * over each other. Two of different widths share their middle, not their corner, so the middle is what counts (0.4.1). Its measured size:
 * Foundry's own numbers may not be in yet. */
export function stepAside(app) {
  const el = app.element, width = el.offsetWidth, height = el.offsetHeight, view = { width: window.innerWidth, height: window.innerHeight };
  const at = { left: app.position.left ?? (view.width - width) / 2, top: app.position.top ?? (view.height - height) / 2 };
  /* a question's own position says "auto" for both sizes: measured, too */
  const others = openWindows(app).flatMap(a => {
    const p = a.position, box = a.element?.[0] ?? a.element, w = Number(p.width) || box?.offsetWidth || width, h = Number(p.height) || box?.offsetHeight || height;
    return [p, { left: p.left + (w - width) / 2, top: p.top + (h - height) / 2 }];
  });
  const { left, top } = freeSpot({ ...at, width, height }, others, view);
  if (left !== at.left || top !== at.top) app.setPosition({ left, top });
}

/* a window that fits its height to its rows (`app.fitted`) keeps doing so until someone changes the height */
export const sizedByHand = key => game.settings.get(ID, "places")?.[key]?.height !== undefined;
/* what to keep of a place: not a height the window chose itself */
export const placeToKeep = (now, fitted) => { const { height, ...rest } = now; return height === fitted ? rest : now; };

/* A window's `_onPosition`: its first call is the opening itself; after that a change is the user's, unless
 * the browser window changed size and Foundry only pushed ours back inside it. */
export function rememberPlace(app, key, position) {
  if (app.minimized || app.element?.ownerDocument !== document) return;   /* minimized, or detached into its own browser window */
  const now = round(position), view = `${window.innerWidth}x${window.innerHeight}`;
  const was = app.lastPlace;
  app.lastPlace = { ...now, view };
  if (!was || was.view !== view || ["left", "top", "width", "height"].every(k => was[k] === now[k])) return;
  if (app.fitted && now.height === app.fitted && was.height !== now.height) return;   /* the list growing by itself */
  clearTimeout(app.placeTimer);
  app.placeTimer = setTimeout(() => {
    game.settings.set(ID, "places", { ...game.settings.get(ID, "places"), [key]: placeToKeep(now, app.fitted) }).catch(e => console.warn(`${ID} |`, e));
  }, 400);
}
