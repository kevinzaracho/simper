# GOTCHAS

## A ghost that only redraws on mouse-move is a ghost you cannot aim

`rotateBuy` used to bump `buyRotation` and stop. The ghost read that number on
the next `moveBuyGhost`, so pressing R did nothing visible until the pointer
crossed into another grid cell. Any state a preview depends on has to redraw
the preview itself.

## Repositioning excludes the piece from its own collision check

`checkPlacement` takes an `exclude` entity for exactly this: without it, a
sofa being nudged half a metre collides with where it already stands and the
ghost is red everywhere. `moveObject` passes it; anything else that moves a
placed object must too.

## A chair is approached from behind

`standOffset` is where a sim stands to use a piece, in the piece's own frame.
For a chair it must point **away** from the seat: a dining chair faces its
table, so an offset in front of it is a spot inside the table, and the
pathfinder answers `no-path` to every seat in every dining room. This was
invisible until something made a sim want to sit down at a table.

The interior generator enforces the matching rule — a chair needs 0.6 m clear
behind it (`needsBack`) — and `reachability.test.ts` walks from each front door
to a chair in each house.

## Anything a sim can hold, they can hold forever

`Carrying` is only cleared when the meal is eaten or the sim stands up. Every
other way a chain can break — the chair was taken, a shift started, the player
gave another order — used to leave a plate in their hands permanently, and
cooking is refused while carrying. A working sim starved to death over two
sim-weeks that way. `tickMeals` repairs it every tick: find a table again, and
failing that eat standing up. **If you add another carried thing, give it the
same repair, or the same deadlock is waiting.**

## Turbo's cache will tell you the suite is green when it is not

`pnpm check` reported 20/20 immediately after the roster grew from ten
residents to fifty-one. The testkit tests had not run — they were served from
cache — and thirteen of them were broken. This has now happened twice on this
project. **When a change could plausibly break a package, run that package's
tests directly** (`cd packages/testkit && npx vitest run`) before believing the
summary.

## A test that names a resident is a test with a shelf life

The roll is dealt from the plan, so which house a job lands in changes whenever
the map does. `NPCS.findIndex(n => n.firstName === 'Yaya')` broke the moment
the village got its own padrón. Select by the property the test actually cares
about — a career, a role, the longest commute — and derive names from
`simWorld.simName()`.

## Nothing about a building is written by hand any more

Positions, rotations, doors, parking and now furniture are derived from
`packages/content/src/townPlan.ts` and `interiors.ts`, and both throw at import
rather than shipping a bad map. Three families of bug all came from typing
coordinates: a car parked inside the canteen, chairs with their backs to the
table, a computer inside a desk, and houses with no bed at all.

If you add a piece of furniture, add it to the equipment list — never to a
coordinate table. Two rules the generator enforces that are easy to break by
hand:

- **A quarter turn is `rotation % 2`, and 0 faces +z.** `boxOf` and the
  economy's placement check must agree or furniture overlaps only in one axis.
- **Standing room is part of a placement.** A piece records the spot its user
  stands on, and nothing may be put there. Without it a sofa ended up parked
  in front of a shower. A table and a rug record no such spot — reserving one
  for the table silently cost a household its fourth chair.

## A default that hides a failed lookup will hide it for months

`meshId: \`sign-${lotById(id)?.kind ?? 'store'}\`` flew a grocer's awning over
the plaza, because the plaza's lot is called `plaza` and not `venue-plaza`.
Prefer throwing over `??` when the fallback is not a real answer. — read before touching anything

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
- **`SimsView` filters `!dormant && !driving`** — if a sim "disappears"
  visually, check those flags before suspecting the renderer. `atWork` used to
  be in that list and was the single worst bug the game has shipped: walking to
  your own job deleted your sim for eight hours while their needs drained and
  their menu still worked. A shift is a real loop in a real room now
  (`tickShift`); **never put a game-state flag back in this filter** — if a sim
  should not be seen, it is because they are somewhere else, not because they
  are invisible where they stand.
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
- **There is one right-hand dock and one panel in it.** `rightPanel`
  (`'buy' | 'saves' | 'settings' | 'relationships' | 'schedule' | null`) is the
  whole of it; the `toggleX` actions are wrappers over `openDock`. This entry
  used to read "save/settings panels are mutually exclusive — if you add
  another top-right panel, extend the exclusivity in both store toggles", and
  then three more panels were added and not one of them did, so the agenda drew
  itself on top of the relationships list and neither toggle closed the other.
  A single value cannot be got wrong that way. **`buyMode` stays
  authoritative** — it also drives `BuyController`, the placement cursor and
  the ghost — and the dock mirrors it; opening any other panel turns it off,
  because a live placement ghost with its catalogue hidden is worse than a
  closed one.
