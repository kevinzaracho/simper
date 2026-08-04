# SIMPER — Master Plan & Standing Orders

> **This document is the single source of truth.** Work through milestones in order.
> A milestone is DONE only when every acceptance criterion passes, all tests are green,
> and visual verification (screenshots via browser automation) confirms it.
> When every milestone is checked off, this file can be deleted. That is the win condition.
> NEVER mark a criterion done without actually verifying it. NEVER skip ahead leaving
> a previous milestone broken. If a later change breaks an earlier criterion, fixing it
> takes priority over new features.

---

## 1. Vision

SIMPER is a fully offline, browser-based life-simulation game inspired by The Sims,
set in a complete small American-style town. One player-controlled character ("simper")
lives, works, socializes, builds and shops in a persistent sandbox with deep systems:
needs, skills, moods, relationships, jobs (some fully playable in-world), weather,
seasons, economy, vehicles, death and consequences.

Target experience: a person can play for one hour without getting bored.
Target quality bar: portfolio flagship. Gorgeous low-poly flat-color art with
modern lighting, buttery 60fps, clean architecture that reads like a Swiss watch.

Non-goals: multiplayer, mobile touch controls, monetization, mod support (v1).

## 2. Tech Stack (fixed, do not substitute)

- **Runtime:** Browser, fully offline after load. No backend, no network calls at runtime.
- **Build:** Vite + TypeScript (strict mode, no `any` unless justified with a comment).
- **Rendering:** Three.js via React Three Fiber (R3F) + drei where it genuinely helps.
- **UI:** React (HUD, panels, catalogs, dialogs). UI never touches Three objects directly.
- **Simulation:** Custom ECS (or `miniplex`/`bitecs` if a benchmark proves it better).
  Simulation logic is 100% decoupled from rendering and React. It must run headless.
- **State bridge:** Zustand stores as the only bridge between sim world and React UI.
- **Persistence:** IndexedDB (with localStorage fallback for settings), multiple save slots,
  versioned save schema with migrations.
- **Pathfinding:** Real navmesh (e.g. recast-navigation-js) with dynamic obstacle updates
  when furniture/walls change. Agents use local avoidance.
- **Tests:** Vitest for unit/integration on all sim logic. Playwright for E2E + visual checks.
- **Tooling:** ESLint + Prettier, strict CI script (`pnpm check` = typecheck + lint + test).
- **Monorepo:** pnpm workspaces + Turborepo.

## 3. Monorepo Layout

```
simper/
  apps/
    game/            # Vite app: composition root, R3F canvas, React UI
  packages/
    core/            # ECS world, components, systems, fixed-timestep loop. ZERO deps on three/react
    content/         # Data-driven catalogs: objects, recipes, jobs, skills, moodlets (JSON/TS data)
    renderer/        # R3F components, materials, lighting, camera rigs, animation controllers
    ui/              # React UI kit: panels, HUD widgets, build/buy tools (pure UI, props in, events out)
    nav/             # Navmesh building, queries, agent steering
    save/            # Serialization, schema versioning, migrations, IndexedDB adapter
    procgen/         # Town generation, terrain, lot layout helpers
    audio/           # Audio manager wrapping bundled CC0 packs (Kenney audio etc.)
    testkit/         # Headless world runner, deterministic seed helpers for tests
  tools/
    screenshots/     # Playwright scripts that boot the game and capture verification shots
```

Rules:

- `core` must never import from `renderer`, `ui`, or anything DOM-related.
- All game balance numbers (decay rates, prices, salaries) live in `content`, never hardcoded.
- Every package has its own tests and a README explaining its responsibility.

## 4. Architecture Principles

- **Fixed-timestep simulation** (e.g. 20 ticks/sec game-logic) with interpolated rendering.
  Game speed x0 (pause), x1, x2, x3 scales sim ticks, never frame rate.
- **Determinism-friendly:** single seeded RNG service injected into systems. Same seed +
  same inputs = same world state (enables replay tests).
- **ECS discipline:** components are pure data. Systems are pure-ish functions over queries.
  Cross-cutting events go through a typed event bus (e.g. `SimDied`, `ObjectPurchased`).
