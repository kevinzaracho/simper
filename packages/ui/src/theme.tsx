/**
 * The token layer — *esmalte*, the painted metal of a rural pueblo.
 *
 * There is no `.css` file in this repo and there deliberately still isn't one:
 * `packages/ui` is consumed as TypeScript source, has no vite/vitest config of
 * its own, and its unit tests run through `renderToStaticMarkup` with no DOM.
 * Importing a stylesheet would need a vitest CSS setup and a
 * `declare module '*.css'` just to typecheck. So the design system ships as one
 * string injected by one `<style>` element, mounted once by the composition
 * root.
 *
 * Why it has to exist at all: inline `style={}` objects — which is 100% of how
 * this interface was built — **cannot express `:hover`, `:focus-visible`,
 * `:active` or `@media`**. The architecture forbade the feedback. That is why
 * the HUD felt dead, and no amount of colour-picking fixes it from inside a
 * style object.
 *
 * Two things to know before editing:
 *
 * - Everything is scoped under `.simper-ui`, so nothing leaks onto the canvas
 *   or onto a host page.
 * - The i18n coverage test scrapes `/\bt\(\s*(['"])/` out of every source file
 *   in this directory. CSS is safe from it — `translate(`, `rotate(`, `:not(`
 *   all fail the word boundary — but a lone `t` followed by an open paren and
 *   a quote, anywhere in this file including in a comment, is read as a
 *   translation key and must have a Spanish entry. (Yes: the first draft of
 *   this very paragraph spelled the shape out and turned the suite red.)
 *   Do not write the CSS as JSX children either — the bare-words AST check
 *   walks `ts.isJsxText`. This file is listed in `WORDLESS` in `i18n.test.ts`
 *   because it renders no words of its own.
 */

/**
 * The one right-hand dock, shared by all five panels that live in it.
 *
 * They used to anchor themselves: settings at `right: 392`, saves at `296`,
 * and the agenda, the relationships list and the catalogue all at `right: 12`
 * — three panels stacked in one corner with nothing closing the others. The
 * store now allows exactly one of them open at a time (`rightPanel`), and
 * these are the coordinates it opens at. Below the toolbar, not beside it.
 */
export const DOCK_TOP = 58
export const DOCK_RIGHT = 12
export const DOCK_WIDTH = 320

