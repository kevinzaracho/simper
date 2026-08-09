# Art direction in the settings panel — `ab-art-en-ajustes`

> **Steps 1-5 shipped** (`49f6ade`, `869f035`, `19661eb`, `5effb0b`, `bc3a214`,
> `bdcc804`); the account is `docs/HANDOFF.md` stage AF. **This file survives
> only for step 6**, the default flip to `diorama`, which is queued behind the
> owner looking at the corrected grade — see stage AE. Delete it once step 6 is
> either shipped or abandoned.
>
> Four corrections to what the planning agent could not settle: the cache list
> was **nine**, not ten (`ART` itself is not a cache); `getArt()` has to filter
> on `vertexColors`, because the first mesh under `objects` is an ungraded venue
> sign; four segments **do not** fit the dock at 700 px and the fallback (wrap)
> was needed; and the lawns agent had already landed, so `ground.ts` and
> `TownView.tsx` rebased cleanly.

**Task:** let the player switch art treatment from the settings panel, persisted
like the graphics preset, and make `diorama` the game's default. BACKLOG entry:
extend "Stage Z — art direction" (`docs/BACKLOG.md:1328-1385`), whose "the choice
is waiting for him" paragraph this plan closes.

> Written by a planning agent that could not run a browser (three other agents
> were taking frame-rate and Playwright measurements at the time). Everything
> below is established by reading the code; the four things it could **not**
> settle are listed at the end and are the implementer's first job.

## Symptom

The three art treatments shipped in stage Z can only be selected by typing
`?art=voxel|diorama|flat` into the URL. The owner has now chosen **`diorama`**
and wants it (a) as the default and (b) switchable in-game. There is no control
anywhere in the interface, and nothing persists a choice across a reload.

## Root cause, with evidence

### 1. The treatment is resolved once, at module load, on purpose

```
packages/renderer/src/artDirection.ts:623-629
function chosen(): Treatment {
  if (typeof location === 'undefined') return 'base'
  const asked = new URLSearchParams(location.search).get('art')
  return TREATMENTS.includes(asked as Treatment) ? (asked as Treatment) : 'base'
}
export const ART: ArtTokens = ALL[chosen()]
```

The file's own header (`artDirection.ts:18-27`) and HANDOFF stage Z
(`docs/HANDOFF.md:318-320`) give the reason: *"half a treatment is baked into
cached geometry and a live toggle would photograph a mixture of two."* That
reason is correct **about the caches**, not about `ART` itself. Every consumer
except a handful reads `ART.x` at *call* time, not at import time:

- `surface.ts:57,61,68-70` — `surfaceMaterial()` reads `ART.color`,
  `ART.material.flatShading`, `ART.material.lit`, `ART.material.roughness` per call.
- `surface.ts:80` — `paint()` reads per call.
- `geometry.ts:68-70` — `MeshBuilder.tint()` reads per call.
- `parts.ts:167` — `mergeParts()` reads per call.
- `ground.ts:60,90` — `patchTint`/`patchedPlane` read per call (a default
  parameter, evaluated at call time).
- `Effects.tsx:86` — `const { post } = ART` inside the component body, re-read
  every render.
- `TestLot.tsx:412,448-449,489,537,549-550,684-689,817-818` — all inside
  components, layout effects or the frame loop.

So the blocker is not "`ART` cannot change"; it is **the ten pieces of
module-level state that were derived from `ART` at import and survive a React
remount**.

### 2. The remount mechanism already exists and is proven

`apps/game/src/App.tsx:512` — `<Canvas key={graphics}>`. Changing the graphics
preset tears down and rebuilds every geometry, material and shader inside the
Canvas (`store.ts:677-684` → `App.tsx:507-539`). Stage H then made that safe for
the camera: `CameraRig.tsx` holds a **module-level `lastView`** written every
frame and re-asserted over the first three frames of the next mount
(`docs/HANDOFF.md:3687-3701`, `docs/GOTCHAS.md:1360-1371`). A preset change no
longer moves the view at all.

Stage H's own bug is the trap not to reopen: `appliedSeq` is a `useRef`, so a
remount used to forget which one-shot `CameraCommand` had been applied and the
stale order replayed on the first frame against a camera drei had not yet agreed
on. **This plan touches nothing in `CameraRig.tsx`** — it rides the existing key.
Step 5 adds the assertion that proves it.

### 3. The ten pieces of treatment-dependent module state — the whole of the risk

Found by sweeping every module-level `Map`, `const … = surfaceMaterial(…)` and
`const … = <derived from ART>` in `packages/renderer/src` and `apps/game/src`.
This list is exhaustive as of this tree.

