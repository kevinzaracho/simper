# HANDOFF — to the next session

Updated: 2026-08-06.

## Where things stand

The village rebuild (E0–E11) is on `main`. Stage **F** is below, and it is
still worth reading for F4's account of how to measure anything here. Stage
**G3** is at the bottom of this file and it is where the current work is: rooms
with real walls, and the discovery that **one sentence in F1 was false for a
day** — the class did not sit down, three desks out of twenty could be walked
to, and nothing in the test suite could see it. Read G3 before F.

The two sections that close G3 are **"The plan and the mesh now say the same
thing"** (395/575 pieces reachable → 545/568, and why it was never one bad
number) and **"A trade has more than two tools"** (a shift went from a median
of two distinct jobs to four). Both are near the bottom, above "Still
unverified".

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
the step for five hours. Twenty desks went in.

> **This paragraph used to end "and the class sits down". It did not.** Twenty
> desks went in and **three of them could be walked to**; the other seventeen
> stood on floor that has no walkable polygon under it. The children were still
> on the step, and this file said they were seated for a day. Measured and
> fixed in stage G3 below — read it before trusting any reachability claim in
> this document, including this one.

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

---

# G3 — the world: what was verified, and what was found while verifying it

Added 2026-08-06 on `feat/camera-world-ux`, closing out the interiors half of
`docs/plans/g3-world.md` (steps 8 and 9). Everything below is a number somebody
ran, on the mesh the game actually uses. Where a thing is unverified it says so.

## The classroom: three desks, not twenty

`docs/plans/g3-world.md` promised twenty desks and F1 above claimed the class
sat down. Measured from the school's own door, against a town navmesh built
**with the furniture in it** — `townNavObstacles(TOWN)` plus every blocking
`TOWN_FURNITURE` box, which is what `liveNavObstacles` feeds the running game:

| | desks a child can path to |
| --- | --- |
| before | **3 of 20** |
| after | **15 of 20** |

Fifteen is the whole class (`STUDENTS.length`), and the test asserts that
figure rather than a round number.

**The cause is the navmesh, not the furniture.** The town mesh voxelises at
`cs: 0.35` and erodes one cell around every obstacle, so a clear gap under
roughly 1.05 m leaves no walkable polygon at all — the aisle is on the floor
plan and not on the mesh. Two numbers were below that line and both had been
read off the furniture's own dimensions:

- `Room.rows` spaced desks by `footprint + 0.65`. It is `ROW_AISLE` (1.25) now.
- `pupil-desk`'s `standOffset` was 0.85 on a desk 1.15 deep, so the child stood
  0.275 m *outside* the desk's own edge, inside the erosion band. It is 1.15.

`packages/testkit/src/lavatories.test.ts` builds the furnished mesh and holds
it. That file is the only reachability test in the repo that can see furniture;
`createTownScenario` still cannot (GOTCHAS), so **headless green from anywhere
else says nothing about whether a room can be used.**

Commit `fe0e98b`.

## The render census, town-wide and indoors

`window.__simper.getRenderStats()`, headed, whole village in frame
(`setCameraZoom(0)`, camera at (117.6, 92.4, 117.6)):

| | calls | triangles | drawn |
| --- | --- | --- | --- |
| F4 baseline | 432 | ~27k | town 56, sims 147, unlabelled 119 |
| with partitions | **410** | 27,904 | town **56**, sims 147, unlabelled 119 |

**The partitions cost nothing town-wide.** They joined the merged shell
geometry as the plan said they would: the `town` group is still 56 meshes and
the call count went down rather than up. 621 world objects either way.

Standing in the school (`focusCamera(-46, 43, 20)`):

| calls | triangles | drawn |
| --- | --- | --- |
| 1,203 | 39,036 | objects 596, sims 279, town 56, unlabelled 119 |

Indoors is where the cost is, and it is furniture and articulated bodies rather
than walls. Nobody has measured this view before, so there is no "before" to
compare it against — it is a baseline, not a regression.

## Performance

`m8-perf --workers=1`: **green**. Town-wide with the whole village in frame the
counter read **64 fps** against the 50 fps bar, machine idle. Frame rate on this
host is worth a factor of two (GOTCHAS) — the census above is the number to
hold, not that one.

