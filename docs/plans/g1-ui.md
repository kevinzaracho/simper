# G1 — the interface: three bugs and a face-lift

Planned 2026-08-05 on `feat/camera-world-ux`, after the owner played in Spanish
and reported (a) no weekday in the bottom bar, (b) English weekday
abbreviations in the agenda, (c) the "Semana" button sitting on top of
"Guardar", and (d) that the whole thing "da la sensación de que es un juego muy
barato".

Everything below was verified in this worktree: the bugs by reading the source
and by driving a real browser on port 5199, the visual audit by screenshots in
`tools/screenshots/out/audit/` (captured in **Spanish**, which is how the owner
plays and how two of these bugs become visible).

**Scope discipline.** This plan touches `packages/ui/**`, `apps/game/src/App.tsx`,
`apps/game/src/store.ts`, tests and `apps/game/e2e/**`. It touches **no** file in
`packages/core`, `packages/content`, `packages/renderer`, `packages/nav` or
`packages/save`. The behaviour/world workstream running in parallel owns those.
The one shared file is `apps/game/src/store.ts` — flagged on every step that
needs it.

---

## Part A — the three bugs

### A1 · The bottom bar never says which day of the week it is

**Symptom.** The bar reads `08:05 día 1 · primavera ☀ 14° Ƶ4,000`. Verified in
`tools/screenshots/out/audit/04-bottombar.png`. There is no weekday anywhere on
the HUD.

**Root cause.** Not a formatting bug — the field does not exist.
`TimeControlsProps` (`packages/ui/src/TimeControls.tsx:6-20`) has `timeLabel`,
`day`, `season`, `funds`, `billPending`, `jobLabel`, `weatherLabel` and no
weekday. The render at `packages/ui/src/TimeControls.tsx:70-72` is:

```tsx
<span data-testid="clock-day" style={{ opacity: 0.8 }}>
  {t('day')} {day} · {t(season)}
</span>
```

The data is already computed and already in the store: `SimDriver.tsx:327`
does `const today = (simWorld.clock.day - 1) % 7`, it lands in the store as
`today`, and `App.tsx:202` selects it — but `App.tsx` only forwards it to
`SchedulePanel` (`App.tsx:519`). The clock never sees it. There is also no
`toLocaleDateString`/`Intl.DateTimeFormat` anywhere in the repo; the calendar is
entirely hand-rolled (`packages/core/src/clock.ts:70-76` is the only time
formatter, `packages/content/src/calendar.ts:17` the only weekday array).

**Proposed change, per file.**

- `packages/ui/src/TimeControls.tsx`
  - Add `weekday?: string` to `TimeControlsProps`, documented as *an English
    source key* (`'Mon'`…`'Sun'`), exactly like `season` and `jobLabel` already
    are — the component translates it. This keeps `packages/ui` free of any
    `@simper/content` import.
  - Render it as its own element so existing assertions survive:
    `<span data-testid="clock-weekday">{t(weekday)}</span>` placed **before**
    `clock-day`, giving `08:05 lun · día 1 · primavera`.
- `apps/game/src/App.tsx` — pass `weekday={WEEKDAYS[today % 7]}`. `WEEKDAYS` is
  already imported at `App.tsx:2` and `today` already selected at `App.tsx:202`.
  No new import, no content change.
- `packages/ui/src/i18n.test.ts` — add `['weekdays', ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']]`
  to the `runtime-valued keys are translated too` table (`i18n.test.ts:122-131`).
  `t(weekday)` is a runtime value, invisible to the literal scraper.

No dictionary work needed: `Mon: 'lun'` … `Sun: 'dom'` already exist at
`packages/ui/src/i18n.tsx:481-487` (they are currently dead code — see A2).

**Couplings / risks.**

- `apps/game/e2e/m11-saves.spec.ts:50` asserts `clock-day` `toContainText('day 2')`.
  Putting the weekday inside `clock-day` would still pass, but a separate testid
  is safer and gives the new behaviour its own hook. **Do not** merge them.
- `docs/GOTCHAS.md` "Clock uses float minutes" — never assert exact clock text
  while the game runs; `setSpeed(0)` then `setTimeOfDay(h)` first.

**Verification.** Unit: extend `packages/ui/src/panels.test.tsx` with a
`TimeControls` case wrapped in `<I18nProvider locale="es">` asserting `lun`
appears. E2E: assert `clock-weekday` is visible and non-empty in
`apps/game/e2e/m1-engine.spec.ts` (or a new `g1-ui.spec.ts`). Eyeball
`04-bottombar.png` re-captured.

---

### A2 · English weekday abbreviations in the agenda

**Symptom.** With the language set to Spanish, the "Tu semana" panel prints
`Mon Tue Wed Thu Fri` under the job row, and the free-hours line reads
**"Te quedan 7 h libres el Mon."** — an English word inside a Spanish sentence.
Verified in `tools/screenshots/out/audit/07-schedule-clip.png` and `08-saves-es.png`.

**Root cause.** Three things line up, and the middle one is a comment that lies.

1. `packages/content/src/calendar.ts:17` —
   `export const WEEKDAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'] as const`.
   This is *correct* as-is: the i18n system is gettext-style and keyed on the
   English source string, so content is supposed to hold English keys.