| # | `file:line` | What it holds | Treatment-dependent because | Verdict |
|---|---|---|---|---|
| 1 | `artDirection.ts:629` | `export const ART` | it *is* the choice | make it mutable in place |
| 2 | `parts.ts:193` `const cache` | merged furniture geometry, ~70 entries | `parts.ts:167` bakes `ART.color(part.color)` into the vertices | **key lacks treatment** → add it |
| 3 | `TownView.tsx:138` `villageMaterials` | one material per `color\|opacity\|vertexColors` | built by `surfaceMaterial` (colour, `flatShading`, Lambert-vs-Standard, roughness) | **key lacks treatment** → add it |
| 4 | `TownView.tsx:158` `const MERGED` | the one material every merged village geometry shares; used at `:728, :758, :964, :1119, :1271` | same | built at import → make it a lazy per-treatment lookup |
| 5 | `BuildView.tsx:68` `houseMaterials` | one material per colour, player's house | same | **key lacks treatment** → add it |
| 6 | `ObjectMesh.tsx:29` `const SOLID` | the one material all 677 pieces of furniture share (`:39`) | same | built at import → lazy lookup |
| 7 | `TestLot.tsx:283` `const TRUNK` | tree trunks (`:362`) | graded colour **and** material class | built at import → lazy lookup |
| 8 | `TestLot.tsx:295` `const CANOPY` | tree canopies (`:373`) | `raw: true` so the *colour* is safe, but `flatShading`/`lit`/`roughness` still come from `ART` | built at import → lazy lookup. **Must stay `raw` and must never get `vertexColors`** — stage Z's every-tree-went-black bug (`HANDOFF:356-360`, `TestLot.tsx:284-294`) |
| 9 | `ground.ts:65` `planeCache` | patched ground planes | key is `${width}\|${depth}\|${patch}\|${at.x}\|${at.z}\|${amount}` where `amount = ART.atmosphere.groundVariation` (`:90-91`) | **accidentally safe today** — the four amounts are 0.06 / 0.13 / 0.10 / 0.11, all distinct — but the key names a *number*, not the treatment. Two treatments sharing a variation would silently collide. Add the treatment name |
| 10 | `ground.ts:117` `GROUND_VARIED` | `ART.atmosphere.groundVariation > 0`, consumed at `TestLot.tsx:53` and `TownView.tsx:1316` | frozen at import | `true` in all four treatments today, so harmless *now*; a landmine the day a treatment sets 0. Make it a function |

**Verified not treatment-dependent** (do not touch): `geometry.ts:25` `UNIT` (a
colourless unit box); `MergedGlow` (`TownView.tsx:795-814`, built with
`new MeshBuilder(true)` — raw, deliberately, so lamps are not knocked back by the
palette); every `useMemo` inside a component (`TownView.tsx:677, 748, 795, 955,
1092, 1184`, `TestLot.tsx:481`, `BuildView.tsx:435`) — these are per-mount and a
remount rebuilds them, and the town merges already dispose on unmount
(`TownView.tsx:699, 753, 816`).

**Two things are ungraded in every treatment and this change does not alter
that** — worth knowing, not this plan's business: `Character.tsx` builds inline
`<meshStandardMaterial roughness={0.9} flatShading>` (`:530-690`) and never
imports `ART`, so sims look identical in all four treatments; `VenueSigns.tsx:16-23`
does the same. See "Couplings".

### 4. A reload is the wrong answer, and here is the evidence

A reload would sidestep all ten. It is rejected because **a reload loses the
player's session**:

- `apps/game/e2e/m11-settings.spec.ts:43-44` — after `page.reload()` the spec
  waits for `creation-screen`. A reload puts the player back on character
  creation, not back in their village.
- The rolling autosave is every four sim-hours (`SimDriver.tsx:90`, written at
  `:633`), so a reload costs up to four sim-hours *and* an explicit "load
  autosave" click.

Charging the player their afternoon for a cosmetic setting the owner called *"un
bonus enorme"* is not acceptable, and the remount is already what the graphics
preset costs (one Canvas mount, measured at 0.7-1.0 s — `HANDOFF:1482,
1626-1628`). **Recommendation: remount, no reload.** The fallback stays honest:
if any one of the ten above could not be keyed, the correct answer would be a
reload — all ten can be, each in one line.

---

## The change, per file

### `packages/renderer/src/artDirection.ts` — one mutable binding, one applier

Replace the `export const ART = ALL[chosen()]` line. Keep `ALL` and its four
entries **pristine** — nothing may mutate them.

