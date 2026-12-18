/* The module's styles, put into the page from code (a browser keeps a module's .css file across releases). */
import { ID } from "./ids.mjs";

const CSS = `
.${ID}-card .window-content { padding: 0; background: #1d1a17; color: #efe6d8; }
.${ID}-card .rk-wrap { display: flex; gap: 14px; height: 100%; padding: 12px; box-sizing: border-box; font-family: var(--font-body, Signika), sans-serif; }
.${ID}-card .rk-card { flex: 1 1 60%; min-width: 0; overflow-y: auto; background: #f4ecdd; color: #2a211a; border-radius: 8px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; }
.${ID}-card .rk-head, .${ID}-card .rk-hint { flex-shrink: 0; }
.${ID}-card .rk-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; border-bottom: 3px solid #7a1f1f; padding-bottom: 6px; }
.${ID}-card .rk-head h1 { margin: 0; border: 0; font-size: 22px; color: #5b1414; font-family: var(--font-header, Modesto Condensed), serif; }
.${ID}-card .rk-head span { font-size: 12px; color: #6b5a48; }
.${ID}-card .rk-hint { margin: 0; font-size: 12px; color: #6b5a48; }
.${ID}-card .rk-sec { display: flex; flex-direction: column; gap: 3px; padding: 8px 10px; border-radius: 7px; min-height: 52px; flex-shrink: 0; background: #fbf6ec; border: 2px solid #e2d4bd; cursor: pointer; }
.${ID}-card .rk-sec:hover { border-color: #b98c5a; }
.${ID}-card .rk-sec:focus-visible { outline: 3px solid #f2b84b; outline-offset: 1px; }
.${ID}-card .rk-sec.rk-picked { background: #efdcc0; border-color: #7a1f1f; }
.${ID}-card .rk-sec-head { display: flex; justify-content: space-between; gap: 8px; align-items: center; }
.${ID}-card .rk-ask { all: unset; cursor: pointer; display: block; flex: 1 1 auto; min-width: 0; border-radius: 4px; }
.${ID}-card .rk-ask:focus-visible { outline: 3px solid #f2b84b; outline-offset: 2px; }
.${ID}-card .rk-sec-name { font-weight: 700; font-size: 14px; color: #5b1414; }
.${ID}-card .rk-sec-what { display: block; font-weight: 400; font-size: 12px; color: #6b5a48; }
.${ID}-card .rk-sec-status { font-size: 11px; color: #6b5a48; }
.${ID}-card .rk-line { font-size: 13px; line-height: 1.4; }
.${ID}-card .rk-line.rk-hidden { color: #8a7a68; font-style: italic; }
.${ID}-card .rk-line.rk-known::before, .${ID}-card details.rk-known > summary::before { content: "\\2713  "; color: #3f6b3a; font-weight: 700; }
.${ID}-card details { font-size: 13px; line-height: 1.4; }
.${ID}-card details > summary { cursor: pointer; }
.${ID}-card details.rk-hidden > summary { color: #8a7a68; font-style: italic; }
.${ID}-card .rk-desc { margin: 4px 0 4px 14px; font-size: 12px; color: #3b3027; }
.${ID}-card .rk-desc p { margin: 0 0 4px; }
.${ID}-card .rk-wrong { font-size: 12px; color: #7a1f1f; }
.${ID}-card .rk-wrong s { color: #8a7a68; }
.${ID}-card .rk-lie { font-size: 12px; background: #f6e2d6; border: 1px dashed #7a1f1f; border-radius: 5px; padding: 4px 6px; color: #5b1414; }
.${ID}-card .rk-smudge { display: flex; flex-direction: column; gap: 6px; padding-top: 4px; filter: blur(4px); opacity: .55; }
.${ID}-card .rk-smudge div { height: 9px; background: #6b5a48; border-radius: 5px; }
.${ID}-card .rk-side { flex: 0 0 300px; display: flex; flex-direction: column; gap: 10px; overflow-y: auto; }
.${ID}-card .rk-side h2 { margin: 0; border: 0; font-size: 17px; color: #f2b84b; }
.${ID}-card .rk-box { background: #2b2622; border-radius: 7px; padding: 10px; display: flex; flex-direction: column; gap: 8px; font-size: 13px; }
.${ID}-card .rk-box p { margin: 0; }
.${ID}-card .rk-muted { color: #b9ad9c; font-size: 12px; }
.${ID}-card .rk-choices { display: flex; flex-direction: column; gap: 5px; }
.${ID}-card .rk-choice { display: flex; justify-content: space-between; gap: 6px; text-align: left; min-height: 32px; padding: 4px 8px; border-radius: 5px; border: 1px solid #6b5a48; background: #3a332d; color: #efe6d8; cursor: pointer; }
.${ID}-card .rk-choice.rk-on { background: #4d7a8c; border-color: #9cc6d6; }
.${ID}-card .rk-choice .rk-like { color: #d8c9b4; font-size: 12px; }
.${ID}-card .rk-go { min-height: 38px; border: 0; border-radius: 6px; background: #7a1f1f; color: #fff; font-weight: 700; cursor: pointer; }
.${ID}-card .rk-go:disabled { background: #554a40; color: #b9ad9c; cursor: default; }
.${ID}-card .rk-small { min-height: 26px; padding: 2px 8px; border: 1px solid #6b5a48; border-radius: 5px; background: transparent; color: inherit; cursor: pointer; font-size: 12px; line-height: 1.2; width: auto; }
.${ID}-card .rk-card .rk-small { border-color: #b98c5a; color: #5b1414; background: #fff8ec; }
.${ID}-card .rk-gmbar { display: flex; gap: 6px; flex-wrap: wrap; }
.${ID}-card select { background: #3a332d; color: #efe6d8; border: 1px solid #6b5a48; height: 30px; }
.${ID}-card textarea { width: 100%; min-height: 90px; background: #fffdf7; color: #2a211a; font-size: 13px; }
.${ID}-card .rk-result { background: #3a332d; border-left: 3px solid #f2b84b; padding: 6px 8px; border-radius: 4px; }
.${ID}-card .rk-char { display: flex; flex-direction: column; gap: 4px; border-top: 1px solid #4a423b; padding-top: 6px; }
.${ID}-card label.rk-check { display: flex; gap: 6px; align-items: center; font-size: 12px; }
.${ID}-list .window-content { padding: 8px; }
.${ID}-list .rk-row { display: flex; gap: 10px; align-items: center; padding: 6px; border-radius: 6px; cursor: pointer; border: 1px solid transparent; }
.${ID}-list .rk-row:hover { border-color: var(--color-border-highlight, #ff6400); }
.${ID}-list .rk-row img { width: 40px; height: 40px; object-fit: contain; border: 0; }
.${ID}-list .rk-row .rk-sub { font-size: 12px; opacity: .8; }
.${ID}-chat button { margin-top: 4px; }
.${ID}-lore-body { display: flex; gap: 10px; align-items: flex-start; }
.${ID}-lore-body img { width: 64px; height: 64px; object-fit: contain; border: 0; }
`;

export function injectStyle() {
  if (document.getElementById(`${ID}-style`)) return;
  const el = document.createElement("style");
  el.id = `${ID}-style`;
  el.textContent = CSS;
  document.head.appendChild(el);
}