2. `packages/ui/src/SchedulePanel.tsx:28-29` declares
   `/** Weekday names in order, already translated. */ dayNames: string[]` —
   but `apps/game/src/App.tsx:518` passes `dayNames={[...WEEKDAYS]}`, i.e. the
   raw English array. Nothing translates it on the way in.
3. `packages/ui/src/SchedulePanel.tsx:145` and `:155` index the array straight
   into the DOM:
   ```tsx
   {c.days.map((d) => dayNames[d % dayNames.length]).join(' ')}          // :145
   day: dayNames[today % dayNames.length] ?? '',                          // :155
   ```
   `:155` is worse than it looks: it feeds the value in as a **`t()` parameter**,
   and `translate()` (`i18n.tsx:561-567`) only splices params — it never
   translates them. So the string is Spanish and the day inside it is English.

The Spanish entries exist and are unreachable: `i18n.tsx:481-487`. Nothing in
the repo reads them. This is the "the dictionary had the words, the component
never called `t()`" failure that `i18n.test.ts` was written for — it slips
through because the value is runtime, not a literal.

There are **no other weekday or month renderers in the repo.** Months do not
exist (the calendar is seasons plus numbered days).

**Proposed change, per file.**

- `packages/ui/src/SchedulePanel.tsx`
  - Fix the JSDoc at `:28-29`: `dayNames` carries **source keys**, in order.
    The lie is the bug; correct it explicitly.
  - `:145` → `{c.days.map((d) => t(dayNames[d % dayNames.length] ?? '')).join(' ')}`
  - `:155` → `day: t(dayNames[today % dayNames.length] ?? '')`
- `packages/ui/src/i18n.test.ts` — same `weekdays` runtime-key entry as A1
  (one entry covers both).
- Optional, same family, cheap: `apps/game/src/schedule.ts:104-109` builds
  `'Your shift runs to {end}:00 and you sleep at {sleep}:00.'` from raw integers,
  so it renders `8:00` where the rest of the UI renders `08:00` (`SchedulePanel.tsx:92`
  `hh()`, `clock.ts:70-76`). Pad it.

**Couplings / risks.**

- Double translation is harmless: `translate()` falls back to the source, so a
  caller that ever passes already-Spanish names still renders correctly.
- `apps/game/e2e/m13-schedule.spec.ts:25-30` asserts on `schedule-row-work`,
  `schedule-free`, `schedule-row-brigade` testids only — it runs in the default
  English locale and is unaffected.
- `packages/ui` must not import `@simper/content` (eslint
  `no-restricted-imports`). The fix keeps `dayNames` a prop; do not "simplify"
  by importing `WEEKDAYS` into the panel.

**Verification.** Unit: a new `SchedulePanel` case in
`packages/ui/src/panels.test.tsx` rendered inside `<I18nProvider locale="es">`
with `dayNames={['Mon',…]}`, `commitments=[{kind:'work',days:[0,1]}]`, asserting
the markup contains `lun` and `mar` and **not** `Mon`. Then `pnpm check`, then a
Spanish screenshot of the panel.

---

### A3 · "Semana" is stacked on "Guardar" — and Guardar is unclickable

**Symptom.** The owner sees two chips occupying one slot in the top-right. It is
worse than cosmetic: **the save menu cannot be opened by clicking.**

**Root cause.** There is no toolbar. Six chrome buttons are each
`position: fixed` at a hand-typed `right:` offset, all at `zIndex: 11`:

| button | file:line | position |
| --- | --- | --- |
| ⚙ ajustes | `packages/ui/src/SettingsPanel.tsx:24-25` | `top:12, right:392` |
| 💾 guardar | `packages/ui/src/SaveMenu.tsx:18-19` | `top:12, right:296` |
| 🗓 semana | `packages/ui/src/SchedulePanel.tsx:42-43` | **`top:12, right:296`** |
| ⊙ vínculos | `packages/ui/src/RelationshipPanel.tsx:30-31` | `top:12, right:200` |
| 🛋 comprar | `packages/ui/src/BuyCatalog.tsx:46-47` | `top:12, right:110` |
| cám: persp | `packages/ui/src/TimeControls.tsx:124-125` | `top:12, right:12` |

`semana` and `guardar` are given **the same coordinate**. With equal `zIndex`,
paint and hit order fall to DOM order, and `App.tsx` mounts `SaveMenu` at
`:434` and `SchedulePanel` at `:515` — so the schedule button is on top and
swallows every click aimed at save. Introduced by `2580e2b` (E10), which added
the schedule toggle by copying the save button's coordinates.

**Proof, not inference.** Driving the real app, Playwright reports:

```
- <button data-testid="schedule-toggle">🗓 week</button> intercepts pointer events
```

…and `apps/game/e2e/m11-saves.spec.ts` **fails both of its tests** on the
current tree, at `page.getByTestId('save-toggle').click()` (lines 17 and 43).
HANDOFF's claim that the Playwright suite passes serially is stale for this
spec.

**The bug is bigger than one duplicated number.** The offsets are tuned to
English label widths. Spanish labels are longer (`ajustes`, `vínculos`,
`comprar`), so the chips overlap *each other* as well — visible in
`tools/screenshots/out/audit/03-topright-overlap.png`, where every chip's edge
sits under its neighbour. Any future label, any future language, any future
button re-breaks this. Fixing only the `296` would leave the class of bug alive.

