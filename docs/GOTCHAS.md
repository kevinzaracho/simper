# GOTCHAS — read before touching anything

Non-obvious couplings and landmines, learned the hard way. Format: what →
why → what to do. `[enforced]` = a test/lint rule guards it; `[TODO-guard]` =
no cheap enforcement yet, tread carefully.

## Simulation core

- **System order in `SimWorld` constructor is load-bearing.** clock before
  needs; movement before actions; mortality before funerals; moodlets/autonomy
  last. Reordering "for readability" changes behavior (e.g. autonomy must see
  post-decay needs). [TODO-guard: no test asserts the order]
- **Component renames break saves.** `world.serialize()` keys stores by
  component NAME via `componentRegistry`; renaming `defineComponent('X')`
  orphans old saves. Add a save migration when renaming. [enforced partially:
  `packages/testkit/src/saveMigration.test.ts` fails if the committed v0
  fixture stops loading]
- **Any new component MUST go through `defineComponent`** or it silently
  won't survive save/load (hydrate only knows the registry).
- **`SimWorld.restore()` assumes identical construction options** (catalog,
  moodlets, careers, funeralSpots…). Loading a save into a world built with a
  smaller catalog throws or silently drops objects. The app always builds the
  full-town world, so this only bites in tests — build scenario, then restore.
- **`bury()` needs `'gravestone'` in the catalog** — silently no grave if a
  test scenario passes a trimmed catalog. Cemetery plots are round-robin
  (`gravesPlaced % plots.length`): after 12 deaths graves overlap (BACKLOG).
- **`deathEnabled` defaults true.** Any harness that starves/freezes a sim
  for days (billing tests, AFK scenarios) must pass `deathEnabled: false` to
  `createStarterScenario` or the sim dies mid-assert. This broke
  `career.test.ts` ("unpaid bills") the day mortality landed.
- **Clock uses float minutes** — exact-time math needs the EPSILON (1e-6)
  pattern already in `clock` floor computations. In E2E never assert exact
  clock text while the game runs: `setSpeed(0)` first, use `setTimeOfDay(h)`
  for exact values (boot alone costs ~2 sim-minutes).
- **Seeded RNG discipline**: all sim randomness via `Rng` (forked per
  subsystem, state saved in `SimWorldSave.rngState`). `Math.random()` in sim
  logic breaks determinism AND save/load repro. Renderer-only visual jitter
  (WeatherParticles) uses local LCGs on purpose — that's fine.
- **`setSeason`-style debug clock jumps re-roll weather.** `setWeather()`
  resets `lastWeatherRollMinutes` so a forced weather isn't instantly
  overridden; any new debug that jumps `clock.totalMinutes` must do the same.
- **Social pathing uses `stopShort()`** (trims 0.75 m off the last segment)
  because plain `path.pop()` stalled 2-point paths when the target moved.
  Don't "simplify" it back.

## Navigation

- **Vehicles are excluded from nav obstacles** (`liveNavObstacles` filters
  `category === 'vehicles'`): a car parked as an obstacle blocks the path to
  itself and no one can ever board. Walkable objects (rugs) also skip
  collision/obstacles.
- **Venue/NPC doors must sit ~2 m off building faces.** The navmesh erosion
  band (walkableRadius) makes flush doors unreachable — sims path forever.
  Town data in `content/src/town.ts` already has the nudge; keep it when
  adding venues.
- **Stairwell geometry is deliberately weird**: ramps widened ±0.3 m
  nav-only, `walkableRadius: 1` cell (not 2). Both were required to defeat a
  navmesh pinch at the stairwell; "cleaning up" either strands sims upstairs.
  Door lintels are passable (2.1 m), window sills block — in
  `nav/src/lotNavMesh.ts` geometry builder.
- **Navmesh rebuilds are synchronous WASM** → they would freeze the main
  thread mid-drag. `scheduleNavRebuild()` debounces 250 ms and serializes; in
  build mode rebuilds are deferred until mode exit (`afterBuildEdit`,
  store.ts). Both meshes (home + town) must rebuild together or they disagree
  about walls.
- **`CompositeNav` stitches at the gate `{x:0.5, z:12}`** — also the carpool
  spot. Moving the front gate means updating both.

## App / bridge

- **The Zustand store is the only sim↔React bridge.** Sync is throttled
  (0.15 s) in `SimDriver`. Never put per-frame data (positions) in the store —
  views read the ECS directly inside `useFrame`. Putting positions in React
  state was the difference between 60 fps and slideshow.
- **`SimsView` filters `!dormant && !atWork && !driving`** — if a sim
  "disappears" visually, check those flags before suspecting the renderer.
