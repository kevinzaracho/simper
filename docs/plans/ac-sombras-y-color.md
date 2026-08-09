# Plan — las sombras y el color (`diorama`)

> **Track C is SHIPPED (stage AE, 2026-08-08) — C1, C2 and C3 are done.**
> The off-by-one was confirmed against `node_modules` before anything changed and
> is now in GOTCHAS; the table is corrected and guarded by
> `packages/renderer/src/toneMapping.test.ts`. Two things came out differently
> from what this plan expected and are worth reading before you start A or B:
>
> - **C2's decision is still open and it is the owner's.** The sheet he chose
>   `diorama` from was graded Neutral by the bug, so fixing it *changed the
>   picture he approved*. `tools/screenshots/out/art/curva.html` is the
>   comparison; nothing was picked. `?tone=aces|agx|neutral` now exists so a
>   curve can be judged without editing a token in a shared tree.
> - **C3's answer is not the one the options anticipated.** After the curve
>   agrees, what `low` still lacks is **shadows**, not colour — and the composer
>   (`App.tsx:545`) and the shadows (`App.tsx:523`) are two independent switches,
>   so a grade-only composer would not fix what the eye sees. No frame time was
>   measured; the machine was not idle.
>
> **Tracks A and B below are untouched and this file is still their
> specification.** Sequencing note from "Couplings and risks" is now satisfied:
> fault 3 has landed, so `high` can be re-photographed and the AO tuned against
> the curve it will actually ship with.

Line numbers are against the **working tree of 2026-08-08** with three agents'
uncommitted work in it. Anchor on symbol names; re-check the numbers after they
land.

Nothing here was measured in a browser: two agents were taking frame-rate and
Playwright numbers. Every claim below is either **source read against
`node_modules`** (deterministic, quotable) or **a hypothesis with the photograph
that settles it named**. Where the planner could not settle something without a
browser it says so.

---

## Fault 3 — `low` "pierde color" · **ROOT CAUSE FOUND, deterministic, no browser needed**

### Symptom
> *"en bajo básicamente pierde color, todo se ve como que le falta el color"*,
> and `medium` is the best-looking of the three.

### The lead the brief gave, and what happened to it
The brief's lead was: `low` mounts no composer, so it has no grade, and
`EffectComposer` forces `NoToneMapping`, so the presets grade the same game
differently. **The second half is already fixed** and the planner nearly built on
a stale belief: `FilmCurve` (`packages/renderer/src/TestLot.tsx:437-452`) writes
`gl.toneMapping = TONE_MAPPING[ART.post.toneMapping].three` and
`gl.toneMappingExposure` in a `useLayoutEffect`, and R3F only sets its ACES
default once (`if (!configured)`, `@react-three/fiber` dist). It is committed at
HEAD (`git show HEAD:…/TestLot.tsx`). So the no-composer arm is *not* running an
unchosen ACES.

### The actual cause: the mapping table is off by one
`packages/renderer/src/artDirection.ts:134-138`:

```ts
export const TONE_MAPPING: Record<ToneCurve, { three: number; post: number }> = {
  aces:    { three: 4, post: 7 },
  agx:     { three: 6, post: 8 },
  neutral: { three: 7, post: 9 },
}
```

The `three` column is correct (`three@0.185.1/src/constants.js:454,472,482` →
ACESFilmic 4, AgX 6, Neutral 7). **The `post` column is one too high in every
row.** `postprocessing@6.39.3/build/postprocessing.js:8293-8304`:

```
LINEAR 0 · REINHARD 1 · REINHARD2 2 · REINHARD2_ADAPTIVE 3 · UNCHARTED2 4
OPTIMIZED_CINEON 5 · CINEON 5   ← the same value, an alias, not 5 and 6
ACES_FILMIC 6 · AGX 7 · NEUTRAL 8
```

The comment at `artDirection.ts:157-162` reasons that postprocessing "carries a
`CINEON` the renderer does not" and therefore sits one higher. It carries the
*name*, not an extra slot.

What each treatment is actually being graded with today:

