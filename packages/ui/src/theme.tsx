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

import type { CSSProperties } from 'react'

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
/** Above the HUD frame (12), below the popups (19/20) and the modals (30+). */
export const DOCK_Z = 16

/**
 * The dock's width as the *layout* sees it, and why it is a CSS variable.
 *
 * Two things have to agree about how wide the dock is: the panel itself, and
 * whatever has to get out of its way (the zoom rail, the emergency banner). The
 * moment those are two separate numbers one of them is wrong — that is the
 * `right: 392` family of bug all over again. So there is one declaration,
 * `--dock-w`, and everything reads it. It also shrinks on a narrow window,
 * which a constant cannot do: at 380 px a 320 px panel is the whole screen.
 */
export const DOCK_WIDTH_VAR = 'var(--dock-w)'

/**
 * The dock, declared once, because five panels had five different answers.
 *
 * Measured before this existed: `zIndex` was 10, 10, 14, 20 and 20 — so the
 * catalogue and the relationships list drew *under* the HUD frame while the
 * settings and save panels drew *over* it, for no reason anybody chose. Height
 * was `60vh`, `60vh`, `70vh`, `82vh` and `bottom: 76`, four guesses and one
 * measurement: at 800×600 the 82 vh one reached y 550 and the clock bar starts
 * at 544, so the settings panel covered the clock — on the one window size the
 * owner reports the HUD falling apart at.
 *
 * It is a **cap**, not a height. Pinning `bottom` instead was tried and looks
 * worse than any of the five it replaced: the agenda of a sim with no job is
 * three rows, and stretched to the floor at 1440×900 that is 600 px of empty
 * cream with a sentence at the top of it. A panel is as tall as what is in it,
 * and stops before the clock.
 */
export const DOCK_STYLE: CSSProperties = {
  position: 'fixed',
  top: DOCK_TOP,
  right: DOCK_RIGHT,
  maxHeight: 'var(--dock-h)',
  width: DOCK_WIDTH_VAR,
  zIndex: DOCK_Z,
  display: 'flex',
  flexDirection: 'column',
}

