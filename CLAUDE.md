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

## How work is done here — orchestrate, don't grind

The main session is an **orchestrator**, not a labourer. Owner's standing
instruction: use as many subagents as the task can absorb — to think, to plan,
to build and to deliver — and keep the main context clean.

- **Delegate by default.** Noisy work (greps across the repo, reading whole
  subsystems, test trawls, screenshot inspection) belongs in a subagent. The
  main session keeps the conclusions, not the file dumps.
- **Plan and build are separate agents.** One or more planning agents produce
  the plan; different agents implement it. A planning agent never edits source.
- **Fan out on independent work.** Launch parallel agents in a single message
  when their files do not overlap, and say in each brief which other
  workstreams are live so collisions get flagged rather than discovered.
- **Do not ration agents — ration measurements.** Owner's explicit call: fan
  out as wide as the work allows and commit freely; wall-clock spent by agents
  is not the scarce resource. What contention actually breaks is *numbers*.
  Measured on this machine: the testkit suite ran 194 s standalone and 736 s
  under load, agents chased failures that did not exist, and one contaminated
  its own Playwright run and reported 14 phantom failures. So: build in
  parallel, but any run whose result you intend to *trust* — frame rate,
  timings, a suite you will call green — happens with nothing else running,
  and a number taken under load is labelled as such or thrown away.
- **The repo is the shared RAM between agents.** Agents do not talk to each
  other; they hand off through files. Plans go in `docs/plans/<id>-<topic>.md`
  in the format *symptom → root cause with `file:line` evidence → change per
  file → couplings/risks → how it is verified*, ending in numbered steps each
  sized for one implementation agent. An implementation agent is given its plan
  file, not a paraphrase of it. Delete or fold a plan into HANDOFF/BACKLOG once
  it has shipped — a stale plan is worse than none.
- **Every agent brief carries the environment.** This is a git worktree (work
  only there); on Windows `pnpm`/`node` are not on the default PATH, so Bash
  needs `export PATH="$PATH:/c/Users/kevin/AppData/Roaming/npm:/c/Program Files/nodejs"`;
  and if a dev server is already up on 5173 the owner may be playing on it —
  never kill it, never bind another server to that port.
- **Delegation does not delegate the standards.** Every hard constraint and the
  definition of done above apply to subagent output. The orchestrator verifies
  before reporting: agent reports are evidence, not proof.
