# SIMPER — agent guide

Offline browser life-sim (Sims-like): needs/moodlets/autonomy, build & buy,
NPCs/relationships, economy/jobs (playable police career), weather/seasons,
drivable town, death/funerals, IndexedDB saves. Ships as a static page via
Docker/nginx. All 13 plan milestones (SIMPER.md) are complete; v1.0.0.

Monorepo (pnpm workspaces + Turborepo, TypeScript strict everywhere):

- `apps/game` — composition root: R3F canvas, Zustand bridge, dev debug API
- `packages/core` — headless sim: custom ECS + SimWorld (ALL game rules)
- `packages/content` — ALL data: objects, balance, moodlets, socials, careers, town
- `packages/nav` — recast-navigation WASM navmeshes + road graph
- `packages/renderer` — R3F scene components (characters, objects, town, weather)
- `packages/ui` — pure presentational React (props in, callbacks out; no store)
- `packages/save` — save schema, migrations, IndexedDB slots
- `packages/audio` — synthesized WebAudio SFX/ambience (no asset files)
- `packages/procgen` — seeded scatter/RNG helpers
- `packages/testkit` — headless scenario harness + acceptance tests

Commands:

- `pnpm dev` — dev server (localhost:5173)
- `pnpm check` — typecheck + unit tests + lint, all packages (run after every change)
- `cd apps/game && npx playwright test` — E2E suite (`e2e/m*.spec.ts`)
- `pnpm screenshot` — headed montage → `tools/screenshots/out/` (LOOK at the PNGs)
- `docker compose up` — production serve on :8930

Hard constraints (violations are bugs even if nothing crashes):

- `core`/`content`/`nav`/`save` never import react/three/renderer/ui/zustand
  (enforced by eslint `no-restricted-imports`; core also never touches DOM).
- All balance numbers live in `packages/content/src/balance.ts` — tune via
  headless testkit simulations, not vibes.
- Fixed-timestep sim (`FixedLoop`); rendering reads, never writes. The Zustand
  store is the ONLY sim↔React bridge; per-frame positions are read straight
  from the ECS in views, never via React state.
- All randomness goes through the seeded `Rng` (fork per subsystem); no
  `Math.random()` in sim logic (renderer-only visual jitter uses local LCGs).
- New components must be created via `defineComponent` (registers in
  `componentRegistry` — saves serialize by component NAME).

## Current state

@docs/HANDOFF.md

## Standing orders — EVERY session, EVERY task

Before writing any code: read `docs/BACKLOG.md` (locate your task there, or
add it); check `docs/GOTCHAS.md` for couplings involving every file you plan
to touch; read the relevant `docs/ARCHITECTURE.md` sections; then state a
short plan.

Definition of done, always:

1. `pnpm check` green + the relevant Playwright specs green.
2. If UI/rendering was touched: `pnpm screenshot` (or a targeted E2E
   screenshot) and visually inspect the images — visual ugliness is a bug.
3. Update `docs/HANDOFF.md` and `docs/BACKLOG.md` (+ `docs/GOTCHAS.md` when
   you discover a new landmine).
4. Conventional commit, small and scoped.

Never claim something works without having verified it (headless test or real
browser). Never leave HANDOFF.md stale: it is this project's memory and the
next session depends on it.