| treatment | asks for | **`medium`/`high`** (composer) | **`low`** (no composer) |
| --- | --- | --- | --- |
| `base` | aces | mode 7 = **AgX** | 4 = ACES ✓ |
| `voxel` | neutral | mode 9 = **nothing** | 7 = Neutral ✓ |
| **`diorama`** | agx | mode 8 = **Neutral** | 6 = AgX ✓ |
| `flat` | neutral | mode 9 = **nothing** | 7 = Neutral ✓ |

Mode 9 is out of range and is not an error: `ToneMappingEffect`'s `mode` setter
falls through to `default: this.defines.set("toneMapping(texel)", "texel")`
(`postprocessing.js` ≈13560) — the pass becomes a copy. **Two of the four
treatments have no tone mapping at all on `medium` and `high`**, which is the
exact bug stage Z wrote this token to prevent, one line below where it was fixed.

For the owner's `diorama`: `medium`/`high` are graded with **Neutral** and `low`
with **AgX**. The file's own note (`artDirection.ts:170-175`) says AgX rolls
saturated colour toward white and Neutral is built to preserve hue and
saturation. That is a mechanical explanation for *"en bajo pierde color"* **and**
for *"medium is the best-looking"* — he is comparing two different film curves
and has been since the treatments were written.

Secondary, and only after the curve is right: `low` is also missing
`HueSaturation` +0.06, `BrightnessContrast` +0.08/+0.012, the vignette
(0.2/0.5), the tilt-shift, and the whole shadow pass
(`apps/game/src/App.tsx:514,536`).

### The change, per file
1. **`packages/renderer/src/artDirection.ts`** — `post` column →
   `aces: 6, agx: 7, neutral: 8`. Rewrite the comment: the trap is that `CINEON`
   and `OPTIMIZED_CINEON` are the **same** value.
2. **`packages/renderer/src/artDirection.test.ts`** (new) — assert each
   `TONE_MAPPING[c].post` against `ToneMappingMode` imported from
   `postprocessing`, and each `.three` against three's constants. This is a
   *deterministic* guard that runs in vitest with no GPU, and it is the only
   thing that will survive a dependency bump.
   - Needs `postprocessing` (6.39.3, the version already resolved) as a
     **devDependency of `packages/renderer`**; pnpm's strict layout will not
     resolve a transitive dep from a test. HANDOFF already contemplates a direct
     dep for the flat-outline work. If the install is unacceptable, the fallback
     is a hand-written table with the enum quoted — which does **not** catch the
     next bump, and this bug is precisely a bump-shaped bug.
3. **Then a decision the owner makes, not us.** With the table fixed, `diorama`
   on `medium`/`high` moves from Neutral to AgX — i.e. **the picture he approved
   changes.** The contact sheet was shot at `high`
   (`tools/screenshots/art.mjs:346`, `SIMPER_ART_PRESET ?? 'high'`), so *what he
   chose was Neutral-graded diorama*. Re-shoot the four views both ways and put
   them side by side. Recommendation to offer, not to apply silently: set
   `DIORAMA.post.toneMapping = 'neutral'` — it is literally the curve he
   approved, and the file's own argument for a stylised palette points at
   Neutral. One word either way.
4. **Only then** ask what `low` still lacks: same camera, same clock, `low` vs
   `medium`, after the curve agrees. If it still reads washed out, the options
   are (a) give `low` a **grade-only** composer — the same chain minus `<N8AO>`,
   minus `<SMAA>`, minus `<TiltShift2>` — or (b) leave it and re-word what `low`
   is in the settings panel.

**Do not take stage K's "`low` is not faster than `medium`" as still true.** It
was measured before stage Z added the sky dome (a full screen of fill), the
subdivided ground and a shadow volume covering the whole village (draw calls
594 → 690). If option (a) is taken it must be re-measured: paired, alternating
arms, one page, camera asserted at (117.6, 92.4, 117.6), `gl.getPixelRatio()`
printed per arm, idle machine.

**A lever that does not exist:** the palette cannot compensate per preset.
`ART.color` is read once at module load and baked into cached geometry
(`artDirection.ts:20-24`, `parts.ts`), and a preset change is a `<Canvas>`
remount, not a module reload. The only per-preset levers for colour are the post
chain and the light rig.