```ts
export const TREATMENTS: readonly Treatment[] = ['base', 'voxel', 'diorama', 'flat']  // now exported
export const ART_STORAGE_KEY = 'simper-art'
export const DEFAULT_TREATMENT: Treatment = 'base'   // becomes 'diorama' in step 6

export const isTreatment = (v: unknown): v is Treatment =>
  TREATMENTS.includes(v as Treatment)

/**
 * Read order: `?art=` wins for this page load only, then the player's stored
 * choice, then the default. The URL never writes to storage — it is the
 * screenshot tools' affordance (`tools/screenshots/art.mjs:218`), not a setting.
 */
function chosen(): Treatment { … }

/** The live tokens. Mutated in place so every `ART.x` call site is untouched. */
export const ART: ArtTokens = { ...ALL[chosen()] }

/** The treatment this page is wearing, for the store to seed itself from. */
export const currentTreatment = (): Treatment => ART.name

/**
 * Swap the look. Must be called BEFORE the store key that drives the
 * `<Canvas key>` is set, so every material and geometry built during the
 * remount render already sees the new tokens.
 */
export function applyTreatment(name: Treatment): void {
  Object.assign(ART, ALL[name])
}
```

Notes the implementer must honour:

- `Object.assign` copies *references* to the nested
  `material`/`light`/`atmosphere`/`post` objects. Nothing in the renderer mutates
  those; document it in the doc comment so nobody starts.
- Guard `typeof localStorage === 'undefined'` **and** wrap the read in
  `try/catch` — an opaque origin throws (`docs/GOTCHAS.md:1556`), and this module
  is imported by vitest in Node where there is no window (`artDirection.ts:620-622`).
