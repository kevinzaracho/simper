# SIMPER architecture deep-dive

Read this before touching anything non-trivial. File paths are the source of
truth; when this doc and the code disagree, the code wins — then fix the doc.

## The ECS (`packages/core/src/ecs.ts`)

Minimal, archetype-free. `defineComponent<T>(name)` returns a `ComponentType`
and registers it in `componentRegistry` (a `Map<string, ComponentType>`).
Component data lives in per-type `Map<Entity, T>` stores inside `World`.
`world.query(A, B, ...)` (overloads up to 4) iterates the smallest store and
probes the rest. `world.tick(dtMinutes)` runs registered systems in
registration order and increments `tickCount`.

Serialization: `world.serialize()` → `{ nextEntity, ticks, alive, stores }`
where `stores` is keyed by component **name**; `world.hydrate(snapshot)` looks
names up in `componentRegistry`. Consequence: renaming a component breaks old
saves (needs a migration), and a component that isn't created through
`defineComponent` silently won't survive save/load.

## SimWorld (`packages/core/src/sim/simWorld.ts`, ~1600 lines — the heart)

Wraps a `World` and registers every system in a **fixed order** (see the
constructor): clock → needs decay → movement → actions → NPC schedules →
careers → billing → weather → body temperature → cars → duty → mortality →
funerals → moodlets → autonomy. The order is load-bearing (see GOTCHAS).

Key subsystems:

- **Needs/moodlets/mood**: needs decay per-minute rates from
  `balance.ts`; moodlets are `{defId, weight, expiresAtMinutes}`; mood is a
  weighted sum clamped 0–100, used by autonomy scoring.
- **Action pipeline**: `ActionQueue` per sim holds `ActionInstance`s with
  phases `moving → performing` (plus abandoning). `queueInteraction` resolves
  the target object's `standOffset`, paths via the injected `PathFinder`, and
  ticks duration/per-minute effects while performing. Interaction "special"
  hooks (`find-job`, `pay-bills`, `shop-groceries`, `refuel`, `outfit-*`) are
  handled in the action-completion switch. Socials are paired actions: the
  initiator walks to the target (`stopShort()` trims the last 0.75 m), the
  target gets a passive `SOCIAL_PARTNER` action.
- **Autonomy**: when a sim is idle and free will is on, score every
  advertised interaction of every reachable object: need pressure × advertised
  value, minus distance cost, mood modifiers; pick the best above a threshold.
  Adding a new object with `advertised` values is all it takes to join AI.
- **NPCs**: spawn with `homeSpot`, `sleepHour`, `wakeHour`. Outside waking
  hours (or `atWork`) they are **dormant**: skipped by movement/needs systems,
  needs regenerate on schedule instead (sim-LOD — this is why the whole town
  is cheap).
- **Careers**: rabbit-hole by default (sim despawns to work, paycheck on
  return). `CareerDef.playable` + a duty script (content closure, e.g.
  `policeDutyScript(TOWN)`) turns a shift into in-world tasks (goto /
  await-crime / arrest). `triggerCrime()` spawns a fleeing criminal.
- **Billing**: bills issue every `periodDays`; unpaid → utilities cut after
  `cutoffDays` (power-requiring interactions fail with `no-power`) → repo man
  seizes objects after `repoDays`.
- **Weather/body temp**: seasonal weather rolls (seeded), `airTemp` +
  outfit + indoor/near-heater determines `BodyTemp` drift; |bodyTemp| ≥ 95
  long enough kills (mortality). Shelter instinct queues go-home when extreme.
- **Mortality/funerals**: `tickMortality` accumulates starving/freezing/
  overheating minutes (thresholds hardcoded there: starvation 36 h at
  hunger ≤ 0.5, temperature 4 h). `die()` collects mourners (|friendship|>10 →
  mourning moodlet + memory), schedules a funeral (service next day 10:00 at
  `funeralSpots.church`, burial 11:30 → gravestone with `inscription` at the
  next cemetery plot, round-robin). Player death sets `gameOver`.
- **Serialization**: `serialize()`/`restore()` → `SimWorldSave` = world
  snapshot + clock/funds/groceries/billing/weather/relationships/funerals/
  gameOver/gravesPlaced/rngState/build snapshot. Restore assumes the SimWorld
  was constructed with the same content options (catalog, moodlets, careers…).