- **Chrome buttons do not place themselves.** Every top-right toggle used to be
  `position: fixed` at a hand-typed `right:` offset declared inside the panel it
  opened, and two of them were given the same number — the save menu became
  unclickable and `m11-saves` failed both its tests. They live in `Toolbar`
  now, laid out by flexbox and composed in `App.tsx`. The suite could not see
  the bug because the offsets were tuned to English label widths and every spec
  ran in English; the Spanish labels overlapped their neighbours too.
- **Postprocessing**: auto-disabled on software GL (`isSoftwareRenderer`) AND
  gated to the 'high' preset. Headless CI is SwiftShader — never gate a test
  on effects being on.

## Ownership & navigation reachability

- **Nav obstacles are solid boxes, so recast builds walkable polygons on TOP of
  them** — the surface of the lake and the river, and every roof in town.
  `closestPoint` snaps onto those islands with ~0 lateral error, which made open
  water look clickable and queued walk orders no sim could ever complete.
  Proximity is not reachability: ask `findPath`, which already returns null when
  the route cannot reach the goal. [enforced: `store.ts` `reachablePoint`]
- **`placeObject(..., household)` takes `null` for public property, never
  `undefined`.** A default parameter treats an explicit `undefined` as "not
  supplied" and hands the object to the player's household — which quietly
  deeded every venue and gravestone to the player. [enforced:
  `testkit/household.test.ts`]
- **Autonomy must go through `mayUse()`.** The player's house holds the only
  furniture in the world, so any code path that scores objects without an
  ownership check sends the whole town in to sleep in the player's bed. The
  severe-temperature shelter instinct was a second such path — it sent every
  sim into `this.build`, which is the player's house.
- **`Guest` is an ECS component on purpose.** Per-sim state added to
  `SimWorldSave` needs a schema bump and a migration; a component serializes
  through the registry and old saves just load with nobody invited.
- **Anything that earns or spends must check the household first.**
  `this.funds` is the played household's wallet and there is exactly one of
  them, so every unguarded `this.funds +=` or `-=` bills the player for
  somebody else's life. This has now been three separate bugs: a neighbour's
  wage, an NPC officer's duty pay, and every meal a neighbour ate from a
  public fridge. Guard with `householdOf(sim) === PLAYER_HOUSEHOLD`.
  [enforced: `testkit/townLife.test.ts`]

## Buildings

- **A building's walls come from `buildingShell()` in core, and only from
  there.** Both the town navmesh and `TownView` call it. Two copies of that
  geometry is how you get a doorway drawn open and blocked on the mesh, or a
  wall you can see through and not walk through. Content owns where buildings
  are and how big; core owns what "a building with a door in it" means.
- **Wall slabs must be at least `WALL_THICKNESS` (0.9 m) thick.** The town
  navmesh voxelises at `cs: 0.35`; anything much thinner is not reliably
  blocked, and the wall exists in the data but not on the mesh.