- `applyTreatment` **does not write storage**. The store is the single writer, so
  there is exactly one copy of the fact (`GOTCHAS:1372-1379`, *"a second copy of
  a number is a bug with a delay on it"*).
- `treatment(name)` (`:632`) keeps returning the immutable table entry —
  `ground.test.ts:103` depends on it.
- Rewrite the file header (`:18-27`): the URL parameter is no longer the only way
  in, and the "deliberately not a runtime toggle" paragraph must be replaced by
  the *actual* rule, which is the cache rule below.

### `packages/renderer/src/surface.ts` — one registry for shared materials

Add, next to `surfaceMaterial`:

```ts
const shared = new Map<string, THREE.Material>()

/**
 * A material shared across the whole village, one per treatment.
 *
 * Stage S's rule applied to materials: a cached thing must have every variant
 * in its key. `ART.name` is the variant, because `surfaceMaterial` reads the
 * palette, the shading model, the roughness and `flatShading` off the live
 * tokens. Entries are kept rather than disposed — see the plan's "memory" note.
 */
export function sharedMaterial(id: string, build: () => THREE.Material): THREE.Material {
  const key = `${ART.name}|${id}`
  let found = shared.get(key)
  if (!found) { found = build(); shared.set(key, found) }
  return found
}
```

### `packages/renderer/src/parts.ts` — the treatment goes in the geometry key

`:195` `solidGeometry(key, build)` — prefix the lookup with the treatment:

```ts
export function solidGeometry(key: string, build: () => Part[]): THREE.BufferGeometry {
  const full = `${ART.name}|${key}`     // stage S: every variant in the key
  …
}
```

Extend the doc comment at `:184-192` to say *why* — colour is baked at `:167` and
a Canvas remount does not clear this map.

### `packages/renderer/src/ground.ts` — key and predicate

- `:91` — add `ART.name` to the `planeCache` key. State in the comment that the
  current safety is an accident of four distinct `groundVariation` values.
- `:117` — `export const GROUND_VARIED` →
  `export const groundVaried = (): boolean => ART.atmosphere.groundVariation > 0`.
  Two call sites: `TestLot.tsx:53`, `TownView.tsx:1316`.

### `packages/renderer/src/TownView.tsx`

- `:141` — `const key = \`${ART.name}|${color}|${opacity}|${vertexColors}\``
  (import `ART`; the file does not import it today).
- `:158` — `const MERGED = surfaceMaterial({ vertexColors: true })` →
  `const merged = () => sharedMaterial('town-merged', () => surfaceMaterial({ vertexColors: true }))`,
  and change the five usages at `:728, :758, :964, :1119, :1271` to `object={merged()}`.
- `:8` and `:1316` — `GROUND_VARIED` → `groundVaried()`.

### `packages/renderer/src/BuildView.tsx`

- `:71` — key `houseMaterials` on `` `${ART.name}|${color}` ``.

### `packages/renderer/src/ObjectMesh.tsx`

- `:29` — `SOLID` →
  `const solid = () => sharedMaterial('furniture', () => surfaceMaterial({ vertexColors: true }))`;
  `:39` uses `material={solid()}`.

### `packages/renderer/src/TestLot.tsx`

- `:283` — `TRUNK` → `sharedMaterial('trunk', …)`, used at `:362`.
- `:295` — `CANOPY` →
  `sharedMaterial('canopy', () => surfaceMaterial({ color: '#ffffff', raw: true }))`,
  used at `:373`. **Keep `raw: true` and keep `vertexColors` off** — the comment
  at `:284-294` explains why every tree went black; carry it across verbatim.
- `:7`, `:53` — `GROUND_VARIED` → `groundVaried()`.

### `packages/renderer/src/index.ts`

Export `ART_STORAGE_KEY`, `TREATMENTS`, `applyTreatment`, `currentTreatment`,
`isTreatment`, `type Treatment`.

### `packages/ui/src/SettingsPanel.tsx` — the control, and four names in two languages

`packages/ui` has no dependency on `@simper/renderer` (`packages/ui/package.json`
— `react` only) and must not gain one. Mirror the union the way `GraphicsPreset`
(`:6`) already is:

```ts
export type ArtStyle = 'base' | 'voxel' | 'diorama' | 'flat'

/**
 * The four looks, in the order a player should meet them: the one that ships,
 * then the two loud ones, then the control.
 * Read off by the i18n coverage test, so a fifth look cannot ship in English.
 */
export const ART_STYLES: ReadonlyArray<{ id: ArtStyle; label: string }> = [
  { id: 'diorama', label: 'Painted' },
  { id: 'voxel',   label: 'Blocks' },
  { id: 'flat',    label: 'Flat' },
  { id: 'base',    label: 'Classic' },
]
```

Add `artStyle: ArtStyle` and `onArtStyle: (s: ArtStyle) => void` to
`SettingsPanelProps`, and a section directly under **Graphics** (`:106-122`),
built exactly like it: `ui-caps` label, `ui-seg ui-seg--fill` group,
`aria-pressed`, `data-testid={\`art-${id}\`}`, label through `t(option.label)`.

**Strings to add to `ES` in `packages/ui/src/i18n.tsx`** (source-string keys;
checked for collisions against the existing dictionary — all four are free):

| key | es |
|---|---|
| `'Art style'` | `'Estilo visual'` |
| `'Painted'` | `'Pintado'` |
| `'Blocks'` | `'Bloques'` |
| `'Flat'` | `'Plano'` |
| `'Classic'` | `'Clásico'` |

`'Art style'` is a `t('literal')` and the source scan (`i18n.test.ts:46-62`) will
catch it. The four labels arrive through `t(option.label)` — a **runtime value**,
invisible to that scan, exactly the failure mode `i18n.test.ts:139-183` exists
for. Add a case, read off the table rather than hand-copied:

```ts
['art styles', ART_STYLES.map((s) => s.label)],
```

Export `ART_STYLES`, `type ArtStyle` from `packages/ui/src/index.ts`.

**Layout:** four segments in one `ui-seg--fill` row inside the fixed-width dock,
against three for Graphics. `'Clásico'` is the longest at 7 characters. This must
be looked at in both locales at 700 px before it is called done (see
verification); if it crowds, wrap to two rows rather than shortening the words.

### `apps/game/src/store.ts` — one new key, one action

```ts
import { ART_STORAGE_KEY, applyTreatment, currentTreatment } from '@simper/renderer'
import type { ArtStyle } from '@simper/ui'
```

(The store already imports from both packages — `:10-17`, `:20-34`.)

State: `artStyle: currentTreatment()` beside `graphics: loadGraphics()` at `:635`.
**Do not re-read localStorage here** — the renderer already did it at import, and
a second reader is a second copy of the fact.

```ts
setArtStyle: (style) => {
  if (get().artStyle === style) return
  try { localStorage.setItem(ART_STORAGE_KEY, style) } catch { /* private mode */ }
  applyTreatment(style)     // ← before the set(): the remount render must see the new tokens
  set({ artStyle: style })
},
```

The ordering is load-bearing and belongs in a comment. Modelled on `setGraphics`
(`:677-684`) and `setUiTheme` (`:701-708`), including the `try/catch` for private
mode.

**Stage Q compliance** (`HANDOFF:1504-1532`, `App.tsx:200-213`): `artStyle`
changes on a click and never otherwise; it is not per-frame; it adds one selector
to `GameCanvas` (which is already the deliberate-remount component) and one to
`SettingsBridge` (which already selects twelve keys and is behind a `memo` with
no props). No new subscriber in the HUD tree, no new subscriber in the scene tree.

### `apps/game/src/App.tsx`

- `GameCanvas` (`:507-514`): `const artStyle = useGameStore((s) => s.artStyle)`
  and `key={\`${graphics}|${artStyle}\`}`. Extend the comment at `:499-506` —
  there are now *two* store keys that can reach past the memo wall, and both are
  deliberate remounts.
- `SettingsBridge` (`:698-729`): select `artStyle` and `setArtStyle`, pass them down.

### `apps/game/src/game.ts` — the debug call that proves the caches turned over

Add to the `window.__simper` type block (beside `getRenderStats`, `:536-550`) and
its implementation (beside `:744`):

```ts
/**
 * What the picture is actually wearing, read off the live scene rather than
 * off the setting — because the setting changing and the *caches* turning
 * over are two different facts, and the second is the one that can break.
 */
getArt: () => {
  style: string          // ART.name
  shellMaterial: string  // the `shells` mesh's material.type
  shellFlatShading: boolean
  furnitureMaterial: string
} | null
```

Implement it by traversing `cameraHolder.scene` for the meshes under the `shells`
and `objects` groups, the same way `getRenderStats` already does (`:749-759`).
This is the assertion that distinguishes "the store changed" from "the village
changed", and without it the E2E test is worthless.

### `apps/game/e2e/helpers.ts` — pin the treatment, for stage L's reason

`bootGame` writes `simper-graphics` before the first navigation (`:41-50`) so
`adaptQuality` cannot remount the Canvas mid-spec (`GOTCHAS:1073-1086`). A new
persisted visual setting is the same hazard: a treatment left to a default that
later moves takes every world-point-click spec with it. Add, in the same
`addInitScript`, with the same *only-if-unset* guard so a spec can still pick a
treatment and reload:

```ts
const ART_KEY = 'simper-art'
// …written unconditionally-if-unset alongside GRAPHICS_KEY
```

Value: **the app default** (`'base'` in steps 1-5, changed to `'diorama'` in step
6, in the same commit as the default flip, so the suite always renders what ships).

Specs that inherit this and therefore become deterministic: every one that calls
`bootGame`, i.e. all of `m1-engine`, `m2-simper`, `m3-build`, `m4-buy`,
`m5-social`, `m6-economy`, `m7-weather`, `m8-town`, `m9-police`, `m10-death`,
`m11-saves`, `m11-settings`, `m13-animation`, `m13-schedule`, `g1-ui`, `smoke`.
The ones where it *matters*:

- **World-point clicks** — `m3-build`, `m4-buy`, `m5-social`, `m6-economy`,
  `m8-town` (`screenPosAt` at `:6` of each), `m10-death:39`, `m13-animation:18`.
  A treatment changes no vertex position, so the projection is unaffected in
  principle; the pin is there so a *remount* can never happen underneath them,
  which is the documented three-specs-red failure.
- **Perf** — `m1-perf` (floor 55) and `m8-perf` (floor 50) call
  `bootGame(…, { adaptiveGraphics: true })` and therefore skip the graphics
  write. They must **still** get the art pin: the treatment is not what they are
  asserting about, and step 6 changes the shading model they measure. Write
  `simper-art` outside the `if (!options.adaptiveGraphics)` block.
- **Layout** — `g1-ui` measures DOM bounding boxes, not canvas pixels, so it is
  unaffected by the treatment but *is* affected by a fourth segment in the
  settings dock. See verification.

### `apps/game/e2e/m11-settings.spec.ts` — the new spec

It already owns *"graphics presets switch live and persist"* (`:35-47`). Add a
sibling, same shape:

```
test('art direction switches live and persists', …)
  bootGame
  camera := getRenderStats().camera
  open settings, click art-voxel
  canvas visible, needs-panel visible          ← the game kept running
  poll getArt().style === 'voxel'
  getArt().shellMaterial / furnitureMaterial reflect voxel's lambert+flat
  getRenderStats().camera equals `camera`      ← stage H: a remount must not move the view
  reload → localStorage 'simper-art' === 'voxel'
```

The camera assertion is the important one and is why this test exists rather than
a unit test.

### `apps/game/src/store.test.ts` — the drift guard

`ArtStyle` in `packages/ui` and `Treatment` in `packages/renderer` are the same
set written twice, because the dependency direction forbids ui importing
renderer. One runtime test closes it:

```ts
expect([...TREATMENTS].sort()).toEqual(ART_STYLES.map((s) => s.id).sort())
```

### `packages/renderer/src/*.test.ts` — the cache tests

Add to `ground.test.ts` (which already asserts `patchedPlane` caching at `:50-55`)
or a new `artDirection.test.ts`:

- `applyTreatment('voxel')` then `applyTreatment('diorama')` returns `ART.color`
  results that differ, and `treatment('voxel')` is unchanged by either (the `ALL`
  table stays pristine).
- `solidGeometry('x', build)` returns **different** geometries either side of an
  `applyTreatment`, and the **same** geometry when asked twice under one treatment.
- `sharedMaterial('x', …)` likewise.
- Restore the starting treatment in an `afterEach` — this is module-global state
  and a leak into another test file's expectations is exactly the class of bug
  this plan is about.

### Step 6, the default flip

`DEFAULT_TREATMENT: Treatment = 'diorama'`, plus the helper literal in
`helpers.ts`. `base` stays selectable — it is the control every measurement in
stage Z and stage K was taken against and must remain reachable in one click.

### Docs

- `docs/HANDOFF.md` — a new stage: the decision, the ten caches, the
  remount-not-reload argument with the autosave evidence, and the paired perf
  numbers from step 6.
- `docs/BACKLOG.md:1328-1385` — mark stage Z's "the choice is waiting for him"
  resolved; the three "still open" items (flat's outlines, flat's night, the
  diorama's un-softened edges) survive and one of them (**the diorama's bevels**)
  is now shipping-default rather than experimental, so re-rank it.
- `docs/GOTCHAS.md` — a new entry: *"A module-level cache derived from `ART` must
  have the treatment in its key."* List the ten. Add the
  `applyTreatment`-before-`set` ordering rule, and the fact that `?art=` overrides
  storage for one page load and never writes.

---

## Couplings and risks

### Files another agent is holding — flag, do not fight

| File | Held by | Avoidable? |
|---|---|---|
| `packages/renderer/src/artDirection.ts` | lawns agent | **No.** This is the heart of the change. Expect a rebase; the lawns agent is likely editing `atmosphere.groundVariation` values, which is a different hunk from `chosen()`/`ART` at the bottom of the file. |
| `packages/renderer/src/TownView.tsx` | lawns agent | **No.** Three hunks: `:141` key, `:158` + five `MERGED` sites, `:1316` `groundVaried()`. The lawns work is in the ground/lawn region (`:1311-1316` overlaps at `groundVaried`). **Highest conflict risk in the plan.** |
| `packages/renderer/src/TestLot.tsx`, `ground.ts` | lawns agent (terrain/season) | **No.** `ground.ts` is squarely the lawns agent's territory (stage Z's open item is *"the village's own lawns are still flat"*). Coordinate the `planeCache` key and `groundVaried()` explicitly or land after them. |
| `packages/renderer/src/Character.tsx`, `clips.ts` | stand-in agent | **Yes — not touched.** But: if the stand-in agent routes wardrobe colours through `paint()` or `surfaceMaterial()`, that creates an **eleventh** treatment-dependent site. Re-run the module-cache sweep after they land: `grep -rn "^const .* = new Map\|^const .*surfaceMaterial" packages/renderer/src`. |
| `apps/game/src/App.tsx`, `store.ts`, `game.ts` | orders agent | **No.** `App.tsx` needs two hunks (`GameCanvas` key, `SettingsBridge`); `store.ts` needs three (import, state, action); `game.ts` needs the debug call. |
| `packages/ui/src/SettingsPanel.tsx`, `i18n.tsx`, `i18n.test.ts`, `index.ts` | orders agent | **No.** `i18n.tsx` is especially hot — the orders agent added the cancellation dictionary. Add to the dictionary, do not reformat it. |
| `apps/game/e2e/helpers.ts`, `m11-settings.spec.ts` | — | Believed free. |

