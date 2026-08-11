# `ag` — la puerta de entrada

Format: symptom → root cause with `file:line` → change per file → couplings/risks
→ verification → numbered steps.

**Status:** step 1 is partly shipped (`2a394b7`) — the static boot screen exists
in `apps/game/index.html` with `data-testid="loading-screen"`, animating on
`transform`, removed by `App` when `ready` and by the error boundary on a crash.
What step 1 still owes is `bootScreen.ts`, because the bar has to be shown *again*
when the player presses Jugar.

---

## 0. What was asked, decomposed

| # | Owner's words | Requirement |
|---|---|---|
| A | *"una pantalla de carga constante… ese primer renderizado lo más rápido posible… un progress abajo infinito… bouncing tipo el progress de macos"* | SIMPER + an indeterminate back-and-forth bar, on the glass from the first paint, one element that never tears down |
| B | *"ya empieza el renderizado en la pantalla de creación… da la sensación de que está mal"* | No village behind the front door. Only a character, in a rectangle, on the right, turned ~45° |
| C | *"mostrar el listado de guardados o de crear una partida… solamente crear si no hay ninguno… arriba del paper como para volver… un botón grande de jugar… y otro de Configuración"* | A Sims-style main menu: slot list first if any exist, otherwise straight to creation; back from creation to the list; big **Jugar**; **Configuración** |
| D | *"al crear deje elegir el color de piel y de pelo, y si es hombre o mujer… que funcione"* | Skin, hair, sex — chosen at creation, reaching the played sim, surviving save/reload |

---

## 1. Symptoms → root causes

### A. The first paint is a blank sky-blue page

`apps/game/index.html:19` was `<div id="root"></div>` and nothing else; the only
styling was `background: #aee3f5`. Every pixel the player saw came from
`apps/game/src/App.tsx:137-163`, which cannot render until `main.tsx` → `App.tsx`
→ `@simper/renderer` → three.js has all parsed. Stage Q measured it: `goto('/')`
2,200 ms, **first paint (the loading screen) at 95 ms** after that
(`docs/HANDOFF.md:2284-2294`).

Two honest qualifications, because they change what this step is worth:

1. **95 ms is already fast.** Static markup buys perhaps 60-90 ms *in dev*.
   Nobody has measured the production boot at all — stage Q's own still-open #1
   (`HANDOFF.md:2429-2432`). The real prize is not the milliseconds, it is that
   the old screen was a React component that unmounts and is replaced, and the
   owner asked for one that is *constant*.
2. **A `width`/`left`-animated bar will freeze mid-boot.** `buildRuntime` runs
   two *synchronous* WASM navmesh builds (`game.ts:276-306`), 219-258 ms and
   382-394 ms (`HANDOFF.md:2291-2292`), which block the main thread. A CSS
   animation on `transform`/`opacity` runs on the compositor and keeps moving
   through that; anything animating layout stops dead. This is not a style
   preference — it is the reason the bar must be `transform: translateX()` and
   nothing else. [The first cut of `2a394b7` animated `left` and was corrected.]

And it is why **indeterminate is the honest choice**: there is no progress to
report, and the thread that would report it is the one that is blocked.

### B. The front door is gated behind the whole village, and then the village is behind it

`App.tsx:127-135` called `loadRuntime()` in an effect and flipped `ready`;
`App.tsx:137` rendered the loading screen while `!ready` and `<Game/>` after.
`Game` mounts `<GameCanvas/>` (`App.tsx:1041`) — the full `<Canvas>` with
`SimDriver`, `Rig`, `World` (`App.tsx:520-547`) — **and** `<Hud/>`, which renders
`<CreationBridge/>` when `!created` (`App.tsx:915`). So the creation screen is a
scrim (`CreationScreen.tsx:58`, `className="ui-scrim"`) over a fully rendered
village.

`loadRuntime()` (`game.ts:111-117`) memoises `buildRuntime` — 52 sims, 677
objects, both navmeshes, tree scatter. Stage Q: **610-740 ms, of which the two
recast builds are 96%** (`HANDOFF.md:2288-2293`). The owner is right on both
counts: the menu waits for a world it does not need, and then shows it anyway.

### C. The save list is subordinate to the name form

`CreationScreen.tsx:114-136` renders saves *under* the create button, behind
`{slots.length > 0 && onLoadSlot && …}`. The owner wants the inverse hierarchy.
There is no menu at all, no Jugar, no Configuración: `settings-toggle` exists
only in `ChromeToolbar` (`App.tsx:249-255`), which stage U proved is dead behind
the scrim (`HANDOFF.md:1768-1779`).

### D. There is no appearance anywhere

`views.tsx:151-157`: the player's sim is passed `colors={undefined}`, so
`Character` falls back to `DEFAULT_COLORS` (`Character.tsx:165-170`).
`IdentityData` (`components.ts:29-39`) is names + `isPlayer` + `household`.
`SimWorld.spawnSim` (`simWorld.ts:700-732`) adds eleven components and none of
them is about looks. NPC colours live in a content array
(`padron.ts:73-82`) and are joined back to a sim **by first name** through
`NPC_COLORS` (`game.ts:74`, `views.tsx:151-157`).

