# G3 — the world: rooms with walls, and cars at the kerb

Planned 2026-08-05 on `feat/camera-world-ux`. Two things the owner found while
playing, both of them world/architecture rather than UI:

- **A.** *"está el inodoro y una bacha ahí en una esquinita, sin paredes sin
  puerta!!!"* — every building in the village is one open room, so the
  lavatory is a toilet and a basin standing in a bare corner of the classroom.
  He wants real internal partitions, and **several** lavatories in the big
  venues.
- **B.** *"sigue habiendo autos bugeados en las puertas de los lugares en vez
  de estar todos correctamente estacionados en la calle en la vereda"* — cars
  end up across the front doors of buildings instead of parked along the kerb.

Everything below was measured against the running dev server on :5173 through
`window.__simper`, not inferred. The measurements are quoted where they matter.

---

## A. Interiors have no internal divisions

### Symptom, measured

School (`venue-school`, lot centre `(-46, 43)`, 22 × 13), read straight out of
the live game with `window.__simper.getObjects()`:

```
{"d":"toilet-basic","x":-35.7,"z":37.1}
{"d":"sink-basic",  "x":-35.6,"z":37.8}
{"d":"sofa-basic",  "x":-35.8,"z":41.6}
{"d":"trash-can",   "x":-35.5,"z":38.6}
```

The lot spans x ∈ [-57, -35], z ∈ [36.5, 49.5]. The toilet is 0.8 m from the
east wall and 0.6 m from the south wall — the corner of the classroom, in the
open, twenty desks away and in full view of all of them. There is no geometry
of any kind between it and the class, because no such geometry exists in the
game.

### Root cause

`packages/content/src/interiors.ts:133` — `class Room` models **one building
as one rectangle**. Its `inner` is the shell inset by `WALL` on all four
sides (`interiors.ts:153`), and every placement method (`againstWall`,
`anyWall`, `nearCentre`, `rows`, `table`) fits pieces into that single
rectangle. There is no sub-room, no partition, no second door.

`packages/content/src/interiors.ts:502` —

```ts
const STAFF_ROOM = ['toilet-basic', 'sink-basic', 'sofa-basic', 'trash-can']
```

and `interiors.ts:623` — `for (const defId of STAFF_ROOM) zone(defId, right)`.
The "staff room" is four objects pushed against the third-ranked wall of the
same open room. That is the whole implementation. F3's own comment says as
much: *"the washroom is never the first thing you see from the door"* — it is
a **placement preference**, never a room.

The rest of the stack is consistent with that: `buildingShell()`
(`packages/core/src/sim/buildings.ts:38`) emits exactly four outer faces with
one gap; `townNavObstacles()` (`packages/content/src/town.ts:343`) feeds only
those to the navmesh; `MergedTown` (`packages/renderer/src/TownView.tsx:241`)
draws only those. **Nothing anywhere in the repo can express an interior
wall.** This is a missing feature, not a broken one.

Secondary finding while reading: `interiors.ts:43` uses `const WALL = 0.3` to
inset furniture, while the real wall is `WALL_THICKNESS = 0.9`
(`buildings.ts:19`) centred on the footprint edge, i.e. 0.45 m inward. So
furniture may legally overlap the inner 0.15 m of plaster today. Cosmetic,
pre-existing, and worth fixing in passing — see step 3.

### Proposed change

**The shape of the idea.** A building stops being one rectangle and becomes a
**hall plus a service strip**. The strip runs the full length of one wall, is
chopped into cells, and each cell is a real room: partition walls of the same
thickness and height as the outer shell, one guaranteed doorway onto the hall.
Furniture is fitted into the cells and into the (now smaller) hall
**afterwards**, so no piece can land inside a partition — that is true by
construction, not by a collision check that could be forgotten.

Nothing is hand-placed, in keeping with GOTCHAS *"Nothing about a building is
written by hand any more"*: the strip's wall, its depth, the number of cells
and where each doorway falls are all derived from the building's own footprint
and its programme.

#### `packages/content/src/balance.ts` — new `LAYOUT` export