### Risk 1 — the default flip is the only thing here that can cost frames

Everything up to step 5 is mechanism and cannot change what `base` renders. Step 6
changes what everyone renders, and `diorama` sets `material.lit: 'standard'` and
`flatShading: false` (`artDirection.ts:491`) — physically-based shading on every
merged shell, the player's house, all 677 pieces of furniture and the tree trunks.
`MaterialTokens.lit`'s own doc (`artDirection.ts:44-52`) measures Lambert as worth
**14% of a software frame** on the big matte surfaces.

Two things bound this:

- **The two most expensive surfaces do not go through `surfaceMaterial` at all.**
  `Terrain` writes inline `<meshLambertMaterial>` (`TestLot.tsx:83, 93`), and
  those two planes are *"the most expensive objects in the game — hiding both
  takes the town-wide frame from 436 ms to 218 ms"* (`TestLot.tsx:57-64`). They
  stay Lambert in every treatment.
- Stage Z measured the treatments as costing nothing (`HANDOFF:374-399`: fps
  60.02 → 59.99, census identical). But that was town-wide at `medium`, which
  mounts **no** `<N8AO>` — so diorama's `aoIntensity: 3.4` at `aoPixelRadius: 42`
  was never in that number. It will be, on `high`.

**Therefore step 6 requires its own paired measurement on an idle machine, and it
is a separate commit so it can be reverted alone.**