export const UI_CSS = `
.simper-ui {
  /* ── neutrals: deliberately hue-biased, never #808080 ─────────────── */
  /* dark ramp: petrol (green-blue), the colour of enamelled tin        */
  --ink-900: #0E1416;   --ink-800: #141C1F;   --ink-700: #1B2529;
  --ink-600: #243136;   --ink-500: #324248;   --ink-400: #47595F;
  --ink-300: #6B7C81;   --ink-200: #93A2A5;
  /* light ramp: warm bone/paper, biased yellow-green                   */
  --bone-100: #B9C2BC;  --bone-050: #D6D9CE;  --bone-025: #E9E8DC;
  --bone-000: #F6F3E7;

  /* ── the named colours ────────────────────────────────────────────── */
  --clay:     #C8552F;  /* teja. primary action, selection, "now"       */
  --clay-up:  #E4734A;  /* hover                                        */
  --clay-dn:  #97381D;  /* pressed + the rim under a clay button        */
  --olive:    #8FA347;  /* la plaza. healthy meters, free time, OK      */
  --brass:    #D9A441;  /* laton. money, warnings, the second voice     */
  --azulejo:  #4E86A8;  /* the tiled blue. informational, sliders       */
  --vino:     #A6404D;  /* danger, overdue bills, death                 */

  /* ── semantic aliases: components name these, never a ramp step ──── */
  --surface-0: var(--ink-900);  /* recessed: meter tracks, input wells  */
  --surface-1: var(--ink-800);  /* page-level trays                     */
  --surface-2: var(--ink-700);  /* panels                               */
  --surface-3: var(--ink-600);  /* rows, chips, buttons at rest         */
  --surface-4: var(--ink-500);  /* hover                                */
  --text-1: var(--bone-000);  --text-2: var(--bone-100);
  --text-3: var(--ink-300);
  --edge:   rgb(255 255 255 / .09);   /* the lit top bevel              */
  --rim:    var(--ink-900);           /* the hard shadowed bottom       */
  --hair:   rgb(255 255 255 / .06);   /* internal dividers              */
  --accent: var(--clay);  --accent-text: #1A0E08;

  /* ── type ─────────────────────────────────────────────────────────── */
  --font-ui: "Segoe UI Variable Text", "Segoe UI", system-ui,
             "Helvetica Neue", "Liberation Sans", Arial, sans-serif;
  --font-display: "Segoe UI Variable Display", "Segoe UI Semibold",
             "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif;
  --font-num: ui-monospace, "Cascadia Mono", "SF Mono", "DejaVu Sans Mono",
             Menlo, monospace;
  --fs-100: 11px;  --fs-200: 12px;  --fs-300: 13px;  --fs-400: 15px;
  --fs-500: 18px;  --fs-600: 24px;  --fs-700: 32px;
  --lh-tight: 1.15;  --lh-body: 1.45;
  --tr-caps: .10em;
  --tr-display: -.015em;

  /* ── spacing (4px base) ───────────────────────────────────────────── */
  --sp-1: 4px; --sp-2: 8px; --sp-3: 12px; --sp-4: 16px;
  --sp-5: 20px; --sp-6: 24px; --sp-8: 32px;

  /* ── radii, by role — not one value everywhere ────────────────────── */
  --r-btn: 6px;  --r-panel: 10px;  --r-modal: 14px;  --r-pill: 999px;
  --r-seg: 4px;

  /* ── elevation: enamel, not blur. the hard rim is the whole trick ─── */
  --e-0: inset 0 1px 0 var(--edge);
  --e-1: 0 1px 0 var(--rim), inset 0 1px 0 var(--edge);
  --e-2: 0 2px 0 var(--rim), 0 6px 16px -6px rgb(0 0 0 / .55),
         inset 0 1px 0 var(--edge);
  --e-3: 0 3px 0 var(--rim), 0 18px 38px -14px rgb(0 0 0 / .65),
         inset 0 1px 0 var(--edge);
  --e-4: 0 4px 0 var(--rim), 0 40px 80px -24px rgb(0 0 0 / .70),
         inset 0 1px 0 var(--edge);
  --e-in: inset 0 2px 4px rgb(0 0 0 / .45);
  --ring: 0 0 0 2px var(--surface-0), 0 0 0 4px var(--clay-up);

  /* ── motion ───────────────────────────────────────────────────────── */
  --dur-1: 90ms;
  --dur-2: 160ms;
  --dur-3: 260ms;
  --dur-4: 420ms;
  --ease: cubic-bezier(.2,.8,.3,1);
  --ease-pop: cubic-bezier(.34,1.4,.5,1);

  font-family: var(--font-ui);
  font-size: var(--fs-300);
  line-height: var(--lh-body);
  color: var(--text-1);
}

/* Painted tin in daylight. Only the semantic aliases move; no component
   knows which theme is on. */
.simper-ui[data-ui-theme="day"] {
  --surface-0: var(--bone-100); --surface-1: var(--bone-050);
  --surface-2: var(--bone-025); --surface-3: var(--bone-000);
  --surface-4: #FFFDF4;
  --text-1: var(--ink-900); --text-2: var(--ink-600); --text-3: var(--ink-400);
  --edge: rgb(255 255 255 / .85);
  --rim: rgb(20 28 31 / .28);
  --hair: rgb(20 28 31 / .12);
  --accent-text: #FFF6EE;
}

/* Every HUD surface inherits the humanist stack. Components that still carry
   an inline monospace font-family win over this by specificity — they lose it
   as each is moved onto tokens; this rule is what makes the *rest* of the HUD
   stop looking like a debug overlay in one commit. */
.simper-ui div,
.simper-ui span,
.simper-ui p,
.simper-ui label,
.simper-ui strong,
.simper-ui button,
.simper-ui input,
.simper-ui select {
  font-family: inherit;
}

/* Numerals: tabular so the clock stops changing width as the digits change.
   Jittering numerals is its own cheapness tell and this game has some on
   screen at all times. */
.simper-ui .ui-num {
  font-family: var(--font-num);
  font-variant-numeric: tabular-nums;
}

/* ── button ─────────────────────────────────────────────────────────── */
.simper-ui .ui-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-2) var(--sp-3);
  border: 1px solid var(--hair);
  border-radius: var(--r-btn);
  background: var(--surface-3);
  color: var(--text-1);
  font: inherit;
  font-size: var(--fs-300);
  line-height: var(--lh-tight);
  cursor: pointer;
  box-shadow: var(--e-1);
  transition: background var(--dur-1) var(--ease),
              transform var(--dur-1) var(--ease),
              box-shadow var(--dur-1) var(--ease);
}
.simper-ui .ui-btn:hover {
  background: var(--surface-4);
  box-shadow: var(--e-2);
  transform: translateY(-1px);
}
.simper-ui .ui-btn:active {
  transform: translateY(1px);
  box-shadow: var(--e-in);
}
.simper-ui .ui-btn:focus-visible {
  outline: none;
  box-shadow: var(--ring);
}
.simper-ui .ui-btn:disabled {
  opacity: .45;
  box-shadow: none;
  cursor: not-allowed;
  transform: none;
}
.simper-ui .ui-btn--accent {
  background: var(--clay);
  color: var(--accent-text);
  border-color: var(--clay-dn);
  box-shadow: 0 1px 0 var(--clay-dn), inset 0 1px 0 rgb(255 255 255 / .18);
  font-weight: 700;
}
.simper-ui .ui-btn--accent:hover { background: var(--clay-up); }

/* ── panel ──────────────────────────────────────────────────────────── */
.simper-ui .ui-panel {
  background: var(--surface-2);
  border: 1px solid var(--hair);
  border-radius: var(--r-panel);
  box-shadow: var(--e-3);
  color: var(--text-1);
  animation: simper-panel-in var(--dur-3) var(--ease);
}
@keyframes simper-panel-in {
  from { opacity: 0; transform: translateY(-6px); }
  to   { opacity: 1; transform: none; }
}

/* ── chip ───────────────────────────────────────────────────────────── */
.simper-ui .ui-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  padding: 3px var(--sp-2);
  border: 1px solid var(--hair);
  border-radius: var(--r-pill);
  background: var(--surface-3);
  font-size: var(--fs-100);
  line-height: var(--lh-tight);
}

/* ── meter ──────────────────────────────────────────────────────────── */
.simper-ui .ui-meter {
  height: 8px;
  border-radius: var(--r-pill);
  background: var(--surface-0);
  box-shadow: var(--e-in);
  overflow: hidden;
}
.simper-ui .ui-meter > i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--olive);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / .28);
  transition: width var(--dur-4) var(--ease);
}

/* ── well: text inputs, search boxes ────────────────────────────────── */
.simper-ui .ui-field {
  padding: var(--sp-2) var(--sp-3);
  border: 1px solid var(--hair);
  border-radius: var(--r-btn);
  background: var(--surface-0);
  box-shadow: var(--e-in);
  color: var(--text-1);
  font: inherit;
  font-size: var(--fs-200);
}
.simper-ui .ui-field::placeholder { color: var(--text-3); }
.simper-ui .ui-field:focus-visible {
  outline: none;
  border-color: var(--azulejo);
  box-shadow: var(--ring);
}

/* ── the toolbar (A3a) ──────────────────────────────────────────────── */
.simper-ui .ui-toolbar {
  position: fixed;
  top: var(--sp-3);
  right: var(--sp-3);
  display: flex;
  gap: var(--sp-2);
  flex-wrap: wrap;
  justify-content: flex-end;
  max-width: calc(100vw - var(--sp-6));
  z-index: 12;
}
.simper-ui .ui-toolbar .ui-btn[aria-pressed="true"] {
  background: var(--clay);
  color: var(--accent-text);
  border-color: var(--clay-dn);
  font-weight: 700;
}
.simper-ui .ui-toolbar .ui-btn[aria-pressed="true"]:hover { background: var(--clay-up); }

/* One escape hatch for everything above. */
@media (prefers-reduced-motion: reduce) {
  .simper-ui *, .simper-ui *::before, .simper-ui *::after {
    animation-duration: 1ms !important; animation-iteration-count: 1 !important;
    transition-duration: 1ms !important; scroll-behavior: auto !important;
  }
}
`

/**
 * Mount once, inside the composition root, next to `className="simper-ui"`.
 *
 * Written with `dangerouslySetInnerHTML` rather than as JSX children on
 * purpose: children would become a `ts.isJsxText` node and CSS braces would be
 * parsed as JSX expressions.
 */
export function UiStyles() {
  return <style data-simper-ui dangerouslySetInnerHTML={{ __html: UI_CSS }} />
}