---

## 2. Judgement calls, with reasons

### 2.1 Should the menu mount a three.js canvas? **Yes — one, lazily, and never at the same time as the game's.**

A pre-rendered image was the alternative and it fails on the requirement itself:
the picture has to change as the player picks skin and hair, and it has to show
*the sim in the selected save*. A sprite sheet of skin × hair × sex is 30-odd
PNGs to keep in sync with a rig that changes whenever `clips.ts` does — and this
repo has no asset files by policy (`CLAUDE.md:17`, `packages/audio` synthesizes
rather than ships).

The cheapest live scene, verified against the code:

- **`Character` never touches the art treatment.** Confirmed by reading it: it
  imports only `./clips` and `./palette` (`Character.tsx:7-18`), and builds
  inline `<meshStandardMaterial>` everywhere (e.g. `:530`, `:635`, `:639`).
  Stage AF says the same from the other end — *"`Character.tsx` never imports
  `ART`"* (`HANDOFF.md:269`, `:346-350`). **So the preview touches none of the
  nine module-level caches in stage AF's table** (`HANDOFF.md:224-233`):
  `parts.ts`, `surface.ts`, `TownView`, `BuildView`, `ObjectMesh`, `TestLot`,
  `ground.ts`. Nothing it draws is derived from `ART`.
- **It must not mount `CameraRig`.** Stage H's `lastView` is module-level and
  re-asserted over the first three frames of the next mount
  (`HANDOFF.md:4499-4505`, `CameraRig.tsx:79`). A preview that used the rig would
  overwrite the player's town-wide view with a portrait framing. The preview gets
  a plain `<PerspectiveCamera>` — three lines — and never imports `CameraRig`.
- **It must not mount `SimDriver`.** `SimDriver` writes
  `cameraHolder.camera/scene/gl/controls` every frame (`SimDriver.tsx:428-431`)
  and advances `runtime.loop` via `rt()` (`SimDriver.tsx:432`), which throws
  before the runtime exists (`game.ts:121`).
- Character's own module state is `STUB_*_GEOM`, `BLEND`/`blendDt` (`:86-96`) and
  `cachedKey`/`cachedLimitSq` (`:131-142`). All are recompute-on-miss, so even
  two live canvases would only be a wasted `Math.exp`; correctness is unaffected.

**Cost estimate — labelled as an estimate.** ~15 meshes in the detailed rig, one
`meshStandardMaterial` program, two lights, no shadows, no post chain, no
navmesh, no ECS, no `useFrame` beyond the rig's own. Against the 0.7-1.0 s the
*village's* first canvas mount costs (stage Q still-open #3,
`HANDOFF.md:2438-2440`). I would expect tens of milliseconds. **Measure it** with
`performance.mark` around the preview mount rather than trusting that sentence.

**Mitigation for the "fastest first paint" requirement:** mount the preview one
frame *after* the front door's DOM has painted (`requestAnimationFrame` →
`setState(true)`, or `requestIdleCallback`). The menu is readable and clickable
immediately; the character fades in. This is the direct answer to A and C pulling
against each other.

**Hard rule: at most one WebGL context alive.** The branch is
`phase === 'playing' ? <Game/> : <FrontDoor/>` — mutually exclusive, and during
the load transition *neither* is mounted. This sidesteps the shared-cache
question entirely, keeps the context count at ≤1, and makes the unmount/remount
identical in kind to the `<Canvas key>` change that already ships
(`App.tsx:522`) and that `m11-settings` asserts survives.

**Why ≤1 matters beyond elegance:** `apps/game/e2e/helpers.ts:82` is
`await expect(page.locator('canvas')).toBeVisible()`, and `m11-settings.spec.ts`
does the same at `:69` and `:99`. A second `<canvas>` element alive at any of
those moments is a Playwright strict-mode violation, and `bootGame` is used by
nearly every spec — so the symptom would be the whole suite going red at once,
which `GOTCHAS.md:1244-1255` teaches you to misread as a reloaded page.

### 2.2 Where does `loadRuntime()` go? **Behind the button that starts a game.**

Every consumer was checked. `rt()` is called from `App.tsx:430, 551, 791, 960,
975, 984, 994`, `views.tsx:79, 236, 251, 434, 435`, `SimDriver.tsx:203, 432`, and
throughout `store.ts`. Three findings:

1. **Everything under `<Game/>` is already gated** — those call sites only render
   when `<Game/>` is mounted, which is exactly what moves.
2. **`Game()` itself calls `rt()` at line 970**, before its effects, so `Game`
   must never mount before the runtime exists. The new `phase` guarantees it.
3. **`DebugBridge` calls `rt().simWorld.world.entityCount` (`App.tsx:551`) and is
   rendered unconditionally** in `HudFrame`'s `topLeft` (`App.tsx:939`) —
   including before `created`. Stage U deliberately kept it visible so *"you can
   see the world is building"* (`HANDOFF.md:1779`). That justification transfers
   wholesale to the progress bar, and the front door renders no `HudFrame` at
   all.

