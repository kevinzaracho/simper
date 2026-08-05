# HANDOFF — to the next session

Updated: 2026-08-05.

## Where things stand

The village rebuild (E0–E11) is on `main`. This session is stage **F**: the
owner played it, took a job at the sawmill, and found the worst bug the game
has shipped. F1–F3 are done and tested. F4 is performance, and it is the one
thing worth reading carefully, because **the numbers this file used to carry
were measuring the wrong thing entirely**.

## F1 — going to work deleted your sim

Walking to your own workplace made you vanish. Not "walk inside and become
hidden" — vanish: needs kept draining, the menu kept working, the panel kept
updating, and there was nobody there. The owner found it by taking the Yard
Hand job and watching himself evaporate on the doorstep beside his own car.

The cause was two lines a long way apart:

- `tickCareers` set `career.atWork = true` on arriving within 2.5 m, and
- `SimsView` filtered `!dormant && !atWork && !driving`.

That was the "rabbit hole": deliberate for a town of ten NPCs with no
interiors, indefensible now that every building is furnished and enterable.

**A shift is now a loop, not an absence.** `CareerDef.stations` lists the tools
of a trade; `tickShift` takes a free one inside the workplace, uses it, takes
another. Each one pays `careerPerformance`, so doing the work climbs the
ladder in the same currency studying pays in. Two rules worth keeping:

- **`freeStation` only looks inside the workplace.** `WorkplaceSpot` carries
  the building's footprint for this. Without it the nearest "counter" to the
  sawmill is the one behind the till of the shop across the street.
- **A shift yields.** Any need under `SHIFT_BREAK_NEED` (34) hands the tick
  back to autonomy, which is why F3 put a lavatory in every workplace. A shift
  that never yields is a shift that starves people.

The school was the same bug wearing different clothes: the door anchor takes
one child at a time, so one pupil got a lesson and the other fourteen stood on
the step for five hours. There are twenty desks now and the class sits down.

Covered by `packages/testkit/src/shifts.test.ts` — four tests: everyone on
shift is inside their own walls, they are holding the tools of their trade,
the day moves `performance`, and the class sits at more than one desk.

## F2/F3 — the interiors

Twenty-one new objects, each with a mesh, a work interaction, a Spanish name
and a sound: saw bench, log stack, lumber rack, brick kiln, clay press,
milking stall, milk churn, shop shelving, shop till, repair bay, tool board,
blackboard, pupil desk, examination couch, medicine cabinet, prep station,
service pass, filing cabinet, case board, hose rack, kit locker.

`interiors.ts` went from one flat equipment list per trade to a programme of
rooms — `work`, `pupils`, `seats`, `fittings` — plus `STAFF_ROOM` appended to
every building without exception. The owner's rule, and he is right: a place
where people spend nine hours has a lavatory in it. Two tests hold it: every
venue has a toilet and a sink, and every career's `stations` exist inside its
own workplace.

## F4 — performance, and why every number here was wrong

**Read this before optimising anything.**

### The perf spec was never measuring the town

`m8-perf.spec.ts` pulled the camera out with `page.mouse.wheel(0, 3000)` and
then asserted on the frame rate "across the whole town view". Measured, the
wheel moved the camera from `(16, 13, 16)` to `(16.8, 13.7, 16.8)`. Eighty
centimetres. **Every frame-rate number this project has ever recorded — the
55, the 20, the 23, the 33 — is a close-up of the player's lot with a
town-wide label on it.** The zoom now goes through the same store action the
camera bar's slider uses (`setCameraZoom(0)` is the far stop), and the camera
ends up at `(117, 92, 117)` where it belongs.

### Which means both distance culls were culling nothing

`CulledObject` (46 m) and the `Character` stand-in (32 m) measure distance
from the camera's *position*. The camera never moved, so they were not
level-of-detail at all — they were a permanent "only draw what is near the
origin". Measured in the real town-wide view before the fix: **733 visible
object meshes**, i.e. the cull was doing nothing in precisely the view it was
written for. The test is 3-D now (height counts) and the same view draws **0**.

### What the draw calls actually were

`window.__simper.getRenderStats()` is new and is the reason this section can
be trusted. It reports draw calls, triangles and a census of visible meshes
per named group. Use it. Note that `gl.info` auto-resets at the top of every
`render()` and a frame is three of them — the first version of this counter
read it from outside the loop and cheerfully answered "1 draw call".

Town-wide, before → after:

| group | before | after |
| --- | --- | --- |
| objects | 733 | 0 |
| town (roads, shells, signs) | 284 | 56 |
| sims | 147 | 147 |
| **draw calls** | **~980** | **432** |

