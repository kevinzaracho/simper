# BACKLOG

Ordered by priority. Locate your task here before coding (add it if missing);
move items to "Done" with the commit hash when finished.

## Owner requests — all delivered

Raised during play-testing on 2026-08-04 and worked through in the agreed
order. **Nothing here is open.** Kept as a record of what was asked for, so a
future change that quietly undoes one of them is recognisable as a regression.

Camera (pan/WASD/zoom rail/follow), horizon and fog, town-wide ground clicks,
water and roofs no longer clickable, walk speed, the mood halo, visible rain,
confirmed movement, rolling autosave, household ownership + guest invitations,
the smooth day/night and weather cycle, personal space, wall z-fighting, the
shifted front door, interior lighting, English/Spanish i18n across every panel
and every catalogue string, automatic simultaneous actions, sound on the whole
catalogue, ten residents with jobs and routines staffing every institution,
real traffic with parking, emergencies with responders, and buildings that can
be entered and are furnished — with the wall toggle applying town-wide.

## P1 — known bugs / risks

- **Lighthouse mobile score is 0.34** (desktop 0.97): the synchronous recast
  WASM navmesh boot dominates TBT under 4× CPU throttle. Real fix is the
  worker navmesh below; acceptable for a desktop-first game meanwhile.
- **Perf specs flake when run in parallel with each other** (two headed GPU
  contexts), and under load the build specs can time out clicking a button
  that is demonstrably clickable when the machine is idle. Cheap fix: move
  `m1-perf`/`m8-perf` into a dedicated Playwright project with `workers: 1` /
  `fullyParallel: false`.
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
