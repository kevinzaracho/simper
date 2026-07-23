# HANDOFF — to the next session

Updated: 2026-07-23.

Latest change: the dev server is pinned to port 5488 (`server.port` in
`apps/game/vite.config.ts`); Playwright (5199) and the screenshot tool keep
their own ports.

**Where the project stands.** SIMPER v1.0.0 is *finished* per its plan: all
13 milestones in SIMPER.md are checked off with verification notes. The game
is a complete offline Sims-like — needs/moodlets/autonomy, build & buy,
NPCs/relationships, economy + a playable police career, weather/seasons/body
temperature, a drivable town, death→funeral→gravestone, IndexedDB saves with
migrations, synthesized audio, settings, Docker ship. Verified state at
handoff: `pnpm check` green (20/20 turbo tasks + eslint), Playwright 35/35
green (~6.5 min; perf specs headed), `docker compose up` serves on :8930,
Lighthouse desktop 0.97.

**What the last session did.** Closed M10 (death/funerals/game-over), M11
(save slots + autosave + fixture-tested migrations, WebAudio-synthesized
sound, settings/graphics presets, loading screen, error boundary) and M12
(Docker + code-split build + English README + MIT). Then wrote this docs/
suite, added dependency-direction lint rules, and fast-forwarded `main` so
the user's checkout has everything. `main` = branch `worktree-simper-plan`;
no remote exists, nothing is pushed.

**What to do first.** There is no urgent broken thing. Pick from
docs/BACKLOG.md top-down: the cemetery-overflow bug and the untested
save-during-game-over path are the two real P1s; the Web Worker navmesh is
the highest-value improvement. Before ANY change: `pnpm install`, `pnpm
check` to confirm your baseline, and read docs/GOTCHAS.md for the files you'll
touch.

**Top 3 traps** (full list in GOTCHAS.md):

1. **Saves serialize ECS components by NAME.** Renaming a `defineComponent`
   or reshaping `SimWorldSave` without bumping `SAVE_SCHEMA_VERSION` + adding
   a migration breaks every existing save — the v0 fixture test will catch
   you; don't "fix" the test, fix the migration.
2. **The navmesh is full of deliberate weirdness** (vehicles excluded from
   obstacles, doors nudged 2 m off walls, widened stair ramps, rebuilds
   deferred during build mode). Every one of those "cleanups" was a
   multi-hour bug once. Read GOTCHAS "Navigation" before touching nav,
   town.ts, or anything that moves walls.
3. **Verify like a player.** Headless green is not done: E2E asserts need
   `setAutonomy(false)` and a paused clock for exact times, perf specs must
   run headed (and not in parallel with each other), and any UI/render
   change needs `pnpm screenshot` + actually looking at the images.
