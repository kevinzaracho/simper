# Changelog

All notable changes to SIMPER are documented here. Format loosely follows
[Keep a Changelog](https://keepachangelog.com/); milestones from SIMPER.md act as
release anchors.

## [1.0.0] — 2026-07-21

### M12 — Ship It

- Docker: multi-stage build (node 22 + pnpm → nginx:alpine) with gzip and
  immutable asset caching; `docker compose up` serves on port 8930.
- Production build code-split into react/three/recast/vendor chunks
  (~725 kB gzipped total); verified bootable via vite preview and from the
  container with a real browser.
- Lighthouse (desktop): performance 0.97, FCP/LCP 1.0 s, TBT 30 ms.
- README rewritten in English: feature tour with committed screenshots,
  architecture deep-dive (ECS/SimWorld, two-scale navmesh, sim-LOD, saves,
  testing philosophy), dev guide. MIT license added.
- `@simper/audio` now owns the synthesized soundscape (moved out of the app).

### M11 — Saves, Audio & Polish

- `@simper/save`: IndexedDB slot store (three manual slots + autosave) with
  lightweight meta rows for menus; v0 fixture save committed and exercised by
  a migration test; unknown schemas refuse to load.
- App: save/load through the UI with a "continue a life" list on the creation
  screen; nightly 03:00 autosave; loading a save rebuilds both navmeshes.
- Audio: fully synthesized WebAudio soundscape (UI blips, cash register,
  footsteps, rain/wind ambience beds) — no bundled assets, offline-pure;
  master/sfx/ambience volumes persisted.
- `@simper/ui`: SaveMenu and SettingsPanel (graphics presets low/medium/high,
  camera + cutaway, volume sliders, keybind reference); polished loading
  screen; React error boundary with reload.
- Graphics presets map to shadows/dpr/postprocessing; perf re-verified headed
  at ~60 fps on lot and town views.
- E2E: save→refresh→load continuity, autosave continue flow, audio unlock/
  volume persistence/ambience swap, live preset switch.

### M10 — Death & Consequences

- `@simper/core`: mortality system (starvation 36 h, freezing/overheating 4 h at
  extreme body temp), `killSim`/death events, funerals (next-day church service,
  cemetery burial, inscribed gravestones), mourning moodlets + loss memories for
  friends, game-over state when the played sim dies, `clearGameOver()`; full
  world serialization — ECS snapshot by component name (`componentRegistry`),
  `SimWorld.serialize()/restore()` covering clock, funds, groceries, billing,
  weather, relationships, funerals, graves, RNG state and build snapshot.
- `@simper/save`: real game saves — `captureSave`/`applySave` wrapping
  `SimWorldSave` with the player entity, schema v1 with a stepwise migration
  chain.
- `@simper/content`: gravestone object (Pay Respects), mourning/food-coma/
  brain-rot moodlets, risky lifestyle interactions (Midnight Feast, Doomscroll
  All Night), `funeralSpots(town)` — church door + 12 cemetery plots.
- `@simper/ui` + app: game-over overlay ("Move a new sim into town" — the town
  persists, the household restarts), gravestone mesh, cemetery decor headstones
  reshaped; debug hooks for death/funerals/camera focus and a synchronous
  `runMinutes` fast-forward for E2E.
- Headless ACs: death→funeral→gravestone; save/load mid-funeral safe; real
  starvation death raises game over; risky choices leave moodlets/skill marks.
  E2E: NPC funeral with the grave on camera; player death → new sim, same town.

### M9 — Playable Careers

- `@simper/core`: playable-career duty framework — duty scripts with goto /
  await-crime / arrest tasks, in-world shifts instead of rabbit-holes,
  criminal spawning with flee behavior, pursuit arrests (score, memories),
  results-based pay/performance/promotions; `triggerCrime()` for scripted
  events; per-movement speed factors.
- `@simper/content`: law-enforcement is playable — police duty script over the
  town (station, patrol stops, dispatch venues), hidden Arrest! social.
- `@simper/ui` + renderer: on-duty HUD (objective + arrests) and a pulsing
  objective beacon; criminals wear getaway black.
- Headless AC: the full shift arc; E2E plays it in-browser with the duty HUD.

### M8 — The Town

- `@simper/content`: Simperton — 12 venues (supermarket, diner, gas, church,
  cemetery, park, hospital, police, fire, school, offices, shops), road grid
  with a routing graph, river with two bridges, lake with a rowboat,
  streetlights, neighbor home lots; functional venue interactions (groceries,
  eat out, refuel, service, stroll) as data-driven defs; the Zoomer Hatchback.
- `@simper/core`: interaction costs and grocery consumption, household pantry,
  car trips (walk-to-car → road drive → walk-to-door) with fuel burn and a
  gas-station refuel special; drive-aware action queue and car movement system.
- `@simper/nav`: `RoadGraph` (dijkstra over road nodes) and `CompositeNav`
  (detailed lot mesh + coarse town mesh stitched at the front gate).
- `@simper/renderer`: `TownView` — roads with sidewalks and dashed lines,
  water, bridges, venue shells with lit signs, neighbor houses, instanced
  streetlights that come on at dusk, ambient traffic; car and venue meshes.
- App: venue menus with 🚗 drive variants, town-wide tree scatter, 340m
  terrain, wider camera range. E2E: the drive-shop-cook AC and a town-wide
  headed 60fps check.

### M7 — Weather, Seasons & Temperature

- `@simper/core`: seeded seasonal weather (clear/rain/snow/heatwave/fog, air
  temperature with diurnal curve, snow cover and wetness ground states), body
  temperature per sim (outfits, shelter, heaters/AC), hypothermia/heat moodlets
  and a survival instinct that sends sims indoors.
- `@simper/content`: weather balance, temperature moodlets, dresser outfit
  changes, Toastmaster space heater and Chillbox AC.
- `@simper/renderer`: seasonal grass/canopy palettes, snow overlay and wet
  ground, rain/snow particles, fog/rain/snow/heatwave sky+light grading.
- `@simper/ui`: weather badge (icon + °C) in the time bar.
- Headless AC (4 tests) + 2 E2E tests; four-season screenshot set for the README.

### M6 — Economy & Rabbit-Hole Jobs

- `@simper/core`: weekly billing (utilities + streaming + property tax on lot
  value) with overdue consequences — power cut blocks electronics, repo man
  seizes the most valuable object; rabbit-hole careers (carpool commute,
  off-screen shifts, mood-driven performance, promotions, missed-shift
  penalties); minimal skills (xp per interaction, including negative rot);
  `special` interaction hooks (find-job, pay-bills) and service-gated
  interactions.
- `@simper/content`: three career tracks × four levels, curbside mailbox,
  computer job hunting, TV news (logic rot + Brain-rot moodlet) and
  Streamflix binge channel, billing balance numbers.
- `@simper/ui`: funds, job title and bill chip in the time bar.
- App/E2E: job flow through the catalog + computer, mailbox bill paying.
- Headless AC: two working sim-weeks stay financially afloat; the full
  unpaid-bill consequence chain is unit-proven.

### M5 — Other People

- `@simper/core`: NPCs (home anchors, sleep/wake schedules, dormant off-lot
  regeneration), symmetric pair relationships (friendship/romance), data-driven
  social interactions with approach/chase, passive conversation partners,
  rng-rolled outcomes, friendship-gated menus, memories of key events
  (meeting, becoming friends, arguments, sparks), and autonomy that weighs
  socializing against object advertisements.
- `@simper/content`: six conversation types and the three starter neighbors
  (Mona, Gus, Rita) with distinct outfits and schedules.
- `@simper/renderer`: talking pose with gesticulation and a billboarded speech
  bubble; per-sim color customization.
- `@simper/ui`: relationship panel (friendship bars, romance hearts, memories).
- App: every awake sim renders live from the ECS; clicking a neighbor opens the
  social menu; E2E covers the full social loop and NPC daily movement.

### M4 — Buy Mode & Content Pipeline

- `@simper/core`: household funds (Zimbos), buy/sell with placement validation
  (collision vs objects and walls, wall-slot and surface-slot rules, bounds),
  use-based wear and depreciated resale; SimWorld now owns the BuildState.
- `@simper/content`: bulk-authoring pipeline — 32 base specs expand into 104
  catalog objects via quality tiers (budget/standard/deluxe scale price and
  effectiveness) and palette-swap tints; beds, baths, seating, surfaces,
  electronics (incl. a wall phone for M5), storage, lighting and decor.
- `@simper/renderer`: ~20 new procedural object meshes with tint support.
- `@simper/ui`: buy catalog (search, category chips, tier stars/filters, funds
  readout), sell menu.
- App: buy mode with pointer ghost (green/red validity ring, R rotates, Esc
  cancels), wall-edge snapping, live placed-object rendering from the ECS,
  nav rebuilds on purchase/sale. 3 E2E tests including exact funds math.
- Fixed: upper-slab clicks propagated through to the ground catcher, queueing a
  second go-here that immediately walked sims back downstairs.

### M3 — Build Mode

- `@simper/core`: `BuildState` on a 1m tile grid — wall runs, door/window openings,
  coverings, per-tile floor finishes, multi-floor slabs with support validation,
  1×4 stairs that cut their own stairwell and create landings; versioned snapshots.
- `@simper/nav`: multi-floor navmesh from build snapshots (walls with passable
  door lintels, blocking window sills, upper slabs, stair ramps); y-carrying
  paths; live `rebuild()`; stairwell corridors kept walkable (widened ramp
  geometry + 1-cell agent radius after a rasterization-erosion pinch bug).
- `@simper/renderer`: `BuildView` (walls with door/window framing per cutaway
  mode, finish-colored floors and slabs, stepped stairs, per-building
  clustered auto-roofs in gable/flat/none), build grid overlay.
- `@simper/ui`: `BuildBar` with tools, covering/finish swatches, floor switcher,
  cutaway cycle and roof style.
- App: build mode with drag-to-draw walls/floors (axis-locked drafts + previews),
  click tools for doors/windows/stairs/delete/repaint, paused-sim editing with
  deferred navmesh rebuild on exit, upper-floor go-here clicks. 4 new E2E tests
  including the two-storey AC.
- Starter house is now grid construction — the same systems the player uses.

### M2 — The Simper Lives

- `@simper/core`: full sim domain — needs with decay, conditional + timed moodlets,
  mood aggregation, per-sim action queues (moving/performing/abandoning phases,
  cancel with abandon transition, early-complete/interrupt rules), utility-AI
  autonomy over advertised interactions, Bossed Around pushback, typed event bus,
  `SimWorld` facade and a `PathFinder` port.
- `@simper/nav`: real recast-navigation navmesh (WASM, runs headless in Node and
  in-browser): door-gap routing, sealed-room detection, click snapping.
- `@simper/content`: balance numbers, 11 moodlets, 10 functional objects with
  interactions/advertisements, starter lot (walls, bathroom partition, placements).
- `@simper/renderer`: procedural articulated character with pose-blended walk/idle/
  sit/sleep/eat animations, 10 object meshes with state animation (fridge door,
  stove burners, TV screen, shower water, bed covers), data-driven cutaway house.
- `@simper/ui`: needs panel with mood + moodlet chips, action queue bar with
  cancel, interaction menu, character creation screen.
- App: async boot (navmesh build), creation flow, click-to-move, object menus,
  camera-projected E2E hooks. 12 Playwright tests incl. the cancel-mid-way AC.
- `@simper/testkit`: starter scenario + 3-sim-day autonomous survival acceptance
  test (proves sleeping/eating/hygiene loops on the real navmesh).

### M1 — Engine Core

- `@simper/core`: `FixedLoop` (fixed 20Hz timestep, pause/x1/x2/x3, interpolation
  alpha, capped catch-up), `SimClock` + calendar (day/season/year, epsilon-guarded
  boundaries), seeded `Rng` service (mulberry32 + independent forks).
- `@simper/content`: calendar balance — 1 real second = 1 sim minute at x1.
- `@simper/procgen`: deterministic `scatterPoints` (exclusion rects, min spacing).
- `@simper/renderer`: `CameraRig` (damped orbit/pan/zoom + orthographic toggle),
  keyframed day/night `computeSunState` (sun path, sky/fog/ambient color ramps),
  M1 test lot (terrain + path, procedural gabled house shell, instanced trees with
  per-instance canopy colors), lighting pass v1 (N8AO, SMAA, vignette, grading).
- `@simper/ui`: `TimeControls` (clock, calendar, speed buttons), `CameraToggle`,
  fps readout in `DebugHud`.
- App: `SimDriver` advances the loop from R3F frames and throttles Zustand
  snapshots; dev `window.__simper` hooks for tests; E2E covers speed controls,
  clock, day/night luminance, ortho toggle and a headed 60fps perf check.

### M0 — Bootstrap

- Monorepo scaffolded: pnpm workspaces + Turborepo, strict TypeScript, ESLint flat
  config + Prettier, `pnpm check` = typecheck + tests + lint.
- `@simper/core`: minimal custom ECS (entities, typed components, ordered systems,
  fixed-dt `tick`) running fully headless, plus canonical 20 ticks/s constants.
- Package skeletons with real seed logic + tests: content, nav, save, procgen,
  audio, testkit, renderer (palette tokens), ui (DebugHud).
- `apps/game`: Vite + R3F canvas with lit pastel bootstrap scene (soft shadows,
  OrbitControls) and a Zustand-bridged debug HUD showing live ECS ticks.
- Playwright E2E smoke test (boot, tick assertion, click, screenshot) and a
  standalone screenshot capture tool (`pnpm screenshot`).
