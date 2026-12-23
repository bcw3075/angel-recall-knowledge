/* The module's styles, put into the page from code (a browser keeps a module's .css file across releases).
 * Foundry's own look: every colour, size and font is one of Foundry's variables, so the windows follow the
 * user's theme (dark or light) and font size; buttons, fields and hints are Foundry's own classes. */
import { ID } from "./ids.mjs";

const CSS = `
.${ID}-card .window-content, .${ID}-list .window-content { padding: 0; overflow: hidden; }
/* never so short that the bar at the bottom runs out of the window */
.${ID}-card:not(.minimized, .minimizing, .maximizing) { min-width: 26rem; min-height: 30rem; }
.${ID}-card .rk-wrap { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.${ID}-card p, .${ID}-list p { margin: 0; }
.${ID}-card .rk-sub, .${ID}-list .rk-sub { color: var(--color-form-hint); font-weight: normal; }
/* a hint looks as in Foundry's forms, which style it only inside a form of theirs */
.${ID}-card .hint, .${ID}-list .hint { color: var(--color-form-hint); font-size: var(--font-size-14); font-style: italic; font-weight: normal; }

.${ID}-card .rk-head { flex: none; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 1rem; margin: 0.5rem 1rem 0; padding-bottom: 0.25rem; border-bottom: 2px solid var(--color-pf-primary-lighter); }
.${ID}-card .rk-head h2 { margin: 0; border: 0; font-size: var(--font-size-28); color: var(--color-text-emphatic); }
.${ID}-card .rk-wrap > .rk-note { flex: none; margin: 0.5rem 1rem 0; }
/* a strip of its own, with an edge: without one, a section cut off by the scrolling list seemed to run on under the words */
.${ID}-card .rk-wrap > .rk-seen-note { margin: 0; padding: 0.25rem 1rem; border-top: 1px solid var(--rk-line); background: var(--rk-tint); }

.${ID}-card .rk-card { flex: 1 1 0; min-height: 4rem; overflow-y: auto; margin-top: 0.25rem; padding: 0.5rem 0.5rem 0; mask-image: linear-gradient(transparent, black 1rem); scrollbar-gutter: stable; }
.${ID}-card .rk-sec { display: flex; flex-direction: column; gap: 0.25rem; padding: 0.5rem; border-inline-start: 3px solid transparent; border-bottom: 1px solid var(--rk-line); cursor: var(--cursor-pointer); }
.${ID}-card .rk-sec:last-child { border-bottom: 0; }
.${ID}-card, .${ID}-list { --rk-line: color-mix(in srgb, var(--color-text-subtle) 35%, transparent); --rk-tint: color-mix(in srgb, var(--color-text-primary) 8%, transparent); }
.${ID}-card .rk-sec:not(.rk-plain):hover { background: var(--rk-tint); }
.${ID}-card .rk-sec.rk-picked { background: var(--rk-tint); border-inline-start-color: var(--color-warm-1); }
.${ID}-card .rk-sec-head { display: flex; align-items: baseline; gap: 0.5rem; }
.${ID}-card .rk-ask { all: unset; cursor: var(--cursor-pointer); flex: 1 1 auto; min-width: 0; border-radius: 4px; }
.${ID}-card .rk-plain, .${ID}-card .rk-plain .rk-ask { cursor: auto; }
.${ID}-card .rk-ask:focus-visible { outline: 2px solid var(--color-warm-1); outline-offset: 2px; }
.${ID}-card .rk-sec-name { font-weight: bold; color: var(--color-text-emphatic); }
.${ID}-card .rk-sec-what { margin-inline-start: 0.5rem; }
.${ID}-card .rk-sec-status { flex: none; color: var(--color-form-hint); }
.${ID}-card .rk-tool, .${ID}-card .rk-gap { align-self: center; flex: none; width: 3.5rem; }
.${ID}-card .rk-tool { height: 1.75rem; min-height: 0; margin-block: -0.25rem; padding: 0; }
.${ID}-card .rk-line, .${ID}-card .rk-sec details { line-height: 1.4; }
.${ID}-card .rk-sec summary { cursor: var(--cursor-pointer); }
.${ID}-card .rk-hidden, .${ID}-card .rk-hidden > summary { color: var(--color-text-subtle); }
.${ID}-card .rk-line.rk-known::before, .${ID}-card details.rk-known > summary::before { content: "\\2713  "; color: var(--color-level-success-border); font-weight: bold; }
.${ID}-card .rk-fought { margin-inline-start: 0.25rem; color: var(--color-form-hint); }
.${ID}-card .rk-desc { margin: 0.25rem 0 0.25rem 1rem; color: var(--color-text-secondary); cursor: auto; user-select: text; }
.${ID}-card .rk-desc p { margin: 0 0 0.25rem; }
.${ID}-card .rk-wrong { color: var(--color-text-subtle); }
.${ID}-card .rk-wrong b { font-weight: normal; }
.${ID}-card .rk-lie { display: flex; flex-direction: column; align-items: flex-start; gap: 0.25rem; padding-inline-start: 0.5rem; border-inline-start: 3px double currentColor; }
.${ID}-card .rk-smudge { display: flex; gap: 0.5rem; padding: 0.25rem 0; filter: blur(4px); opacity: 0.6; }
.${ID}-card .rk-smudge i { height: 0.6rem; border-radius: 4px; background: var(--color-text-subtle); }
.${ID}-card .rk-smudge i:nth-child(1) { width: 18%; }
.${ID}-card .rk-smudge i:nth-child(2) { width: 31%; }
.${ID}-card .rk-smudge i:nth-child(3) { width: 12%; }
.${ID}-card .rk-smudge i:nth-child(4) { width: 22%; }
.${ID}-card textarea { width: 100%; min-height: 5rem; resize: vertical; }

.${ID}-card .rk-tools { border-bottom: 1px solid var(--rk-line); padding: 0.5rem; }
.${ID}-card .rk-tools > summary { cursor: var(--cursor-pointer); }
.${ID}-card .rk-toolbox { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.5rem 0 0.25rem 1rem; }
.${ID}-card .rk-char { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.25rem 0.5rem; }
.${ID}-card .rk-char > :last-child:not(:first-child) { margin-inline-start: auto; }   /* a name too long for one line: its buttons stay at the right */
.${ID}-card .rk-gmbar { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.${ID}-card .rk-apart { margin-top: 0.25rem; padding-top: 0.5rem; border-top: 1px solid var(--rk-line); }
.${ID}-card p.rk-note:empty, .${ID}-card .rk-gmbar:empty { display: none; }
/* in the dark theme Foundry draws an empty tick box and a field with no edge, in nearly the window's own colour */
.${ID}-card label.rk-check input[type="checkbox"]:not(:checked) { --checkbox-background-color: var(--color-text-subtle); --checkbox-font-weight: unset; }
.${ID}-card select, .${ID}-card textarea { border-color: var(--color-text-subtle); }
.${ID}-card label.rk-check { display: flex; align-items: center; gap: 0.25rem; }

.${ID}-card .rk-foot { flex: 0 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 0.5rem; padding: 0.75rem 1rem; border-top: 1px solid var(--rk-line); background: var(--rk-tint); }
.${ID}-card .rk-result { font-weight: bold; color: var(--color-text-emphatic); }
.${ID}-card .rk-asking { display: flex; align-items: center; gap: 0.35rem; }
.${ID}-card .rk-asking select { flex: 0 1 14rem; }
.${ID}-card .rk-foot > * { flex: none; }
.${ID}-card .rk-foot > .rk-choices { flex: 0 1 auto; min-height: 2.25rem; display: grid; grid-template-columns: 1fr 1fr; gap: 0.25rem; max-height: 9.5rem; overflow-y: auto; }
.${ID}-card .rk-choice { justify-content: space-between; gap: 0.75rem; min-width: 0; white-space: normal; height: auto; padding-block: 0.25rem; text-align: start; }
.${ID}-card .rk-choice[aria-pressed="true"] { border-color: var(--color-warm-1); box-shadow: inset 0 0 0 1px var(--color-warm-1); background: color-mix(in srgb, var(--color-warm-1) 25%, var(--button-background-color)); font-weight: bold; }
.${ID}-card .rk-choice .rk-like { flex: none; opacity: 0.8; }
.${ID}-card .rk-gobar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.${ID}-card .rk-gobar .rk-note { flex: 1 1 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.5rem; }
.${ID}-card .rk-go { flex: none; width: 12rem; white-space: normal; min-height: 2.25rem; height: auto; font-weight: bold; text-transform: none; }
.${ID}-card .rk-go:not(:disabled) { --button-background-color: var(--color-warm-1); --button-border-color: var(--color-warm-1); --button-text-color: var(--color-cool-5); }
/* a greyed Roll is quieter than the card above it */
.${ID}-card .rk-go:disabled { background: none; color: var(--color-text-subtle); border-color: var(--rk-line); }
.${ID}-card .rk-gmfoot button:disabled { pointer-events: none; }   /* so the reason on its wrapper shows */
.${ID}-card .rk-gmfoot { padding-bottom: 0.5rem; border-bottom: 1px solid var(--rk-line); display: flex; align-items: center; justify-content: space-between; gap: 1rem; }

.${ID}-list .window-content { display: flex; flex-direction: column; }
.${ID}-list .rk-rows { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 0 0.5rem 0.5rem; }
.${ID}-list .rk-how { flex: none; padding: 0.5rem 1rem; }
.${ID}-list .rk-empty { padding: 0.75rem 0.5rem 0; }
.${ID}-list .rk-rows:has(.rk-empty) { flex: none; padding-bottom: 0; }
.${ID}-list .rk-row { width: 100%; height: auto; justify-content: flex-start; gap: 0.75rem; padding: 0.5rem; text-align: start; background: none; border: 0; border-bottom: 1px solid var(--rk-line); border-radius: 0; color: inherit; }
.${ID}-list .rk-row:hover { background: var(--rk-tint); }
.${ID}-list .rk-row:last-child { border-bottom: 0; }
.${ID}-list .rk-row img, .${ID}-list .rk-row > i { flex: none; width: 40px; height: 40px; object-fit: contain; border: 0; }
.${ID}-list .rk-row > i { display: grid; place-content: center; font-size: var(--font-size-24); color: var(--color-text-subtle); }
.${ID}-list .rk-what { display: flex; flex-direction: column; min-width: 0; }

.${ID}-chat p { margin: 0 0 0.25rem; }
.${ID}-chat .${ID}-note { color: var(--color-text-secondary); }
.${ID}-chat .${ID}-buttons { display: flex; flex-wrap: wrap; gap: 0.25rem; margin-top: 0.25rem; }
.${ID}-chat .${ID}-buttons button { flex: 1 1 auto; width: auto; margin: 0; }
.${ID}-lore-body { display: flex; gap: 0.75rem; align-items: center; }
.${ID}-lore-body p { margin: 0; }
.${ID}-lore-how { margin: 0; }
.${ID}-lore-body img { width: 64px; height: 64px; object-fit: contain; border: 0; }
`;

export function injectStyle() {
  if (document.getElementById(`${ID}-style`)) return;
  const el = document.createElement("style");
  el.id = `${ID}-style`;
  el.textContent = CSS;
  document.head.appendChild(el);
}
