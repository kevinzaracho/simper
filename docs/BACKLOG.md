# BACKLOG

Ordered by priority. Locate your task here before coding (add it if missing);
move items to "Done" with the commit hash when finished.

## Owner requests — the standing wish list

Raised during play-testing on 2026-08-04 and agreed in this order. Everything
above the line is done and on `main`; everything below is open.

Done: camera (pan/WASD/zoom rail/follow), horizon and fog, buildings ghosting
when entered, town-wide ground clicks, water and roofs no longer clickable,
walk speed, mood halo, visible rain, confirmed movement, rolling autosave,
household ownership + guest invitations, the smooth day/night and weather
cycle, personal space, wall z-fighting, the shifted front door, interior
lighting, and English/Spanish i18n.

Open, in the agreed order:

1. **Simultaneous actions.** Sit _and_ watch TV; cook _and_ talk to someone in
   range. Needs a companion slot on `ActionQueueData` plus a concurrency tag on
   interactions (`posture` / `ambient` / `social`) in content, and a rule that
   admits at most one of each. `ActionQueueData` is an ECS component, so an
   optional field is save-safe.
2. **Missing sound effects.** The shower is silent, and so is most of the
   catalogue. `@simper/audio` synthesizes everything — no asset files — so each
   one is a new synth voice keyed off `actionStarted`.
3. **Real simulated cars.** Delete `TrafficCars` in `TownView.tsx`: it is two
   boxes interpolating a hard-coded rectangle off the render clock, with no sim
   inside, no ECS entity, no road graph and no save presence. Replace with sims
   who actually drive, park at the kerb or in a marked car park (a real
   parking-space object), and obey the road graph. Widen roads if needed.
4. **NPC daily lives and town institutions.** School, hospital, fire station;
   NPCs with homes, jobs and routines. NPC homes are currently empty shells —
   this is the root cause behind several complaints, including why the whole
   town used to invade the player's house.
5. **Emergencies.** Accidents and fires; NPC responders (paramedics, fire
   crews) who actually attend. Police chases exist on foot only.
6. **More playable careers** (see P2 below — the framework is pure content).
7. **Interiors for every building**, navigable and interactive, with the wall
   cutaway toggle applying town-wide rather than to the player's lot only.
   Going to work or shopping should mean entering and doing something, not
   standing at the door.

## P1 — known bugs / risks

- **Cemetery overflow after 12 deaths.** `bury()` assigns plots round-robin
  (`gravesPlaced % plots.length`, `simWorld.ts`), so grave #13 lands on top of
  grave #1. Repro: `window.__simper.killSimByName(...)` ×13, fast-forward each
  funeral. Fix idea: generate extra plot rows procedurally from the cemetery
  venue rect in `funeralSpots()` (content), or offset stacked graves.
- **Saving while in the game-over state is untested.** `captureSlot` handles
  a dead player (simName null, gameOver serialized) and restore re-raises the
  overlay in theory, but no test covers save→load spanning the game-over
  screen. Add a testkit case + E2E before trusting it.
- **Perf specs flake when run in parallel with each other** (two headed GPU
  contexts). Full suite usually passes with workers:2 by luck. Cheap fix:
  move `m1-perf`/`m8-perf` into a dedicated Playwright project with
  `workers: 1` / `fullyParallel: false`.
- **Lighthouse mobile score is 0.34** (desktop 0.97): the synchronous recast
  WASM navmesh boot dominates TBT under 4× CPU throttle. Real fix below
  (worker navmesh); acceptable for a desktop-first game meanwhile.

## P2 — improvements, framework-ready

- **Web Worker navmesh.** Move `LotNavMesh.create/rebuild` off the main
  thread. Wins: mobile TBT, and removes the build-mode rebuild deferral hack
  (`afterBuildEdit` in store.ts + GOTCHAS "Navigation").
- **Mortality thresholds → `content/src/balance.ts`.** Currently hardcoded in
  `tickMortality` (starvation 36 h, temperature 4 h). Flagged as a refactor
  candidate in SIMPER.md M10 decisions; do it if they ever need tuning.
- **More playable careers (doctor, firefighter).** The framework is pure
  content: `CareerDef.playable: true` + a duty script closure (see
  `policeDutyScript` in `content/src/town.ts`) + optional crime-spot analog.
  No core changes expected.
- **Police car chases.** Chases are on-foot (criminal 0.72× speed, 14
  repaths). A car chase needs a road-graph pursuit mode in `tickCars`.
- **System-order guard test.** SimWorld's system registration order is
  load-bearing but untested (GOTCHAS "Simulation core"). A cheap test could
  assert the registered system name sequence.
- **Rebindable keybinds.** SettingsPanel shows a static list; wiring real
  rebinds means routing the two hardcoded key handlers (R/Esc in App.tsx
  buy-mode effect) through a settings map.
- **Error-boundary E2E.** `main.tsx` ErrorBoundary is untested — an E2E that
  forces a render throw and asserts the reload screen would close it.

## P3 — ideas (discussed, not committed to)

- **Custom music hook**: `@simper/audio` was left open for user-supplied
  music (M11 spec "optional hook later"); a `<input type=file>` → decode →
  loop through the ambience gain would do it.
- **Save export/import as file** for sharing towns (JSON download/upload
  around `encodeSave`/`decodeGameSave`).
- **README GIFs**: the M12 criterion was satisfied with screenshots; short
  GIFs (Playwright `gif_creator`-style capture of a chase or a funeral) would
  sell it better.
- **Delete SIMPER.md**: the goal's win condition ("file can be deleted") is
  met; it's kept as the historical plan + decision log. Safe to remove if it
  ever confuses more than it helps — decisions worth keeping are also in
  docs/ now.

## Housekeeping

- The git worktree `.claude/worktrees/simper-plan` (branch
  `worktree-simper-plan`) duplicates `main` — safe to
  `git worktree remove` + delete the branch once nothing references it.
- Remote is `github.com/kvnzrch/simper`; `main` is pushed and current.