CLAUDE.md: *all balance numbers live in `balance.ts`*. `BALANCE` is typed
`SimBalance` (a **core** type) and these are content-generator numbers, so add
a **separate** plain export beside it rather than widening the core type:

```ts
/** How the interior generator divides a building into rooms. */
export const LAYOUT = {
  /** Clear depth of the service strip, measured from its wall. */
  serviceDepth: 3.0,
  /** …squeezed to this before the strip is abandoned entirely. */
  minServiceDepth: 2.4,
  /** The hall must keep at least this much depth or there is no strip. */
  minHallDepth: 5.0,
  /** Clear length of one lavatory cell, before piers. */
  lavatoryLength: 4.0,
  /** Wall left either side of a doorway, ≥ the navmesh erosion band. */
  minPier: 0.7,
  /** One lavatory per this many people the building is programmed for. */
  occupantsPerLavatory: 10,
  /** Nobody needs four bogs in a hamlet. */
  maxLavatories: 3,
  /** Staff who are not pupils or diners, for the occupancy estimate. */
  baseStaff: 2,
} as const
```

Consider moving `WALL`/`CORNER`/`DOOR_SPAN`/`AISLE`/`GRID` here too; optional,
and only if it does not balloon the diff.

#### `packages/content/src/interiors.ts` — the real work

1. **`Room` takes an explicit inner rect.** Today the constructor derives
   `inner` from `shell` (line 153). Change the signature to accept
   `inner: Box` plus the door point. Callers (`furnishHome`, `furnishVenue`)
   compute it. Everything else in `Room` is untouched — this is the single
   change that makes sub-rooms possible.

2. **`interface PartitionWall`** — deliberately the same shape as core's
   `WallSlab` so the renderer and the navmesh can eat it unchanged:

   ```ts
   export interface PartitionWall {
     x: number; z: number; w: number; d: number; h: number
     building: string
   }
   ```