**Two-part fix.**

**A3a — a real toolbar.**

- New `packages/ui/src/Toolbar.tsx` exporting:
  - `Toolbar` — `position: fixed; top: var(--sp-3); right: var(--sp-3); display: flex; gap: var(--sp-2); flex-wrap: wrap; justify-content: flex-end; z-index: 12`, `data-testid="toolbar"`.
  - `ToolbarButton` — `{ icon, label, active, onClick, testId }`, each rendered
    with `data-toolbar-item` for the regression guard below.
- Every panel component **loses its toggle button** and keeps only its panel:
  `SettingsPanel`, `SaveMenu`, `SchedulePanel`, `RelationshipPanel`,
  `BuyCatalog`, and `CameraToggle` (which becomes a `ToolbarButton` in App).
- `apps/game/src/App.tsx` composes the toolbar, setting each
  `data-testid` (`settings-toggle`, `save-toggle`, `schedule-toggle`,
  `rel-toggle`, `buy-toggle`, `camera-toggle`) so **every existing E2E selector
  keeps working**. Composition is the composition root's job — this is what
  `App.tsx` is for.
- Update `packages/ui/src/index.ts` exports.

**A3b — one exclusive right dock.** The *panels* collide too, independently of
the buttons: `SchedulePanel.tsx:58-59`, `RelationshipPanel.tsx:46-47` and
`BuyCatalog.tsx:28-29` are all at `right: 12, top: 52–60`, and
`store.ts:1011-1012` (`toggleRelPanel`, `toggleSchedule`) close nothing.
Only save↔settings are exclusive (`store.ts:478`, `:515`) — the GOTCHAS note
"Save/settings panels are mutually exclusive… if you add another top-right
panel, extend the exclusivity" was written and then not honoured.

Replace the five booleans with one `rightPanel: 'buy' | 'saves' | 'settings' | 'relationships' | 'schedule' | null`
in `apps/game/src/store.ts`, with the existing `toggleX` actions kept as thin
wrappers so nothing else in the app or the debug API has to change. All panels
then anchor at one shared dock position.

**Couplings / risks.**

- `apps/game/src/store.ts` is the file the parallel behaviour workstream is most
  likely to touch. **Do A3b as its own commit, land it early, and tell the other
  workstream.**
- `buyMode` is not only a panel — it drives `BuyController`, the cursor
  (`App.tsx:227`) and `store.ts:769-775`. Keep `buyMode` as the source of truth
  and let the dock *mirror* it; do not fold it into the enum blindly.
- Every `data-testid` used by E2E must survive the move. Grep
  `apps/game/e2e` for each one before deleting a button.
- GOTCHAS: "E2E clicks are viewport-relative and the camera has damping" — the
  toolbar wraps at narrow widths by design; the guard test below asserts
  non-overlap, not fixed coordinates.

**Verification.**

1. `apps/game/e2e/m11-saves.spec.ts` — currently **red**, must go green. This is
   the primary proof.
2. New `apps/game/e2e/g1-ui.spec.ts`, the durable guard for the whole class:
   for each locale in `['en','es']`, set `localStorage['simper-locale']` before
   boot, collect `boundingBox()` for every `[data-toolbar-item]`, and assert no
   pair intersects. Also assert at most one right-dock panel is visible after
   clicking each toggle in turn.
3. Screenshot `03-topright-overlap.png` re-captured in Spanish.

---

## Part B — the overhaul

### B0 · What exists today (audited, not guessed)

**Nineteen surfaces**, all in `packages/ui/src` except the composition in
`apps/game/src/App.tsx`:

| surface | file | anchor |
| --- | --- | --- |
| Clock / speed / funds / weather / job | `TimeControls.tsx` | bottom centre |
| Camera mode chip | `TimeControls.tsx` (`CameraToggle`) | top right |
| Needs + mood + moodlets | `NeedsPanel.tsx` | bottom left |
| Action queue chips | `ActionQueueBar.tsx` | top centre |
| Emergency alerts | `AlertBanner.tsx` | top centre, under the queue |
| Duty HUD | `DutyPanel.tsx` | top centre |
| Build tools / floors / roof / finishes | `BuildBar.tsx` | left middle |
| Buy catalogue + sell popup | `BuyCatalog.tsx` | right dock + floating |
| Camera zoom rail / centre / follow | `CameraBar.tsx` | right edge |
| Interaction & ground menus | `InteractionMenu.tsx` | floating at cursor |
| Relationships + memories | `RelationshipPanel.tsx` | right dock |
| Weekly agenda | `SchedulePanel.tsx` | right dock |
| Save slots | `SaveMenu.tsx` | right dock |
| Settings | `SettingsPanel.tsx` | right dock |
| Character creation | `CreationScreen.tsx` | modal |
| Death screen | `GameOverOverlay.tsx` | modal |
| Save-migration notice | `NoticeBanner.tsx` | modal |
| Debug HUD | `DebugHud.tsx` | top left |
| Cursors | `cursors.ts` | — |

**How it is styled.** There is **no CSS in the repo.** Not one `.css` file
(`find` over the whole tree, node_modules excluded, returns nothing). The only
stylesheet is nine lines inlined in `apps/game/index.html` setting
`margin:0; height:100%; overflow:hidden; background:#aee3f5`. Everything else is
React inline `style={}` objects — module-level `CSSProperties` constants at the
top of each file, plus ad-hoc object literals in the JSX.