## The Zustand bridge (`apps/game/src/store.ts` + `SimDriver.tsx`)

`SimDriver` lives INSIDE the R3F canvas. Each frame it advances `FixedLoop`
(fixed 200 ms sim ticks × speed multiplier) and every 0.15 s real time pushes
a throttled snapshot into the Zustand store (needs, queue, sims list, weather,
duty, billing, gameOver…). UI components subscribe to slices and dispatch
intents through store actions, which call into `rt()` (the singleton
`AppRuntime` from `game.ts`). Per-frame sim positions are read directly from
ECS components inside `views.tsx` `useFrame` — no React state per moving
object, so React renders only on the 0.15 s cadence.

`AppRuntime` (built async in `buildRuntime()`): SimWorld with full content
options, `CompositeNav`, venue entities, NPC spawns, tree scatter, debounced
`scheduleNavRebuild()`, `startSim`/`captureSlot`/`applySlot`, and (dev only)
`installDebugApi` → `window.__simper` used heavily by E2E.

## Navigation (`packages/nav`)

`LotNavMesh` builds a real recast navmesh from walls/openings/slabs/stairs
(from a `BuildSnapshot`) plus obstacle boxes. Fine details that took days to
get right: door lintels passable (2.1 m clearance), window sills block, stair
ramps widened ±0.3 m nav-only, `walkableRadius: 1` cell. Two instances at two
scales: home lot (cs 0.15, ±30) and town (cs 0.35, ±130), stitched by
`CompositeNav` at the front gate (x 0.5, z 12) — paths crossing the boundary
are planned per-mesh and joined. Cars use `RoadGraph` (dijkstra over
`TOWN.roadNodes/roadEdges`) with walk legs at both ends (drive stages
to-car → driving → to-door in `tickCars`).

Rebuilds: build-mode edits call `scheduleNavRebuild()` (debounced 250 ms,
rebuilds BOTH meshes, serialized with a queued flag). While build mode is
open, rebuilds are deferred to mode exit (`afterBuildEdit` in store.ts) —
the synchronous WASM rebuild would freeze the main thread mid-drag.

## Content pipeline (`packages/content`)

`bases.ts`: 32 `BaseObjectSpec`s. `pipeline.ts` `expandCatalog()` explodes
them into ~104 `ObjectDefinition`s: tiers (cheap ×0.5 price/×0.7 effect,
lux ×2.4/×1.4) and tint variants sharing a `meshId`. The renderer keys on
`meshId` (`ObjectMesh.tsx` switch) — new base object ⇒ add a mesh case or it
renders as the fallback purple box. All tunables in `balance.ts`; town layout
in `town.ts` (venues, roads, river, npcHomes, `crimeSpots`, `funeralSpots`,
`policeDutyScript`).

## Saves (`packages/save`)

`GameSave` = `{ schemaVersion, savedAtTick, player, sim: SimWorldSave }`.
`captureSave(simWorld, player)` / `applySave(simWorld, save)`;
`migrateSave` walks `MIGRATIONS` stepwise from the save's version to
`SAVE_SCHEMA_VERSION` (bump it + add a migration for any breaking change;
testkit's `saveMigration.test.ts` loads a committed v0 fixture —
`packages/testkit/fixtures/save-v0.json`). Slots: `slots.ts` IndexedDB store
(`simper-saves`/`slots`), records carry a `SlotMeta` so menus never
deserialize worlds. App flow: `runtime.captureSlot/applySlot` +
store `saveGame/loadGame`; nightly autosave at 03:00 fired from SimDriver.
Load rebuilds both navmeshes (build may differ).

## Testing model

Three layers, all real:

1. Unit tests inside each package (`vitest`).
2. `packages/testkit`: acceptance sims — the same SimWorld + real recast
   navmesh, running days of sim-time headless (survival, careers, billing,
   weather, police shift, death/funerals, save migration).
3. `apps/game/e2e`: Playwright driving the browser like a player through
   `bootGame()` + `window.__simper` debug hooks. Perf specs run **headed**
   (SwiftShader fps numbers are meaningless).