## The school doorway: it is not the doorway

The sim-behaviour workstream handed over four students deadlocked on the school
threshold at 21:00 (`docs/shots/g2-school-21h-close.png`), diagnosed as a
navmesh pinch at the classroom door. **It is not a pinch and it is not the
door.** Measured:

- the doorway's *walkable* band is 1.9–2.0 m (`DOORWAY` 2.6 less the erosion
  band either side) — three sims abreast at `RADIUS` 0.62 would fit;
- the stuck sims are **outside** the building, on open ground.

Traced tick by tick in the headless town scenario, two sims sat at
**exactly 0.62 m apart — `tickPersonalSpace`'s `RADIUS` — with byte-identical
coordinates for forty consecutive ticks**, both in phase `moving`, both with a
live `Movement` whose next waypoint was the same point: `(-44.95, 35.55)`, the
eroded corner of the school's own door jamb. Recast's funnel puts that vertex in
every path through that door, so everybody heading in or out wants to stand on
it, and two of them cannot: the step toward it and the push away from each other
cancel to zero and neither yields. A stable equilibrium, not a jitter.

It is **not** a school problem. Reproduced in a real browser, three separate
married couples were frozen at their own front doors, each pair 0.62 m apart to
the centimetre, unmoved through sixteen seconds of wall time at triple speed —
`(52.78, 0.22)`/`(53.22, -0.22)`, `(52.43, 35.43)`/`(51.99, 34.99)`,
`(16.40, 35.40)`/`(16.84, 35.83)`. The same three pairs, the same figure, every
run.

**Fixed in `6ec086d`, and the mechanism is worth stating.** A body that is
walking now keeps only the part of the separation push that is **square to its
heading**: it sidesteps and carries on, and its speed along the path is exactly
what `tickMovement` gave it. Where the push is dead ahead or dead astern there
is no square part to keep, so one is made — a step to the walker's own left for
somebody in the way, to its right for somebody on its heels. The hand is fixed
for everybody, so two sims meeting nose to nose (opposite headings, same hand)
go to opposite sides of the street, and two in single file (same heading,
opposite hands) part company. **No dice are rolled: the asymmetry is each sim's
own heading.** Nothing else changed — a standing body still takes the full push
and two sims at rest still settle at exactly 0.62 m, which is what personal
space is for.

One thing that looks tidier and is a trap: **do not accumulate the pushes and
apply one vector per body at the end.** Fifty-two sims dropped on the identical
square centimetre have no line between them to push along, and the
deterministic tie-break only works because each pair sees where the pairs
before it have already moved everybody to. Summed, the opposing pushes cancel
and the pile never separates — `personalSpace.test.ts > sims stacked on one
another` catches it in 300 ms.

Measured, `crowding.test.ts` at seed 41 over 16 sim-hours, same content, runs
minutes apart: largest 1.6 m clump **4 → 3**, most sims walking at one object
**3 → 1**, `actionFailed in-use` **11 → 3**, and — not the point but worth
having — the run itself **17.6 s → 9.1 s**, because a deadlocked sim asks for a
path and rescores every object every tick, for ever. All five crowding tests
green. New guard: `personalSpace.test.ts > two sims walking at the same spot do
not deadlock on it`, ten metres of open lawn and nothing else in the way.

What the browser does show as fixed: at 20:45 the classroom is full of children
spread across their desks rather than heaped in the corner with the toilet in it
(`docs/shots/g3v-school-door.png`, against `g2-school-21h-close.png`).

### How the browser check was made, because the obvious one lies

Headless is not enough here — GOTCHAS: the testkit's town mesh has no furniture
and this bug lives at a door jamb. Driven headed from 16:30 at triple speed,
seventy one-second samples, the whole roster read off `getSims()` each time,
counting pairs within 0.75 m where both sims had a live `Movement` and neither
moved at all between samples. The same run was then made with `simWorld.ts`
reverted to the commit before the fix, ten minutes apart on the same machine
and the same content:

| | frozen walking pairs | worst |
| --- | --- | --- |
| before | **8** | 69 consecutive seconds |
| after | **0** | — |