**What the census says.**

- **70 distinct colour literals** across 18 files, hand-typed. The dominant
  four: `#f4f2ec` (35 uses), `#f08a75` (22), `#2b3140` (19),
  `rgba(43,49,64,0.85–0.96)` (18 across six different alpha values). Nobody can
  keep eighteen shades of the same panel background in sync by hand, and nobody
  has.
- **`ui-monospace, SFMono-Regular, Menlo, monospace` appears in every single
  component** — 24 declarations. 100% of the interface, including prose
  sentences like *"Nada te ocupa el tiempo. Conseguí trabajo y eso cambia."*, is
  set in a code font. This is the single loudest "cheap" signal in the product:
  it reads as a debug overlay that shipped.
- **Three `boxShadow`s in the entire UI** (`CreationScreen.tsx:38`,
  `GameOverOverlay.tsx:30`, `NoticeBanner.tsx:29`) — all three the same
  `0 18px Npx rgba(0,0,0,.4–.55)` blur. Every bar, panel, chip and button is
  perfectly flat.
- **Three transitions in the entire UI**, all `width 0.4s` on meter fills
  (`NeedsPanel.tsx:65`, `AlertBanner.tsx:85`, `RelationshipPanel.tsx:100`).
- **Zero hover states. Zero focus states. Zero active states. Zero
  `prefers-reduced-motion`.** This is not an oversight — **inline styles cannot
  express `:hover`, `:focus-visible`, `:active` or `@media`.** The architecture
  forbids the feedback. That is *why* it feels dead, and it is the thing to fix
  first.
- Raw browser controls are showing through: the three volume sliders in
  `SettingsPanel.tsx:150-158` are unstyled `<input type="range">` and render as
  **Chrome default blue** — a colour that appears nowhere else in the game
  (`09-settings-es.png`). The catalogue search box (`BuyCatalog.tsx:107-119`) is
  a white browser input dropped into a dark panel.

**What I actually see in the screenshots.** A competent, legible, uniformly grey
debug HUD floating over a genuinely pretty low-poly world. The 3D scene has
warm terracotta roofs, sage grass, bone stucco, long soft shadows, real
atmosphere. The interface shares none of it: cold slate-blue rectangles, one
salmon accent, one code font, no edges, no light. The gap between world and
interface *is* the cheapness. The catalogue is 130 identical monospace lines
with no thumbnail, no mark, no rhythm (`11-buy-es.png`). The build bar is a
column of identical grey pills with four unlabelled colour swatches
(`12-build-es.png`). The needs panel is six 6px grey troughs.

Nothing here is *bad*. It is unfinished in exactly one dimension: it has no
material.

---

### B1 · The direction

**Esmalte — the painted metal of a rural pueblo.**

The HUD becomes a set of enamelled plaques hung over the village: deep
petrol-ink panels with a bevelled light top edge and a hard dark bottom rim, set
in a humanist sans, with clay-red as the one loud voice and brass, olive and
tiled blue as the quiet ones. Think the painted tin signage of an *almacén de
ramos generales*, the enamel of an old kitchen scale, the stencilled numbers on
a grain silo — objects made of a material, with a lit edge and a shadowed one.
Not glass, not neon, not cards.

It fits because the town is already built of these materials: the roofs in
`11-buy-es.png` are clay, the walls bone, the paddocks olive. The interface
should be made of the same stuff as the world it sits on instead of floating
above it as generic dark glass. And enamel buys depth cheaply — two-tone borders
and a one-pixel inner highlight, no blur passes, no gradients, nothing that
costs a frame on an RX 550 that is already spending everything it has on
ambient occlusion.

**Against the house style — what I deliberately did not do.**

