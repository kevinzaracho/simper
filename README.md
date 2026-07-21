# SIMPER

A fully offline, browser-based life-simulation game inspired by The Sims, set in a
complete small American-style town. Low-poly pastel art, real navmesh pathfinding,
deep needs/moods/relationships simulation, playable careers, weather, death and taxes
— all running client-side at 60fps.

**Status:** early development. The build plan lives in [SIMPER.md](./SIMPER.md).

## Quick start

```sh
pnpm install
pnpm dev        # launch the game (Vite dev server)
pnpm check      # typecheck + tests + lint
pnpm e2e        # Playwright end-to-end suite
pnpm screenshot # capture verification screenshots into tools/screenshots/out
```

## Monorepo

| Package             | Responsibility                                              |
| ------------------- | ----------------------------------------------------------- |
| `apps/game`         | Composition root: Vite app, R3F canvas, React UI wiring     |
| `packages/core`     | Headless ECS, fixed-timestep loop, clock, RNG, event bus    |
| `packages/content`  | Data-driven catalogs: objects, jobs, skills, balance        |
| `packages/renderer` | R3F components, materials, lighting, cameras, palette       |
| `packages/ui`       | Pure React UI kit (props in, events out)                    |
| `packages/nav`      | Navmesh building/queries, agent steering                    |
| `packages/save`     | Save envelopes, schema versioning, IndexedDB adapter        |
| `packages/procgen`  | Town/terrain/lot generation helpers                         |
| `packages/audio`    | Audio manager for bundled CC0 packs                         |
| `packages/testkit`  | Headless world runner + deterministic test helpers          |
| `tools/screenshots` | Playwright capture scripts for visual verification          |

Architecture rules that keep this honest: `core` never imports rendering/DOM code,
all balance numbers live in `content`, and Zustand stores are the only bridge
between simulation and React.