The worst of the eight is the owner's own complaint, to the centimetre: Norma
and Rubén Gómez, both `__go_here/moving`, 0.620 m apart, motionless outside
their own front door for sixty-nine seconds of wall time at triple speed. Three
more were stacked on `(-45.0, 35.9)` — the school door jamb the diagnosis
named — for forty-four seconds each.

The first pass at this measurement said the opposite, and it was wrong in a way
worth knowing about: without the phase it flagged **fifty-four pairs at exactly
0.620 m** *after* the fix, several of them for twenty seconds, and every one of
them was a married couple *standing next to each other* — 0.62 m is `RADIUS`,
so it is precisely where two bodies at rest come to a stop. Three of the pairs
were mid-conversation (`chat/performing` against `__social_partner/performing`).
**A pair at 0.62 m is the fix working; a pair at 0.62 m with two live
`Movement`s is the bug.** `window.__simper.getSims()` now reports `walking` and
`doing` for exactly that reason — nothing else in the debug API could tell a
deadlock from two neighbours having a chat.

Screenshots: `docs/shots/dusk-front-door.png` (a lit house at 19:34, walls
down), `dusk-school.png` (17:51 — pupils spread across the desks, none heaped
at the door) and `dusk-village.png` (21:26, whole village).

## The audit nobody had run: 180 pieces of furniture stand on nothing

> **Closed** (`3ef70a9`). The measurement below stands as the "before" and is
> reproduced exactly by `packages/testkit/src/furnishedReach.test.ts`. What was
> done about it is two sections down, "The plan and the mesh now say the same
> thing".

Every piece of furniture in every building in the village, every stand spot,
against the furnished town mesh, walked from the street outside its own door:

```
reachable                       395 / 575
stand spots outside a shell       0
stand spots inside a partition    0
```

The two things the partition work could have broken are clean: **no piece was
put inside a wall and no piece was put outside its building.** That is the
generator's ordering argument holding — cells are furnished before the hall, so
it is true by construction rather than by a check.

The rest is not clean, and it predates all of this:

| | reachable |
| --- | --- |
| venues | 210 / 232 |
| houses | 185 / 343 |

- **`venue-restaurant` is cut in half.** The eastern third of the canteen —
  x above about 3 — is a walkable island with **no connection to the front
  door**: a chair 1.0 m from the front wall leaves 0.30 m of band after erosion,
  under one voxel, and it collapses. Twelve pieces are stranded behind it,
  including the whole staff room. `lavatories.test.ts`'s "every cell is
  enterable" test does not catch it, because it paths from the cell's own
  doorway — which is inside the island.
- **The houses are worse than the venues, and always were.** Nine of nineteen
  pieces in `home-3` are unreachable, including beds, a toilet and a shower. The
  village house is 10 x 8 and the generator packs it to
  `overlaps(..., pad = 0.05)` — five centimetres between two solid boxes, where
  the mesh needs a metre.

None of this is visible to any existing test, because `createTownScenario`
builds its mesh from `townNavObstacles` alone. `coming-home.test.ts` asserts
three-quarters of the village is in bed by 02:00 and passes on a mesh with no
beds in it. **Treat every "a sim can reach X" claim in this repo as unproven
unless the mesh under it had furniture on it.** BACKLOG P1.

## The plan and the mesh now say the same thing

The 180 are fixed, and the root cause was wider than the `pad = 0.05` the
BACKLOG named. Two things were missing, and the second is the important one:

1. **Approach spots stood inside their own furniture.** `act()` in `bases.ts`
   defaults `standOffset` to `{x: 0, z: 0.8}` and cannot see a footprint, so
   the brick kiln (1.6 m deep) put its worker **0.0 m** off its own edge and
   the repair bay 0.1 m; `bed-basic` put its sleeper 0.4 m off the side of the
   bed. Recast rasterises an obstacle *out* to the voxel grid and only then
   erodes a cell, so anything within about 0.7 m of a box has no polygon under
   it at all. `APPROACH` (0.75) and `clearOwnFootprint` now push every spot in
   the catalogue clear of its own footprint — **outwards only, direction
   untouched**, so a bed is still got into from the side and a chair from
   behind. Applied once over the whole catalogue rather than object by object,
   because the next object somebody adds will have the same problem.