| the default | what I did instead |
| --- | --- |
| warm cream + serif + terracotta | Clay red stays (the roofs *are* clay, and `#f08a75` is already the game's accent), but the ground is **cold petrol ink**, not cream, there is **no serif anywhere**, and clay is not alone — brass, olive, tiled blue and wine all carry meaning. The forbidden thing is the cosy-blog triad; this is a single warm accent on a cold hue-biased ground. |
| near-black + one acid-green pop | The dark ramp is a **petrol green-blue** (H≈190, S≈12%), visibly not black; the accent is warm, not acid; there are four accents, not one pop. |
| purple→blue gradient hero | No hue-shifting gradients at all. The only gradient permitted is a 4% white vertical sheen on tray surfaces to read as enamel. |
| Inter / Space Grotesk | Neither. A system humanist stack (details in B3), with monospace *demoted* to numerals only. |
| emoji as section markers | No new emoji. The existing ones inside dictionary keys (`'🚶 Go here'`) stay — they are translation keys, not decoration. The toolbar's mismatched `⚙ 💾 🗓 🛋` get replaced by one 16px inline-SVG icon set on `currentColor`, because emoji from four different fonts at four different baselines is itself a cheapness tell. |
| everything centered | Corner-anchored and left-aligned, as it already is. Modals stay centred *on screen* but their content is left-aligned with the wordmark top-left. |
| `rounded-lg` everywhere | Radii are differentiated by role: 6px buttons, 10px panels, pill only for status chips, 0 for the internal segments of a segmented control. A panel is a plaque, not a card. |
| accent bar on rounded cards | **No left accent bars.** Selection is a background tint plus a rim change; hover is a surface step. |

---

### B2 · The token layer

All of it in **one place**: a new `packages/ui/src/theme.tsx` exporting a CSS
string and a `<UiStyles />` component that injects it once. Rationale in B5.

```css
/* ── neutrals: deliberately hue-biased, never #808080 ─────────────── */
/* dark ramp: petrol (green-blue), the colour of enamelled tin        */
--ink-900: #0E1416;   --ink-800: #141C1F;   --ink-700: #1B2529;
--ink-600: #243136;   --ink-500: #324248;   --ink-400: #47595F;
--ink-300: #6B7C81;   --ink-200: #93A2A5;
/* light ramp: warm bone/paper, biased yellow-green                   */
--bone-100: #B9C2BC;  --bone-050: #D6D9CE;  --bone-025: #E9E8DC;
--bone-000: #F6F3E7;

/* ── the five named colours ───────────────────────────────────────── */
--clay:     #C8552F;  /* teja. primary action, selection, "now"       */
--clay-up:  #E4734A;  /* hover                                        */
--clay-dn:  #97381D;  /* pressed + the rim under a clay button        */
--olive:    #8FA347;  /* la plaza. healthy meters, free time, OK      */
--brass:    #D9A441;  /* latón. money, warnings, the second voice     */
--azulejo:  #4E86A8;  /* the tiled blue. informational, sliders, links*/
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
--tr-caps: .10em;   /* small uppercase section labels                 */
--tr-display: -.015em;

/* ── spacing (4px base) ───────────────────────────────────────────── */
--sp-1: 4px; --sp-2: 8px; --sp-3: 12px; --sp-4: 16px;
--sp-5: 20px; --sp-6: 24px; --sp-8: 32px;

/* ── radii, by role — not one value everywhere ────────────────────── */
--r-btn: 6px;  --r-panel: 10px;  --r-modal: 14px;  --r-pill: 999px;
--r-seg: 4px;  /* inside a segmented control                          */

/* ── elevation: enamel, not blur. the hard rim is the whole trick ─── */
--e-0: inset 0 1px 0 var(--edge);
--e-1: 0 1px 0 var(--rim), inset 0 1px 0 var(--edge);
--e-2: 0 2px 0 var(--rim), 0 6px 16px -6px rgb(0 0 0 / .55),
       inset 0 1px 0 var(--edge);
--e-3: 0 3px 0 var(--rim), 0 18px 38px -14px rgb(0 0 0 / .65),
       inset 0 1px 0 var(--edge);
--e-4: 0 4px 0 var(--rim), 0 40px 80px -24px rgb(0 0 0 / .70),
       inset 0 1px 0 var(--edge);
--e-in: inset 0 2px 4px rgb(0 0 0 / .45);   /* wells and tracks       */
--ring: 0 0 0 2px var(--surface-0), 0 0 0 4px var(--clay-up);

/* ── motion ───────────────────────────────────────────────────────── */
--dur-1: 90ms;    /* press / hover                                    */
--dur-2: 160ms;   /* chips, toggles                                   */
--dur-3: 260ms;   /* panel open                                       */
--dur-4: 420ms;   /* meter fills (matches today's 0.4s)               */
--ease: cubic-bezier(.2,.8,.3,1);
--ease-pop: cubic-bezier(.34,1.4,.5,1);   /* overshoot, for juice     */
```

**Both themes, at token level.** Only the semantic aliases move; no component
knows which theme is on.

```css
.simper-ui[data-ui-theme="day"] {   /* painted tin in daylight */
  --surface-0: var(--bone-100); --surface-1: var(--bone-050);
  --surface-2: var(--bone-025); --surface-3: var(--bone-000);
  --surface-4: #FFFDF4;
  --text-1: var(--ink-900); --text-2: var(--ink-600); --text-3: var(--ink-400);
  --edge: rgb(255 255 255 / .85);
  --rim: rgb(20 28 31 / .28);
  --hair: rgb(20 28 31 / .12);
  --accent-text: #FFF6EE;
}
```

Default is `night`; `@media (prefers-color-scheme: light)` selects `day` unless
the player has chosen. A HUD over a 3-D scene is night by nature, but `day` is
genuinely useful in snow and summer noon, where the current dark chips sit on a
white ground with no contrast strategy at all. The toggle is step 13 — the
tokens land in step 1 regardless, so the theme is never a retrofit.

Accessibility floor: every `--text-*` on its intended `--surface-*` clears 4.5:1
in both themes; `--clay` on `--surface-2` clears 3:1 for non-text UI. Check with
a contrast pass in step 12, do not assume.

---

### B3 · Typography, and how it loads in an offline static build

The constraint is real: this ships as a static page in an nginx container, with
a strict no-CDN policy (and `docs/GOTCHAS.md` notes `/assets/` is served
`immutable`).

**Decision: system-font stacks, zero downloaded bytes.**

- **Body / UI — `--font-ui`.** A humanist sans stack headed by
  `"Segoe UI Variable Text"`. On the owner's Windows 11 that is a real variable
  humanist face with full Spanish diacritic coverage and excellent small-size
  hinting; on macOS it falls through `system-ui` to SF; on the Linux container
  to Liberation Sans. Zero bytes, zero FOUT, no licence questions, works with the
  network unplugged.
- **Display — `--font-display`.** The same family at weight 700–800, uppercase,
  `letter-spacing: var(--tr-display)`, with an enamel treatment:
  `text-shadow: 0 1px 0 var(--rim)`. **The character comes from the treatment,
  not from a novelty face.** Wordmark, panel titles, the death screen.
- **Numerals — `--font-num`.** Monospace is *kept but demoted*: clock, funds,
  need values, prices, tick counters, keybind keys. Add
  `font-variant-numeric: tabular-nums` so the clock stops shifting width as
  digits change — jittering numerals is itself a cheapness tell, and the game
  has one on screen at all times.

**The actual typographic move is subtraction**: today 100% of the UI is
monospace; after this, ~15% is. That single change does more for "not a debug
overlay" than any other line in this plan.

**If a face is wanted later** (explicitly optional, do not block on it): drop
one self-hosted `.woff2` into `apps/game/public/fonts/`, declare
`@font-face { font-display: swap }` in `theme.tsx`, and prepend it to
`--font-display` **only** — body text keeps the system stack so a missing file
degrades to today's behaviour rather than to Times. It must not be Inter or
Space Grotesk. Verify nginx serves `font/woff2` and that the file lands outside
the `immutable` `/assets/` path or is content-hashed.

---

### B4 · Depth and tactility — the rules, per element

Everything below is impossible with inline styles, which is why step 1 exists.

- **Button (`.ui-btn`).** Rest: `--surface-3`, `--e-1`, 1px `--hair` border,
  `--r-btn`. Hover: `--surface-4`, `--e-2`, `translateY(-1px)`. Active:
  `translateY(1px)`, `--e-in`, no rim — the button physically goes down.
  `:focus-visible`: `box-shadow: var(--ring)`, never a bare `outline: none`.
  `:disabled`: 45% opacity, no rim, `cursor: not-allowed`.
  Primary variant (`.ui-btn--accent`): `--clay` face, `--clay-dn` rim,
  `--accent-text`.
- **Segmented control (speed, graphics, locale, quality stars).** A *recessed*
  track: `--surface-0`, `--e-in`, `--r-btn`, `padding: 2px`. The active segment
  is a raised `--clay` chip with `--e-1` and `--r-seg`, and slides between
  positions over `--dur-2`. That single detail turns four flat rectangles into a
  switch you can feel.
- **Panel (`.ui-panel`).** `--surface-2`, `--e-3`, `--r-panel`, 1px `--hair`
  border. Header is a row with a hairline under it, not a gap. Opening animates
  `opacity` + `translateY(-6px)` over `--dur-3` with `--ease`.
- **Row / card (catalogue item, save slot, schedule row, relationship row).**
  `--surface-3`, `--r-btn`, `--e-0`. Hover steps to `--surface-4` and lifts the
  trailing numeric column to `--text-1`. Selected: a `--clay` tint at 18% plus a
  1px `--clay` border. **No left accent bar** — that is the cliché this avoids.
- **Meter (`.ui-meter`).** Track: `--surface-0`, `--e-in`, 8px tall (up from 6),
  full pill. Fill: solid colour with a 1px lighter top line (a meniscus) via
  `inset 0 1px 0 rgb(255 255 255 / .28)`, `transition: width var(--dur-4)`,
  colour stepping `--olive` → `--brass` → `--vino`. Below 15 the fill breathes
  (2s opacity loop) — suppressed under reduced motion.
- **Chip (`.ui-chip`).** Pill, `--fs-100`, `--surface-3`, hairline border.
  Moodlets tint by sign (`--olive` / `--vino` at 22%). Action-queue chips enter
  with `--ease-pop` and a 6px rise; that overshoot is the "juicy" the owner is
  asking for and it costs nothing.
- **Well (`.ui-field`).** Text inputs and the search box: `--surface-0`,
  `--e-in`, 1px `--hair`, `--text-1`, `::placeholder --text-3`, focus →
  `--azulejo` border + `--ring`. Kills the white browser box.
- **Range input.** Fully restyled: `appearance: none`, `--surface-0` track with
  `--e-in`, `--azulejo` filled portion, a 14px `--bone-000` thumb with `--e-1`
  that grows to 16px on hover. Kills the Chrome blue.
- **Motion budget.** Nothing animates layout except panel entry. No animation
  runs on `useFrame` cadence. One global escape hatch:

```css
@media (prefers-reduced-motion: reduce) {
  .simper-ui *, .simper-ui *::before, .simper-ui *::after {
    animation-duration: 1ms !important; animation-iteration-count: 1 !important;
    transition-duration: 1ms !important; scroll-behavior: auto !important;
  }
}
```

---

### B5 · The mechanism (read before step 1)

`packages/ui` is consumed **as TypeScript source** (`package.json` →
`"exports": { ".": "./src/index.ts" }`), has **no vite/vitest config of its
own**, and its unit tests run through `renderToStaticMarkup` — server rendering,
no DOM. Importing a `.css` file would need a vitest CSS setup, a
`declare module '*.css'` for `tsc --noEmit`, and would change how the app
bundles the package. All avoidable.

**So: a `<style>` element, not a stylesheet file.**

- `packages/ui/src/theme.tsx` exports `UI_CSS` (a template string) and
  `UiStyles()` → `<style data-simper-ui dangerouslySetInnerHTML={{ __html: UI_CSS }} />`.
- `apps/game/src/App.tsx` mounts `<UiStyles />` once inside `<I18nProvider>`,
  and puts `className="simper-ui"` + `data-ui-theme` on the root div so every
  token and every `prefers-*` query is scoped and nothing leaks onto the canvas.
- Components keep inline `style` for **position and per-instance layout only**
  and move colour, type, radius, shadow and state to `className`.

**Two test couplings this creates — get them right in step 1 or the suite goes
red for confusing reasons:**

1. `packages/ui/src/i18n.test.ts:58` — `WORDLESS = new Set(['cursors.ts','i18n.tsx','index.ts'])`.
   Every other `.ts`/`.tsx` in `packages/ui/src` must contain `useT`.
   **`theme.tsx` and `Toolbar.tsx` must be added to `WORDLESS`** (`Toolbar.tsx`
   only if it renders no words of its own — it takes `label` as a prop and the
   caller translates, so it does).
2. `i18n.test.ts:26` scrapes `/\bt\(\s*(['"])/`. CSS is safe from it (`format(`,
   `translate(`, `rotate(`, `:not(` all fail the word boundary), but a future
   `t("...")`-shaped token in the CSS string would be picked up. Worth a comment
   in `theme.tsx`.
3. The "no bare words sit in the markup" AST check walks `ts.isJsxText`.
   `dangerouslySetInnerHTML` produces no JSX text node, so `theme.tsx` passes.
   Do **not** write the CSS as JSX children.

---

## Part C — implementation steps, in order

Each step is one pass for one agent. Each names its files and its proof.
**⚠ = touches a file another workstream may also touch.**

1. **Token layer and stylesheet mount.**
   New `packages/ui/src/theme.tsx` (all of B2 plus the base rules, `.ui-btn`,
   `.ui-panel`, `.ui-chip`, `.ui-meter`, `.ui-field`, reduced-motion block).
   Export `UiStyles` from `packages/ui/src/index.ts`. Mount it in
   `apps/game/src/App.tsx` and add `className="simper-ui" data-ui-theme="night"`
   to the root div. Add `theme.tsx` to `WORDLESS` in
   `packages/ui/src/i18n.test.ts`. Set `--font-ui` on `.simper-ui` so the whole
   HUD leaves monospace in one commit; leave every component's inline styles
   otherwise untouched.
   *Verify:* `pnpm check` green; targeted screenshot — the HUD is already
   visibly less like a debug overlay and nothing has moved.

2. **A1 — the weekday in the bottom bar.**
   `packages/ui/src/TimeControls.tsx`, `apps/game/src/App.tsx`,
   `packages/ui/src/i18n.test.ts` (weekday runtime keys),
   `packages/ui/src/panels.test.tsx` (new case).
   *Verify:* `pnpm check`; screenshot of the bar in Spanish showing `lun`.

3. **A2 — Spanish weekdays in the agenda.**
   `packages/ui/src/SchedulePanel.tsx` (`:28-29` doc, `:145`, `:155`),
   `packages/ui/src/panels.test.tsx` (Spanish SchedulePanel case). Optional:
   pad the hours in `apps/game/src/schedule.ts:104-109`.
   *Verify:* `pnpm check`; `apps/game/e2e/m13-schedule.spec.ts`; Spanish
   screenshot showing `lun mar mié jue vie` and `…libres el lun.`

4. **A3a — the toolbar.** ⚠ `apps/game/src/App.tsx`
   New `packages/ui/src/Toolbar.tsx`; strip the toggle button from
   `SettingsPanel.tsx`, `SaveMenu.tsx`, `SchedulePanel.tsx`,
   `RelationshipPanel.tsx`, `BuyCatalog.tsx`, and turn `CameraToggle`
   (`TimeControls.tsx`) into a toolbar item; compose them in `App.tsx` keeping
   every existing `data-testid`; update `packages/ui/src/index.ts`; add
   `Toolbar.tsx` to `WORDLESS`.
   *Verify:* `apps/game/e2e/m11-saves.spec.ts` goes from **2 failed to 2
   passed** — that is the whole proof. Then `m11-settings`, `m4-buy`,
   `m5-social`, `m13-schedule` still green. Screenshot the top right in Spanish.

5. **A3b — one exclusive right dock.** ⚠ `apps/game/src/store.ts`
   Replace `settingsOpen` / `saveMenuOpen` / `relPanelOpen` / `scheduleOpen`
   with one `rightPanel` enum (keeping the `toggleX` actions as wrappers, and
   keeping `buyMode` authoritative for buy). Anchor all five panels at one dock
   position. Update `docs/GOTCHAS.md` "Save/settings panels are mutually
   exclusive" to describe the dock.
   *Verify:* `apps/game/src/store.test.ts`; `m11-saves`, `m11-settings`,
   `m4-buy`, `m13-schedule`; a screenshot with each panel opened in turn.
   **Land this before the behaviour workstream edits `store.ts`.**

6. **Buttons, chips and the toolbar, on tokens.**
   `Toolbar.tsx`, `TimeControls.tsx`, `ActionQueueBar.tsx`, `BuildBar.tsx`,
   `CameraBar.tsx`, `DutyPanel.tsx`, `DebugHud.tsx`: move colour/type/radius/
   shadow to `.ui-btn` / `.ui-chip` / segmented-control classes; delete the
   local colour literals; add the 16px inline-SVG icon set replacing the
   toolbar's mixed emoji.
   *Verify:* `pnpm check`; `m1-engine`, `m3-build`, `m9-police`; screenshots of
   the top bar, bottom bar and build bar.

7. **Panels and rows, on tokens.**
   `SchedulePanel.tsx`, `SaveMenu.tsx`, `RelationshipPanel.tsx`,
   `SettingsPanel.tsx`, `InteractionMenu.tsx`: `.ui-panel`, hairline headers,
   row hover/selected states, no left accent bars.
   *Verify:* `pnpm check`; `m5-social`, `m11-saves`, `m11-settings`,
   `m13-schedule`; screenshots of each panel in Spanish.

8. **Needs, mood and the action queue — the juice.**
   `NeedsPanel.tsx` (8px `.ui-meter` with meniscus and the olive/brass/vino
   ramp, mood as a proper header), `ActionQueueBar.tsx` (`--ease-pop` entry),
   `AlertBanner.tsx` (progress meter on the same class).
   *Verify:* `pnpm check`; `packages/ui/src/panels.test.tsx`; screenshot at a
   low need value.

9. **The buy catalogue.**
   `BuyCatalog.tsx`: `.ui-field` search, category filters as real chips,
   quality stars as a segmented control, item rows with a tinted category mark
   and tabular prices, a sticky funds header. Density and rhythm — 130 identical
   lines is the problem.
   *Verify:* `pnpm check`; `apps/game/e2e/m4-buy.spec.ts` (note BACKLOG: the
   `catalog search and quality filters` case is already flaky at `workers:2` —
   run `--workers=1`); screenshot.

10. **Form controls.**
    `SettingsPanel.tsx`: restyled `<input type="range">` (kills the Chrome
    blue), segmented locale/graphics/camera/walls controls, keybind keys as
    `--font-num` kbd chips. `CreationScreen.tsx`: `.ui-field` inputs.
    *Verify:* `pnpm check`; `m11-settings`; screenshot of the settings panel.

11. **Modals.**
    `CreationScreen.tsx`, `GameOverOverlay.tsx`, `NoticeBanner.tsx`: `--e-4`,
    `--r-modal`, display-face headings with the enamel text-shadow, backdrop
    `rgb(14 20 22 / .62)`, left-aligned content, wordmark top-left.
    *Verify:* `pnpm check`; `m10-death`; `smoke.spec.ts`; screenshots of the
    creation and death screens.

12. **States and motion pass.**
    Sweep every interactive element for `:hover` / `:active` / `:focus-visible`,
    verify the reduced-motion block actually covers what was added, and run a
    contrast check of every `--text-*` on its `--surface-*` in both themes.
    Files: `packages/ui/src/theme.tsx` mostly, plus any component missing a
    class.
    *Verify:* `pnpm check`; keyboard-tab through the HUD in a real browser and
    confirm a visible ring on every control; re-run the montage.

13. **The day theme.** ⚠ `apps/game/src/store.ts`
    Wire `data-ui-theme` to a stored preference (`night` / `day` / `auto`), a
    segmented control in `SettingsPanel.tsx`, a `uiTheme` field in the store
    persisted to `localStorage` like `locale` is (`store.ts:503-509` is the
    pattern), and the Spanish strings (`Theme`, `night`, `day`, `auto`) in
    `packages/ui/src/i18n.tsx`.
    *Verify:* `pnpm check` (the i18n coverage test enforces the new strings);
    `m11-settings`; screenshots in both themes.

14. **The regression guard, the montage and the docs.**
    New `apps/game/e2e/g1-ui.spec.ts`: for each of `en` and `es`, assert no two
    `[data-toolbar-item]` bounding boxes intersect and that at most one right
    dock panel is visible at a time. Extend `tools/screenshots/capture.mjs` with
    a Spanish pass covering the schedule panel and the toolbar. Update
    `docs/HANDOFF.md`, `docs/BACKLOG.md` and `docs/GOTCHAS.md` — the new landmine
    worth recording is: *"a `position: fixed` chrome button placed by a
    hand-typed `right:` offset is a collision waiting for a longer word; the
    suite could not see it because every spec ran in English."*
    *Verify:* the new spec green in both locales; full Playwright suite at
    `--workers=1` (per GOTCHAS, the parallel run is not a signal until serial is
    green); `pnpm screenshot` and look at the PNGs.

---

## Notes for whoever picks this up

- **`apps/game/e2e/m11-saves.spec.ts` is red right now**, on this tree, for the
  reason in A3. Do not treat a red run after step 1 as something you broke —
  check whether it was already red first.
- Audit screenshots live in `tools/screenshots/out/audit/`. They were produced
  by a throwaway script on port **5199** (the Playwright port; `5188` is the
  montage's; **5173 is the owner's live dev server — never touch it**).
- The i18n coverage tests are the sharpest edge in this package. Any new file
  under `packages/ui/src` needs either a `useT` call or a `WORDLESS` entry, and
  any string reaching the DOM as a runtime value needs an entry in the
  `runtime-valued keys` table.
- Do not put colour literals back into components. The census that opened this
  plan — 70 hex/rgba values, eighteen shades of one panel background — is what
  a design system is for.