### Risk 2 — memory, stated rather than hand-waved

Keying rather than evicting means a player who tries all four treatments holds
four copies of the furniture geometry cache. Estimate: ~70 merged geometries, on
the order of 10⁵ vertices total at 11 floats each ≈ 4-5 MB of vertex data per
treatment, so ~18 MB at the ceiling. The alternative — dispose and clear on
switch — was considered and **rejected**: R3F's frame loop is rAF-driven and
independent of React's commit, so one frame could be drawn between
`applyTreatment()` and the remount with a just-disposed geometry, forcing a
silent re-upload. Keying has no frame-ordering hazard and bounded cost. If VRAM
ever becomes the constraint, evict *after* the remount has committed, not before.

### Risk 3 — reopening stage H

`CameraRig.tsx` is not touched. The `lastView` snapshot is what makes this feature
acceptable at all, and the `appliedSeq`-seeded-from-the-command rule
(`GOTCHAS:1367-1371`) must stay untouched. The camera-unmoved assertion in
`m11-settings` is the guard.

### Risk 4 — the flash of the wrong treatment

There is none, and here is why: `ART` is resolved when `@simper/renderer` is
imported, which is before `loadRuntime()` resolves and long before the first
`<Canvas>` mounts (`App.tsx:127-165`). The store seeds `artStyle` from
`currentTreatment()` — the same resolution, not a second one. The first painted
frame is already correct. **This only holds if nobody adds a second reader of
`simper-art`.**