export const UI_CSS = `
/* The page has no reset — nine lines in index.html set margin and background
   and that is all — so everything here inherited \`content-box\`. A row with
   \`width: 100%\` plus nine pixels of padding and a one-pixel border was
   therefore twenty pixels wider than the panel holding it, and the agenda's
   rows hung visibly over the panel's right edge. Scoped so it cannot reach
   the canvas or a host page. */
.simper-ui, .simper-ui *, .simper-ui *::before, .simper-ui *::after {
  box-sizing: border-box;
}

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
  /* Not the ink-300 ramp step, which is what the plan said: measured, it hits
     3.08:1 on a row and 3.6:1 on a panel, and this is the colour the section
     labels, the catalogue's category lines and every placeholder are set in.
     Real text at 3:1 is not a style choice, it is a defect. */
  --text-3: #9DAEB2;
  /* Text sitting on a named colour, and named colours used *as* text. These
     are aliases rather than the raw pigment because the raw pigment cannot
     pass on both a near-black and a bone ground — the day theme overrides
     each of them. Every pair below was measured, not eyeballed. */
  --text-money:  var(--brass);
  --text-danger: #E68997;
  --text-heart:  #EF8A66;
  --edge:   rgb(255 255 255 / .09);   /* the lit top bevel              */
  --rim:    var(--ink-900);           /* the hard shadowed bottom       */
  --hair:   rgb(255 255 255 / .06);   /* internal dividers              */
  --accent: var(--clay);  --accent-text: #120803;
  /* A tray floats over a living 3-D scene, so it is not quite opaque —
     the village should still breathe through the enamel. Panels are. */
  --tray:   rgb(27 37 41 / .93);
  --scrim:  rgb(14 20 22 / .62);
  /* Every wash in the interface is mixed from a named colour rather than
     typed as an rgba(), so the day theme's darker pigments carry through
     without twenty more literals to keep in sync. */
  --tint:   color-mix(in srgb, var(--clay) 18%, transparent);

  /* Paint chips in the build bar. These are not theme colours — they are
     the actual pigments the renderer puts on the wall, which is why they
     do not move between day and night. They live here so no component
     carries a colour literal. */
  --paint-plaster: #F4E9D4;  --paint-sage: #CFE0C3;
  --paint-white:   #F2EFE8;  --paint-coral: #F5A98F;
  --paint-wood:    #E2CBA4;  --paint-tile: #D8E2E4;
  --paint-carpet:  #D9B8C4;  --paint-concrete: #C9C8C0;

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

  /* The one right-hand dock. See DOCK_WIDTH_VAR above for why this is a
     variable and not five copies of 320. */
  /* Three terms, and each one is answering a different question.
     · 320px — what the catalogue and the agenda want.
     · 100vw - 96px — the panic guard: at 380 px a 320 px panel is the screen.
     · 100vw - 550px — what the rest of the middle band needs, which is the
       term this used to be missing. The band holds the build bar (172), the
       zoom rail (46), the frame's padding and three gaps; with 320 px of dock
       an 800 px window left the emergency banner **206 px** and squeezed the
       rail against it. 550 keeps ~250 for the middle at any width, and every
       term is a measurement rather than a breakpoint, so there is no window
       size at which the layout suddenly changes its mind. */
  --dock-w: min(320px, calc(100vw - 96px), max(240px, calc(100vw - 550px)));
  /* How far down the dock may reach. Not a \`vh\` fraction — those were the
     four different guesses this replaced (60/60/70/82) — but the window less
     the toolbar above it and the bottom rail below it. Measured at 800×600
     with the 82 vh guess: the settings panel reached y 550 and the clock bar
     starts at 544, so it covered the clock. */
  --dock-rail: 76px;
  --dock-h: calc(100vh - 58px - var(--dock-rail));
  /* The width of the bottom rail's left gutter — the needs panel — and
     therefore of its right one too, because a clock centred between a panel
     and an empty corner is a clock 116 px right of where the eye expects it. */
  --gutter-w: 232px;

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
  --tray: rgb(233 232 220 / .94);
  --scrim: rgb(70 78 74 / .55);
  /* The pigments deepen in daylight. This is not a second palette: it is the
     same five colours ground thicker, which is what actually happens to paint
     on tin. It is also the only way any of them clears 3:1 against a bone
     ground — the night values measure 1.2–2.4:1 on it, i.e. invisible. */
  --clay: #AB4520;  --clay-up: #B4522C;  --clay-dn: #7C2F13;
  --olive: #5D6B2B; --brass: #7E5A0D;
  --azulejo: #35607C; --vino: #8B2F3C;
  --accent-text: #FFF7F0;
  --text-money: #7A5510;
  --text-danger: var(--vino);
  --text-heart: var(--clay);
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
/* A pressed toggle is a pressed toggle wherever it lives — the toolbar, the
   build bar, the camera rail. This used to be scoped to the toolbar alone, which
   meant every other toggle in the HUD had to re-invent "on" for itself. */
.simper-ui .ui-btn[aria-pressed="true"],
.simper-ui .ui-iconbtn[aria-pressed="true"] {
  background: var(--clay);
  color: var(--accent-text);
  border-color: var(--clay-dn);
  box-shadow: 0 1px 0 var(--clay-dn), inset 0 1px 0 rgb(255 255 255 / .18);
  font-weight: 700;
}
.simper-ui .ui-btn[aria-pressed="true"]:hover,
.simper-ui .ui-iconbtn[aria-pressed="true"]:hover { background: var(--clay-up); }
/* Full-width, left-aligned: the build bar's column of tools. */
.simper-ui .ui-btn--block {
  width: 100%;
  justify-content: flex-start;
  text-align: left;
}
.simper-ui .ui-btn--sm { padding: var(--sp-1) var(--sp-2); font-size: var(--fs-100); }
/* The one button a screen is about: Jugar, Empezar a vivir. Full width of the
   card, centred, and taller than the row of secondary actions under it. It was
   three inline numbers on the creation screen and is a role now. */
.simper-ui .ui-btn--big {
  width: 100%;
  justify-content: center;
  padding: 13px 0;
  font-size: var(--fs-400);
}
/* Two or three buttons sharing a line, each taking an equal share. */
.simper-ui .ui-btnrow { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
/* A button cannot ellipsise and must not be shrunk past its own word — the
   art-style dock taught this once already. max-content is the floor and the
   row takes a second line instead. */
.simper-ui .ui-btnrow > * { flex: 1 1 auto; min-width: max-content; justify-content: center; }
/* Destructive: quiet until you are over it, then unmistakable. */
.simper-ui .ui-btn--danger { color: var(--text-danger); }
.simper-ui .ui-btn--danger:hover {
  background: var(--vino);
  border-color: var(--vino);
  color: var(--bone-000);
}
/* Quiet: reads as a link that happens to be a button. */
.simper-ui .ui-btn--ghost {
  background: transparent;
  border-color: transparent;
  box-shadow: none;
  color: var(--text-2);
}
.simper-ui .ui-btn--ghost:hover {
  background: var(--surface-3);
  border-color: var(--hair);
  color: var(--text-1);
}

/* ── square icon button: zoom rail, steppers ────────────────────────── */
.simper-ui .ui-iconbtn {
  display: grid;
  place-items: center;
  width: 28px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--hair);
  border-radius: var(--r-btn);
  background: var(--surface-3);
  color: var(--text-1);
  font: inherit;
  font-size: var(--fs-400);
  line-height: 1;
  cursor: pointer;
  box-shadow: var(--e-1);
  transition: background var(--dur-1) var(--ease),
              transform var(--dur-1) var(--ease),
              box-shadow var(--dur-1) var(--ease);
}
.simper-ui .ui-iconbtn:hover {
  background: var(--surface-4);
  box-shadow: var(--e-2);
  transform: translateY(-1px);
}
.simper-ui .ui-iconbtn:active { transform: translateY(1px); box-shadow: var(--e-in); }
.simper-ui .ui-iconbtn:focus-visible { outline: none; box-shadow: var(--ring); }
.simper-ui .ui-iconbtn:disabled {
  opacity: .4;
  box-shadow: none;
  cursor: not-allowed;
  transform: none;
}

/* ── segmented control ──────────────────────────────────────────────── */
/* A recessed track with one raised chip in it. Four flat rectangles that
   happen to have one highlighted is a radio group; this is a switch. */
.simper-ui .ui-seg {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--hair);
  border-radius: var(--r-btn);
  background: var(--surface-0);
  box-shadow: var(--e-in);
}
.simper-ui .ui-seg--fill { display: flex; width: 100%; }
.simper-ui .ui-seg--fill > .ui-seg__item { flex: 1; justify-content: center; }
/* A group that would rather take a second row than clip a word.
   flex:1 is flex-basis:0, which lets an item shrink past its own text — fine
   for three three-letter presets, not fine for four style names: measured at
   700 px the dock is 240 px and "Clásico" was drawn over the panel's edge.
   max-content is the floor, and what does not fit wraps. (No backticks in
   here: this whole stylesheet is one template literal.) */
.simper-ui .ui-seg--wrap { flex-wrap: wrap; justify-content: center; }
/* max-width so the leftover on the last row is a button and not a banner: it
   grows to fill like every other segment, up to half the row. */
.simper-ui .ui-seg--wrap > .ui-seg__item { min-width: max-content; max-width: 50%; }
.simper-ui .ui-seg__item {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  padding: 4px 10px;
  border: 0;
  border-radius: var(--r-seg);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-200);
  line-height: var(--lh-tight);
  cursor: pointer;
  transition: background var(--dur-2) var(--ease), color var(--dur-2) var(--ease);
}
.simper-ui .ui-seg__item:hover { background: var(--surface-3); color: var(--text-1); }
.simper-ui .ui-seg__item[aria-pressed="true"] {
  background: var(--clay);
  color: var(--accent-text);
  font-weight: 700;
  box-shadow: var(--e-1);
}
.simper-ui .ui-seg__item[aria-pressed="true"]:hover { background: var(--clay-up); }
.simper-ui .ui-seg__item:focus-visible { outline: none; box-shadow: var(--ring); }

/* ── tray: a bar hung over the world ────────────────────────────────── */
.simper-ui .ui-tray {
  background: var(--tray);
  border: 1px solid var(--hair);
  border-radius: var(--r-panel);
  box-shadow: var(--e-2);
  color: var(--text-1);
  user-select: none;
}
/* The 4% vertical sheen that makes a flat rectangle read as enamel. The one
   gradient this design system allows itself. */
.simper-ui .ui-tray,
.simper-ui .ui-panel {
  background-image: linear-gradient(rgb(255 255 255 / .04), rgb(255 255 255 / 0) 42%);
}
.simper-ui .ui-sep {
  align-self: stretch;
  width: 1px;
  background: var(--hair);
}
.simper-ui .ui-sep--h { align-self: center; width: 22px; height: 1px; margin: 2px 0; }
/* On duty. The tiled blue is the informational voice, and this bar is the
   one piece of chrome that is telling you what to do next. */
.simper-ui .ui-tray--duty { border-color: var(--azulejo); box-shadow: var(--e-2), 0 0 0 1px color-mix(in srgb, var(--azulejo) 35%, transparent); }
.simper-ui .ui-meta { color: var(--text-2); }
.simper-ui .ui-money { color: var(--text-money); font-weight: 700; }
.simper-ui .ui-heart { color: var(--text-heart); margin-left: 4px; }
.simper-ui .ui-caps {
  font-size: var(--fs-100);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: var(--tr-caps);
  color: var(--text-3);
}
.simper-ui .ui-icon { flex: none; display: block; }

/* ── paint chips ────────────────────────────────────────────────────── */
.simper-ui .ui-swatch {
  width: 24px;
  height: 24px;
  padding: 0;
  border: 2px solid var(--rim);
  border-radius: var(--r-btn);
  cursor: pointer;
  box-shadow: var(--e-1);
  transition: transform var(--dur-1) var(--ease), box-shadow var(--dur-1) var(--ease);
}
.simper-ui .ui-swatch:hover { transform: translateY(-1px); box-shadow: var(--e-2); }
.simper-ui .ui-swatch:focus-visible { outline: none; box-shadow: var(--ring); }
.simper-ui .ui-swatch[aria-pressed="true"] {
  border-color: var(--clay);
  box-shadow: 0 0 0 2px var(--clay-dn), var(--e-1);
}
.simper-ui .ui-swatch[data-paint="plaster"]  { background: var(--paint-plaster); }
.simper-ui .ui-swatch[data-paint="sage"]     { background: var(--paint-sage); }
.simper-ui .ui-swatch[data-paint="white"]    { background: var(--paint-white); }
.simper-ui .ui-swatch[data-paint="coral"]    { background: var(--paint-coral); }
.simper-ui .ui-swatch[data-paint="wood"]     { background: var(--paint-wood); }
.simper-ui .ui-swatch[data-paint="tile"]     { background: var(--paint-tile); }
.simper-ui .ui-swatch[data-paint="carpet"]   { background: var(--paint-carpet); }
.simper-ui .ui-swatch[data-paint="concrete"] { background: var(--paint-concrete); }
/* Skin and hair on the front door: the same chip, bigger, because a colour has
   to be judged by it. It comes after the base rule on purpose — same
   specificity, later wins.

   The size is arithmetic rather than taste. The longest table is the ten hair
   colours, and the card gives the row 370 px — measured, and the same 370 at
   1440x900 and at 800x600, because both sizes land on the full 420 px grid
   track less its border and its 24 px of padding either side. So a chip and its
   gap have to go into that ten times: 10 x 28 + 9 x 8 = 352, with eighteen
   pixels spare. At the 32 px this shipped with, ten wanted 392 and the row came
   out nine-and-one — a widow, which reads as a mistake rather than as a layout.

   Widening the card was the other way and is worse: 370 is the width the two
   columns were centred on and the width that fits two of them at 800x600, so
   changing it re-opens a measurement taken twice, and it would only help the
   wide window — the narrow one has no room to give.

   The wrap stays, as the fallback it always was: a widget gives ground by
   wrapping and never by clipping, and on a window narrow enough to squeeze the
   card a second row is the right answer. Shrinking further to defend it would
   not be — 24 px is the paint chip in build mode, and a swatch smaller than
   that stops being something a player can aim at. */
.simper-ui .ui-swatch--lg { width: 28px; height: 28px; }
.simper-ui .ui-swatches { display: flex; flex-wrap: wrap; gap: var(--sp-2); }

/* ── range: kills the Chrome default blue ───────────────────────────── */
/* The filled portion comes from \`--fill\`, which the component sets as a
   percentage — a track gradient is the only way WebKit will draw one. */
.simper-ui .ui-range {
  appearance: none;
  -webkit-appearance: none;
  height: 18px;
  background: transparent;
  cursor: pointer;
}
.simper-ui .ui-range::-webkit-slider-runnable-track {
  height: 6px;
  border-radius: var(--r-pill);
  background: linear-gradient(to right,
    var(--azulejo) 0 var(--fill, 0%), var(--surface-0) var(--fill, 0%) 100%);
  box-shadow: var(--e-in), inset 0 0 0 1px var(--hair);
}
.simper-ui .ui-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  margin-top: -4px;
  border: 1px solid var(--rim);
  border-radius: 50%;
  background: var(--bone-000);
  box-shadow: var(--e-1);
  transition: width var(--dur-1) var(--ease), height var(--dur-1) var(--ease),
              margin-top var(--dur-1) var(--ease);
}
.simper-ui .ui-range:hover::-webkit-slider-thumb {
  width: 16px; height: 16px; margin-top: -5px;
}
.simper-ui .ui-range:focus-visible { outline: none; }
.simper-ui .ui-range:focus-visible::-webkit-slider-thumb { box-shadow: var(--ring); }
.simper-ui .ui-range::-moz-range-track {
  height: 6px; border-radius: var(--r-pill); background: var(--surface-0);
}
.simper-ui .ui-range::-moz-range-progress {
  height: 6px; border-radius: var(--r-pill); background: var(--azulejo);
}
.simper-ui .ui-range::-moz-range-thumb {
  width: 14px; height: 14px; border: 1px solid var(--rim);
  border-radius: 50%; background: var(--bone-000);
}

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
/* A header is a row with a hairline under it, not a gap. The gap is what made
   every panel read as a list of unrelated lines. */
.simper-ui .ui-panel__head {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  flex: none;
  padding: var(--sp-3) var(--sp-3) var(--sp-2);
  border-bottom: 1px solid var(--hair);
}
.simper-ui .ui-panel__title {
  font-family: var(--font-display);
  font-size: var(--fs-200);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: var(--tr-caps);
  color: var(--text-1);
  text-shadow: 0 1px 0 var(--rim);
}
.simper-ui .ui-panel__body {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  min-height: 0;
  padding: var(--sp-3);
  /* Setting overflow on one axis makes the other compute to auto, which is
     why every panel in the dock had a stray horizontal scrollbar lying along
     its bottom edge. Naming both kills it. */
  overflow: hidden auto;
  overscroll-behavior: contain;
}
.simper-ui .ui-panel__foot {
  flex: none;
  padding: var(--sp-2) var(--sp-3);
  border-top: 1px solid var(--hair);
  color: var(--text-3);
  font-size: var(--fs-100);
}

/* ── row: catalogue item, save slot, agenda entry, relationship ─────── */
/* No left accent bar anywhere. Selection is a clay wash and a clay rim; that
   is the whole vocabulary, and it is the same in all five panels. */
.simper-ui .ui-row {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  width: 100%;
  padding: 7px 9px;
  border: 1px solid transparent;
  border-radius: var(--r-btn);
  background: var(--surface-3);
  box-shadow: var(--e-0);
  color: var(--text-1);
  font: inherit;
  font-size: var(--fs-200);
  text-align: left;
}
.simper-ui button.ui-row {
  cursor: pointer;
  transition: background var(--dur-1) var(--ease), border-color var(--dur-1) var(--ease);
}
.simper-ui button.ui-row:hover { background: var(--surface-4); }
.simper-ui button.ui-row:focus-visible { outline: none; box-shadow: var(--ring); }
.simper-ui .ui-row[aria-pressed="true"],
.simper-ui .ui-row[data-selected="true"] {
  background: var(--tint);
  border-color: var(--clay);
}
.simper-ui .ui-row--stack { flex-direction: column; align-items: stretch; gap: 3px; }
.simper-ui .ui-row--quiet {
  background: transparent;
  box-shadow: none;
  color: var(--text-2);
  padding: 3px 0;
}
.simper-ui .ui-row--info  { background: color-mix(in srgb, var(--azulejo) 16%, transparent); border-color: var(--azulejo); }
.simper-ui .ui-row--warn  { background: color-mix(in srgb, var(--brass) 16%, transparent); border-color: var(--brass); }
.simper-ui .ui-row--clash { background: color-mix(in srgb, var(--vino) 20%, transparent); border-color: var(--vino); }
/* The trailing numeric column: quiet at rest, full strength under the
   pointer, so a long list still has somewhere for the eye to land. */
.simper-ui .ui-row__num {
  font-family: var(--font-num);
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
  transition: color var(--dur-1) var(--ease);
}
.simper-ui button.ui-row:hover .ui-row__num { color: var(--text-1); }
.simper-ui .ui-row__grow {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── catalogue ──────────────────────────────────────────────────────── */
/* 130 identical monospace lines with no mark, no thumbnail and no rhythm was
   the single worst screen in the game. There are no art assets to hang here
   and inventing some would be a lie, so each row gets a letter mark tinted by
   its category — five tones, cycled by a stable hash, no new colours — and
   the eye finally has something to count by. */
.simper-ui .ui-mark {
  display: grid;
  place-items: center;
  flex: none;
  width: 24px;
  height: 24px;
  border: 1px solid var(--hair);
  border-radius: var(--r-btn);
  font-family: var(--font-display);
  font-size: var(--fs-200);
  font-weight: 700;
  line-height: 1;
  text-transform: uppercase;
  /* One ink for every tone: the wash behind it is what carries the rhythm,
     and five bespoke inks per theme is ten literals nobody can keep true. */
  color: var(--text-1);
}
.simper-ui .ui-mark[data-tone="clay"]    { background: color-mix(in srgb, var(--clay) 26%, transparent); }
.simper-ui .ui-mark[data-tone="olive"]   { background: color-mix(in srgb, var(--olive) 26%, transparent); }
.simper-ui .ui-mark[data-tone="brass"]   { background: color-mix(in srgb, var(--brass) 26%, transparent); }
.simper-ui .ui-mark[data-tone="azulejo"] { background: color-mix(in srgb, var(--azulejo) 28%, transparent); }
.simper-ui .ui-mark[data-tone="vino"]    { background: color-mix(in srgb, var(--vino) 26%, transparent); }
/* The row's growing cell ellipsises its *own* inline text, and these are block
   children of it — so an over-long name was hard-clipped mid-word with no
   ellipsis at all: the catalogue read "Teléfono de pared Chatterbox (econón".
   Truncation has to be declared on the box that actually holds the words. */
.simper-ui .ui-buy__name,
.simper-ui .ui-buy__meta {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.simper-ui .ui-buy__meta {
  font-size: var(--fs-100);
  color: var(--text-3);
}
.simper-ui .ui-buy__price { font-weight: 700; color: var(--text-1); }
.simper-ui .ui-buy__price[data-afford="no"] { color: var(--text-danger); }
/* The filter strip: its own band under the header, on its own hairline, so
   the list below it starts somewhere the eye can find. */
.simper-ui .ui-panel__tools {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  flex: none;
  padding: var(--sp-2) var(--sp-3);
  border-bottom: 1px solid var(--hair);
}
/* A chip you can press. */
.simper-ui button.ui-chip {
  cursor: pointer;
  color: var(--text-2);
  transition: background var(--dur-1) var(--ease), color var(--dur-1) var(--ease);
}
.simper-ui button.ui-chip:hover { background: var(--surface-4); color: var(--text-1); }
.simper-ui button.ui-chip:focus-visible { outline: none; box-shadow: var(--ring); }
.simper-ui button.ui-chip[aria-pressed="true"] {
  background: var(--clay);
  border-color: var(--clay-dn);
  color: var(--accent-text);
  font-weight: 700;
}
.simper-ui button.ui-chip[aria-pressed="true"]:hover { background: var(--clay-up); }

/* Weekday pills in the agenda. Today is clay, because clay is "now". */
.simper-ui .ui-day {
  padding: 1px 6px;
  border-radius: var(--r-pill);
  background: var(--surface-0);
  color: var(--text-2);
  font-size: var(--fs-100);
  line-height: 1.5;
}
.simper-ui .ui-day[data-today] {
  background: var(--clay);
  color: var(--accent-text);
  font-weight: 700;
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
  color: var(--text-1);
  font-size: var(--fs-100);
  line-height: var(--lh-tight);
}
/* Tinted by meaning, never by hand: a moodlet is good or bad, a bill is
   overdue or it is not. */
.simper-ui .ui-chip--pos  { background: color-mix(in srgb, var(--olive) 22%, transparent); border-color: var(--olive); }
.simper-ui .ui-chip--neg  { background: color-mix(in srgb, var(--vino) 26%, transparent); border-color: var(--vino); }
.simper-ui .ui-chip--warn { background: color-mix(in srgb, var(--brass) 20%, transparent); border-color: var(--brass); }
.simper-ui .ui-chip--info { background: color-mix(in srgb, var(--azulejo) 22%, transparent); border-color: var(--azulejo); }

/* ── action-queue chip ──────────────────────────────────────────────── */
/* The overshoot is the point. A queued action appearing instantly reads as a
   log line; the same chip arriving with a 6px rise and a little bounce reads
   as the sim having taken the order. It costs one keyframe. */
/* The row itself is transparent and must not eat clicks aimed at the town
   through the gaps between chips. */
.simper-ui .ui-queuebar {
  display: flex;
  align-items: center;
  justify-content: center;
  /* A chip cannot shrink past its own icon and its own ✕ — about 63 px — so
     with five orders queued in a narrow window the row would still overflow the
     slot however hard the labels ellipsise, and an overflowing row is the bug
     this whole frame exists to stop. It wraps instead: the rail gets taller,
     the band below it moves down, and nothing lands on anything. */
  flex-wrap: wrap;
  gap: var(--sp-1);
  min-width: 0;
  max-width: 100%;
  pointer-events: none;
}
.simper-ui .ui-queue {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-2);
  /* the chip gives ground before the row does: an ellipsised label you can
     still click ✕ on beats a chip shoved under the toolbar */
  min-width: 0;
  flex: 0 1 auto;
  padding: 5px 6px 5px 11px;
  border: 1px solid var(--hair);
  border-radius: var(--r-pill);
  background: var(--tray);
  color: var(--text-1);
  box-shadow: var(--e-2);
  pointer-events: auto;
  animation: simper-pop var(--dur-3) var(--ease-pop);
}
.simper-ui .ui-queue__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@keyframes simper-pop {
  from { opacity: 0; transform: translateY(6px) scale(.94); }
  to   { opacity: 1; transform: none; }
}
.simper-ui .ui-queue[data-phase="queued"] {
  color: var(--text-2);
  box-shadow: var(--e-1);
}
.simper-ui .ui-queue[data-phase="performing"] { border-color: var(--clay); }
/* They finished what they came for and stayed anyway. The icon is the tell —
   ▶ becomes ☕ — and the rim is what makes it legible at a glance: olive, which
   is already this palette's word for free time, against the clay of an action
   still working on something. Clay and brass are both warm and read as the
   same rim at 1 px; that was measured on the first version of this. */
.simper-ui .ui-queue[data-linger] { border-color: var(--olive); }
.simper-ui .ui-queue[data-phase="abandoning"] {
  border-color: var(--vino);
  background: color-mix(in srgb, var(--vino) 55%, transparent);
}
.simper-ui .ui-queue__icon { flex: none; font-size: var(--fs-200); color: var(--text-2); }
.simper-ui .ui-queue__x {
  flex: none;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: 10px;
  line-height: 1;
  cursor: pointer;
  transition: background var(--dur-1) var(--ease), color var(--dur-1) var(--ease);
}
.simper-ui .ui-queue__x:hover { background: var(--vino); color: var(--bone-000); }
.simper-ui .ui-queue__x:focus-visible { outline: none; box-shadow: var(--ring); }

/* ── meter ──────────────────────────────────────────────────────────── */
/* The 1px lighter top line on the fill is a meniscus: it is what makes a
   coloured rectangle read as liquid sitting in a groove. */
.simper-ui .ui-meter {
  display: flex;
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
  transition: width var(--dur-4) var(--ease), background var(--dur-4) var(--ease);
}
.simper-ui .ui-meter[data-level="warn"] > i { background: var(--brass); }
.simper-ui .ui-meter[data-level="low"]  > i { background: var(--vino); }
.simper-ui .ui-meter[data-sign="neg"]   > i { background: var(--vino); margin-left: auto; }
.simper-ui .ui-meter--slim { height: 6px; }
/* Under fifteen it breathes. Six identical troughs cannot tell you which one
   is about to end the game; this one can, and it costs an opacity loop. */
.simper-ui .ui-meter[data-critical] > i { animation: simper-breathe 2s var(--ease) infinite; }
@keyframes simper-breathe {
  0%, 100% { opacity: 1; }
  50%      { opacity: .55; }
}

/* ── needs panel ────────────────────────────────────────────────────── */
.simper-ui .ui-needs__head {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding-bottom: var(--sp-2);
  margin-bottom: var(--sp-2);
  border-bottom: 1px solid var(--hair);
}
.simper-ui .ui-need {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: baseline;
  gap: 3px var(--sp-2);
  margin-bottom: 7px;
}
.simper-ui .ui-need__label { font-size: var(--fs-200); color: var(--text-2); }
.simper-ui .ui-need__val { font-size: var(--fs-200); color: var(--text-1); }
.simper-ui .ui-need > .ui-meter { grid-column: 1 / -1; }

/* ── emergency banner ───────────────────────────────────────────────── */
/* It has to be seen from across a town, so it breathes a rim. Same trick as
   the meters, same escape hatch under reduced motion. */
.simper-ui .ui-alerts {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sp-1);
  min-width: 0;
  max-width: 100%;
  pointer-events: none;
}
.simper-ui .ui-alert {
  display: flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  gap: var(--sp-3);
  padding: var(--sp-2) var(--sp-3);
  border: 1px solid var(--clay);
  border-radius: var(--r-panel);
  background: var(--tray);
  color: var(--text-1);
  font: inherit;
  font-size: var(--fs-300);
  cursor: pointer;
  pointer-events: auto;
  --alert-ring: color-mix(in srgb, var(--clay) 30%, transparent);
  animation: simper-pop var(--dur-3) var(--ease-pop), simper-alert 1.8s var(--ease) infinite;
  transition: background var(--dur-1) var(--ease), transform var(--dur-1) var(--ease);
}
.simper-ui .ui-alert[data-kind="injury"] {
  border-color: var(--vino);
  --alert-ring: color-mix(in srgb, var(--vino) 32%, transparent);
}
.simper-ui .ui-alert__icon { flex: none; font-size: var(--fs-500); line-height: 1; }
.simper-ui .ui-alert__text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  min-width: 0;
  flex: 1;
}
.simper-ui .ui-alert__label {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 700;
}
/* The captioned progress line. A bare trough beside a word reads as a button
   with nothing in it; a caption, a trough and a numeral read as a measurement,
   which is what it is. */
.simper-ui .ui-alert__progress {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  width: 100%;
  min-width: 0;
}
.simper-ui .ui-alert__caption { flex: none; color: var(--text-3); }
.simper-ui .ui-alert__meter { flex: 1; min-width: 40px; }
.simper-ui .ui-alert__pct {
  flex: none;
  font-size: var(--fs-100);
  color: var(--text-2);
}
/* "ir" is the affordance, so it looks like one — a chip, not loose text
   floating between a headline and a trough. */
.simper-ui .ui-alert__go {
  flex: none;
  align-self: center;
  padding: 2px var(--sp-2);
  border: 1px solid var(--hair);
  border-radius: var(--r-pill);
  background: var(--surface-3);
  font-size: var(--fs-100);
}
.simper-ui .ui-alert:hover .ui-alert__go { background: var(--surface-4); color: var(--text-1); }
.simper-ui .ui-alert:hover { background: var(--surface-3); transform: translateY(-1px); }
.simper-ui .ui-alert:focus-visible { outline: none; box-shadow: var(--ring); }
@keyframes simper-alert {
  0%, 100% { box-shadow: var(--e-3); }
  50%      { box-shadow: var(--e-3), 0 0 0 3px var(--alert-ring); }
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
.simper-ui .ui-field:focus-visible,
.simper-ui .ui-field:focus {
  outline: none;
  border-color: var(--azulejo);
  box-shadow: var(--ring);
}
.simper-ui .ui-field--block { width: 100%; box-sizing: border-box; }

/* ── modals ─────────────────────────────────────────────────────────── */
.simper-ui .ui-scrim {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--scrim);
}
.simper-ui .ui-modal {
  width: 380px;
  max-width: calc(100vw - var(--sp-8));
  border: 1px solid var(--hair);
  border-radius: var(--r-modal);
  background: var(--surface-2);
  background-image: linear-gradient(rgb(255 255 255 / .05), rgb(255 255 255 / 0) 34%);
  box-shadow: var(--e-4);
  color: var(--text-1);
  animation: simper-modal-in var(--dur-3) var(--ease);
}
@keyframes simper-modal-in {
  from { opacity: 0; transform: translateY(8px) scale(.985); }
  to   { opacity: 1; transform: none; }
}
.simper-ui .ui-modal__body {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  padding: var(--sp-6);
}
/* Left-aligned, wordmark top-left. Centring a form is the default nobody
   chose; this reads as a title page. */
.simper-ui .ui-wordmark {
  font-family: var(--font-display);
  font-size: var(--fs-600);
  font-weight: 800;
  letter-spacing: .16em;
  line-height: var(--lh-tight);
  color: var(--clay);
  text-shadow: 0 1px 0 var(--rim);
}
.simper-ui .ui-display {
  font-family: var(--font-display);
  font-size: var(--fs-500);
  font-weight: 700;
  letter-spacing: var(--tr-display);
  line-height: var(--lh-tight);
  text-shadow: 0 1px 0 var(--rim);
}
.simper-ui .ui-lede {
  color: var(--text-2);
  font-size: var(--fs-300);
  line-height: var(--lh-body);
}

/* ── the front door ─────────────────────────────────────────────────── */
/* The menu and the creation screen, and the reason neither is a scrim.
 *
 * A scrim is a wash over something you are still meant to see. There is
 * nothing behind these two — the world is not built until the player presses
 * Jugar — so a translucent overlay would be a window onto an empty canvas, and
 * the owner's complaint was precisely that the village was rendering behind
 * the name form. This is a page: opaque, its own stacking context, and every
 * screen the front door needs renders as a child of it rather than under it.
 *
 * That last clause is the part with a bug behind it. The settings panel is a
 * dock panel at z-index 16 and the old creation screen was a scrim at 30, so
 * mounting settings on the front door would have drawn it *under* the door and
 * left it dead to every click — byte for byte the failure that made the
 * toolbar unusable behind the creation scrim.
 *
 * The card is on the left and the sim on the right, which is where the owner
 * asked for the picture. Under 720 px there is no room for two columns, so it
 * stacks: card first, portrait after, and the page scrolls rather than
 * squashing either of them.
 *
 * The portrait is sized first and the grid track is sized *from* it, which is
 * the opposite of the obvious way round and is the only version that centres.
 * Measured at 1440x900 with a 460 px track holding a 415 px picture: the pair
 * sat 268 px from the left edge and 313 from the right, because centring
 * centres the tracks and the picture was 45 px narrower than its own track.
 * A track declared as the picture's own width cannot disagree with it.
 *
 * And the picture is the thing the player came to look at — the owner asked
 * for a rendering of nothing but the character — so it is as tall as the
 * screen will give it rather than a tile beside a form. 78vh plus the two
 * 24 px paddings is 84% of the window, so it can never push the card past the
 * fold; the 640 px ceiling is what stops a tall monitor from drawing a
 * two-metre sim. */
.simper-ui .ui-frontdoor {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: grid;
  /* A standing figure wants a portrait frame, so the ratio is fixed at 3:4 and
     stated once: the width is derived from the height, and the height back
     from the width, so no cap can quietly turn it square. The second term is
     what makes it shrink on a narrow window instead of stacking — 500 px is
     the card, the gap and the padding. */
  --preview-h: min(78vh, 640px);
  --preview-w: min(calc(var(--preview-h) * 0.75), calc(100vw - 500px));
  grid-template-columns: minmax(0, 420px) var(--preview-w);
  /* Centred, except when the two of them are taller than the window — then
     centring pushes the top of the card above the scroll origin, where it
     cannot be reached at all. Measured at 800x600 stacked: the card and the
     portrait are about 816 px, so a hundred pixels of the name form would be
     unreachable. The safe keyword is what falls back to start in that case,
     and the plain declaration above it is what a browser that has never heard
     of it keeps. */
  align-content: center;
  align-content: safe center;
  justify-content: center;
  justify-content: safe center;
  gap: var(--sp-6);
  padding: var(--sp-6);
  overflow: auto;
  /* Semantic aliases rather than a literal, so the door is painted in whatever
     enamel the rest of the interface is wearing. The two recessed steps, not
     the panel steps: the card is surface-2, and a ground that ends on the same
     value leaves it floating on its shadow alone — visibly flat in daylight,
     which is where it was photographed. */
  background: linear-gradient(160deg, var(--surface-0), var(--surface-1));
}
/* The card is the modal, minus its fixed 380 px — here the grid track decides
   how wide it is. */
/* align-self, because the row is as tall as the portrait and a stretched card
   is a card with a hundred pixels of empty cream under its last button —
   photographed at 1440 before this line existed. */
.simper-ui .ui-frontdoor > .ui-modal { width: 100%; max-width: 100%; align-self: center; }
.simper-ui .ui-titlerow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-3);
}
.simper-ui .ui-titlerow > .ui-seg { margin-left: auto; }
/* One button hugging the left edge, above the card's title. A flex row rather
   than a bare child, because a stretched column would make it full width. */
.simper-ui .ui-backrow { display: flex; }

/* The portrait. A frame is drawn whether or not anything is in it yet: the
   canvas is mounted a frame after the door has painted, and a picture that
   appears into an empty rectangle is better than a card that jumps sideways. */
.simper-ui .ui-preview {
  display: grid;
  place-items: center;
  align-self: center;
  /* Both dimensions from the one variable, so the box is exactly its own track
     and 3:4 at every window size. Deliberately not aspect-ratio plus a
     max-height: that pair silently gives the ratio up the moment the cap
     bites, and then the box is narrower than the track it is centred in. */
  width: var(--preview-w);
  height: calc(var(--preview-w) / 0.75);
  border: 1px solid var(--hair);
  border-radius: var(--r-modal);
  background: var(--surface-2);
  background-image: linear-gradient(rgb(255 255 255 / .05), rgb(255 255 255 / 0) 34%);
  box-shadow: var(--e-4);
  overflow: hidden;
}
.simper-ui .ui-preview > * { width: 100%; height: 100%; }

@media (max-width: 720px) {
  /* One column at last. The portrait keeps its 3:4 — a standing figure in a
     landscape strip is a small figure with air either side of it, which is a
     worse answer than scrolling to a real one — and gives up its size instead.
     Below this width the card and a usable picture genuinely do not both fit,
     and 800x600 is not this case: there the two still sit side by side, at
     300 x 400. */
  .simper-ui .ui-frontdoor {
    --preview-w: min(240px, calc(100vw - 96px));
    grid-template-columns: minmax(0, 420px);
  }
}

/* A saved life: the row that arms it, and the ✕ that deletes it. The ✕ is a
   sibling and not a child — a button inside a button is not markup a browser
   will keep — so the row itself stays the thing the suite clicks. */
.simper-ui .ui-slot { display: flex; align-items: center; gap: var(--sp-2); }
.simper-ui .ui-slot > .ui-row { flex: 1; min-width: 0; }

/* Skin, hair, sex: three labelled groups with the card's own rhythm. */
.simper-ui .ui-look { display: flex; flex-direction: column; gap: var(--sp-2); }

/* ── settings rows ──────────────────────────────────────────────────── */
.simper-ui .ui-setting {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
}
.simper-ui .ui-setting__label {
  flex: none;
  width: 74px;
  font-size: var(--fs-200);
  color: var(--text-2);
}
.simper-ui .ui-setting > .ui-range { flex: 1; min-width: 0; }
.simper-ui .ui-setting__val {
  flex: none;
  width: 30px;
  text-align: right;
  font-family: var(--font-num);
  font-variant-numeric: tabular-nums;
  font-size: var(--fs-200);
  color: var(--text-3);
}
/* A key is a keycap: a hairline, a heavier bottom edge, and the numeral face
   monospace is now only used for. */
.simper-ui .ui-kbd {
  display: inline-grid;
  place-items: center;
  min-width: 26px;
  padding: 1px 6px;
  border: 1px solid var(--hair);
  border-bottom-width: 2px;
  border-radius: var(--r-seg);
  background: var(--surface-3);
  box-shadow: var(--e-1);
  font-family: var(--font-num);
  font-size: var(--fs-100);
  color: var(--text-1);
}

/* ── the HUD frame ──────────────────────────────────────────────────── */
/* Nine slots over the whole viewport, and the reason there are nine of them.
 *
 * The chrome used to place itself: the toolbar pinned to the top-right, the
 * action queue centred at the top with a translate, the clock centred at the
 * bottom with another, the needs panel at bottom-left, the zoom rail at
 * right 12. None of those five knew the others existed, so how much room each
 * had was a function of how long the words in it happened to be — and the
 * moment a Spanish label or a fourth queued action grew past the arithmetic
 * somebody had done in their head, two of them occupied the same pixels.
 * Measured, with four actions queued at 1440: the queue ran x 506→934, the
 * toolbar x 799→1428, and the toolbar was on top, so the third chip could
 * neither be read nor cancelled.
 *
 * A grid cannot do that. Two items in different tracks of the same grid do not
 * overlap, at any label length, in any language, at any viewport width — the
 * track shrinks and the item inside it wraps or ellipsises instead. That is the
 * whole idea: the row is a layout, not a set of coordinates.
 *
 * The frame itself never eats a click — pointer events are off on it — and
 * each widget takes its own back. */
.simper-ui .ui-hud {
  position: fixed;
  inset: 0;
  z-index: 12;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: var(--sp-2);
  padding: var(--sp-3);
  pointer-events: none;
}
.simper-ui .ui-hud__row {
  display: grid;
  /* the sides take what they need and no more; the middle takes the rest, and
     a zero minimum on every track is what lets one shrink instead of a widget
     spilling out of it */
  grid-template-columns: minmax(0, auto) minmax(0, 1fr) minmax(0, auto);
  gap: var(--sp-3);
  min-width: 0;
}
.simper-ui .ui-hud__row--top { align-items: start; }
.simper-ui .ui-hud__row--mid { align-items: start; min-height: 0; }
.simper-ui .ui-hud__row--bottom { align-items: end; }
/* Two gutters of the same width, one of which is empty. Sized rather than
   content-fitted on purpose: the clock is the thing the eye goes to and it has
   to sit in the middle of the screen, not in the middle of whatever the needs
   panel left over. Both still collapse under pressure — the minimum is 0 — so
   on a narrow window the clock wraps instead of the panel being squashed. */
.simper-ui .ui-hud__row--bottom {
  grid-template-columns: minmax(0, var(--gutter-w)) minmax(0, 1fr) minmax(0, var(--gutter-w));
}
/* The one right-hand dock floats over this frame rather than living in it —
   it is 60vh of panel and does not belong in a row. The middle band is the
   only row tall enough to reach it, so that is the row that steps aside, and
   it steps aside by exactly the width the dock declares. */
.simper-ui .ui-hud[data-docked="true"] .ui-hud__row--mid {
  padding-right: calc(var(--dock-w) + var(--sp-2));
}
.simper-ui .ui-hud__row--mid { transition: padding-right var(--dur-3) var(--ease); }
/* The middle band is the only row with height to give, so it is the only row
   whose left slot can hand a height *down*. The build bar is eleven rows deep
   with every tool showing and three at rest, and it used to cap itself with
   \`calc(100vh - 128px - 320px)\` — two guesses about the size of neighbours it
   could not see. Stretching that one cell and capping its child at 100% says
   the same thing without either number: the bar may grow until it fills the
   band the other two rows left it, and then it scrolls.

   **Only that one cell.** Capping every child of the band was tried and it
   ruins the zoom rail: at 800×600 the band is 162 px and the rail wants ~290,
   so instead of overflowing it *squashed* — a flex column of 26 px buttons and
   a 150 px slider shell all shrink, and the measured result was a zoom-in
   button too thin to click and the two below it drawn as slivers. A widget gives
   ground by scrolling or wrapping, and the rail can do neither: its slider is a
   rotated input of fixed length. So it keeps its natural height and overflows
   the band into empty scene, which is what it has always done and what the
   right-hand column has room for. */
/* And the row needs an explicit track, which is the part that is easy to miss.
   A grid with only \`grid-template-columns\` has one *implicit* row, and an
   implicit row is \`auto\` — sized to its tallest item. So the row element was
   162 px (its 1fr of the frame) while the track inside it was 311, and
   \`align-self: stretch\` on the cell dutifully stretched it to the **track**:
   measured, cell 311 px inside a row of 162.375, and the build bar ran straight
   through the needs panel. Naming the track \`minmax(0, 1fr)\` binds it to the
   row's own height, which is definite. */
.simper-ui .ui-hud__row--mid { grid-template-rows: minmax(0, 1fr); }
.simper-ui .ui-hud__row--mid > .ui-hud__cell--start {
  align-self: stretch;
  align-items: flex-start;
  min-height: 0;
}
.simper-ui .ui-hud__row--mid > .ui-hud__cell--start > * { max-height: 100%; }
/* The clock bar wraps below about 1020 px and the dock's reserve has to know.
   Its centre track is \`100vw - 512px\` (two 232 px gutters, the padding and two
   gaps) and the Spanish bar is 509 px of content, so under ~1021 it becomes two
   lines — measured, 48 px tall to 84. With 76 px reserved the catalogue then
   overlapped it by 6 × 20 px at 800×600, which is the exact class of bug the
   frame exists to make impossible and the dock opted out of by floating. The
   number is where the content stops fitting, like the toolbar's icon rule
   above, not a device width. */
@media (max-width: 1020px) {
  .simper-ui { --dock-rail: 112px; }
}
.simper-ui .ui-hud__cell {
  display: flex;
  min-width: 0;
  gap: var(--sp-2);
}
.simper-ui .ui-hud__cell > * { pointer-events: auto; max-width: 100%; }
.simper-ui .ui-hud__cell--start { justify-content: flex-start; }
.simper-ui .ui-hud__cell--center {
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
}
.simper-ui .ui-hud__cell--end { justify-content: flex-end; }
.simper-ui .ui-hud__row--bottom > .ui-hud__cell--center { justify-content: flex-end; }

/* ── the toolbar (A3a) ──────────────────────────────────────────────── */
.simper-ui .ui-toolbar {
  display: flex;
  gap: var(--sp-2);
  flex-wrap: wrap;
  justify-content: flex-end;
  max-width: 100%;
}
.simper-ui .ui-toolbar .ui-btn { padding: var(--sp-2) var(--sp-3); }
/* On a laptop the six labels are 629 px of Spanish and there is not room for
   them plus a queue plus the debug readout. An icon is the same width in every
   language, which is the property that matters here — the label survives as the
   button's accessible name and its tooltip, so nothing is lost but ink. */
@media (max-width: 1180px) {
  .simper-ui .ui-toolbar .ui-btn__label { display: none; }
  .simper-ui .ui-toolbar .ui-btn { gap: 0; padding: var(--sp-2); }
}

/* ── scrollbars ─────────────────────────────────────────────────────── */
/* The catalogue's list is 130 rows deep and the browser was drawing a light
   grey Windows scrollbar down the side of a petrol panel. Same tell as the
   Chrome-blue slider: a control the interface never chose. */
.simper-ui *::-webkit-scrollbar { width: 10px; height: 10px; }
.simper-ui *::-webkit-scrollbar-track { background: transparent; }
.simper-ui *::-webkit-scrollbar-thumb {
  background: var(--surface-4);
  border: 3px solid transparent;
  border-radius: var(--r-pill);
  background-clip: padding-box;
}
.simper-ui *::-webkit-scrollbar-thumb:hover { background-color: var(--text-3); }
.simper-ui * { scrollbar-color: var(--surface-4) transparent; scrollbar-width: thin; }

/* Nothing in this interface may take focus without saying so. The ring is
   two rings — a dark spacer then clay — so it reads on any surface. */
.simper-ui a:focus-visible,
.simper-ui [tabindex]:focus-visible {
  outline: none;
  box-shadow: var(--ring);
}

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