### Couplings and risks
- Fixing the curve **changes how faults 1 and 2 look.** Neutral holds blacks
  where AgX lifts them, so the AO regions on `high` sit lower than the treatment
  intended. **Land this first and re-photograph before touching a single AO
  number.**
- `base`, `voxel`, `flat` all move too — `voxel` and `flat` go from *no* tone
  mapping to Neutral on `medium`/`high`, which is a large change to two
  treatments the owner has not ruled out. Re-shoot the whole contact sheet:
  `node tools/screenshots/art.mjs base voxel diorama flat`.
- `low` must keep **no composer under software GL** (`App.tsx:508-526`,
  `effectsOn`), and `disableAdaptiveQuality` must still fire there.

---

## Fault 1 — `high`: "las sombras están muy oscuras" · **cause is the AO pass by construction; which parameter needs the photograph**

### Symptom
On `high`, shadows read as too dark. `medium` does not.

### Root cause
`high` **is** `medium` plus one pass: `apps/game/src/App.tsx:536` —
`{effectsOn && graphics !== 'low' && <LightingEffects ao={graphics === 'high'} />}`
— and `packages/renderer/src/Effects.tsx:96-113`, where `ao` gates `<N8AO>` and
nothing else. The delta is not a hypothesis; it is the only difference.

It is **not the cast shadow**: `diorama` sets `shadowStrength: 0.82`
(`artDirection.ts:498`), written to `light.shadow.intensity`
(`TestLot.tsx:818`), which makes the cast shadow *lighter*, and three r185's
`getShadow` ends `return mix(1.0, shadow, shadowIntensity)`.

Four things in the AO pass compound, all read from the shipped shader:

- **`intensity` is an exponent, not a blend.** `n8ao@1.10.3/dist/N8AO.js:671` —
  `float finalAo = pow(texel.r, intensity);`. `DIORAMA.post.aoIntensity = 3.4`
  (`artDirection.ts:513`) turns a gentle 0.9 occlusion into 0.70 and a mild 0.7
  into 0.30.
- **Full occlusion *multiplies* the pixel by `aoColor`.** `N8AO.js:705-707` —
  `aoApplied = color * mix(vec3(1.0), sceneTexel.rgb, colorMultiply)` then
  `mix(sceneTexel.rgb, aoApplied, 1.0 - finalAo)`, with `colorMultiply: true` by
  default (`N8AO.js:1252`). `DIORAMA.post.aoColor = '#2a3352'`
  (`artDirection.ts:516`) is (0.16, 0.20, 0.32): up to a **5-6× darkening**,
  blue.
- **The falloff is as long as the radius, so this is not contact shading.**
  `N8AO.js:633-635`: with `screenSpaceRadius`,
  `distanceFalloffToUse = radiusToUse * distanceFalloff`, and `Effects.tsx:109`
  passes `distanceFalloff={1}`. At `aoPixelRadius: 42` (`artDirection.ts:514`) —
  42 screen pixels, ~3% of frame width at *every* zoom, by design of
  `screenSpaceRadius` — a whole building darkens its neighbour.
- **It is under-sampled.** `quality="performance"` →
  `aoSamples: 8, denoiseSamples: 4` (`N8AO.js:1828-1831`), at `halfRes`
  (`Effects.tsx:100`). Eight samples over a 42-pixel radius at quarter resolution
  is a broad blotchy field.

And the brief's "two occlusion terms multiplying" is right in principle: a
screen-space pass over the beauty buffer has no idea what the sun did, so it
multiplies pixels that are **already** in cast shadow, on a treatment whose light
rig is deliberately soft (`sunScale 1.12`, `hemiScale 0.95`, `ambientScale 0.7`,
`artDirection.ts:493-495`). There is no way to restrict N8AO to the ambient term
without writing a custom effect; the honest lever is the numbers.

Stage Z's metres→pixels fix is **not** the current fault — `screenSpaceRadius` +
`aoRadius` in pixels (`Effects.tsx:105-106`) is correct — but 42 px is a large
radius chosen when the pass was invisible, i.e. tuned against the wrong baseline.