**What actually breaks: `window.__simper` no longer exists on the front door.**
`installDebugApi` is the last statement of `buildRuntime` (`game.ts:485`). Two
specs read it before pressing play:

- `m11-settings.spec.ts:29-31` — reload, wait for `creation-screen`, then
  `window.__simper!.getAudioState()`. **Throws.**
- `m11-saves.spec.ts:25` — reload, wait for the screen, then
  `window.__simper!.setSpeed(0)`. **Throws.**

Both are enumerated as work in step 6. Note that `audio.state()` is a module
singleton in `@simper/audio` and has nothing to do with the runtime — the debug
API merely wraps it (`game.ts:991`) — so the m11-settings assertion can be
restated without a runtime, or moved after play. **Do not invent a partial
`__simper` shim; a debug API that is half-there is worse than one that is
absent.**

**What this buys, stated honestly:** the front door appears without paying
610-740 ms, and the world build lands *behind the progress bar the owner asked
for*, next to the 0.7-1.0 s canvas mount that stage Q could never attribute. That
is the bar earning its keep.

### 2.3 Is "sex stored but inert" honest? **No. Give it exactly one visible difference.**

The owner said it need not change anything, and he is not asking to be
gold-plated. But a control that visibly does nothing while two controls beside it
visibly do something reads as broken, not as minimal — and this repo's own rule
is that nothing that does nothing is drawn (stage U, `HANDOFF.md:1768`).

The cheapest true difference is **the hair block**: `Character.tsx:637-640` draws
one `<boxGeometry args={[0.26, 0.1, 0.24]}/>` at `[0, 0.25, -0.02]`. One option
gains a second, longer block behind it. Six lines, cosmetic only, touches no
joint, no `POSTURES` amplitude, and not the stand-in rig at all
(`Character.tsx:599-622`).