2. **Nothing ever asked whether a piece was still reachable once the next piece
   went down beside it.** Every check in the generator was about a piece and
   its neighbours; none was about the room. Each `Room` now carries its own
   walkability grid — eroded the way recast erodes — and floods it from the
   doorway. `fits` requires a piece's user to stand on open floor *joined to
   the way in*, and `commit` re-floods and **undoes itself** if it has stranded
   anything, its own approach spot included. That is what killed the canteen
   island: the piece that closed the last route was placed after the twelve it
   stranded, so nothing had ever been in a position to notice.

Three numbers in `interiors.ts` are worth not re-guessing: `BAND` (0.35, the
erosion), `FOOTING` (0.7, the floor a sim needs under their own feet) and
`SLACK` (0.35, half the clear width a corridor must keep). `SLACK` exists
because of one measured case — a 0.4 m channel between the end of a bed and a
fridge in `home-5`, a way through on the plan and nothing on the mesh.

**The village house is 11 × 9 now, i.e. exactly its own lot.** At 10 × 8 it
could not hold four beds, a table with four chairs and a bathroom that were
*also* all reachable — measured, it ran out at three beds. The front-door
anchor is consequently 1.5 m off the wall face rather than 2.0; still well
outside the erosion band, and the reach test paths from every door anchor, so
that is proven rather than assumed. `rows()` also slides rather than stepping
now: a fixed grid lost a whole desk every time a cell landed on the door
corridor, eight of twenty in the school.

Measured on the same furnished mesh:

| | before | after |
| --- | --- | --- |
| every piece, decoration included | 395 / 575 | **545 / 568** |
| pieces a sim is ever *sent* to | — | **403 / 403** |
| venues (sent-to) | | 193 / 193 |
| houses (sent-to) | | 210 / 210 |

All 23 of the remainder are paintings, lamps, plants, wardrobes and tables:
pieces with no interaction anybody walks to, whose stand spot the generator
invents purely so it leaves an aisle in front of them. Asserting recast can
reach one is asserting a fiction, and the test says so in as many words.

The restaurant island is gone.

## A trade has more than two tools

Measured over a four-hour shift, seed 48, the same scenario both sides: a
worker performed a **median of 2** distinct station interactions (max 3), and
13 of the village's 20 tools were ever touched. `freeStation` already draws at
random among the free stations in the building, so the dice were never the
shortage — most trades simply owned two tools, and nine hours of two things
looks, correctly, like nothing.

Fifteen new stations, each with a mesh, a Spanish name, a sound and i18n:
service counter, ledger desk, notice board, kitchen range, wash-up sink, radio
desk, evidence locker, laboratory bench, cheese press, feed bin, planer bench,
drying rack, pallet stack, parts shelving, teacher's desk. **Every career names
four**; every workplace holds at least one more station than it has workers.
The brickworks had three for three, which is no slack at all.

The canteen's stove and fridge stay, but they are a kitchen and not a trade:
cooking dinner pays no `careerPerformance`, and `freeStation` finds the work
interaction by looking for exactly that field, so the cook never touched
either. It has a `kitchen-range` and a `wash-up-sink` of its own now — and the
first rung of the culinary ladder is called Dish Scrubber.

After: **median 4** distinct stations per shift, max 4, 22 of 35 tools touched.
`packages/testkit/src/tradeVariety.test.ts` is red on the old career list and
green on the new one.

### Two landmines that belong in GOTCHAS

They are not in `docs/GOTCHAS.md` because the parallel workstream was mid-edit
in that file for the whole window. **Move them across.**

- **An approach spot is a navmesh number, not a furniture number.** `act()`'s
  default cannot see a footprint, so every deep piece in the catalogue stood
  its user inside itself. `clearOwnFootprint` corrects the distance and never
  the direction — write the direction you mean and let the rule do the rest.
- **A station is an object with a `careerPerformance` interaction**, and
  nothing else. A `CareerDef.stations` entry naming an object without one names
  nothing: the sim walks in, finds no work interaction, and stands there. That
  is exactly how the canteen came to have a stove its cook never used.

## m8-town was red, and it was the spec that had rotted