### The measurement, before the change
The R3F wrapper exposes `renderMode` (`@react-three/postprocessing` dist, `N8AO`
forwardRef, default 0). So:
- `<N8AO renderMode={1}>` renders **the AO term alone on white**. Photograph it
  at the two zooms the owner uses.
- `renderMode={3}` / `{4}` split the frame down the middle, scene vs AO'd scene.
  That is the picture that says whether this is crevice shading or a wash.

Both at `?art=diorama`, `high`, 09:00 and 13:00, camera asserted.

### The change, per file
- **`packages/renderer/src/artDirection.ts`**, `DIORAMA.post` only: a ladder,
  pick by looking — `aoIntensity` 3.4 → {2.2, 1.6}, `aoPixelRadius` 42 → {24, 16},
  `aoColor` `#2a3352` → a lighter cool grey. Every number stays a token; no raw
  value in `Effects.tsx`.
- **`packages/renderer/src/Effects.tsx`**: `distanceFalloff` becomes a token
  (`post.aoFalloff`) rather than the literal `1`, defaulted to 1 for
  `base`/`voxel`/`flat` so nothing else moves, and 0.2-0.4 for `diorama` if the
  split-screen shows the occlusion reaching between objects instead of into
  crevices. `quality` likewise, if `"low"` (16 samples) cleans up the blotches at
  an acceptable cost.

### Couplings and risks
- **Sequencing: fault 3 first.** Neutral→AgX changes the black end of the curve;
  re-photograph before tuning.
- AO is the one pass in this renderer that actually costs (stage K: 14-20 ms of a
  ~13 ms scene). Any parameter change here needs the frame cost re-measured,
  paired, idle, camera asserted. Sample count and radius both move it; `halfRes`
  stays on.
- `flat` refuses AO outright (`aoIntensity: 0`, `artDirection.ts:581` + the
  `post.aoIntensity > 0` gate at `Effects.tsx:96`) — do not break that gate.
- If the answer turns out to be "the occlusion is right and the owner does not
  want it", that is a **taste decision**: put the `high` picture with AO and
  without in front of him rather than picking. Say plainly that `high` currently
  buys occlusion for ~2× the frame time and nothing else.

---

## Fault 2 — "diente de sierra" on `medium` and `high` · **two popular fixes refuted; the cause needs one photograph**

### Symptom
> *"en ambos modos, osea en medio y en alto, las sombras como que tienen mucho
> diente de sierra… algo del aliasing"*

`low` has no shadows at all (`App.tsx:514`), which is why the report is "both
modes".

### What it is not — refuted, with evidence
- **`BasicShadowMap` is not running.** `App.tsx:514` passes
  `shadows='percentage'`, which R3F maps to `THREE.PCFShadowMap`
  (`@react-three/fiber` dist, `{basic, percentage, soft, variance}` table).
- **`PCFSoftShadowMap` is not available in three 0.185.1 and would be a
  regression.** `three/src/renderers/webgl/WebGLShadowMap.js:99-102` **coerces
  `PCFSoftShadowMap` to `PCFShadowMap`** with a deprecation warning, and
  `WebGLProgram.js:346-352` defines only `SHADOWMAP_TYPE_PCF` and
  `SHADOWMAP_TYPE_VSM` — *everything else, `BasicShadowMap` included, falls
  through to `SHADOWMAP_TYPE_BASIC`*, the 1-tap hard step. So `shadows="soft"` is
  a no-op and `shadows="basic"` makes it worse. **The brief's "PCFSoftShadowMap
  is the usual answer" is wrong for this three version.** The only real
  alternative is `variance` (VSM), which genuinely blurs — and which, per
  `WebGLShadowMap.js:515`, makes every `receiveShadow` object render into the map
  as well, i.e. the ground planes start casting. That is a cost and a correctness
  change, not a one-liner.
- **It is not geometry aliasing.** The R3F `<EffectComposer>` defaults to
  `multisampling: 8` (wrapper default), so on `medium`/`high` the scene is drawn
  into an 8× MSAA HDR target. MSAA cannot touch a *shading* term — which is
  exactly why **only the shadows** look stepped. The owner's report is itself
  evidence for the shadow map.