### Risk 5 — `?art=` and the tools

Recommendation: **keep `?art=` as a per-load override that wins over storage and
never writes to it.** Evidence: `tools/screenshots/art.mjs:218` navigates to
`${BASE}/?art=${treatment}` once per page to build the contact sheet, and a URL is
the only way an external tool can ask for a treatment before first paint without
an init script. The other screenshot tools (`village-life.mjs`, `night.mjs`,
`hud.mjs`, `measure.mjs`, `furniture.mjs`, `gardens.mjs`, `inner-life.mjs`,
`hud-inner-life.mjs`, `orders-lost.mjs`, `tools/perf/frame-budget.mjs`,
`tools/perf/startup.mjs`, `tools/anim/strip.mjs`, `tools/anim/cost.mjs`) all write
`simper-graphics` in an init script and will silently start shooting `diorama`
after step 6 — which is correct, since they should photograph what ships. Any of
them used for a **before/after** must pin `simper-art` the same way it pins
`simper-graphics`; note this in the step-6 commit.

Side effect to document: with `?art=voxel` in the URL, a click in the panel still
switches live and still persists, but the next load of that same URL shows voxel
again. That is right for a tool affordance and confusing for a player, so the URL
parameter stays undocumented in-game.

---

## How it is verified

1. `pnpm check` green — includes the two new i18n cases, the `store.test.ts`
   drift guard and the renderer cache tests.
2. `cd apps/game && npx playwright test m11-settings` green, then the **whole
   suite** at `--workers=1`. Expect `m3-build > delete tool` to be red: it is red
   on the control too, verified by stashing (`HANDOFF:418-421`). Do not chase it
   and do not claim it.
3. **Look at the panel.** `pnpm screenshot`, or a targeted shot of the settings
   dock in **both** locales at 700 px and at default width. Four segments in a
   dock sized for three is the specific thing to look at. `g1-ui` will catch a HUD
   *overlap* but not an ugly one.
4. **Look at the game in each of the four treatments**, switched from the panel
   rather than from the URL, and confirm: the shells, the furniture, the player's
   house, the tree trunks and the ground **all** change together. A village where
   the houses changed and the sofas did not is exactly the "photograph of a
   mixture of two" stage Z warned about, and is the signature of a missed cache.
   `getArt()` is the machine-readable version of the same check.