**What making it real later costs:** a body-shape parameter threaded through the
rig's fixed geometry *and* through `clips.ts`' stride/hip constants, which are
tuned numbers with a stage of HANDOFF behind them (stage Y, "the sims have weight
now"). That is a session, and nobody should start it on this ticket.

### 2.4 How does an old save load into a world with appearance? **It doesn't have one, and that is fine.**

`World.serialize()` writes every non-empty store keyed by name and `hydrate()`
looks each name up in `componentRegistry`, skipping unknowns
(`packages/core/src/ecs.ts:124-148`). So a new `Appearance` component:

- serialises automatically the day it exists,
- is simply absent from every older snapshot,
- **needs no `SAVE_SCHEMA_VERSION` bump and no migration.**

This is precisely the precedent HANDOFF records for `Resident.routine`: *"a new
optional field and an old snapshot simply has no value in it. Nothing crashes and
nothing is lost… if it ever matters the fix belongs beside `refurnishTown` in
`game.ts` rather than in `@simper/save`"* (`HANDOFF.md:4789-4796`). Follow it
exactly: absent appearance → `Character`'s existing `DEFAULT_COLORS`.
**`packages/testkit/src/saveMigration.test.ts` stays green** — it asserts a
version chain and a live clock, nothing about store membership.

One line of forward hygiene: add `'Appearance'` to `PERSONAL_COMPONENTS`
(`packages/save/src/index.ts:98-110`). It is unreachable today (that list only
runs for saves below v2, which cannot have the component), but the list means
"everything about a sim that is theirs", and appearance unambiguously is.

**The alternative that was weighed and is also defensible: optional fields on
`Identity`.** `IdentityData.household` (`components.ts:33-38`) is the precedent,
and `Identity` is *already* in `PERSONAL_COMPONENTS`, so it rides across the v1
migration for free with no list edit to forget. Either shape satisfies "no schema
bump". Whoever implements should pick one **with the evidence in front of them**
and write down which and why — the failure mode of the component route is a
silent one (a pre-replan save loading with default hair), and the failure mode of
the `Identity` route is only that identity grows fields that are not identity.

### 2.5 Ids or hex on the component? **Ids, with content owning the hex.**

`packages/content` is *"ALL data"* (`CLAUDE.md:12`) and the repo's standing rule
is that a second copy of a number is a bug with a delay on it
(`HANDOFF.md:4525`). Store `{ skin: 'tone-3', hair: 'hair-black', sex: 'f' }`;
resolve through `packages/content`. **And do not use `??` for the miss** —
`GOTCHAS.md:135-139`: *"A default that hides a failed lookup will hide it for
months… Prefer throwing over `??` when the fallback is not a real answer."* A
retired swatch id must warn loudly in dev, not silently redraw a stranger's hair.

### 2.6 One thing in the request that conflicts with the repo

*"Y un botón de Configuración."* `SettingsPanel` is a dock panel: it spreads
`DOCK_STYLE` and sits at `DOCK_Z = 16` (`theme.tsx:44-46`). The front door's
scrim is `zIndex: 30` (`CreationScreen.tsx:40`). **Mounting today's
`SettingsPanel` on the front door puts it under the scrim — drawn, and dead to
every click.** That is byte-for-byte the failure stage U removed
(`HANDOFF.md:1768-1779`) and the one `CreationScreen.tsx:19-36` was written
about.

Also, half of that panel is meaningless with no world: `Camera` and `Walls`
(`onCameraToggle`, `onCycleCutaway`, wired at `App.tsx:721-722`). Same rule
again.

Resolution, in the plan below: the front door is **not a scrim over a game** —
there is no game behind it — so it is a full-page layout with its own stacking
context, and settings render as its child above it. `SettingsPanel` gains
*optional* `onCameraToggle`/`onCycleCutaway`, and omits those rows when they are
absent.

---

## 3. The change, per file

### 3.1 The boot screen — one element, outside React

**Shipped in `2a394b7`.** `apps/game/index.html` carries, as a sibling of `#root`:

```html
<div id="boot" class="simper-boot" data-testid="loading-screen">
  <div class="simper-boot__wordmark">SIMPER</div>
  <div class="simper-boot__track"></div>
</div>
```

with the whole stylesheet in the document's own `<style>`, the thumb at 38% of
the track animated **only** on `transform: translateX(0 → 163%)` with
`animation-direction: alternate` and `ease-in-out`, `will-change: transform`, and
a `prefers-reduced-motion` branch. `html, body, #root` now paint the boot
gradient rather than sky-blue, so the very first painted pixel is the loading
screen's own ground.

Three decisions inside this one, all load-bearing:

- **Outside `#root`, not inside it.** React 18's `createRoot` clears the
  container on first commit, so markup inside `#root` would vanish at the exact
  moment React's own screen appears.
- **React does not draw a second one.** The first cut had React render a
  near-identical copy and hand over. Photographed, that handover **restarts the
  bar's animation**: the segment slides off the left edge and comes back. `App`
  now renders `null` until `ready` and removes `#boot` in an effect; the error
  boundary removes it too, because `#boot` is at `z-index: 100` and `App` will
  never run after a crash.
- **No words.** The static screen cannot know the locale before JS runs. It also
  closes a real hole: the old caption went through `translate(locale, …)`, which
  is the one way to write a literal that `i18n.test.ts`'s scanner regex
  (`\bt\(\s*(['"])`, `:33`) cannot see — so it was the single unguarded string in
  the app.

**Still owed: `apps/game/src/bootScreen.ts`** (new, ~30 lines) — `show()`,
`hide()`, `setCaption(text)`. Guarded by `typeof document !== 'undefined'` for
the same reason `game.ts` guards `window` (*"`game.ts` runs at import in Node
(vitest)"*). This is deliberate DOM-poking from outside React, and the comment
must say why: the element's entire purpose is to exist before React does, so it
cannot be a React component without becoming a second copy of itself. `App`'s
current inline `document.getElementById('boot')?.remove()` becomes
`bootScreen.hide()`, and `hide()` must leave the element in the DOM (hidden), not
remove it, because **the bar has to come back when the player presses Jugar.**

### 3.2 The phase machine

**`apps/game/src/store.ts`** — add

```ts
phase: 'boot' | 'menu' | 'creating' | 'loading' | 'playing'
```

`ready` stays (it means "the runtime exists"; `setReady` also seeds
`buildSnapshot`, `store.ts:664`). New/changed actions:

- `openMenu()` / `openCreation()` — pure `set`.
- `beginGame(fn, ln, appearance)` — `set({phase:'loading'})`, `bootScreen.show()`,
  `await loadRuntime()`, `setReady()`, `rt().startSim(fn, ln, appearance)`,
  `set({created:true, phase:'playing'})`.
- `beginLoad(slotId)` — same up to `setReady()`, then the existing `loadGame`
  body, then `phase:'playing'`.
- `createSim` (`store.ts:665-668`) keeps its name and signature-plus-appearance;
  the front door calls `beginGame`.
- `startNewSim` (`store.ts:670-689`) additionally sets `phase: 'creating'`.
  **Route it to creation, not to the menu**: the player has just died and is
  making a new sim, and it keeps `m10-death.spec.ts:70` green unchanged.
- `refreshSlots` is unchanged but is now called from `App`, not `Game`.

Selected-slot state for the menu: `selectedSlot: string | null` + `selectSlot(id)`.

**`apps/game/src/App.tsx`** — the surgery:

- `App()` (`:120`) loses its `loadRuntime()` effect. It instead runs
  `refreshSlots()` once and sets `phase` to `'menu'` if `slots.length > 0` else
  `'creating'`, then `bootScreen.hide()`.
- **Hoist `<I18nProvider>`, `<UiStyles/>` and the `.simper-ui` wrapper out of
  `Game` (`:1031-1044`) into `App`**, so the front door is styled and translated.
  `Game`'s cursor logic stays on an inner div — it is about the scene, and the
  front door has no scene.
- `Game`'s `refreshSlots` effect (`:972-974`) is deleted; the store is already
  fresh.
- The Hud's `{!created && <CreationBridge/>}` (`:915`) is deleted. Creation is no
  longer a scrim over the world; `startNewSim` sends the player to the front
  door.

**`apps/game/src/SimDriver.tsx`** — in the first `useFrame` after mount, call
`bootScreen.hide()`. **Not on the React commit**: the commit happens before
shader compilation and geometry upload, i.e. before the 0.7-1.0 s stage Q could
never attribute (`HANDOFF.md:2438-2440`). Hiding on commit would show the player
a black canvas for a second; hiding on the first drawn frame is what makes the
bar honest.

### 3.3 The front door — `packages/ui`

All pure presentational, props in / callbacks out, **no store, no r3f, no
`three`, no `@simper/core`** — all four are lint-enforced
(`eslint.config.js:82-97`). The 3-D preview arrives as a `preview?: ReactNode`
slot prop, filled by the composition root — the same pattern `HudFrame` uses
(nine empty boxes, filled in `App.tsx:937-952`, and it is in `WORDLESS` in
`i18n.test.ts:70-77` for exactly that reason).

**`packages/ui/src/MainMenu.tsx`** (new)

```tsx
export interface MainMenuProps {
  slots: SaveSlotInfo[]
  selectedSlot: string | null
  onSelectSlot: (slotId: string) => void
  onPlay: () => void
  onNewGame: () => void
  onSettings: () => void
  onDeleteSlot?: (slotId: string) => void
  locale?: Locale
  onLocale?: (locale: Locale) => void
  preview?: ReactNode
}
```

Layout: the card on the left, the `preview` rectangle on the right (the owner's
*"que esté en la derecha"*). Rows carry **`data-testid="load-slot-${slotId}"`** —
the id `m11-saves.spec.ts:24,26,48` already uses, deliberately preserved. A click
*selects*; `menu-play` plays. `menu-new-game`, `menu-settings`. The locale switch
is on this screen too, and the long comment at `CreationScreen.tsx:19-36` must be
carried over and extended, because its argument is now one screen further out:
**a returning player never sees the creation screen, so a language switch that
lives only there is unreachable for exactly the players who have already been
here.**

**`packages/ui/src/CreationScreen.tsx`** (rewritten)

- Keeps `data-testid` `creation-screen`, `first-name-input`, `last-name-input`,
  `create-sim-button`. **This is load-bearing**: 14 scripts under `tools/` and 6
  specs drive those ids directly, and every one of them runs in a fresh browser
  profile with an empty IndexedDB, so they land on creation exactly as before.
- Loses the "or continue a life" list (`:114-136`) — it moved to `MainMenu`.
- Gains `<AppearancePicker/>` and an optional `onBack` rendered as a back
  affordance at the top of the card (`creation-back`), shown **only when `onBack`
  is given**, i.e. only when there are saves to go back to (stage U's rule).
- Keeps the locale switch and the whole `:19-36` comment.

**`packages/ui/src/AppearancePicker.tsx`** (new) — three swatch rows,
`data-testid` `skin-${id}`, `hair-${id}`, `sex-f` / `sex-m`, `aria-pressed`,
driven by tables passed in as props (`packages/ui` must not import
`@simper/content`).

**`packages/ui/src/SettingsPanel.tsx`** — `onCameraToggle` and `onCycleCutaway`
become optional; the Camera and Walls rows render only when present.

**`packages/ui/src/theme.tsx`** — `.ui-frontdoor` (full-page grid, its own
stacking context, card left / preview right, stacking to one column under
~820 px), `.ui-preview`, `.ui-swatch`, `.ui-swatch[aria-pressed="true"]`.
**Two live mines in this file, both documented in its header (`theme.tsx:1-30`)
and in stage AF (`HANDOFF.md:314-318`): the whole file is one template literal,
so a backtick anywhere — including in a comment — ends the stylesheet and
produces a blank page and a 60 s Playwright timeout on `creation-screen`, i.e. a
failure that reads as "the game did not boot"; and a bare `t(` followed by a
quote anywhere in it is read as a translation key by `i18n.test.ts:35`.**

**`packages/ui/src/i18n.tsx`** — Spanish for every new literal. Recommended:
`Play`→`Jugar`, `New game`→`Partida nueva`, `Settings`→`Configuración`
(`Settings`/`Ajustes` already exists at `:177`), `Back`→`Volver`,
`Your saved lives`→`Tus partidas`, `Skin`→`Piel`, `Hair`→`Pelo`,
`female`→`mujer`, `male`→`varón`, plus one entry per swatch label.

**`packages/ui/src/index.ts`** — export `MainMenu`, `AppearancePicker`, their
prop types, and the appearance option type.

### 3.4 Appearance — the data

**`packages/core/src/sim/components.ts`**

```ts
export interface AppearanceData {
  /** Id into content's SKIN_TONES. */
  skin: string
  /** Id into content's HAIR_COLORS. */
  hair: string
  sex: 'f' | 'm'
}
export const Appearance = defineComponent<AppearanceData>('Appearance')
```

Must go through `defineComponent` or it silently will not survive save/load
(`ARCHITECTURE.md:16-19`). Export from `packages/core/src/index.ts`. See §2.4 for
the `Identity`-fields alternative and the note on choosing between them.

**`packages/core/src/sim/simWorld.ts`** — `spawnSim(identity, position,
appearance?)` (`:700`) adds the component when given; `getAppearance(sim)`;
`listSims()` (`:1112-1136`) returns `appearance` alongside `identity`.

**`packages/content/src/appearance.ts`** (new) — `SKIN_TONES` and `HAIR_COLORS`
as `Array<{ id: string; label: string; hex: string }>`, plus `skinHex(id)` /
`hairHex(id)` that **warn in dev on a miss** rather than `??`-ing silently.
Export from the package index. Four or five of each is plenty; more is a tuning
question for the owner, not a plan question.

**`packages/save/src/slots.ts`** — `SlotMeta` gains `appearance?: AppearanceData`.
This is what lets the menu preview *the sim in the selected save* without
deserialising a world — ARCHITECTURE's rule that *"records carry a `SlotMeta` so
menus never deserialize worlds"* (`:120-122`). `SlotMeta` is not versioned, so
existing IndexedDB records have no such field: it must be optional.

**`packages/save/src/index.ts:98-110`** — add `'Appearance'` to
`PERSONAL_COMPONENTS`. **No `SAVE_SCHEMA_VERSION` bump, no new migration.**

**`apps/game/src/game.ts`** — `AppRuntime.startSim(firstName, lastName,
appearance?)` (`:437-444`) forwards it; `captureSlot` (`:449-468`) writes
`appearance` into the meta; `installDebugApi` gains `getAppearance()` so the E2E
suite can assert D end-to-end.

**`apps/game/src/SimDriver.tsx`** — the `sims` snapshot (`:664-676`) gains
`appearance`, through `stable()` like everything else — the comment at `:236-256`
is explicit that *"a new per-sync array or object in this file must go through
`stable`, or it undoes the rest"*. Appearance never changes after creation, so
`stable` holds it still for the whole session at zero cost.

**`apps/game/src/views.tsx:151-157`** — the player branch stops passing
`undefined` and resolves `{ skin: skinHex(a.skin), hair: hairHex(a.hair), shirt,
pants }`. **The object must be reference-stable** or `SimView`'s `memo` dies for
all fifty-two sims — `views.tsx:35-49` and `GOTCHAS.md:1350-1352`. Shirt and
trousers keep `DEFAULT_COLORS`' values, since the owner asked for skin and hair
only.

**`packages/renderer/src/Character.tsx`** — optional `hairStyle?: 'short' |
'long'`; `'long'` adds one extra box behind the existing one at `:637-640`.
Nothing else in the file changes.

### 3.5 The preview

**`apps/game/src/SimPreview.tsx`** (new, ~60 lines, in the composition root
because it needs both `@simper/renderer` and `@simper/content` — `packages/ui`
may have neither):

```tsx
<Canvas dpr={1} shadows={false} camera={{ position: [0, 1.15, 2.6], fov: 32 }}>
  <ambientLight intensity={0.9} />
  <directionalLight position={[2, 4, 3]} intensity={1.4} />
  <group position={[0, -0.85, 0]} rotation-y={FACING}>
    <Character posture="standing" activity="none" seed={0} colors={…} hairStyle={…} />
  </group>
</Canvas>
```

Mounted a frame after the front door paints (§2.1). No `CameraRig`, no
`SimDriver`, no `LotScene`, no `<LightingEffects>`, no shadows, `dpr={1}`.

**On the 45°.** `GOTCHAS.md:130-131` — *"A quarter turn is `rotation % 2`, and 0
faces +z"* — and `Character`'s shoes sit at `+z` (`:565`), so the rig faces `+z`
and a camera on `+z` sees it head-on. `rotation-y ≈ ±0.4 rad` gives the
three-quarter view. **The sign is a guess.** What settles it: one shot from a
small script modelled on `tools/screenshots/facing.mjs`, which exists for
precisely this question. Do not ship the sign unlooked-at; the owner will see it
before any test does.

---

## 4. Couplings and risks

| Risk | Evidence | Mitigation |
|---|---|---|
| **`bootGame`'s `needs-panel` wait now spans the world build** | `helpers.ts:83` uses the default 5 s; the click now costs 610-740 ms of world build (`HANDOFF.md:2288`) **plus** 0.7-1.0 s of canvas mount (`:2438`) | Explicit `{ timeout: 30_000 }`. **This one line is upstream of every spec in the suite** |
| A second `<canvas>` alive during `bootGame` | `helpers.ts:82`, `m11-settings.spec.ts:69,99` | Mutually exclusive branches; ≤1 context, ever |
| `window.__simper` absent on the front door | `game.ts:485`, `:673` | Step 6 rewrites the two call sites; no shim |
| The settings panel is dead under the front door | `DOCK_Z = 16` (`theme.tsx:46`) vs scrim `zIndex: 30` (`CreationScreen.tsx:40`); stage U (`HANDOFF.md:1768`) | Front door is a layout, not a scrim; settings render as its child |
| Unmounting `GameCanvas` on death disposes a module-cached geometry | Stage AF's nine caches (`HANDOFF.md:224-233`) are *"keyed and kept, never disposed on a switch"* | **Already proven**: `key={graphics\|artStyle}` (`App.tsx:522`) *is* an unmount+mount, and `m11-settings` asserts the game survives it. If a black scene ever appears after a death→new-sim cycle, `<Canvas dispose={null}>` is the lever — **but do not add it pre-emptively** |
| A `width`-animated bar freezes during the WASM builds | `game.ts:276-306`; 219-258 + 382-394 ms (`HANDOFF.md:2291-2292`) | `transform` only — already corrected once |
| `theme.tsx` backtick / stray `t(` | `theme.tsx:1-30`, `HANDOFF.md:314-318` | Called out in the step brief |
| Every new UI file must call `useT()` and carry no bare JSX words | `i18n.test.ts:65-87`, `:97-133` | Enforced by the tests already; new runtime-valued keys (swatch labels, `female`/`male`) must be added to the `runtime-valued keys` table **read off the exported table**, following the `ART_STYLES` precedent (`i18n.test.ts:158`) |
| A per-sim `colors` object built in the `map` | `views.tsx:35-49`, `GOTCHAS.md:1350-1352` | Reference-stable, or `SimView`'s memo dies for 52 sims |
| Stage Q's boot table is now wrong | `HANDOFF.md:2284-2294` | Step 8 re-measures with `tools/perf/startup.mjs` on an **idle** machine (`CLAUDE.md:83-89`) |
| An `autosave` slot exists after *every* session | `SimDriver.tsx:628-635` — `lastAutosaveMinutes.current < 0` fires on the first sync | Intended and desirable: first-ever boot → creation; every boot after → the menu, exactly as asked. Worth telling the owner that his first list entry will read *Autoguardado* |

---

## 5. How it is verified

**Red first, then green.**

1. `packages/core/src/sim/simWorld.test.ts` — `spawnSim` with an appearance
   stores it; `serialize()`→`restore()` round-trips it; a snapshot **without** an
   `Appearance` store restores with `getAppearance() === undefined`. (That third
   case is the old-save guarantee, asserted rather than assumed.)
2. `packages/ui/src/panels.test.tsx` — `MainMenu` static markup: rows for each
   slot; the empty case; the back affordance appears only with `onBack`.
   `renderToStaticMarkup`, no DOM (`theme.tsx:5-9`) — so no interaction tests
   here.
3. `packages/ui/src/i18n.test.ts` — new cases reading the swatch label tables and
   `['female','male']` off the exported tables.
4. `apps/game/e2e/m14-frontdoor.spec.ts` (new), the four claims the owner made:
   - the boot element is visible **and `page.locator('canvas')` has count 0** at
     that instant;
   - fresh profile → `creation-screen`, **and exactly one canvas on the page,
     whose bounding box is inside `sim-preview`** — this is complaint B, asserted
     rather than eyeballed;
   - pick `skin-*`, `hair-*`, `sex-*`, create, then
     `window.__simper.getAppearance()` returns them;
   - save → reload → `main-menu` with `load-slot-slot-1` → `menu-play` →
     `getAppearance()` is unchanged. That is D's *"que funcione"* in one spec.
5. `pnpm check` — 20 packages, and `turbo … --force` at least once
   (`GOTCHAS.md:99`: Turbo's cache will tell you the suite is green when it is
   not). There is **no** `lint` turbo task; run `npx eslint .` separately.
6. Playwright **at `--workers=1` against a frozen server** (`vite.e2e.config.ts`)
   — never on the owner's 5173. Known pre-existing red to expect and not chase:
   `m3-build > delete tool`, the documented camera canary
   (`HANDOFF.md:277-283`).
7. **Look at the pictures.** `pnpm screenshot` plus one targeted shot each of:
   the boot bar mid-travel, the menu with two saves, the creation screen with a
   dark skin + light hair, and the same at 800×600 and in Spanish. Stage AF's
   four-segments-in-a-three-segment-dock (`HANDOFF.md:302-312`) is what happens
   when a new control ships unphotographed in the other locale.
8. `node tools/perf/startup.mjs` on an idle machine, three runs, to replace stage
   Q's table. Any number taken while another agent is working is labelled as such
   or thrown away (`CLAUDE.md:83-89`).

---

## 6. Steps

Each sized for one implementation agent. **Steps 1, 2 and 3 may run in parallel —
their file sets are disjoint.** They agree only through the interfaces written
above in §3.4, which is why those are spelled out here rather than left to be
discovered. **Steps 4 → 5 → 6 → 7 → 8 are strictly sequential.**

**Step 1 — the boot screen.** *Parallel with 2 and 3. Mostly shipped in
`2a394b7`; what remains is `apps/game/src/bootScreen.ts` per §3.1, and switching
`App`'s inline `remove()` to `bootScreen.hide()`. `hide()` must hide, not remove,
because the bar has to come back on Jugar.*

**Step 2 — appearance, data end.** *Parallel with 1 and 3.*
Files: `packages/core/src/sim/components.ts`, `packages/core/src/sim/simWorld.ts`,
`packages/core/src/index.ts`, `packages/core/src/sim/simWorld.test.ts`,
`packages/content/src/appearance.ts` (new), `packages/content/src/index.ts`,
`packages/content/src/padron.ts`, `packages/content/src/socials.ts`,
`packages/save/src/slots.ts`, `packages/save/src/index.ts`,
`packages/renderer/src/Character.tsx`, `apps/game/src/game.ts`,
`apps/game/src/views.tsx`, `apps/game/src/SimDriver.tsx`.
Per §3.4 and the `hairStyle` prop. Write the three round-trip tests **first**. Do
**not** bump `SAVE_SCHEMA_VERSION`. Do **not** touch `App.tsx` or `store.ts` —
step 4 owns those. Retire `NPC_COLORS`, the name-keyed Map, and prove the
padrón's fifty-two neighbours are unchanged.

**Step 3 — the front door, presentational.** *Parallel with 1 and 2.*
Files: `packages/ui/src/MainMenu.tsx` (new),
`packages/ui/src/AppearancePicker.tsx` (new),
`packages/ui/src/CreationScreen.tsx`, `packages/ui/src/SettingsPanel.tsx`,
`packages/ui/src/theme.tsx`, `packages/ui/src/i18n.tsx`,
`packages/ui/src/index.ts`, `packages/ui/src/panels.test.tsx`,
`packages/ui/src/i18n.test.ts`.
Per §3.3. **Carry the `CreationScreen.tsx:19-36` comment over to `MainMenu` and
extend it.** Preserve every existing `data-testid`. Read the `theme.tsx` header
before typing in it.

**Step 4 — the phase machine and the wiring.** *After 1, 2 and 3.*
Files: `apps/game/src/store.ts`, `apps/game/src/App.tsx`,
`apps/game/src/SimDriver.tsx`, `apps/game/src/SimPreview.tsx` (new).
Per §3.2 and §3.5. The largest step and the one that must not be split —
`App.tsx` and `store.ts` change together or neither compiles.

**Step 5 — the sign of the 45°, by eye.** *After 4.*
Shoot the preview at `rotation-y ∈ {-0.5, -0.4, 0, 0.4, 0.5}`, look at the PNGs,
pick one, and record the number with its reason. Its own frozen server on its own
port; never 5173.

**Step 6 — the suite.** *After 4.* Enumerated, not a footnote:
1. `e2e/helpers.ts:83` — `needs-panel` gets `{ timeout: 30_000 }`, with a comment
   saying why.
2. `e2e/m11-saves.spec.ts:23-26` — `creation-screen` → `main-menu`; keep
   `load-slot-slot-1`; add the `menu-play` click; **move the `setSpeed(0)` at
   `:25` after the game is up**.
3. `e2e/m11-saves.spec.ts:47-48` — same for `load-slot-autosave`.
4. `e2e/m11-settings.spec.ts:29-31` — `getAudioState()` before a runtime exists.
   Restate against `localStorage`, or re-enter the game first.
5. `e2e/m11-settings.spec.ts:90, :103` — reload-then-`creation-screen`: these
   read only `localStorage`, but the profile now holds an autosave, so the screen
   is `main-menu`. Update both.
6. `e2e/m10-death.spec.ts:70-74` — should pass unchanged if `startNewSim` routes
   to `'creating'`; add a timeout to the `needs-panel` at `:74`. **If it does not
   pass, the routing decision is wrong, not the spec.**
7. `e2e/m2-simper.spec.ts:18` — `{ timeout: 30_000 }`.
8. `e2e/g1-ui.spec.ts:364-388` — passes unchanged (fresh profile → creation).
   **Add a second case for the same property on `main-menu`**, which is where a
   returning player actually lands.
9. New `e2e/m14-frontdoor.spec.ts` per §5.4.
Then the full suite at `--workers=1`, frozen server, with the known red named.

**Step 7 — the tools.** *After 6.*
`tools/perf/startup.mjs` (phase names and the new post-click meaning), and a
sweep of the other 14 scripts under `tools/` that drive
`creation-screen`/`create-sim-button`. They run in fresh profiles, so they land
on creation as before; what changes is that their post-click wait now spans the
world build. Raise the tight ones; leave the generous ones alone.

**Step 8 — measure and write it down.** *After 7, on an idle machine.*
`node tools/perf/startup.mjs` × 3. Replace stage Q's boot table in
`docs/HANDOFF.md:2284-2294` with the new phases (`goto` → boot paint → front door
→ *Jugar* → world build → first frame), add a stage `AG` section, add the
landmines found to `docs/GOTCHAS.md` (the `DOCK_Z` 16 vs scrim 30 collision; the
compositor-thread reason the bar must animate `transform`; the fact that
`window.__simper` no longer exists before the game starts), add the shipped item
and any deferred work to `docs/BACKLOG.md` — **there is no existing backlog entry
for this** — and delete this plan file once it has landed.