### The two live candidates
**(a) The PCF kernel.** three r185 rewrote PCF:
`shadowmap_pars_fragment.glsl.js`, `SHADOWMAP_TYPE_PCF` branch — five
**Vogel-disk** taps, rotated per pixel by interleaved gradient noise, spread over
`radius = shadowRadius * texelSize`. `aimSun` writes
`light.shadow.radius = ART.light.shadowSoftness` (`TestLot.tsx:817`), which for
`diorama` is **2.4** (`artDirection.ts:497`) against `base` 1.0 and `voxel` 0.35.
Five stochastic taps over a 2.4-texel disk with **no temporal filter anywhere in
this renderer** is a dithered, banded edge — and the noise is keyed on
`gl_FragCoord`, so it sticks to the screen while the shadow moves under it.

**(b) Texel density at the zoom he plays at.** `aimSun` clamps the half-extent to
`Math.min(150, Math.max(26, reach * 0.85))`, quantised to 8 m
(`TestLot.tsx:797-798`), at `SHADOW_MAP = 2048` (`TestLot.tsx:731`). The default
play view is `HOME_DISTANCE = |(16, 12.5, 16)| ≈ 25.9 m`
(`CameraRig.tsx:47-49`), so `reach ≈ 26` → half-extent 24 m → **texel 2.34 cm**.
Because of the `26` floor **the texel never gets finer than that however far you
zoom in**, while at `CAMERA_LIMITS.minDistance = 6` (`CameraRig.tsx:17`) a screen
pixel covers about 0.6 cm: one shadow texel is then ~4 screen pixels, and more
once the sun's elevation stretches its footprint along the ground. Stair steps at
that scale are arithmetic. (Town-wide is fine: half-extent 152 → 14.8 cm texel
against ~20 cm per pixel.)

HANDOFF's "4.4 cm at street range" does not match the code as it stands — worth
re-deriving rather than quoting.

### The measurement, before the change
One line printed at the moment of the photograph, from the live scene
(`window.__simperPerf.gl()` and `cameraHolder.scene`,
`apps/game/src/renderProfile.ts:186-270`): `gl.shadowMap.type`,
`shadow.mapSize`, `shadow.radius`, `shadow.intensity`,
`shadow.camera.{left,right,near,far}`, the derived texel in metres, and
metres-per-screen-pixel at the camera's ground focus. Then photograph a doorstep
at 09:00 at the home zoom **and** at the closest zoom, `?art=diorama`, `medium`.

- Steps that stay the same size **in metres** as you zoom → texels (b).
- A band that sizzles at a constant few **pixels** wide → the kernel (a).

### The change, per file
1. **`packages/renderer/src/TestLot.tsx` — move `shadow.radius` and
   `shadow.intensity` out of the frame loop.** They are constants from `ART`
   written 60 times a second at `TestLot.tsx:817-818`; they belong on the
   `<directionalLight>` JSX as `shadow-radius` / `shadow-intensity` beside
   `shadow-bias` and `shadow-normalBias` (`TestLot.tsx:723-724`). **This is what
   makes the experiment possible at all** — today anything you poke from the
   console is overwritten on the next frame. Ships on its own, no behaviour
   change.
2. Then, whichever the photograph says:
   - **(a)** `DIORAMA.light.shadowSoftness` 2.4 → the ladder {0.8, 1.2, 1.8}.
     Per-treatment token; `base`/`voxel`/`flat` untouched.
   - **(b)** either `SHADOW_MAP` 2048 → 4096 (stage K measured map size at about
     1 ms of a ~13 ms frame; 4096² depth is ~67 MB of VRAM — re-measure, do not
     assume), or lower the `26` floor. **The floor is not arbitrary:** the
     lateral box must contain the *casters* whose shadows fall on screen, not
     just the visible ground, so it needs the on-screen radius plus the longest
     shadow (an 8 m house at ~38° elevation casts ~10 m). Below about 18-20 m you
     start clipping casters and a house stops shadowing the street you are
     looking at. Resolution is the safer lever at close zoom.
   - Making the map size preset-dependent means the renderer knowing the preset.
     Do it the way `Rig` reads `initialZoom` (`App.tsx:484`): a lazy
     `useState(() => useGameStore.getState().graphics)` — `graphics` is the
     `<Canvas key>`, so the subtree remounts on a change and a subscription would
     buy nothing.