- **An aisle narrower than ~1.05 m is not an aisle.** Same voxel size, the
  other way round: recast erodes one cell (0.35 m) around every obstacle, so
  two solid boxes with a 1.0 m gap between them leave 0.30 m of band — under
  one voxel — and it collapses to nothing. **Furniture spacing is a navmesh
  number, never a furniture number.** Twenty classroom desks spaced at
  `footprint + 0.65` produced **three desks a child could path to**, and a
  `standOffset` of 0.85 on a desk 1.15 deep put the child outside its own edge
  and inside the band. `ROW_AISLE` (1.25) and the desk's own offset are
  measured from the erosion band now. The generator's `overlaps(..., pad =
  0.05)` still permits two solid pieces five centimetres apart everywhere else,
  which is why 180 of the village's 575 pieces stand on floor nobody can reach
  (BACKLOG P1). [enforced for the classroom only: `testkit/lavatories.test.ts`]
- **Separation may push a walker sideways, never backwards.** `tickMovement`
  pulls a sim toward the next path vertex and `tickPersonalSpace` pushes bodies
  apart at `RADIUS` 0.62 — and for two sims walking at the *same* point those
  two are exactly equal and opposite, so both stop dead. Recast's funnel gives
  every path through a doorway the same jamb-corner vertex, which is how it
  happens: measured, seven sims 0.62 m apart to the centimetre with
  byte-identical coordinates for forty consecutive ticks, all still in phase
  `moving`, and three married couples doing it on their own doorsteps in the
  browser. It reads as a jammed doorway and has nothing to do with doorways —
  the school's is 1.9 m of walkable width. A walking body now keeps only the
  part of the push square to its heading (`giveWay`), and when there is none —
  dead ahead, dead astern — takes a step to its own left or right instead; the
  hand is fixed, so a pair always separates and no dice are rolled. **If you
  ever restore a push that opposes the heading, the village freezes at its
  doors again.** [enforced: `testkit/personalSpace.test.ts > two sims walking
  at the same spot do not deadlock on it`, and `crowding.test.ts`]
- **Applying separation pair by pair is load-bearing.** Accumulating every
  pair's push and applying it once per body at the end looks tidier and breaks
  the worst case: fifty-two sims on the identical square centimetre have no
  line between them, and the deterministic tie-break only works because each
  pair sees where the pairs before it have already moved everybody to. Summed,
  the opposing pushes cancel to zero and the pile never separates.
  [enforced: `testkit/personalSpace.test.ts > sims stacked on one another`]
- **Venue furniture is a nav obstacle.** Keep interiors sparse and against the
  back wall — a shop furnished to taste is a shop nobody can walk into.
  [enforced: `testkit/interiors.test.ts`]
- **…but only in the app.** `createTownScenario` builds its town mesh from
  `townNavObstacles(TOWN)` alone, while `buildRuntime` adds
  `liveNavObstacles(simWorld)` — the furniture. So an interior that is
  unwalkable in the real game can be perfectly green headless. Anything that
  adds furniture to a venue has to be looked at in a browser.
- **A workplace needs a lavatory, and it is not decoration.** `tickShift`
  hands the tick back to autonomy whenever a worker's need drops below
  `SHIFT_BREAK_NEED`, and autonomy can only act on what is in the building. A
  workshop with no toilet and nowhere to sit is a nine-hour shift nobody can
  survive without walking home. [enforced: `content/interiors.test.ts`]

## Rendering

- **Wall segments are exactly 1.0 long and butt-jointed.** They were 1.1 on a
  1.0 grid, so every neighbouring pair overlapped by 10 cm — two coplanar boxes
  fighting for the same pixels, visible as flicker along every wall and around
  every door and window. Corners are closed by de-duplicated `WallPosts`, never
  by overlapping geometry. Stacking two posts in one spot re-creates the bug.
- **Weather particles follow the camera's ground focus.** A volume parked at the
  world origin only ever rains over the player's lot; anywhere else in the
  ±130 m town it rains audibly and invisibly. Frustum culling is off there
  because the bounding sphere is computed once while positions are rewritten
  every frame.
- **The atmosphere is eased in the frame loop, not derived from props.**
  `hourOfDay` arrives in 0.15 s steps and jumps outright on any weather change
  or debug clock move, so declarative sky/fog/lights snapped. Anything new that
  reacts to the clock belongs in `Atmosphere`, not in fresh JSX props.
- **Doorways separate rooms for lighting.** `roomsOf` treats every wall as a
  boundary including doors — light does not pour through a doorway, and
  treating doors as passable merges the bathroom into the living room and
  leaves it dark.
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

- **New content fails the coverage tests until it is finished, on purpose.**
  A new object, career, moodlet or venue must have a Spanish entry
  (`apps/game/src/i18n-content.test.ts`) and a sound
  (`apps/game/src/sound.test.ts`). Both were added because things shipped
  without them and nobody noticed: whole panels in English, and "Binge
  Streamflix" keyed under `binge` when its id is `watch-stream`, so the longest
  activity in the game played in silence for a release.
- **Don't assert on a `CarTrip` component from a polling loop.** A car covers
  44 m per tick, so a cross-town drive is over in two ticks and any practical
  poll lands either side of it. Assert on what it leaves behind: the car
  moved, it recorded `parkedAt`, the tank went down.
- **Don't measure emergency timings on the wall clock.** Incidents roll on
  their own every couple of sim-hours, so an unrelated one resolving nearby
  makes "how long did that take" meaningless. Measure the scene's own
  `workLeft`.
- **A world coordinate in a spec is a fact with a shelf life, and so is the
  height you aim at.** `m8-town` clicked `(-48, 2, -38)` for a "Zimbo-Mart
  Supermarket": E1 redrew every lot from `townPlan.ts`, the supermarket became
  the General Store on the other side of the map, and that point is now inside
  the Village Office — so a menu opened with the wrong name in it and the spec
  said "menu never opened". The second half is newer: `y: 2` in the middle of a
  venue used to be empty air and is now a shop shelf, because E3/F3/G3
  furnished every building. Measured at the town zoom, `(22, 2, -41.5)` opens
  *Shop Shelving*, `(22, 0.2, -41.5)` opens the venue. **Aim at the floor or at
  the doorstep, and take the coordinates from the plan.**
- **Playwright viewport must be set AFTER `...devices['Desktop Chrome']`**
  in `apps/game/playwright.config.ts` — the spread resets it to 1280×720 and
  all viewport-relative clicks land wrong.
- **Perf specs (`m1-perf`, `m8-perf`) must run headed** (SwiftShader fps is
  meaningless) and are flaky when run in parallel with each other (two headed
  GPU contexts starve each other). Full-suite runs usually pass with
  workers:2 by scheduling luck; when verifying perf specifically, run them
  with `--workers=1`.
- **`--workers=1` is not serial if you start a second browser.** The suite
  reuses the `:5199` dev server (`reuseExistingServer`), so a second
  `npx playwright test` — or a "quick" one-off spec run — while a suite is going
  puts two headed GPU contexts on the same machine, which is the flakiness the
  P1 above describes. One run reported 14 failures across six unrelated specs
  for exactly that reason; re-run alone, the same specs passed but for the one
  test that was already open. **Nothing else may hold a browser while you are
  judging the suite**, and deleting a spec file mid-run counts as a failure of
  that spec.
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

## Performance

- **Check that the measurement measures what it says.** `m8-perf.spec.ts`
  zoomed out with `page.mouse.wheel(0, 3000)` and asserted on "the whole town
  view". Measured, that moved the camera eighty centimetres — from
  `(16, 13, 16)` to `(16.8, 13.7, 16.8)`. Every frame-rate number this project
  recorded before 2026-08-05 is a close-up of the player's lot under a
  town-wide label. Drive the zoom through `setCameraZoom(0)`, the same store
  action the camera bar's slider uses.
- **A distance cull is only a LOD if the camera moves.** `CulledObject` and the
  `Character` stand-in both measure distance from the camera *position*, and
  in the view they were written for the camera had not moved, so they culled
  nothing: 733 visible object meshes town-wide. The test must be 3-D — height
  is most of the distance when you are looking down at a village.
- **`gl.info` auto-resets at the top of every `render()`, and a frame is three
  of them** (shadow, scene, postprocessing). Read from outside the loop it
  reports the last pass: one fullscreen triangle. `SimDriver` sets
  `autoReset = false` and resets once a frame so `getRenderStats` is the
  frame's total.
- **Ambient occlusion is the most expensive thing the renderer does.** On the
  owner's RX 550, town-wide: `high` 2 fps, `medium` 12, `low` 19 — six times
  the frame time for one screen-space pass, on a scene of 432 draw calls. Do
  not optimise geometry before checking whether the pass is the cost.
- **Frame rate on this host is worth a factor of two.** Identical builds
  measured 19 and 11 fps in consecutive runs, and unmodified `main` measured 3
  where the notes claimed 33. Draw calls and the visible-mesh census are
  deterministic; fps is not. Conclude from the former.
- **Measure before you optimise; the file you are reading can be wrong.**
  HANDOFF carried "52 sims took the town view from ~55 fps to 33, so stop
  ticking sims nobody can see" for a fortnight and it was believed. Measured,
  the sims are worth three frames. It is E3's **517 placed objects**: with the
  whole map in frame nothing falls outside the frustum, so every wardrobe in
  every bedroom in the village is drawn, and drawn again into the shadow map.
- **Cull by toggling `visible` inside one shared `useFrame`, never by React
  state.** Re-rendering five hundred groups as the camera moves costs more than
  the draw calls it saves. `CulledObject` (views.tsx, 46 m) and the stand-in
  body (Character.tsx, 32 m) both work this way. An invisible object is skipped
  by the shadow pass too, which is half the win.
- **A per-frame `new Vector3()` is 52 allocations a frame.** `Character.tsx`
  keeps one module-level scratch vector for the distance test.

## Animation

- **A pose is one word for a body doing two things.** `getPose` names the
  posture, so a sim at the dinner table sat with their arms at their sides.
  `getAnimation` returns a posture (from `current`, the action that owns the
  body) and an activity (from `companion`, the one that owns the attention).
  Add `activity` to an interaction; `pose` still drives the legs.
- **Holding something must not override what the hands are doing.** Drawing
  `carrying` unconditionally rendered a sim eating dinner as a sim ferrying a
  plate. It only wins when the activity would otherwise be `none`.
- **Sitting drops the root by 0.2 m.** Anything positioned in torso space —
  a held plate, a prop — is then below a 0.755 m tabletop, i.e. inside the
  furniture. `HeldProp` takes a `seated` flag for exactly this.
- **The knee is load-bearing.** Without it a seated sim's legs go straight
  through the table; `POSTURES.sitting` folds the hip forward and the knee back
  by nearly the same amount, and `clips.test.ts` holds that pair.

## Emergencies and second roles

- **`atWork = false` is not "off shift".** Pulling a responder out of the
  station used to set it, and `tickCareers` then skipped them for the rest of
  the day because `lastWorkedDay` already said they had been in: they stayed
  out and were never paid. `OnCall` carries `wasAtWork` and walks them back.
- **Being on a call switches autonomy off, so it must have a ceiling.** Two
  overlapping incidents held a volunteer at a scene indefinitely — through
  dinner, through bed, and eventually into the starvation clock.
  `maxCallMinutes` sends them home and `restUntilMinutes` keeps the next tick
  from calling them straight back.
- **Stand-down is a recomputation, not a message.** A responder is released
  when no live scene still wants them, so two fires at once cannot strand
  somebody at the second because the first went out.
- **A test that stands somebody on a fire is not deterministic by default.**
  The dice roll their own incidents every two sim-hours; a stray second one is
  correct behaviour and makes "after three hours they are home" a coin toss.
  Pass `randomIncidents: false` to `createTownScenario`.

## Test budgets

- **`career.test.ts` is the longest test in the repo and its wall-clock is the
  host's.** The same commit measures 89 s idle and 152 s with a browser suite
  running beside it. Its timeout is 420 s for that reason. If it fails with
  *"hunger collapsed"* that is the balance margin BACKLOG warns about and is a
  real signal; if it fails with *"Test timed out"* it is the machine.