- **`game.ts` runs at import in Node (vitest)** — anything touching `window`
  must stay behind `typeof window !== 'undefined'` / `import.meta.env.DEV`.
- **The debug API (`window.__simper`) is dev-only.** Prod smoke tests must
  drive the real UI. `runMinutes` is capped at 3 sim-days; `focusCamera`
  needs `cameraHolder.controls`, which SimDriver sets per-frame → returns
  false before the canvas mounts.
- **Autosave fires from SimDriver's sync** when `hourOfDay ≥ 3 && day >
  lastAutosaveDay(ref, starts 0)` — after loading a day-N save it autosaves
  once immediately. Intentional (fresh autosave after load), don't "fix".
- **Graphics preset changes remount the Canvas** (`key={graphics}`) — R3F
  doesn't reliably re-apply `shadows` live. Anything holding refs into the
  old GL context must re-acquire (cameraHolder does, via useFrame).
- **Save/settings panels are mutually exclusive** (their fixed positions
  overlap). If you add another top-right panel, extend the exclusivity in
  both store toggles.
- **Postprocessing**: auto-disabled on software GL (`isSoftwareRenderer`) AND
  gated to the 'high' preset. Headless CI is SwiftShader — never gate a test
  on effects being on.

## Rendering

- **Invisible click-catchers must use `transparent opacity={0}`**, never
  `material.visible={false}` (visible=false skips raycast entirely). The
  ground catcher sits at y 0.03 (above the dirt path mesh, which otherwise
  eats clicks).
- **Upper-floor slab clicks must `stopPropagation()`** (BuildView slab
  onClick) or the ray continues to the ground catcher and queues a second
  GO_HERE to the ground floor — sim walks up, then immediately back down.
- **R3F v9 JSX types need a side-effect `import '@react-three/fiber'`** in
  renderer files or `<mesh>` etc. fail typecheck.
- **New object bases need a mesh case** in `renderer/src/ObjectMesh.tsx`
  keyed by `meshId` (tiers/tints share the base meshId) — otherwise they
  render as the fallback purple box, which is deliberately ugly so you notice.

## Tests

- **Playwright viewport must be set AFTER `...devices['Desktop Chrome']`**
  in `apps/game/playwright.config.ts` — the spread resets it to 1280×720 and
  all viewport-relative clicks land wrong.
- **Perf specs (`m1-perf`, `m8-perf`) must run headed** (SwiftShader fps is
  meaningless) and are flaky when run in parallel with each other (two headed
  GPU contexts starve each other). Full-suite runs usually pass with
  workers:2 by scheduling luck; when verifying perf specifically, run them
  with `--workers=1`.
- **Long E2E must `setAutonomy(false)`** or free will hijacks the queue
  mid-test.
- **E2E clicks are viewport-relative and the camera has damping** — the
  existing retry-click helpers exist for that reason; reuse them.
- **vitest must not pick up Playwright specs**: `test.include` is limited to
  `src/**/*.test.{ts,tsx}` in each vitest config. Keep E2E under `e2e/`.
- **Regenerating the save fixture**: if `SimWorldSave` changes shape, bump
  `SAVE_SCHEMA_VERSION`, add a migration, and regenerate
  `packages/testkit/fixtures/save-v0.json` via a temporary test (see git
  history of `__genfixture.test.ts` in commit `28098ab`) — but keep the OLD
  fixture loading through migrations; that's the whole point of the test.
- **Starter lot has no computer** — tests needing `doomscroll` place
  `'computer'` manually (see `death.test.ts`).
- **`THREE.Clock` deprecation warning** in browser console is drei noise —
  benign, don't chase it.

## Toolchain

- **TypeScript is pinned to 5.9.x** — typescript-eslint rejects TS 7.
  `exactOptionalPropertyTypes` was removed repo-wide after repeated friction;
  don't reintroduce either without checking `pnpm check` across all packages.
- **Dependency direction is lint-enforced** (`eslint.config.js`
  `no-restricted-imports`): core/content/nav/save/procgen/testkit must not
  import react/three/zustand/renderer/ui. If eslint fails there, the fix is
  moving code, not silencing the rule. [enforced]
- **tsconfig lib quirks**: `save` and `audio` need `"DOM"` (IndexedDB /
  WebAudio types); `testkit` needs `"DOM"` + `types:["node"]` (it typechecks
  save's sources cross-package because package exports point at `.ts`).
- **Docker build needs `tsconfig.base.json` COPY'd** (vite transform resolves
  it). Compose uses port **8930** because 8080 collided with a local Adminer.
  nginx serves `/assets/` with `immutable` — never emit non-hashed files
  there.
- **`pnpm check`** = turbo typecheck+test then root `eslint .` — it's the
  single gate; run it after every change.