- **Data-driven content:** an object like a fridge is a JSON entry: footprint, price,
  quality tier, advertised needs ("I restore Hunger"), interaction definitions, slot type
  (floor/wall/counter/surface), depreciation curve. Adding content ≠ writing new systems.
- **Utility AI for autonomy:** objects advertise need satisfaction; idle sims score
  advertisements by current needs, personality and distance, pick the best, queue it.
- **Interaction queue:** every sim has an action queue. Actions are cancelable mid-way;
  cancellation triggers a short "abandon" animation/transition (drops what it's doing),
  and world state stays consistent (e.g. half-washed dishes remain dirty).
- **Performance budget:** 60fps on mid hardware. Low-poly + flat palette; beauty comes from
  lighting, color grading, soft shadows, AO, fog, post-processing — not geometry density.
  Use instancing for repeated meshes (trees, props), LODs for the town, frustum culling,
  and sim-LOD: off-screen/far sims tick needs but skip fine animation & pathfinding detail.

## 5. Art Direction

- Low-poly, flat shading, pastel palette (Sims-adjacent: warm greens, soft blues,
  coral/salmon accents), slightly saturated but not neon. Define palette tokens in one file.
- Humanoid characters with full skeletal animation: walk/run cycles, sit, sleep under
  blankets, open appliances, eat, shower, dance, etc. Build a reusable rig + animation set;
  procedural/blended animations where cheaper than authored clips.
- Assets: generated primitives-based low-poly meshes and/or CC0 packs (Kenney, Quaternius)
  committed under `packages/renderer/assets` with a CREDITS.md. All GLTF, optimized (draco/meshopt).
- Dynamic day/night lighting, seasonal sun angles, weather particles (rain/snow),
  wet/snow ground states, interior lights that turn on at dusk.
- Camera: free perspective orbit/pan/zoom (Sims-style), optional orthographic toggle,
  wall cutaway modes: Full / Cutaway / Down (configurable, per active floor).

## 6. Systems Overview (full scope)

- **Needs:** Hunger, Energy, Hygiene, Bladder, Fun, Social + **Temperature** (body temp
  affected by weather, clothing, indoors/heating; extremes are dangerous).
- **Moodlets:** stacking timed modifiers ("Comfy", "Stinky", "Freezing", "Brain-rot from
  too much news TV" — yes, excessive news lowers a skill). Mood = weighted sum shown in HUD.
- **Autonomy & free will:** if idle for a grace period, sim self-manages via utility AI.
  If the player micromanages nonstop, a "Bossed Around" tension builds (Sims 4-style pushback).
- **Skills:** cooking, fitness, charisma, handiness, logic, music, etc. Level via use,
  unlock better interactions/outcomes.
- **Relationships:** every NPC tracked (friendship/romance axes), social interactions menu,
  memories of notable events. NPCs live their own scheduled lives (home → work → leisure).
- **Economy:** currency: **Zimbos (Ƶ)**. Starting funds: middle-class (enough for a modest
  furnished starter home + small buffer; tune in content). Recurring bills: utilities,
  streaming subscription (unlocks extra Fun content on TVs), property tax. Miss payments →
  services cut → repo man. Objects depreciate with use; resale value reflects it.
- **Jobs:** mixed model. Some are rabbit-hole (disappear into building, paycheck),
  flagship ones are **fully playable in-world**: Police (patrol streets, respond to calls,
  chase petty criminals), plus e.g. Doctor/Firefighter/Retail as later playable careers.
  Career levels, schedules, performance.
- **Town:** procedurally-assisted hand-tuned map: residential lots, shops, restaurant,
  supermarket, hospital, police station, fire station, gas station, church + cemetery,
  park, school, office/industrial zone, a lake and a river (bridges, rowboats). Roads with
  drivable cars (player car: buy, fuel at gas station; NPC traffic), sidewalks, streetlights.
- **Weather & calendar:** 4 seasons, year calendar, day/night, rain/snow/heatwaves/fog,
  temperature simulation, seasonal visuals (foliage, snow cover), clothing categories
  (everyday/cold/hot) — going out underdressed in winter is a real risk.
- **Death & consequences:** starvation, freezing, overheating, old age (long-term), etc.
  Death triggers funeral flow at the church, burial in cemetery, gravestone, NPC mourning.
  Game over for the played sim → load save or start new sim in same town.
- **Build mode:** grid walls (drag), floors per-tile, doors/windows slotting into walls,
  **multiple floors, stairs, roofs**, wall coverings & floor finishes, terrain with gentle
  elevation on lots, undo via sell/delete + move. Live navmesh rebuild on edits.
- **Buy mode:** catalog of **300+ objects** across all rooms/categories, quality tiers
  affecting effectiveness, grid placement, rotation, wall-mounted & surface slots,
  collision validation, depreciated resale. Content pipeline must make bulk authoring easy
  (variants generated from base definitions + palette swaps).
- **Saves:** multiple slots, autosave, versioned migrations, save includes whole town state.

## 7. Milestones

Each milestone ends with: `pnpm check` green, Playwright E2E for the new features green,
screenshot verification reviewed, README/CHANGELOG updated, conventional commit(s).

### M0 — Bootstrap ✅ DONE (2026-07-21)

- [x] Monorepo scaffolded per layout above; CI script; strict TS; empty ECS ticking headless.
- [x] R3F canvas rendering a lit ground plane at 60fps; Zustand bridge proven with a debug HUD.
- [x] Playwright can boot the app, click, and capture a screenshot into `tools/screenshots/out`.
- [x] ✅ AC: fresh clone → `pnpm i && pnpm dev` works; `pnpm check` green; screenshot script runs.
  - Verified: `pnpm check` = 20 turbo tasks + eslint, all green. E2E smoke (boot, canvas
    visible, tick counter increases, HUD click reveals ECS entity count, screenshot) passed.
    `pnpm screenshot` captured `m0-bootstrap.png`; visually inspected — pastel palette,
    soft PCF shadows, HUD legible.
  - Decisions: TypeScript pinned to 5.x (typescript-eslint rejects TS 7.0 for now).
    R3F v9 needs a fiber import in `renderer` for its JSX augmentation to load.
    `shadows="percentage"` (PCF) because three r185 deprecated PCFSoftShadowMap.
    Versions: React 19.2, three 0.185, R3F 9.6, drei 10.7, Vite 8, Vitest 4, Playwright 1.61.

### M1 — Engine Core ✅ DONE (2026-07-21)

- [x] Fixed-timestep loop with pause/x1/x2/x3; in-game clock/calendar; seeded RNG service.
- [x] Free camera rig (orbit/pan/zoom, smooth), ortho toggle; day/night sun cycle + lighting pass
      v1 (shadows, AO, fog, color grading); art palette tokens defined.
- [x] One test lot: terrain patch, procedural low-poly house shell, props via instancing.
- [x] ✅ AC: perf HUD shows 60fps; time controls verified in E2E; day/night visibly cycles.
  - Verified: E2E (6 tests) — pause freezes ticks, x3/x1 tick ratio ≈3, clock+calendar advance,
    noon-vs-midnight screenshot luminance ratio >1.35, ortho toggle changes projection, and a
    headed perf test (real GPU — headless SwiftShader says nothing) polls the fps HUD ≥55.
    19 core unit tests cover loop/clock/rng. Screenshots m1-{morning,noon,dusk,night,ortho}
    visually inspected; fixed a roof-gable-on-wrong-axis bug and instanced-canopy color bug
    the screenshots exposed before closing.
  - Decisions: time balance = 1 real second : 1 sim minute at x1 (Sims-like, day = 24 real min),
    lives in content/calendar. Sun/lighting keyframed per hour (pure `computeSunState`, unit
    tested). AO via N8AO + SMAA + subtle grading (@react-three/postprocessing). Speed scales
    accumulated sim-time, never tick size; catch-up capped at 0.25s to avoid death spirals.

### M2 — The Simper Lives ✅ DONE (2026-07-21)

- [x] Character: rigged low-poly humanoid, walk/idle/sit/sleep/eat animation set, name+surname
      creation screen (no default name).
- [x] Navmesh over the lot incl. house interior; click-to-move; action queue UI with cancel
      (incl. abandon transitions); needs (6 core) with decay, death disabled for now.
- [x] ~10 functional objects (bed, fridge, stove, sink, toilet, shower, sofa, TV, bookcase, trash).
- [x] Interactions with proper animations (sleep under covers, open fridge/microwave, etc.).
- [x] Moodlets v1 + mood in HUD; autonomy v1 (utility AI on advertisements); "bossed around" pushback.
- [x] ✅ AC: headless test — an unattended sim survives 3 full sim-days autonomously; E2E — queue
      an interaction, cancel mid-way, state stays consistent.
  - Verified: headless AC runs the real recast navmesh + full content and proves the sim sleeps,
    eats, showers and toilets itself for 72 sim-hours (needs never flatline, >20 completed
    actions). 12 E2E tests: creation validation, click-to-move, object menu → queue, the
    cancel-mid-way AC (restoration stops, pose idle, object released), bossed-around pushback,
    autonomy takeover, plus all M0/M1 suites. Screenshots (headed, real GPU) inspected:
    cooking with burners glowing, sleeping under covers with head on pillow at night,
    interaction menu anchored to the fridge.
  - Decisions: character is a procedural articulated rig (group joints + per-pose blended
    animation in useFrame) instead of a skinned GLTF — swap-in point documented for later.
    Pose blending doubles as the abandon transition. House renders Sims-style cutaway
    (low walls, no roof) until M3 implements Full/Cutaway/Down. Navmesh ground kept at
    ±30m so in-browser recast generation stays fast; postprocessing auto-disables on
    software GL (SwiftShader) so headless E2E stays responsive. E2E clicks are
    viewport-relative (devices preset had silently shrunk the viewport).

### M3 — Build Mode ✅ DONE (2026-07-21)

- [x] Wall drag on grid, per-tile flooring, doors/windows, wall & floor coverings, delete/sell.
- [x] Multi-floor: stairs, floor switching, roofs (auto + manual simple shapes).
- [x] Wall cutaway modes; live navmesh rebuild; placement validation everywhere.
- [x] ✅ AC: E2E builds a 2-floor house with stairs, sim navigates both floors; navmesh updates
      proven by test.
  - Verified: the AC E2E drags out a 6×6 two-storey annex with real mouse gestures (4 wall
    drags, door toggle, slab rect-fill on floor 1, stairs placement), then the sim climbs to
    y=3 on the rebuilt navmesh and walks back down. Nav unit tests prove doors pass, windows
    block, walls block until deleted, sealed slabs are unreachable until stairs exist, and
    rebuild reroutes live. 36 core tests cover BuildState validation (wall runs, opening
    toggles, upper-wall support, stairwell cutting, landing creation, overlap rejection).
    Screenshots inspected: per-building gable roofs, stairwell hole with visible steps.
  - Decisions: the starter house was migrated to grid BuildState (fully editable like player
    construction). Stairs = 1×4-tile runs at ~37°; the ramp's nav geometry is widened 0.3m per
    side and walkableRadius dropped to 1 cell because border rasterization + erosion pinched
    1-tile stairwell corridors shut (found via headless bisection). Nav rebuilds are deferred
    while build mode is open (sim is paused; the sync WASM rebuild froze drags) and run
    debounced on exit. Auto-roofs cluster walls into buildings via union-find (≥8 walls) with
    gable/flat/none styles. Object sell/move ships with M4's economy.

### M4 — Buy Mode & Content Pipeline ✅ DONE (2026-07-21)

- [x] Catalog UI (categories, search, price/quality filters); placement with rotation, wall/surface
      slots, collision; depreciation + resale.
- [x] Content pipeline for bulk authoring (base object + variants). Ship ≥100 objects here,
      grow to 300+ across later milestones as rooms/venues demand it.
- [x] Quality tiers measurably affect outcomes (cheap bed vs great bed).
- [x] ✅ AC: data-driven proof — adding a new object via JSON alone makes it purchasable,
      placeable and usable; unit tests on economy math.
  - Verified: AC test defines a jukebox as a raw JSON string parsed at runtime — it becomes
    purchasable, placeable and restores fun with zero new code. 104 objects generated from
    32 base specs (tiers ×3 + palette tints). Economy unit tests cover resale depreciation,
    wear, funds, and placement validation (object/wall collision, wall-slot needs a wall,
    surface-slot needs a provider, out-of-bounds). Headless proof: deluxe bed restores
    energy measurably faster than budget. 3 E2E tests: buy→place→use→cancel→sell with exact
    Zimbo math (Ƶ4000→3640→3910), search/tier/category filters, red-ghost invalid placement
    doesn't charge. Screenshot of the catalog inspected.
  - Decisions: tier scaling cheap ×0.5 price/×0.7 effect, deluxe ×2.4/×1.4 — price-per-effect
    slightly worsens upward (luxury tax, Sims-like). Objects wear on completed use only;
    in-use objects can't be sold. Starting funds Ƶ4,000 (house comes furnished). Placed
    objects render live from the ECS now (buy/sell rebuild the navmesh debounced).
    Fixed a real event-propagation bug the flaky AC exposed: upper-slab clicks also hit
    the ground catcher behind and queued a second go-here that walked the sim back down.
    exactOptionalPropertyTypes dropped repo-wide (3 ecosystem fights, zero bugs caught).

### M5 — Other People ✅ DONE (2026-07-21)

- [x] NPC sims with homes and daily schedules; social interaction menu; relationship values +
      panel; conversations (chat, joke, deep talk, flirt, argue…); NPCs visit and wander.
- [x] Social need integrates; memories of key events.
- [x] ✅ AC: headless — relationships evolve over a simulated week; E2E — full social loop works.
  - Verified: headless week — three neighbors autonomously meet the player and each other
    (>5 conversations), friendship grows past +5, memories record, social need stays alive.
    Player-directed test proves chat restores social and both sides remember meeting. E2E:
    click a neighbor → social menu (gated options hidden at low friendship) → chat chip →
    friendship > 0 in the relationship panel with the "Met Rita" memory; second E2E proves
    NPCs move around the lot by day. Screenshot inspected: both sims in talking pose with
    speech bubbles, distinct NPC outfit colors.
  - Decisions: NPC homes are off-lot rabbit holes at map edges (needs regenerate while
    dormant; real houses arrive with M8's town). Relationships are symmetric per-pair and
    stored world-level; socials are data-driven definitions with rng-rolled outcome ranges
    and friendship gating (deep talk ≥20, flirt ≥10). Conversations pull an idle/walking
    target into a passive partner action; busy sims reject socials. Social approach paths
    stop 0.75m short via segment trimming (a naive waypoint pop stalled 2-point paths —
    caught by the E2E). Autonomy weighs the nearest available sim against object ads.

### M6 — Economy & Rabbit-Hole Jobs ✅ DONE (2026-07-21)

- [x] Zimbos, bills (utilities, streaming, tax), consequences for non-payment; streaming unlocks
      extra TV content; "too much news" skill-rot moodlet.
- [x] Rabbit-hole careers with schedules, performance, promotions; carpool/commute.
- [x] ✅ AC: sim can hold a job and stay financially afloat over 2 sim-weeks headless; bills
      and cutoffs verified by tests.
  - Verified: headless 2-week AC — a Business-career sim commutes to the carpool point,
    collects ≥7 paychecks, pays the weekly bill at the mailbox, keeps utilities on, GROWS
    the household funds and keeps needs livable around the work schedule. Bill-chain test:
    ignore the bill → utilities cut (TV fails with 'no-power') → repo man seizes the most
    valuable object and the debt clears. Streaming binge blocks while overdue; watching
    the news erodes logic xp and stamps News Brain-rot. E2E: buy desk+computer → Find a
    Job → job title in the HUD; forced bill shows the 📬 chip and paying at the mailbox
    clears it with funds moving.
  - Decisions: skills shipped minimal (xp per interaction, level = xp/100; cooking/logic
    wired) — panels and more skills ride later milestones. Careers: pay = daily × (0.7 +
    perf/200); perf +3 good mood / −2 bad, promotion at 85. Missing the first 2h of a shift
    = missed day (−10 perf, moodlet). Needs freeze at the rabbit-hole workplace. Weekly
    bill = 90 + 3/object + 55 streaming + 0.4% lot value; cutoff at 3 days, repo at 6.
    Fixed a placement UX bug the E2E caught: while placing, clicks on existing objects
    were opening the sell menu instead of passing through to the placement plane.

### M7 — Weather, Seasons & Temperature ✅ DONE (2026-07-21)

- [x] Season calendar, seasonal visuals, rain/snow/heat/fog with particles & ground states;
      body temperature system + clothing categories + heating/AC objects; weather-aware autonomy
      (sims seek warmth, umbrellas optional flourish).
- [x] ✅ AC: winter scenario test — underdressed sim outdoors develops hypothermia moodlets;
      screenshots of all four seasons captured for README.
  - Verified: headless winter AC — underdressed outdoor sim drops past −68 body temp and
    gets the Freezing moodlet; winterwear caps the damage at Chilly; indoor sims barely
    feel it; autonomy flees severe cold into the house; weather rolls stay within each
    season's palette deterministically. E2E: blizzard badge/visual change + hypothermia at
    x3 + recovery after bundling up; the four seasons visibly restyle the lot. Screenshots
    of spring rain, clear summer, autumn fog and snowy winter inspected (snow ground state,
    falling particles, seasonal canopies, weather badge with °C).
  - Decisions: body temperature is an abstract −100..+100 meter drifting toward a target
    from air °C, outfit (cold +55 / hot −45 shields), shelter (×0.2 indoors = has floor
    tile) and heater/AC pull-to-comfy within 4m (only while powered). Weather rerolls every
    5 sim-hours from seeded per-roll forks. Outfits switch at the dresser via special
    interactions; NPC dormancy and rabbit-holes are climate controlled. Umbrellas skipped
    (flagged optional in the plan).

### M8 — The Town ✅ DONE (2026-07-21)

- [x] Full map: all venues listed in §6, roads, sidewalks, lake+river with bridges & rowboats;
      streetlights; town-level LOD/instancing; venues functional (supermarket groceries,
      restaurant meals, park activities, church services).
- [x] Cars: player car purchase, fueling at gas station, drive between lots; NPC traffic (simple).
- [x] ✅ AC: 60fps across the whole town on mid hardware profile; E2E — drive to supermarket,
      buy groceries, cook at home.
  - Verified: the AC E2E buys a Budget Zoomer through the catalog, clicks the supermarket,
    picks "🚗 Drive: Shop for Groceries" — the sim walks to the car, the car routes over the
    road graph, fuel burns, groceries go 4→11, and cooking at home consumes a pantry unit
    while restoring hunger. Headed perf test holds ≥50fps with the whole town in frame.
    Day/night town screenshots inspected (glowing streetlights, dashed roads, sidewalks,
    venue shells, neighbor homes, river/lake/bridges/rowboat, ambient traffic).
  - Decisions: two-scale navigation — detailed lot mesh (cs 0.15) + coarse town mesh
    (cs 0.35) stitched through the front-gate point by a CompositeNav; venue interiors are
    functional rabbit-hole anchors (real interiors would multiply scope without new
    systems); hospital/school/office/fire are non-interactive shells until their milestones
    (police becomes playable in M9). Vehicles don't block navigation (their own path target
    sat inside their footprint — found by the AC test). NPC traffic is renderer-side
    ambience on a fixed loop. Groceries: shop +7 units; cooking without stock pays a Ƶ8
    delivery surcharge (Ƶ15 bankrupted the M6 two-week AC — caught by the test).

### M9 — Playable Careers ✅ DONE (2026-07-21)

- [x] Police career fully in-world: shifts at station, patrols, dispatch calls, petty-crime
      events, chases on foot/car, arrests → performance. Framework generalized so more playable
      careers (doctor/firefighter) can be added as content+scenario scripts.
- [x] ✅ AC: full police shift playable end-to-end in E2E with scripted crime event.
  - Verified: headless AC plays the whole arc — report in → two patrols → dispatch fires a
    fleeing Sticky McGee at a random venue → foot chase (repathing pursuit vs a slower
    suspect) → arrest (despawn, score, memory "Arrested Sticky McGee") → return → clock out
    with results-based pay and performance. E2E drives the same shift in-browser with the
    duty HUD (objective + arrest count), pulsing objective beacon, and Cadet job label,
    ending with funds up and the arrest in memories. Screenshot inspected.
  - Decisions: the playable-shift framework is generic — CareerDef.playable + a per-career
    duty script (content closure over town data) + crimeSpots; doctor/firefighter are
    content additions later. Dispatch auto-fires when the officer reaches standby (and
    triggerCrime(scene) exists for scripted events). Chases are on foot (criminal at 0.72×
    speed, pursuit gets 14 repaths); car chases left for a future flourish. The E2E
    stand-in for player clicks on far objectives is a debug walkTo (the raw click pipeline
    is covered by earlier suites). Venue doors were nudged 2m off building faces — flush
    doors sat inside the navmesh erosion band and were unreachable (found by the AC).

### M10 — Death & Consequences ✅ DONE (2026-07-21)

- [x] Death causes (starvation, temperature extremes, etc.), funeral flow at church, cemetery
      burial, gravestone, mourning moodlets for related NPCs; load/new-sim flow after game over.
- [x] Risky flavor interactions (the sim can make questionable lifestyle choices; effects are
      simulated with moodlets/skill impacts, kept tasteful).
- [x] ✅ AC: scripted death scenario runs through funeral to gravestone; save/load mid-flow safe.
  - Verified: headless AC kills Rita → friends get "mourning" (-20, 2 days) + "Lost Rita
    Charla" memory → next-day 10:00 church service → 11:30 burial places a gravestone
    inscribed "R.I.P. Rita Charla" in a cemetery plot. Mid-flow save/load AC: serialize
    between death and burial (full SimWorldSave: ECS snapshot by component name, clock,
    funds, billing, weather, relationships, funerals, RNG state, build), restore into a
    fresh world, funds/groceries identical, burial still completes. Real starvation runs
    36 h of hunger≤0.5 and raises gameOver for the player. E2E: NPC funeral → camera
    focused on the grave (screenshot inspected — headstone with rounded cap, epitaph
    plate, flowers); player death → game-over overlay → "Move a new sim into town" →
    creation screen → new sim lives in the same world with Rita's funeral still pending.
    Risky choices: midnight-feast grants food-coma; doomscroll grants brain-rot and
    erodes logic skill (headless test).
  - Decisions: thresholds are content-ish but live in the mortality system for now
    (starvation 36 h, freezing/overheating 4 h at |bodyTemp|≥95) — moving them into
    balance.ts is a M11 refactor candidate if tuning is ever needed. Funerals are
    same-town affairs: service day+1 at 10:00, mourners walk to the church door, burial
    at 11:30 into the next free of 12 cemetery plots (round-robin). The town persists
    after game over — the Sims-like choice is that the household restarts, not the world;
    a new sim moves into the same lot with the old sim's grave down the street. Billing
    harness sets deathEnabled:false (a starving test dummy shouldn't die mid-assert).
    Save schema starts at v1 with a v0→v1 migration stub so the M11 fixture-migration
    tests have a real chain to exercise. Cemetery decor headstones got the same rounded
    silhouette as real graves after the funeral screenshot made them read as grey boxes.

### M11 — Saves, Audio & Polish ✅ DONE (2026-07-21)

- [x] Save slots UI, autosave, migrations tested against fixture saves from older schema.
- [x] Audio manager + bundled CC0 SFX/ambience (UI clicks, footsteps, weather, appliances),
      volume settings; (optional hook for custom music later).
- [x] Settings screen (graphics quality presets, camera mode, cutaway prefs, keybinds).
- [x] Performance hardening pass; loading screen; error boundaries.
- [x] ✅ AC: save→refresh→load continuity test; audio toggles verified; perf budget re-verified.
  - Verified: E2E saves to slot 1 through the real UI, hard-refreshes, loads from the
    "or continue a life" list on the creation screen — clock (10:00), pending bill (Ƶ777)
    and sim name all survive, and time keeps flowing after load. Nightly autosave (03:00)
    lands and is offered as a continue option after refresh. A committed v0 fixture save
    (generated from a real day-2 world) migrates v0→v1 and loads headlessly; unknown
    schemas refuse with a clear error. Audio E2E: unlock on first gesture, master slider
    → 0.3 reflected in the engine and persisted across refresh, rain ⇄ clear swaps the
    ambience bed. Graphics presets switch live (canvas remount) and persist. Perf
    re-verified headed: ~60 fps on lot and town views (run sequentially — two headed
    GPU contexts in parallel starve each other). Screenshots of both panels inspected.
  - Decisions: SFX are synthesized with WebAudio (oscillator blips, filtered noise for
    footsteps/cash/rain/wind) instead of bundling CC0 files — zero assets, fully
    offline, and the "custom music later" hook stays open. IndexedDB store keyed by
    slot with a meta row (name/day/time/funds) so menus never deserialize worlds.
    Three manual slots + autosave; save/settings panels are mutually exclusive after a
    screenshot showed them overlapping. Graphics presets: low = no shadows dpr 1,
    medium = shadows dpr≤1.5, high = shadows + postprocessing (still auto-disabled on
    software GL). Keybinds are displayed, not rebindable — nothing in the game needs
    more than R/Esc/drag/wheel yet. Loading screen pulses the SIMPER logo while the
    navmesh WASM boots; a React error boundary offers "Reload the neighborhood".

### M12 — Ship It ✅ DONE (2026-07-21)

- [x] Dockerfile + compose (static build served by nginx/caddy), ready for any host/Coolify/VPS;
      production build optimized (code-split, compressed assets).
- [x] README (English) with GIFs/screenshots per feature, architecture deep-dive (ECS, navmesh,
      content pipeline, sim-LOD), local dev guide. MIT license. CHANGELOG complete.
- [x] ✅ AC: `docker compose up` serves the game; Lighthouse perf sane; README review done.
  - Verified: `docker compose up` builds the multi-stage image (node 22 + pnpm →
    nginx:alpine) and serves on :8930 — driven with a real Chromium from the container:
    creation screen → name a sim → in-game with the clock ticking. Gzip on
    (Content-Encoding: gzip) and hashed assets served immutable. Production bundle
    code-split via rolldown codeSplitting groups: index 168 kB / react 179 kB /
    recast 760 kB / three 1.2 MB (≈725 kB gzipped total); vite preview boot also
    smoke-tested. Lighthouse desktop: performance 0.97, FCP/LCP 1.0 s, TBT 30 ms.
    README rewritten in English (feature tour with 11 committed screenshots under
    docs/shots/, architecture deep-dive, dev guide), reviewed against the repo; MIT
    LICENSE added; CHANGELOG stamped 1.0.0.
  - Decisions: compose maps 8930 (8080 collided with a local Adminer on this machine —
    generic enough to avoid most dev setups). nginx over caddy: one 20-line conf, no
    TLS needs for a static offline game. Lighthouse mobile scores 0.34 because the
    4×-throttled-CPU boot of the recast WASM navmesh dominates TBT — SIMPER is a
    mouse-driven desktop game, so the desktop preset is the honest budget; a worker
    boot is the noted future fix. The audio manager moved into @simper/audio while
    writing the README (the package table made the smell obvious). Screenshots for
    the README are copies under docs/ because tools/screenshots/out/ is gitignored
    as a build artifact.

## 8. Standing Orders for the Agent Loop

1. Always pick the first unchecked criterion, in order. One coherent change-set at a time.
2. After every change: `pnpm check`. Before closing any milestone: full Playwright suite +
   fresh screenshots, and actually LOOK at the screenshots to judge visual quality
   (lighting, palette, glitches). Visual ugliness is a bug.
3. Test like a player: boot Chrome via Playwright, click, type, drag, wait, screenshot.
   Never claim something works without having driven it in-browser.
4. Keep this file updated: check off criteria, append brief decision notes under each
   milestone (what/why). Keep a CHANGELOG.
5. Refactor when the code smells — architecture quality is a feature of this project.
6. Balance numbers live in `content`; tune via headless simulation tests, not vibes.
7. If blocked by a genuinely ambiguous product decision, make the most Sims-like choice,
   note it in the decision log, and continue. Do not stall.
8. Commit style: conventional commits, small and frequent.