3. **`function serviceStrip(shell, door, cells)`** — pure geometry, returns
   `{ walls: PartitionWall[]; cells: Array<{ inner: Box; door: Vec2; kind }>;
   hall: Box }`. The algorithm:

   - `serviceWall` = **the longest of the three walls that is not the door
     wall.** Derived, never typed. For the school (22 × 13, door on the north
     face) that is the 22 m far wall — which is what makes three lavatories
     physically possible.
   - `workWall` = the longest of the walls that remain, and `plan.work` /
     `plan.pupils` follow it: `room.rows('pupil-desk', n, workWall, …)` so the
     class faces the blackboard **wherever the blackboard went**. Today `far`
     is hard-wired for both (`interiors.ts:595`, `:601`); once the strip can
     claim the far wall, that assumption has to become derived or the class
     ends up facing a lavatory door.
   - Strip depth `LAYOUT.serviceDepth`, shrunk to `minServiceDepth` if the
     hall would be left thinner than `minHallDepth`, and **abandoned entirely**
     (today's open-plan behaviour, no throw) if even that is too tight. A
     building that cannot be divided is not a crash.
   - The strip stops `DOORWAY + 1 m` short of the door wall so the entrance
     corridor `Room` already reserves (`interiors.ts:164`) stays clear.
   - Cells along the strip, in order: `n` lavatories of `LAYOUT.lavatoryLength`
     each, then a staff room taking whatever is left. `n` comes from
     `lavatoriesFor()` below, then is **capped by what fits**:
     `min(n, floor(stripLength / (lavatoryLength + WALL_THICKNESS)) - 1)` —
     so the count can never demand a cell that does not exist.
   - **The doorway guarantee.** A cell is only emitted when its length ≥
     `DOORWAY + 2 * LAYOUT.minPier` (2.6 + 1.4 = 4.0 m). Its doorway is the
     gap in the spine wall, centred on the cell, `DOORWAY` wide. A cell that
     is too short is not built at all and its length is given to the staff
     room. **There is no code path that produces a room you cannot enter** —
     and a test asserts it directly rather than trusting the sentence.
   - Walls emitted: one **spine** parallel to the service wall with one gap
     per cell; one **cross** wall between adjacent cells; one **end** wall
     closing the strip. All `WALL_THICKNESS` (0.9) thick — GOTCHAS: *"wall
     slabs must be at least 0.9 m thick"* or the navmesh at `cs: 0.35` does
     not reliably see them. Height = the building's own height.

4. **`function lavatoriesFor(lot, plan)`** — how the count scales:

   ```
   occupants = (plan.pupils ?? 0) + (plan.seats ?? 0)
             + (plan.work?.length ?? 0) + LAYOUT.baseStaff
   want      = clamp(ceil(occupants / 10), 1, 3)
   ```

   Programme-driven rather than area-driven, because occupancy is what a
   lavatory serves. Expected outcome: **school 24 occupants → 3** (capped by
   the 22 m wall, so 2–3 depending on the fit — the test asserts ≥ 2 and the
   implementer records the real number); canteen (12 seats + 4 work + 2) → 2;
   club → 2; first-aid post (2 seats + 3 work + 2 = 7) → **1**.

   *On the hospital.* The owner named the hospital alongside the school. The
   village clinic is a 12 × 9 first-aid post; two lavatories in it would be a
   lie about the building rather than a fix. If he wants a hospital, the
   honest change is one line in `packages/content/src/townPlan.ts:250`
   (`w: 12, d: 9` → e.g. `w: 20, d: 12`), which the plan's own import-time
   overlap check re-verifies for free. **Ask him. Do not guess.** Listed as
   optional step 11.

5. **`furnishVenue` rewritten around the strip.** Order matters and is the
   whole safety argument:

   ```
   strip = serviceStrip(shell, lot.door, lavatoriesFor(lot, plan))
   for each cell → new Room(cell.inner, cell.door) → furnish it
   hall = new Room(strip.hall, lot.door) → work / pupils / seats / fittings
   ```

   `STAFF_ROOM` stops being appended to the main room and becomes the cells'
   programme: a lavatory cell gets `['toilet-basic', 'sink-basic']`, the staff
   cell `['sofa-basic', 'trash-can']` and a `sink-basic` if it fits. The
   existing test *"gives every building in the village a lavatory and a
   washbasin"* stays green **unchanged**, which is the point.

6. **`export const TOWN_PARTITIONS: PartitionWall[]`**, accumulated the same
   way `TOWN_FURNITURE` is, plus `partitionsIn(buildingId)` for tests and the
   debug overlay.

7. **Homes are explicitly out of scope for the first pass.** The village house
   is 10 × 8 and `furnishHome` throws (`required: true`) if a bed, a stove or
   a toilet will not fit (`interiors.ts:441`, `:446`, `:452`) — and a throw at
   module import takes the entire game down at boot. Partitioning a
   *monoambiente* is also arguably wrong: the owner asked for exactly this
   layout ("cocina-comedor-living todo junto"). If it is done later it must be
   with a **fallback, never a throw**: try with a bathroom cell, and if the
   house cannot then be furnished, furnish it open-plan as today. Step 10.

#### `packages/content/src/town.ts` + `townDerived.ts`

- `TownDefinition` gains `partitions: PartitionWall[]`
  (`town.ts:57`), filled in `townDerived.ts:162` from `TOWN_PARTITIONS`.
- `townNavObstacles()` (`town.ts:343`) appends `town.partitions` to its output.
  This is the **same array the renderer draws** — which is the letter of the
  GOTCHAS rule *"A building's walls come from `buildingShell()` in core, and
  only from there… two copies of that geometry is how you get a doorway drawn
  open and blocked on the mesh."* The rule is about a single source, and one
  exported array is a stricter single source than a shared function.

#### `packages/renderer/src/TownView.tsx`

- `TownLike` gains `partitions?: Array<{...; building: string }>` — optional,
  so `tools/screenshots/capture.mjs` and any older caller still typecheck.
- `MergedTown` (`:256`) pushes partition slabs into `shellSlabsAll`, skipping
  any whose `building === occupiedId`. Height uses the same
  `SHELL_HEIGHT[mode]` factor as the outer walls, so `walls: down` cuts the
  partitions too and you can still look into the building from above.
  Colour: a darkened tint of the building's colour, carried as a vertex colour
  — no extra material, no extra draw call.
- `Shell` (`:90`) gains a `partitions` prop and draws them as individual
  meshes at `OCCUPIED_HEIGHT`, for the one building the player is standing in.

**Draw-call impact, stated up front:** merged partitions are **+0 draw calls**
town-wide (they join the existing `shell` geometry; triangle count rises by
roughly 60 boxes ≈ 720 triangles on a 27k-triangle scene). The only cost is
**+4…8 meshes inside the `town` group while the player is inside a building**,
which is exactly the case that is already special-cased and already the
cheapest camera position in the game. Measured before/after with
`window.__simper.getRenderStats()`. Baseline recorded today at the default
camera: `{ drawn: { unlabelled: 119, town: 56 } }`.

### Couplings and risks

| Risk | Why | Mitigation |
| --- | --- | --- |
| A `work` station no longer fits in the shrunken hall | `zone()` fails soft and returns `null`, so the failure is silent | `interiors.test.ts > puts every trade the tools its career sends it to use` already catches it and **must not be relaxed**; if it fires, shrink `serviceDepth`, not the assertion |
| Doorway pinched by the navmesh erosion band | town mesh is `cs: 0.35`, `walkableRadius` erodes ~0.7 m | `minPier: 0.7` and the doorway centred in its cell; proved by a headless path test, not by reasoning |
| The testkit does not see furniture | GOTCHAS: `createTownScenario` builds from `townNavObstacles(TOWN)` alone | Partitions **are** in `townNavObstacles`, so headless proves the walls. It cannot prove a saw bench does not narrow the doorway — **that requires a browser** (step 8) |
| Old saves | `applySave` → `simWorld.restore()` replaces the ECS, so a v2 save restores the *old* furniture into a world whose navmesh now has partitions: a toilet inside a wall | Read `SimWorld.restore` and `testkit/saveMigration.test.ts` first, then bump `SAVE_SCHEMA_VERSION` to 3 with a migration that drops world objects and lets boot re-place `TOWN_FURNITURE`. Keep the v0 fixture loading. **Step 6, and it is not optional** |
| Import time | BACKLOG: the generator is already ~4.5 s cold and blew a 5 s budget | One extra `Room` per cell, but each cell is small and the hall is smaller, so the total scan area is roughly flat. **Measure the vitest collect time before and after** and put the number in HANDOFF. The new assertions are O(items × partitions) ≈ 600 × 60, negligible; **the existing O(n²) 60 s test does not get worse** |
| Lighting | `roomsOf`/`InteriorLights` is the *player's lot* build system, not town buildings | No coupling. Confirmed by reading `InteriorLights.tsx` — it consumes a `BuildSnapshot` |
| Parallel workstreams | none of this touches `simWorld.ts` or `packages/ui` | **A collides with nothing.** Only B does (see below) |

### How A is verified

1. `pnpm check` green, **plus** `cd packages/content && npx vitest run` and
   `cd packages/testkit && npx vitest run` run directly — GOTCHAS: *"Turbo's
   cache will tell you the suite is green when it is not"*, and this change
   touches exactly the package whose tests get cached.
2. New assertions in `packages/content/src/interiors.test.ts` (extensions, not
   rewrites):
   - every `toilet-`/`sink-` item lies inside a lavatory cell — *no lavatory
     in the hall*, which is the owner's bug stated as a test;
   - every cell's spine wall has a gap ≥ `DOORWAY` — *no unenterable room*;
   - no furniture box overlaps any `PartitionWall`;
   - no partition overlaps the outer door corridor;
   - the school has ≥ 2 lavatory cells and every venue has ≥ 1.
3. New assertion in `packages/testkit/src/interiors.test.ts` (it already owns
   *"lets a sim path from the street into a building"*): **path from each
   venue's street door to the toilet inside it, via the real recast mesh.**
   This is the walkability proof and it is real, because partitions are in
   `townNavObstacles`.
4. `packages/testkit/src/shifts.test.ts` and `school.test.ts` must stay green
   untouched — a shift that can no longer reach its station, or a class that
   cannot sit down, is this change breaking F1/F3.
5. `getRenderStats()` before/after, town-wide and standing inside the school.
   Record `calls`, `triangles` and the `drawn` census in HANDOFF.
6. **Browser, headed, and look at the pictures.** `pnpm screenshot`, plus a
   targeted capture: school (`focusCamera(-46, 43, 20)`) and sawmill, with
   `walls: down`. Note for whoever does it: the creation modal covers the
   canvas on a fresh profile — fill the name form first (see
   `apps/game/e2e/helpers.ts`) or the screenshot is a picture of a dialog.
   Then **walk a sim into the school lavatory and watch them go through the
   doorway**, because that is the only thing that proves the furniture in the
   cell has not blocked its own door.
7. `npx playwright test --workers=1` — `m8-town`, `m8-perf`, `m4-buy`,
   `m13-schedule`, `smoke`. GOTCHAS: the suite does not pass at `workers: 2`
   on this host; serial green first, always.

---

## B. Cars parked in doorways

### Symptom, measured

Booted the live game, ran 600 sim-minutes, and measured every vehicle against
every venue door anchor:

| household | car position | nearest venue door | distance |
| --- | --- | --- | --- |
| home-5 | (-46, -35) | `venue-hall` | **0.00 m** |
| home-16 | (-102, -51) | `venue-gas` | **0.00 m** |
| home-7 | (-16.6, -35) | `venue-clinic` | 3.40 m |
| home-13 | (-88.6, -73) | `venue-brickworks` | 3.40 m |

Two cars parked **exactly on** a venue's door anchor — the very point a sim
walks to in order to enter — and two more at 3.40 m, which is precisely
`SimWorld.PARKING_SPACE`, i.e. nudged one notch off the doorstep and no
further. This is the owner's complaint, reproduced and quantified.

### Root cause — three of them, stacked

1. **The road route ends at the destination, not on the road.**
   `packages/nav/src/town.ts:65`:

   ```ts
   return [{ x: from.x, z: from.z }, ...nodePath, { x: to.x, z: to.z }]
   ```

   `to` is passed at `packages/core/src/sim/simWorld.ts:1513` as the
   *destination* — for a venue trip, the venue object's position, which
   `apps/game/src/game.ts:152` places at `{ ...venue.door }`. So the last leg
   of every drive leaves the carriageway, crosses the setback, and stops on
   the doorstep. `tickCars` (`simWorld.ts:2538-2555`) drives the whole path
   including that leg.

2. **Parking is "wherever the path ran out".**
   `simWorld.ts:2564-2571`: the car is parked at `freeParkingNear(car.position,
   …)`. And `freeParkingNear` (`simWorld.ts:2485`) only ever avoids **other
   vehicles**, at `PARKING_SPACE = 3.4` m (`:2470`). It has no idea buildings,
   doors, kerbs or roads exist. Its own comment says so honestly — it was
   written to stop two nurses' cars occupying one square metre, and it does
   that job correctly. It was never a parking system.

3. **Nothing ever sets a car's rotation.** `apps/game/src/game.ts:163` and
   `packages/testkit/src/townScenario.ts:131` both place cars with rotation
   `0`, and `tickCars` only writes `car.heading` while the car is moving. A
   hatchback is 1.9 × 4.2 (`packages/content/src/bases.ts:999`), so rotation 0
   means the long axis runs along z. Measured: `home-17`'s car sits at
   (1, 80), which is the kerb of **Calle Alvear — an east–west street** — so
   it is broadside, sticking ~2.1 m into the carriageway and ~2.1 m into the
   verge. Every car on an east–west street is parked sideways.

**One thing that is *not* the cause, and is worth recording so nobody
"fixes" it:** `npcParkingSpots` (`packages/content/src/town.ts:192`) is
correct. Measured, `home-1`'s car sits at x = -28, which is exactly
`lot.kerb.x` for that lot — because a door is 1.5 m off the face, the setback
is 6 m, and `door + 3` therefore lands on the kerb. Initial positions are
right; only their **orientation** is wrong, and only *driving* puts a car on a
doorstep.

Also worth recording: `PARKING_SPACE` (3.4 m) is **shorter than a car**
(4.2 m). `traffic.test.ts > never parks two cars in the same space` is
currently passing on a threshold at which two cars overlap by 80 cm.

### Proposed change

**Parking becomes a table of real slots derived from the road graph**, exactly
the way every other piece of town geometry is derived from `townPlan.ts`.

#### `packages/content/src/townPlan.ts` — `PARKING_SLOTS`

```ts
export interface ParkingSlot {
  x: number; z: number
  /** Quarter turns: nose along the street. 0 for N–S, 1 for E–W. */
  rotation: number
  street: string
  /** The lot this slot fronts, when it fronts one. */
  lotId: string | null
}
export const PARKING_SLOTS: readonly ParkingSlot[]
```

Built by walking both kerb lines of every street between `st.from` and `st.to`
in `SLOT_PITCH` steps, keeping a slot only when it:

- does not overlap any lot rect (reuse the module's own `rectOf` / `overlaps`);
- is at least `DOOR_CLEAR` from every lot's `door` **and** from the straight
  segment between that door and its `kerb` — this is the single rule that
  keeps cars off doorsteps and off front paths;
- is not inside an intersection (within `w/2 + 2` of a crossing centre line);
- is inside the world (`TOWN_EXTENT`).

`rotation` comes from the street's own axis, so a parked car is always nose-on
to the kerb, never broadside. Each lot's own slot is the nearest free slot to
its `kerb`, claimed first — which keeps today's (correct) house positions and
adds the missing orientation.

**`SLOT_PITCH` must be ≥ 5.5 m** and `PARKING_SPACE` raised to match: 3.4 m is
shorter than the car it is meant to space.

Verified at import like the rest of the plan — a slot that lands on a lot or
within `DOOR_CLEAR` of a door throws rather than shipping.

`npcParkingSpots` (`town.ts:192`) becomes a thin lookup over `PARKING_SLOTS`
returning `{ x, z, rotation }`, so `traffic.test.ts:37` keeps working.

#### `packages/core/src/sim/simWorld.ts`

- `SimWorldOptions` gains `parkingSlots?: Array<{x,z,rotation}>`. Core stays
  ignorant of Simperton; content passes them, exactly as it already does for
  `workplaces`, `crimeSpots` and `funeralSpots`.
- `freeParkingNear` → `nearestFreeSlot(at, self)`: rank slots by distance to
  `at`, take the first with no other vehicle within `PARKING_SPACE`, and set
  `position`, `rotation`, `heading` and `parkedAt` from the slot. Keep the old
  ring search **only** as the no-slots-configured fallback (the testkit's
  starter scenarios), and add a door-exclusion to it so even the degenerate
  case is a badly parked car in the street rather than a car on a doorstep.
- `tickMovingPhase` (`:1513`): route the car to its **slot**, not to the
  destination — `this.roadRouter.route(car.position, slot)`. The rider then
  walks slot → door through the `to-door` stage that already exists
  (`:2573`). This removes the cause rather than cleaning up after it, and also
  stops cars driving across lawns.
- Leave `liveNavObstacles`' vehicle exclusion (`game.ts:105`) exactly as it
  is — GOTCHAS: *"a car parked as an obstacle blocks the path to itself and no
  one can ever board."* Stated here so nobody "improves" it while in the area.

#### `apps/game/src/game.ts` + `packages/testkit/src/townScenario.ts`

Pass `parkingSlots: PARKING_SLOTS` into `new SimWorld({...})`, and place the
initial household cars with `slot.rotation` instead of `0`
(`game.ts:163`, `townScenario.ts:131`).

#### `packages/renderer` — nothing

Car meshes already read `rotation` from the ECS like every other object.

### Couplings and risks

- **`packages/core/src/sim/simWorld.ts` is a parallel workstream** (sim
  behaviour / queueing). Steps 13 and 14 below touch it. **Sequence them with
  that agent or take the file when it is free** — a merge conflict in a
  3,374-line file is not worth the parallelism.
- `traffic.test.ts` has five tests over exactly this behaviour; they are the
  spec and should be *extended*, not edited to fit:
  - `parks one car per household outside its own door` (asserts within 0.5 m
    of `npcParkingSpots`) — keep that contract;
  - `drives a commuter across town and leaves the car there` — asserts
    `parkedAt`, which is still set;
  - `never parks two cars in the same space` — tighten to the real car length.
- `townPlan.test.ts > gives every parking spot clear ground` extends naturally
  to the whole slot table.
- Raising `PARKING_SPACE` makes crowding likelier; `nearestFreeSlot` ranks the
  whole table, so it degrades to "park further along the street", which is
  what a real village does.

### How B is verified

1. `pnpm check`, plus `cd packages/testkit && npx vitest run` directly.
2. **The measurement above, promoted to a spec.** New test in
   `packages/testkit/src/traffic.test.ts`: after 600 sim-minutes, *no vehicle
   is within `DOOR_CLEAR` of any venue door or any house door.* It fails on
   `main` today at 0.00 m — a regression test that is known to catch the bug
   is the only kind worth writing.
3. New test: every parked car's `rotation` matches its street's axis.
4. `npx playwright test --workers=1 m8-town.spec.ts` (buy/park/drive) and
   `m9-police` (patrol drives).
5. **Browser:** run a few sim-hours, then look at the fuel station and the
   Village Office — the two that measured 0.00 m — and at one east–west
   street for orientation. Screenshots, and *look at them*.

---

## Implementation steps

Each is one pass for one agent. Steps 1–9 are A, 12–16 are B; A and B are
independent and can run in parallel with each other.

1. **`LAYOUT` in `packages/content/src/balance.ts`.** Add the export and its
   comments only; nothing consumes it yet. *Verify:* `pnpm check`.

2. **`Room` takes an explicit inner rect.** `packages/content/src/interiors.ts`
   constructor signature + the two call sites (`furnishHome`, `furnishVenue`),
   passing the same rect it derives today so behaviour is byte-identical.
   *Verify:* `cd packages/content && npx vitest run` — every existing
   interiors test green with **no assertion changed**. If any furniture moved,
   the refactor is wrong.

3. *(optional, do only if step 2 was clean)* Align `WALL` to
   `WALL_THICKNESS / 2` so furniture stops overlapping the plaster.
   *Verify:* same suite; if pieces stop fitting, revert — it is cosmetic.

4. **`serviceStrip()` + `PartitionWall` + `TOWN_PARTITIONS`,** in
   `packages/content/src/interiors.ts`. Geometry only — do not rewire
   `furnishVenue` yet. *Verify:* new unit tests in
   `packages/content/src/interiors.test.ts` asserting, for each venue's strip:
   every cell has a `DOORWAY`-wide gap, no cell is shorter than
   `DOORWAY + 2·minPier`, no wall crosses the outer door corridor, no wall
   leaves the shell. Print the per-venue cell count and record it.

5. **Rewire `furnishVenue`** onto the strip: cells furnished first, hall
   second, `STAFF_ROOM` retired into the cell programmes, `plan.work` and
   `plan.pupils` following the derived `workWall` rather than `far`.
   *Verify:* the full existing `interiors.test.ts` green — in particular
   *"puts every trade the tools its career sends it to use"* and *"gives every
   building a lavatory and a washbasin"* — plus new assertions that no
   lavatory sits in a hall and no furniture overlaps a partition. Record the
   vitest **collect/import time** before and after.

6. **Save compatibility.** Read `SimWorld.restore` and
   `packages/testkit/src/saveMigration.test.ts`, then bump
   `SAVE_SCHEMA_VERSION` to 3 in `packages/save/src/index.ts` with a migration
   that discards world objects so boot re-derives `TOWN_FURNITURE`. Keep the
   committed v0 fixture loading through the chain. *Verify:*
   `cd packages/testkit && npx vitest run src/saveMigration.test.ts
   src/replan.test.ts`, plus `m11-saves.spec.ts`.

7. **Partitions reach nav and the renderer.** `TownDefinition.partitions`
   (`town.ts`), filled in `townDerived.ts`; appended in `townNavObstacles()`;
   `TownLike.partitions` + `MergedTown` + `Shell` in
   `packages/renderer/src/TownView.tsx`; passed from `apps/game/src/App.tsx`.
   *Verify:* `pnpm check`; new testkit test pathing from each venue's street
   door to the toilet inside it; `getRenderStats()` town-wide and inside the
   school, before/after, recorded.

8. **Browser check — the one that actually settles it.** Headed. School and
   sawmill with `walls: down`; a sim walked into the school lavatory and
   through the doorway. Screenshots into `docs/shots/`; **look at them**.
   *Verify:* the toilet is in a room; the doorway is passable with the
   furniture in place; nothing is ugly.

9. **`m8-perf` and the rest of the suite,** `--workers=1`. *Verify:* the
   50 fps bar still met town-wide; draw calls recorded in HANDOFF.

10. *(optional, ask first)* **Home bathrooms.** Only with a no-throw fallback
    to open-plan. The owner explicitly asked for the *monoambiente*; confirm
    before building it.

11. *(optional, ask first)* **Grow `venue-clinic`** in `townPlan.ts` if he
    wants a hospital with more than one lavatory.

12. **`PARKING_SLOTS` in `packages/content/src/townPlan.ts`,** with the
    import-time check. `npcParkingSpots` becomes a lookup over it.
    *Verify:* extend `townPlan.test.ts > gives every parking spot clear
    ground` to the whole table; assert no slot is within `DOOR_CLEAR` of any
    door or front path; assert `rotation` matches the street axis; assert
    every house has a slot.

13. **`SimWorld` parks into slots.** `parkingSlots` option; `freeParkingNear`
    → `nearestFreeSlot`; raise `PARKING_SPACE` past the car's 4.2 m length.
    ⚠ **`packages/core/src/sim/simWorld.ts` — collides with the sim/queueing
    workstream. Coordinate.** *Verify:* `cd packages/testkit && npx vitest run
    src/traffic.test.ts` including the new "no car within `DOOR_CLEAR` of a
    door after 600 minutes" test, which must fail before this step and pass
    after.

14. **Drive to the slot, not to the door.** `tickMovingPhase` routes the car
    to its slot; the rider walks the last stretch. ⚠ **Same file, same
    collision.** *Verify:* `traffic.test.ts` in full; assert the parked
    position is within a metre of a slot, never of a door.

15. **Wire it up:** `parkingSlots: PARKING_SLOTS` and `slot.rotation` at
    `apps/game/src/game.ts:163` and
    `packages/testkit/src/townScenario.ts:131`. *Verify:* `pnpm check`;
    `npx playwright test --workers=1 m8-town.spec.ts m9-police.spec.ts`.

16. **Browser check for B.** Run a few sim-hours; look at the fuel station and
    the Village Office (both measured at 0.00 m today) and at one east–west
    street for orientation. Screenshots; look at them.

17. **Docs.** `docs/HANDOFF.md` (what changed, the before/after draw-call and
    census numbers, the measured car-to-door distances), `docs/BACKLOG.md`
    (stage G entries closed), `docs/GOTCHAS.md` — at minimum these two new
    landmines:
    - *A room without a doorway is worse than no room.* Partition cells are
      only emitted when they are long enough to hold a `DOORWAY` gap plus two
      `minPier`s; never relax that to squeeze in one more lavatory.
    - *A road route's last waypoint is the destination, not a road node.*
      `RoadGraph.route` appends `to` verbatim, which is how cars came to park
      on doorsteps. Anything that consumes a route must decide for itself
      where the road ends.

18. **Commit.** Conventional, small and scoped — at least one commit for A and
    one for B.
