# SIMPER

A fully offline, browser-based life simulator in the spirit of the classics:
needs and moodlets, free will, build & buy modes, a whole town with neighbors,
jobs (including a playable police career), weather and seasons, death and
funerals — all running client-side in a single page. No server, no accounts,
no network calls after load.

![The town of Simperton](docs/shots/m8-town.png)

## Play it

```bash
docker compose up
# → http://localhost:8930
```

Or without Docker:

```bash
pnpm install
pnpm --filter @simper/game dev      # dev server
pnpm --filter @simper/game build    # production build → apps/game/dist
```

## What's in the box

|                                             |                                                                                                                                                                                                                                                |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![creation](docs/shots/m2-creation.png)     | **A sim with real needs.** Hunger, energy, hygiene, bladder, fun, social — each decaying on its own curve, feeding a mood that colors everything the sim does. Moodlets ("Full Belly", "Brain Rot", "Mourning") stack with weights and timers. |
| ![house](docs/shots/m2-overview.png)        | **Autonomy.** Flip off free will and your sim waits for orders; leave it on and it scores every advertised interaction by need, distance and mood and lives its own little life.                                                               |
| ![build mode](docs/shots/m3-two-floors.png) | **Build mode.** Drag walls, place doors and windows, paint floors, add stairs and a second storey, pick a roof. The navmesh rebuilds around your edits — sims path through the house you actually built.                                       |
| ![buy mode](docs/shots/m4-buy-mode.png)     | **Buy mode.** A catalog of ~100 objects across quality tiers (cheap knock-offs to lux), placement validation, resale with wear. Objects advertise interactions to the autonomy system.                                                         |
| ![socials](docs/shots/m5-chat.png)          | **Neighbors.** NPCs with homes, schedules and personalities. Chat, joke, flirt or insult — friendship and romance tracked per pair, plus memories of the big moments.                                                                          |
| ![seasons](docs/shots/m7-winter.png)        | **Weather & seasons.** Rain, snow, fog and heatwaves roll in seasonally; snow accumulates, sims shiver or swelter (body temperature is simulated), shelter instinct kicks in, and the right outfit matters.                                    |
| ![town](docs/shots/m8-town-night.png)       | **A drivable town.** Supermarket, diner, gas station, church, park, cemetery, river, lake, streetlights. Buy a car, keep it fueled, and errands become road trips.                                                                             |
| ![police](docs/shots/m9-duty.png)           | **A playable career.** Join law enforcement and the job is not a rabbit hole: report to the station, patrol, answer dispatch, chase the suspect on foot and make the arrest. Pay follows performance.                                          |
| ![cemetery](docs/shots/m10-cemetery.png)    | **Consequences.** Starve or freeze long enough and the sim dies. Friends mourn, a funeral is held at the church the next day, and a gravestone with an epitaph joins the cemetery. The town outlives your sim — move a new one in.             |
| ![saves](docs/shots/m11-saves.png)          | **Saves.** Three manual slots plus a nightly autosave in IndexedDB; the whole world (ECS state, clock, weather, relationships, funerals, RNG) round-trips through a versioned, migration-tested schema.                                        |

## Architecture

pnpm workspace + Turborepo. Everything is TypeScript-strict; the UI never
touches simulation internals directly.

```
apps/game          the shell: React, R3F canvas, Zustand bridge, debug API
packages/core      the simulation: custom ECS + SimWorld (all game rules)
packages/content   all data: objects, balance, moodlets, socials, careers, town
packages/nav       recast-navigation-js navmeshes + road graph
packages/renderer  three.js/R3F scene: characters, objects, town, weather
packages/ui        pure presentational React panels (props in, callbacks out)
packages/save      save schema, migrations, IndexedDB slots
packages/audio     synthesized WebAudio SFX/ambience (no asset files)
packages/procgen   deterministic scatter (trees), seeded RNG helpers
packages/testkit   headless scenario harness + acceptance tests
```

### The ECS and SimWorld

`packages/core` implements a tiny ECS: components are typed stores keyed by
entity, queries iterate the smallest store. `SimWorld` wraps a `World` with
every system in a fixed order: clock → needs decay → movement → actions →
NPC schedules → careers → billing → weather → body temperature → cars →
police duty → mortality → funerals → moodlets → autonomy. The loop is
fixed-timestep; rendering interpolates and never writes.

Sims run an action pipeline (`moving → performing`, with abandon rules and
per-interaction hooks). Interactions are _data_: every object in
`packages/content` declares what it advertises, what it satisfies per minute,
what it costs and which special behavior it triggers (find-job, pay-bills,
shop-groceries, refuel…). Autonomy scores advertisements by need pressure,
distance and mood — adding a new object usually means adding zero code.

### Navigation

Real navmeshes via `recast-navigation-js` (WASM), not grids. Two scales
stitched together: a fine mesh (cs 0.15) for the home lot where door lintels,
window sills and stair ramps matter, and a coarse mesh (cs 0.35) for the
±130 m town, joined at the front gate. Cars route on a separate dijkstra road
graph and hand off to walking at both ends. Build-mode edits debounce a
rebuild of both meshes off the interaction path.

### Sim-LOD

Off-screen NPCs don't burn CPU: dormant sims (asleep at home, away at work)
skip movement and needs simulation and regenerate on schedule instead. The
whole town ticks in a fraction of a millisecond, which is what lets time run
at 3-speed with eight sims, cars, weather and a police shift live.

### State & saves

Zustand is the _only_ bridge between simulation and React: `SimDriver`
(inside the canvas) advances the fixed loop each frame and throttles
snapshots into the store; UI dispatches intents back through store actions.
Per-frame sim positions are read directly from the ECS by the renderer — no
React state per moving object.

Saves serialize the ECS by component name through a registry, plus clock,
economy, weather, relationships, funerals and RNG state. The schema is
versioned with stepwise migrations, tested against a committed fixture save
from the oldest schema.

### Testing

The same `SimWorld` that runs in the browser runs headless in Vitest —
acceptance tests simulate days of gameplay in milliseconds ("a working sim
stays financially afloat over two weeks", "a scripted death runs through
funeral to burial"). Playwright then drives the real browser like a player:
click, type, drag, screenshot — including headed runs on a real GPU for the
60 fps checks, and a screenshot montage that gets visually reviewed.
Balance numbers live in `packages/content` and are tuned via those headless
simulations, not vibes.

Architecture rules that keep this honest: `core` never imports rendering/DOM
code, all balance numbers live in `content`, and the Zustand store is the
only bridge between simulation and React.

## Development

```bash
pnpm install
pnpm check                      # typecheck + unit tests + lint, all packages
pnpm --filter @simper/game dev  # http://localhost:5173
cd apps/game && npx playwright test   # e2e suite (needs playwright browsers)
pnpm screenshot                 # headed screenshot montage → tools/screenshots/out
```

The dev build exposes `window.__simper` — a debug API the E2E suite (and you)
can use to teleport sims, force weather, trigger crimes or fast-forward time.

## License

[MIT](LICENSE)