### The failure mode this track must catch
GOTCHAS, "Rendering", first bullet, and HANDOFF stage Z: a previous attempt at
this light **removed every shadow in the game** while every piece of
introspection reported a correct shadow camera. The cause was
**`shadow.camera.far`**, derived at `TestLot.tsx:808` as
`SUN_DISTANCE + quantised * 2.2`.

**Introspection will not catch it. Two gates on every step of this track:**
1. **Photograph the origin at 09:00, at the home zoom, before and after.** A
   shadow on the grass or the step is not done.
2. **Count.** With the shadow pass on and off (`window.__simperPerf.noShadows()`
   / `getRenderStats().calls`), the town-wide delta is ~90-100 draw calls
   (stage Z: 594 → 690). If the delta collapses, `far` is the first suspect,
   before the ortho box, before the target.

Also: `shadow.mapSize.set()` alone does nothing to an already-allocated map —
`light.shadow.map.dispose(); light.shadow.map = null` is what forces the
reallocation. And `left/right/top/bottom` need
`shadow.camera.updateProjectionMatrix()` (GOTCHAS); `aimSun` already does it
inside the quantisation guard.

---

## Files another agent is holding — expected conflicts

| file | held by | overlap |
| --- | --- | --- |
| `packages/renderer/src/artDirection.ts` | **lawns agent** — verified by `git diff`: adds `nightDesaturation` to `AtmosphereTokens` and to all four `atmosphere` blocks | **Real.** These edits are `TONE_MAPPING` (top of file) and the `post`/`light` blocks. Different hunks, same file — rebase, never merge blind, and re-read all four treatments afterwards to be sure no token was lost. |
| `packages/renderer/src/TestLot.tsx` | **lawns agent** (terrain) — its hunks are in `Terrain`/`Trees`/`LotScene`, lines 32-431 | Distant: these edits are `Atmosphere` (602-728) and `aimSun` (764-819). Same file, so still a rebase. |
| `apps/game/src/App.tsx` | **orders agent** — hunks in `AlertsBridge` and `Game` | Distant: the only possible edit is `GameCanvas` (507-539), and only if `low` gets a composer. |
| `packages/renderer/src/Effects.tsx` | **nobody** | Free. Most of the work lands here. |
| `packages/ui/src/SettingsPanel.tsx` | **orders agent** (`packages/ui/*`) | Only if step C5 re-words what `low` is. Defer or hand it to them. |
| `tools/screenshots/art.mjs` | nobody | Free. |

This plan runs **after** those three land.

---

## How it is verified

Global, from stage K's method and the house rules:
- Every performance number: **idle machine**, paired, alternating arms **inside
  one page**, camera asserted at (117.6, 92.4, 117.6) for town-wide,
  `gl.getPixelRatio()` printed per arm. `getRenderStats()` draw calls and the
  visible-mesh census are the deterministic numbers; fps is pass/fail against 50.
- Every look change: photographed and **looked at**, four views, via
  `node tools/screenshots/art.mjs`. `medium` + `diorama` is the arm that decides;
  `base`, `voxel`, `flat` only have to not regress.
- `pnpm check` green. `m8-perf --workers=1` and `m1-perf` green, run alone.
  **`m3-build > delete tool` is a known red on the control** (stage Z verified it
  by stashing) — do not chase it.
- HANDOFF / BACKLOG / GOTCHAS updated; the `PCFSoftShadowMap`-is-gone finding and
  the `CINEON`-alias finding both belong in GOTCHAS whatever else ships.

---

## Steps — each one agent, three independently shippable tracks

**Track C — colour (`low` washed out). Ships first; A and B are judged after C1.**

1. **C1 · Fix the tone-mapping table.** Correct the `post` column in
   `artDirection.ts:134-138` to 6/7/8. Rewrite the comment around the real trap
   (`CINEON` and `OPTIMIZED_CINEON` are the same value). Add
   `packages/renderer/src/artDirection.test.ts` asserting both columns against
   `postprocessing`'s `ToneMappingMode` and three's constants; add
   `postprocessing@6.39.3` to `packages/renderer` devDependencies. **No browser,
   no GPU, no quiet machine** — `pnpm check` is the whole verification. Ships
   alone.