Two merges did the town group: every wall, floor and roof in the village into
one vertex-coloured geometry, and every road, kerb and centre-line dash into
another. The building the player is standing in stays separate, because it is
the only one that changes.

### The real cost on this machine is the ambient occlusion pass

Owner's card is a Radeon RX 550. Town-wide, 432 draw calls, 27k triangles:

| preset | what runs | fps |
| --- | --- | --- |
| high | postprocessing + shadows | 2 |
| medium | shadows only | 12 |
| low | neither | 19 |

**Six times the frame time for one screen-space pass** (`N8AO` in
`Effects.tsx`). The geometry was never this machine's problem, and two
sessions have now been spent optimising it. The game also *defaulted* to
`high` for everybody, so on this card it defaulted to a slideshow and left the
player to find the settings panel and guess. `adaptQuality` in `SimDriver`
now steps the preset down once after five sustained seconds under 30 fps —
never back up, and never over a preset the player chose themselves.

### The target is met, and how it is met matters

`m8-perf` passes, three runs in a row, in the town-wide view it never actually
reached before. Measured with the machine idle:

| preset | fps, whole village in frame |
| --- | --- |
| high | 38 |
| medium | **70** |
| low | 65 |

`high` does not clear 50 on this card and the ambient-occlusion pass is already
at its cheapest setting, so `adaptQuality` in `SimDriver` steps the preset down
after five sustained seconds under 45 fps — once, never back up, and never over
a preset the player chose for themselves. The floor is the target rather than
some lower "playable" number on purpose: at a floor of 30 the game would have
parked at 38 fps forever, above the threshold and permanently below the goal.

**A warning about measuring any of this.** Half a session was spent chasing
numbers that turned out to be the owner playing Valorant on the other half of
the same GPU: unmodified `main` measured 3 fps, and identical builds measured
19 and 11 in consecutive runs. Frame rate here is only meaningful on an idle
machine. Draw calls and the visible-mesh census are not — use them.

### Two traps that adaptive quality set, both now sprung

1. **Changing the preset remounts the Canvas.** In headless Playwright the
   renderer is SwiftShader at ~20 fps, so the step-down fired in every spec and
   remounted the Canvas twice mid-test. Twenty-four specs failed. It is gated
   on `isSoftwareRenderer` now (`disableAdaptiveQuality`) — on software GL the
   frame rate says nothing about the player's card and no preset can help.
2. **Level of detail is not free in software GL either.** Raising the character
   LOD from 32 m to 70 m — to stop sims turning into boxes at an ordinary
   indoor zoom — took the headless suite from 147 visible sim meshes to 519 and
   knocked it over. It sits at 44 m: just past the indoor zoom, which is all it
   needs to be.

### E2E status, stated plainly

`pnpm check` is 20/20 green. The Playwright suite passes **serially** but not
at the configured `workers: 2` on this host — the flakiness BACKLOG P1 already
describes ("two headed GPU contexts starve each other"), made worse by a
heavier scene. One specific failure is worth re-checking on a rested machine
before assuming it is load: `m4-buy > catalog search and quality filters`
waiting on `buy-item-bathtub`. **Do not treat the parallel run as a signal
until `workers: 1` is green first.**

**Next, in order, and measure with `getRenderStats` rather than guessing:**

1. **Fill rate, not draw calls.** 302 calls and 18k triangles with no shadows
   and no postprocessing should not be 9–19 fps on any discrete card. Suspect
   overdraw: the river and lake are large transparent planes, and
   `WeatherParticles` deliberately runs with frustum culling off and rewrites
   every position every frame. Check what the weather is doing at boot.
2. **The 119 `unlabelled` meshes.** Name the remaining groups (BuildView, the
   trees, the lot) so the census attributes them; unattributed is unmeasured.
3. **The directional light's shadow camera** is still 160×160 m at 2048².
4. **Instance the sims** — 147 meshes for 51 stand-ins is three boxes each and
   they are all identical.

## Traps worth knowing before you touch anything

Full list in GOTCHAS.md. The ones this session added or earned:

1. **Never put a game-state flag in the renderer's sim filter.** That is what
   `atWork` was, and it cost the owner his own sim for eight hours a day.
2. **Measure before you optimise, and check the measurement itself.** This
   project has now been wrong twice: once about *what* was slow (the sims, who
   were worth three frames) and once about *what was being measured at all*
   (a close-up labelled as the town).
3. **Furniture is a nav obstacle in the app but not in the testkit.** The town
   scenario builds its mesh from `townNavObstacles` alone, so a interior that
   is unwalkable in the game can still be green headless. Verify interiors in
   a browser.
4. **Saves serialize ECS components by NAME** — still the biggest landmine.
5. **Anything that earns or spends must be household-scoped.**
6. **Verify like a player.** Headless green is not done.