5. **Switch treatment while zoomed out town-wide and confirm the camera does not
   move.** This is stage H's bug, and the manual check is worth doing once even
   though the spec asserts it.
6. **Step 6 only:** an idle machine, nothing else running. `m8-perf --workers=1`
   and `m1-perf --workers=1`, plus a paired `tools/perf/frame-budget.mjs` run with
   `simper-art` pinned to `base` in one arm and `diorama` in the other, camera
   asserted at (117.6, 92.4, 117.6) before every sample (`GOTCHAS:1355-1359`),
   `gl.getPixelRatio()` printed for both (`GOTCHAS:1409-1411`). Report draw calls
   and the visible-mesh census as the deterministic quantities and the frame times
   as a ratio. **A number taken under load is labelled as such or thrown away.**

---

## Numbered steps, each sized for one implementation agent

**1 — `artDirection.ts`: make the treatment swappable, default unchanged.**
Mutable `ART` via `Object.assign`, `applyTreatment`, `currentTreatment`,
`isTreatment`, exported `TREATMENTS` and `ART_STORAGE_KEY`,
`DEFAULT_TREATMENT = 'base'`, storage-then-URL read order with the Node and
opaque-origin guards, rewritten file header. Export the lot from
`packages/renderer/src/index.ts`. Add `artDirection.test.ts` with the
pristine-table and swap-restores assertions. Nothing else changes; `pnpm check`
must be green and the game must look byte-identical.

**2 — the ten caches.** `surface.ts` `sharedMaterial`; `parts.ts:195` key;
`ground.ts:91` key and `groundVaried()`; `TownView.tsx:141/158/+5 sites/1316`;
`BuildView.tsx:71`; `ObjectMesh.tsx:29/39`; `TestLot.tsx:53/283/295`. Tests:
geometry and material identity differs across `applyTreatment` and is stable
within one. **Rebase onto the lawns agent before starting; `TownView.tsx`,
`TestLot.tsx` and `ground.ts` are theirs.**

**3 — `packages/ui`: the control and the words.** `ArtStyle`, `ART_STYLES`, the
props, the section under Graphics, the five Spanish strings, the
`['art styles', …]` case in `i18n.test.ts`, the `index.ts` exports. Pure
presentational — no store, no renderer import. `pnpm check` green including the
three i18n suites.

**4 — the store and the Canvas key.** `store.ts` import/state/`setArtStyle` with
the ordering comment; `App.tsx` `GameCanvas` composite key and `SettingsBridge`
wiring; `store.test.ts` drift guard. This is the step where the feature first
works; switch treatments in a real browser and look at the village before calling
it done.

**5 — the debug call and the E2E.** `game.ts` `getArt()`; `helpers.ts` pins
`simper-art` (outside the `adaptiveGraphics` guard); the new `m11-settings` spec
including the camera-unmoved assertion. Whole suite at `--workers=1`, nothing else
on the machine.

**6 — flip the default to `diorama`.** One commit: `DEFAULT_TREATMENT = 'diorama'`
and the matching literal in `helpers.ts`. Then the paired idle measurement in §6
of verification, plus `pnpm screenshot` and a look at the PNGs. Separate and
revertable on purpose — this is the only step that can cost frames.

**7 — docs.** HANDOFF stage, BACKLOG stage-Z resolution and re-ranking, GOTCHAS
entry for the cache rule and the ordering rule. Delete this plan file.

---

## What the planning agent could not settle by reading

- **What `diorama` costs as the default.** Stage Z's "nothing measurable" was
  taken town-wide at `medium`, which mounts no `<N8AO>`, so diorama's
  `aoIntensity: 3.4` / `aoPixelRadius: 42` was never in that number; and
  `lit: 'standard'` puts PBR on the shells, the house, the furniture and the
  trunks. The two terrain planes stay Lambert (`TestLot.tsx:83, 93`), which bounds
  it, but a paired idle measurement is required — hence step 6 is a separate,
  revertable commit.
- **Whether four segments fit the settings dock**, in Spanish, at 700 px. Needs
  eyes on a screenshot; the fallback is two rows.
- **Whether the stand-in agent's `Character.tsx` work creates an eleventh site.**
  Sims and venue signs are ungraded in every treatment today
  (`Character.tsx:530-690`, `VenueSigns.tsx:16-23` build inline
  `meshStandardMaterial` and never import `ART`). If the stand-in work routes
  wardrobes through `paint()`, re-run the sweep.
- **Whether the lawns agent is rewriting `ground.ts`'s cache key.** Steps 2 and
  their work collide directly; the implementer should rebase rather than discover.