`npx playwright test --workers=1 m8-town.spec.ts` failed **both** tests at
`clickForMenu(-48, 2, -38, 'Zimbo-Mart')` — "menu for Zimbo-Mart never opened"
— and it reproduced at the pre-change baseline, so two sessions had correctly
concluded it was not theirs. Nothing was broken. Two stacked reasons, and both
are the same lesson:

1. **There is no Zimbo-Mart.** E1 redrew every lot from `townPlan.ts` and the
   supermarket became the *General Store* on Calle Belgrano at `(22, -41.5)`.
   `(-48, -38)` is now inside the **Village Office** — so a menu *did* open,
   with the wrong name in it, and the helper's "wrong menu → retry" branch ran
   four times and threw. The venue defs in `venues.ts` are derived from the
   plan; `town.ts` still carries a dead `venue-supermarket` definition that
   nothing places.
2. **`y: 2` in the middle of a venue is furniture now.** It used to be empty
   air inside an empty shell. Measured at the town zoom: `(22, 2, -41.5)` opens
   *Shop Shelving — Stock the Shelves*, `(22, 0.2, -41.5)` opens the venue.
   Both are correct; only one of them is this test.

Fixed in `1cf6fd1`, which also drops the spec's `mouse.wheel(0, 2600)` for
`setCameraZoom(0)` — F4 measured that wheel at eighty centimetres of camera
travel, so "zoom out until the supermarket is on screen" never did. Green,
both tests, `--workers=1`, nothing else holding a browser.

Alongside it, and with nothing else holding a browser either: `pnpm check`
**20/20 green** on a settled tree (testkit 102/102, crowding included), and
`smoke`, `m5-social` and `m2-simper` **9 passed** serially — the specs most
likely to notice a change to how every body on the map moves. The full suite
at `workers: 2` is still the open BACKLOG P1 and was not attempted.

## Still unverified, stated plainly

- **No browser check was done for the fifteen new station meshes.** The
  parallel workstream held `:5199` for the whole window, and GOTCHAS is
  explicit that a second browser contaminates a run. `pnpm check` was otherwise
  green — the single failure was `apps/game/e2e/__probe.spec.ts` (`'stats' is
  possibly null`), a temporary probe belonging to the standoff workstream,
  since deleted. **Look at the new stations in the browser before trusting
  them.**
- The houses are a metre bigger in both directions. Nothing in the plan needed
  changing for it and every test is green, but **it has not been looked at**,
  and eighteen buildings changing size is a visual change.

- The **full Playwright suite at `--workers=1` is not a usable signal from this
  session, and the reason is worth writing down.** It reported 24 passed / 14
  failed, and at least that many of the failures are self-inflicted: two other
  headed Playwright sessions were driven against the same `:5199` server while
  it ran, which is the *precise* thing GOTCHAS says starves a run ("two headed
  GPU contexts"), and one probe spec was deleted mid-flight so it counted as a
  failure of its own. On top of that a second workstream was mid-edit in
  `simWorld.ts`, `game.ts`, `townPlan.ts` and `townScenario.ts` throughout.
  **`--workers=1` only means serial if nothing else is holding a browser.**

  Re-run afterwards with nothing else running, `m2-simper` and `m4-buy`
  serially: **8 passed, 1 failed**, and the one failure is
  `m4-buy > catalog search and quality filters work` — which is the single test
  BACKLOG already had open under "re-check on a rested machine". So it is not
  new and it is not the desk fix. `m8-perf` was also run on its own and is
  green. Everything else from the big run describes a tree that was never
  committed and should be re-measured on a settled one.
- `pnpm check` was not run to completion on a settled tree for the same reason.
  `packages/content` (53 tests) and `packages/testkit` (97 tests) were both run
  directly and are green apart from `crowding.test.ts > never stacks more than a
  handful of sims in one spot`, which is the personal-space standoff above
  surfacing now that fifteen children can actually get to a desk. It measured
  green with the desk fix reverted and red with it in, but the two runs are
  minutes apart on a worktree a second agent was editing, so **treat that A/B
  as an indication and not as proof**. The standoff itself is proven; what the
  desk fix changed is how many sims arrive at one door at once.
- The **restaurant island** and the **house reachability** figures are measured,
  but nothing is fixed and no test guards them yet.