2. **C2 · Photograph what C1 did.** Quiet machine.
   `node tools/screenshots/art.mjs base voxel diorama flat` at
   `SIMPER_ART_PRESET=high` and again at `medium`, plus the same four views with
   `DIORAMA.post.toneMapping` set to `'neutral'`. Put diorama-AgX beside
   diorama-Neutral in front of the owner and say plainly: *the picture you
   approved was Neutral; the token says AgX; which do you want?* Do not pick.
   Report `voxel` and `flat` separately — they had no tone mapping at all before
   C1 and will have moved a long way.
3. **C3 · `low` vs `medium`, same camera, same clock, after the curve is
   agreed.** One paired photo set. If `low` still reads washed out, measure
   whether a grade-only composer (`<N8AO>`, `<SMAA>` and `<TiltShift2>` all
   omitted) is free on the owner's card — paired, idle, camera asserted,
   `gl.getPixelRatio()` printed — and **only then** decide between giving `low`
   the grade and re-wording what `low` is. Keep `effectsOn === false` under
   software GL either way.

**Track B — jagged shadow edges. B1 can ship the moment C1 has landed.**

4. **B1 · Take the two constants out of the frame loop.** `TestLot.tsx`: delete
   the per-frame writes at 817-818 and put
   `shadow-radius={ART.light.shadowSoftness}` /
   `shadow-intensity={ART.light.shadowStrength}` on the `<directionalLight>`
   beside the bias props. Pure refactor; verified by the origin photograph plus
   the draw-call delta. Unblocks B2.
5. **B2 · Instrument and photograph.** Print the shadow line (type, mapSize,
   radius, intensity, ortho box, near/far, derived texel in metres,
   metres-per-screen-pixel at the ground focus). Photograph a doorstep at 09:00
   at the home zoom and at the closest zoom, `?art=diorama`, `medium`. Report
   which of (a) kernel and (b) texel density the pictures show. **Change nothing
   in this step.**
6. **B3 · The fix the photograph asked for**, from the menu in "The change, per
   file" above. Both gates on every iteration: the origin photograph, and the
   shadow-pass draw-call delta. Re-shoot all four treatments — `shadowSoftness`
   is per treatment but `SHADOW_MAP` and the half-extent floor are not.

**Track A — `high` too dark. Starts after C1; can run beside B.**

7. **A1 · Photograph the occlusion by itself.** `<N8AO renderMode={1}>` (AO on
   white) and `renderMode={3}` (split screen) at both zooms, 09:00 and 13:00,
   `?art=diorama`, `high`, camera asserted. Change nothing. The question this
   answers: is this contact shading or a wash?
8. **A2 · The ladder.** `DIORAMA.post.aoIntensity` {3.4, 2.2, 1.6} × `aoFalloff`
   (new token, replacing the literal `distanceFalloff={1}` in `Effects.tsx:109`)
   {1, 0.4, 0.2} × `aoPixelRadius` {42, 24, 16}, and `aoColor` lighter. Pick by
   looking, at the zoom he plays at. **Re-measure the frame cost of the arm you
   pick** — this is the one pass that costs — paired, idle, camera asserted.
   Default `aoFalloff` to 1 for `base`/`voxel`/`flat` so nothing else moves, and
   keep the `aoIntensity > 0` gate so `flat` still refuses the pass.
9. **A3 · If it is still too dark with the AO tamed**, say so and stop: a
   screen-space pass over the beauty buffer cannot be restricted to the ambient
   term without a custom `postprocessing` `Effect`. Put `high`-with-AO beside
   `high`-without in front of the owner, with the frame-time price, and let him
   choose.

---

## What the planning agent could not settle without a browser

- Which of the two aliasing causes dominates.
- Whether the AO is a wash or genuine crevice shading at his zoom.
- Whether stage K's "`low` is not faster than `medium`" still holds after stage Z
  added the sky dome, the subdivided ground and a town-wide shadow volume.
- Whether AgX or Neutral is what he actually wants — that last one is his call,
  not a measurement.
