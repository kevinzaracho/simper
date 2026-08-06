# G2 — behaviour: taking turns, doing the job, and walking through doors

Planned 2026-08-05 on `feat/camera-world-ux`. Three things the owner found
while playing, all of them sim behaviour rather than world geometry:

- **A.** *"parece que se apilan todos los sims en donde sea que vayan"* — at the
  school they stack onto the one corner that has the toilet and the washbasin
  instead of taking turns; *"unos pocos se sientan a estudiar o parecen hacer
  algo"*.
- **B.** *"están todos iguales, nadie parece hacer nada"* — a workplace reads as
  static even though `tickShift` shipped last session.
- **C.** Following an NPC home: at the front door the sim **vanishes** and later
  reappears; on leaving it walks to the door, vanishes, and is nowhere in a
  wide camera view.

Everything below was **measured** in the headless testkit against this branch
(`createTownScenario({ seed: 41, randomIncidents: false })`, a full sim-day
from 08:00), not inferred. The diagnostic harness was temporary and has been
deleted; every number in this document is reproducible by re-creating it from
the recipes in "How it is verified".

---

## What the day actually looks like today

Census per sim-hour, whole village, 52 sims (51 NPCs + player). `maxCluster` =
the largest number of live sims within 1.6 m of one another; `inCluster3+` =
how many live sims are in a clump of three or more; `onStation` = sims whose
current action targets a trade station or a pupil desk.

| hour | live | dormant | atWork | idle | onStation | maxCluster | inCluster3+ | inSchool |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 09 | 52 | 0 | 8 | 22 | 22 | 2 | 0 | 16 |
| 11 | 52 | 0 | 9 | 22 | 23 | 2 | 0 | 16 |
| 13 | 50 | 2 | 9 | 4 | 23 | 2 | 0 | 16 |
| 16 | 36 | 16 | 3 | 21 | 7 | 5 | 8 | 5 |
| 17 | 49 | 3 | 1 | 26 | 3 | **8** | **22** | 10 |
| 18 | 48 | 4 | 1 | 30 | 1 | **10** | 19 | 10 |
| 19 | 50 | 2 | 0 | 25 | 1 | **10** | **23** | 10 |
| 20 | 51 | 1 | 0 | 20 | 0 | 9 | 22 | 10 |
| 21 | 49 | 3 | 0 | 13 | 0 | 6 | 17 | 3 |

Two facts jump out and they are the spine of this whole document:

1. **The pile-up is an evening phenomenon and it is a bathroom queue.** During
   school and work hours the largest clump in the entire village is two people.
   From 16:00 it climbs to ten, and **half the live population is in a clump of
   three or more**.
2. **Ten sims are still standing in the school at 20:00**, seven hours after the
   school day ended at 13:00.

Dumping the 18:00–21:30 clumps by name, position and current action:

```
── h=18.0 (live=47)
Ailén Álvarez  (student) @-36.8,38.3 near=10 use-toilet/moving q=0
Marta Benítez  (worker)  @-36.8,37.6 near=10 IDLE            q=0
Néstor Cabrera (worker)  @-36.7,37.6 near=10 IDLE            q=0
Bruno Cabrera  (student) @-36.3,37.6 near=9  IDLE            q=0
Camila Cabrera (student) @-38.1,37.6 near=6  use-toilet/moving q=0
Facundo Gómez  (student) @-36.2,38.2 near=8  use-toilet/moving q=0
Guada Gómez    (student) @-37.8,37.6 near=7  use-toilet/moving q=0
Mabel Ledesma  (retired) @-37.1,37.6 near=9  IDLE            q=0
…
── h=21.5
Hugo Ferreyra  (worker)  @73.3,33.3 near=6 use-toilet/moving q=0
Carlos Ibarra  (worker)  @73.8,32.8 near=6 use-toilet/moving q=0
Iván Ibarra    (student) @73.9,32.2 near=6 use-toilet/moving q=0
Damián Paredes (worker)  @73.3,32.9 near=6 use-toilet/moving q=0
```

And what stands at those coordinates:

```
-36.8,37.6  venue=venue-school   toilet-basic@-35.7,37.1  sink-basic@-35.6,37.8
                                 trash-can@-35.5,38.6  pupil-desk@-36.1,39.9
 73.3,32.4  venue=venue-dairy    toilet-basic@73.1,31.7   sink-basic@73.8,31.6
-12.5,85.6  venue=venue-club     toilet-basic@-11.7,85.1  sink-basic@-11.6,85.8
```

That is the owner's sentence, reproduced to two decimal places: **ten sims
inside the school, packed into the 1.5 m corner that holds the toilet and the
washbasin, half of them permanently in phase `moving` towards the same toilet.**

Failure counters over the same run (15 sim-hours, 51 NPCs):

```
actionFailed reasons: in-use=74, no-path=235
longest stationary-and-idle streak: 235 sim-minutes — Tito Sosa @21.5,85.9
```

Nearly **four sim-hours** of one sim standing perfectly still with an empty
queue. That is problem A and problem B in one number.

---

## A. Sims pile up instead of taking turns

### Symptom

Measured above: clumps of up to ten, five to six of them simultaneously
`use-toilet/moving` towards a single `toilet-basic`, indefinitely.

### Root cause — four of them, stacked

**A1. Reservation happens on *arrival*, not on *selection*.**

`packages/core/src/sim/simWorld.ts:1562` — `object.inUseBy = sim` is set in
`tickMovingPhase`, i.e. the moment the sim finishes walking:

```ts
object.inUseBy = sim
action.phase = 'performing'
```

Every *selector* filters on that same flag — `tickAutonomy`
(`simWorld.ts:3300` `if (object.inUseBy !== null) continue`), `freeStation`
(`simWorld.ts:2158`), `seatFor` (`simWorld.ts:1695`), `carryToTable`
(`simWorld.ts:1815`) — but nothing writes it until somebody has walked all the
way there. `tickAutonomy` iterates **every idle sim inside one tick**
(`simWorld.ts:3283`), so all of them see the same toilet free and all of them
pick it. Six sims in phase `moving` toward one toilet is not a coincidence in
the data; it is the arithmetic of this loop.

**A2. A sim whose target was taken on arrival gives up and does nothing.**

`simWorld.ts:1544-1548`:

```ts
if (object.inUseBy !== null && object.inUseBy !== sim) {
  queue.current = null
  this.bus.emit('actionFailed', { sim, action, reason: 'in-use' })
  return
}
```

`queue.current = null` and no replacement. There is **no queueing concept in
the codebase at all** — no wait list, no turn order, no re-target. The sim then
falls to `tickAutonomy`, which will not act again until `auto.idleTicks >=
graceTicks` (`simWorld.ts:3296-3297`, `graceMinutes: 5` in
`packages/content/src/balance.ts:28`), and then very often re-picks the same
toilet, because it is the highest-scoring thing in the building and by then it
is free again. That is the loop the owner is watching. 74 `in-use` failures in
15 hours is the same loop counted.

**A3. `no-path` is a silent drop, and the sim retries it forever.**

`simWorld.ts:1415-1419` (and `:1388-1392` for `GO_HERE`):

```ts
const path = this.pathFinder.findPath(pos, target)
if (!path) {
  this.bus.emit('actionFailed', { sim, action, reason: 'no-path' })
  return            // ← queue.current is never set
}
```

The action was already `shift()`ed off the queue in `tickActions`
(`simWorld.ts:1313`), so it is **lost**. Nothing records that this sim cannot
reach this object, so autonomy re-scores, picks the same unreachable thing, and
fails again — every grace period, for the rest of the game. **235 `no-path`
failures in fifteen hours**, and a sim who stood still with an empty queue for
**235 sim-minutes**. Note this also silently discards a *player's* order.

**A4. There is no idle behaviour, and nothing sends anyone home when the day's
business is done.**

`tickAutonomy` ends at `simWorld.ts:3344`: `if (best && best.score >= minScore)`.
Below `minScore` (8) the sim simply does nothing, this tick and every tick. And
`tickNpcs` only sends an NPC home when a need drops under `NPC_ERRAND_NEED`
(28, `simWorld.ts:1024`, checked at `:1097`) or at `sleepHour`
(`:1109`). The school day ends at 13:00 (`content/src/town.ts:266`) and
**nothing sends the class home** — hence ten children still in the classroom at
20:00. Same for workers: `tickCareers` clears `atWork` at `endHour`
(`simWorld.ts:2232`) and deliberately leaves them standing where the last task
left them, with no instruction to go anywhere.

So the evening crowd is: everyone whose day ended, still in the building,
cycling on the one public toilet it contains, because their bladder is the only
need the building can serve and the toilet keeps rescuing it just enough that
they never hit the "go home" threshold.

**A5. Separation is switched off for exactly the sims who work shoulder to
shoulder.** `tickPersonalSpace` (`simWorld.ts:1435`) skips two categories:

```ts
if (this.world.getComponent(e, Npc)?.dormant) continue
if (this.world.getComponent(e, Career)?.atWork) continue   // ← :1441
```

The comment says *"dormant/at-work sims are not really on the map"*. Since F1
that is false: an at-work sim is standing in a room in front of the player, and
two of them can occupy the same square centimetre. This is the `atWork`-in-a-
filter mistake in a second location — not the renderer this time, but the same
wrong assumption.

**Aggravating (not causing), and owned by the parallel workstream:** every venue
in the village has exactly **one** toilet, one sink and one sofa —
`packages/content/src/interiors.ts:502` `STAFF_ROOM`, applied once at `:623`.
Measured across all thirteen venues: `venue-school: toilet-basic, sink-basic,
sofa-basic`. G3 step 5 turns that into per-cell lavatories scaled by occupancy;
**do not touch `STAFF_ROOM` in this workstream.**

### Proposed change, per file

#### `packages/core/src/sim/components.ts`

Add two optional fields to `WorldObjectData` (a *field* addition, not a
component rename — old saves hydrate with them `undefined`, exactly as
`companion?` and `parkedAt?` already do):

```ts
/** Who has this earmarked but has not arrived yet. Cleared on arrival,
 *  on failure, on cancel, and by the sweep in `tickActions`. */
claimedBy?: Entity | null
/** Sim-minute the claim lapses, so a broken chain cannot lock a bed forever. */
claimedUntilMinutes?: number
```

Add an optional field to `AutonomyData` for the unreachable-target cooldown:

```ts
/** Objects this sim could not path to, and when to forget that. */
avoid?: Array<{ object: Entity; untilMinutes: number }>
```

Both are optional so `packages/testkit/fixtures/save-v0.json` keeps loading —
GOTCHAS, *"component renames break saves"*. **No new `defineComponent` is
needed for these two.** One *is* needed for the queue (below).

#### `packages/core/src/sim/simWorld.ts`

1. **`claim(sim, entity)` / `releaseClaim(sim, entity)` helpers**, and a
   predicate `isTaken(object, by)` = `inUseBy` set by someone else **or**
   `claimedBy` set by someone else and `claimedUntilMinutes > now`.
   Replace the four raw `inUseBy !== null` selector checks
   (`:1695` `seatFor`, `:1815` `carryToTable`, `:2158` `freeStation`,
   `:3300` `tickAutonomy`) with `isTaken`.
2. **Claim on queue, not on arrival.** `queueInteraction` (`:651`) claims the
   object when the action is pushed, with
   `claimedUntilMinutes = now + CLAIM_MINUTES`. `tickMovingPhase` clears the
   claim when it sets `inUseBy` (`:1562`). `releaseObject` (`:1979`),
   `cancelAction`, `showGuestOut`, and every `queue.current = null` failure path
   clear it too.
3. **A sweep, in the spirit of `tickMeals`.** Once per tick in `tickActions`,
   clear any claim whose claimant no longer has that object anywhere in
   `current`/`companion`/`pendingCompanion`/`queue`, or whose
   `claimedUntilMinutes` has passed. GOTCHAS, *"anything a sim can hold, they
   can hold forever"* — a claim is exactly such a thing, and it gets the same
   repair rather than a promise.
4. **`WaitingFor` — a real queue.** New component via `defineComponent`
   (GOTCHAS: registers in `componentRegistry`, saves serialize by NAME):

   ```ts
   export interface WaitingForData {
     object: Entity
     interactionId: string
     /** Position in the line; drives the stand slot. */
     slot: number
     sinceMinutes: number
     source: ActionSource
   }
   ```

   When a selector's best choice is `isTaken`, and the need is urgent enough to
   be worth waiting for, the sim takes the next free slot and walks to
   `standOffset + lateral * 1.1 * (slot + 1)` — a **deterministic** offset from
   the object's own stand spot, laterally along the object's face, so a line
   forms instead of a heap. A new `tickQueues` system (registered **after
   `actions`, before `npcs`**, so it sees this tick's releases and `tickNpcs`
   sees this tick's queue state) does three things per tick: promote slot 0 into
   a real `queueInteraction` the instant the object frees; compact the slots
   when somebody leaves; and evict anyone whose `sinceMinutes` exceeds
   `QUEUE_PATIENCE` so a queue can never become the new way to stand still.
5. **Never freeze.** In `tickAutonomy`, when nothing scores ≥ `minScore` and
   `auto.idleTicks` exceeds a fallback threshold, do *something* in this
   priority order: (a) if the sim is an NPC whose day's business is done and
   they are not at home, `queueGoHere(npc.homeSpot)`; (b) if a sim is within
   social range, `queueSocial`; (c) a short wander — `queueGoHere` to a point
   drawn from `this.rng.fork('idle')` within a few metres, snapped with
   `pathFinder.closestPoint`. **All randomness through the seeded `Rng`**, never
   `Math.random()`.
6. **Unreachable is remembered.** On `no-path` in `startAction`
   (`:1392`, `:1418`), push `{ object, untilMinutes: now + AVOID_MINUTES }` onto
   `Autonomy.avoid`; `tickAutonomy` and `freeStation` skip anything on that
   list. Prune expired entries in the same pass. This is the difference between
   235 identical failures and one.
7. **Delete the `atWork` skip in `tickPersonalSpace` (`:1441`).** An at-work sim
   is on the map. Keep the `dormant` skip only until step C lands, then delete
   that one too.
8. **The day ends and people go home.** In `tickNpcs`, a student past
   `school.endHour` queues `homeSpot`; in `tickCareers`, when `atWork` is
   cleared at `endHour` (`:2232`), an NPC (never the player — the player's sim
   answers to the player) queues `homeSpot` with `{ drive: true }`.

#### `packages/content/src/balance.ts`

All four new numbers live here, nowhere else:

```ts
autonomy: {
  …
  /** How long an earmarked object stays earmarked without arrival. */
  claimMinutes: 20,
  /** How long a sim will stand in line before giving up. */
  queuePatienceMinutes: 25,
  /** How long an unreachable object is ignored by that sim. */
  avoidMinutes: 45,
  /** Idle this long with nothing worth doing → wander or go home. */
  idleFallbackMinutes: 12,
}
```

`SimBalance['autonomy']` in `packages/core/src/sim/types.ts` widens to match.

### Couplings and risks

| Risk | Why | Mitigation |
| --- | --- | --- |
| **`simWorld.ts` collides with G3 steps 13–14** | G3-B rewrites `freeParkingNear` and the drive branch of `tickMovingPhase`; G2 touches `tickMovingPhase`'s *arrival* branch and six other methods in the same 3,374-line file | **Do not run G2 and G3-B concurrently.** Sequence, or take the file when it is free. G3-A (interiors/renderer) is safe to run alongside |
| Claims that never clear = a bed nobody can use | Precisely the `Carrying` landmine | Timeout **and** a per-tick sweep, both. A test asserts no object is claimed by a sim that is not pursuing it |
| System order | GOTCHAS: *"system order in the `SimWorld` constructor is load-bearing"* | `tickQueues` goes **after `actions`, before `npcs`**. State the reason in a comment; the BACKLOG's system-order guard test would be a cheap thing to add here |
| Save compatibility | New `WaitingFor` component + new optional fields | `defineComponent` for the component; optional fields for the rest; `packages/testkit/src/saveMigration.test.ts` must stay green with the **old** v0 fixture |
| Autonomy is O(sims × objects) **every tick** once a sim is past grace | `auto.idleTicks` is only reset on success (`:3346`), so an idle sim rescans several hundred objects every tick. 30 idle sims × ~800 objects is the evening steady state today | The A5/A8 fixes cut the idle population sharply. If it is still hot, round-robin the scan (one sim per tick) — measure with `getRenderStats`/a tick timer before changing it. GOTCHAS: *"measure before you optimise"* |
| G3-A lands more lavatories | Changes the numbers this plan measured | Re-run the crowding measurement after G3 step 5 and record both figures in HANDOFF |

### How A is verified

1. `pnpm check`, **plus** `cd packages/testkit && npx vitest run` run directly —
   GOTCHAS: *"Turbo's cache will tell you the suite is green when it is not"*,
   and this changes exactly the package whose tests get cached.
2. **New `packages/testkit/src/crowding.test.ts`**, all four of which fail on
   this branch today with the numbers quoted:
   - *nobody stacks* — sampling every 30 sim-minutes across a full day, no more
     than **3** live sims within 1.6 m of one another. Today: **10**.
   - *no two sims chase the same object* — at every sample, no two sims have the
     same `queue.current.objectEntity` while both are in phase `moving`. Today:
     six on one toilet.
   - *nobody freezes* — no sim is stationary with an empty queue for more than
     **20** consecutive sim-minutes. Today: **235**.
   - *the failure budget* — over a sim-day, `actionFailed` with `reason:
     'no-path'` ≤ 20 and `'in-use'` ≤ 20. Today: **235 / 74**.
3. **New assertion in `packages/testkit/src/school.test.ts`**: sixty sim-minutes
   after `school.endHour`, no student is inside the school shell. Today: ten,
   seven hours later.
4. `packages/testkit/src/shifts.test.ts`, `townLife.test.ts`, `career.test.ts`
   green untouched. `career.test.ts` is the long one — if it fails with *"hunger
   collapsed"* that is the balance margin BACKLOG warns about and a real signal;
   *"Test timed out"* is the machine.
5. **Browser.** GOTCHAS: *"furniture is a nav obstacle in the app but not in the
   testkit"* — a queue slot that is green headless can be inside a bookcase in
   the real game. Headed, `focusCamera` on the school and the sawmill, run a few
   sim-hours at speed, and **watch a line form and move**. Screenshots, and look
   at them.

---

## B. Work looks identical everywhere and nobody seems to be doing anything

### Symptom

*"están todos iguales, nadie parece hacer nada."*

### What the measurement rules out, and what it does not

Of the four candidate causes in the brief, the data settles three of them.

**(a) Sims not reaching stations — false.** At 09:00–13:00, `onStation` is
22–23 of 52 sims, against `atWork` of 8–9 (the rest are the fifteen pupils at
their desks). `shifts.test.ts` already asserts every on-shift worker is inside
their own walls and holding a tool, and it passes. Workers do arrive and do
work.

**(b) Too few stations — marginal, and it bites at the edges.** Headcount from
`packages/content/src/padron.ts:82` against the `work` programme in
`interiors.ts:504`:

| trade | workers | stations placed | in `CareerDef.stations` |
| --- | --- | --- | --- |
| sawmill | 3 | 5 | saw-bench, log-stack, lumber-rack |
| dairy | 3 | 4 | milking-stall, milk-churn |
| brickworks | 3 | **3** | clay-press, brick-kiln |
| culinary | 2 | 4 placed, **2 listed** | prep-station, service-pass |
| business | 2 | 3 | filing-cabinet |
| medicine | 2 | 3 | exam-couch, medicine-cabinet |

Brickworks is exactly break-even and the restaurant's stove and fridge are
placed but **not listed** in `careers.ts:28`, so a second cook has nothing free
the moment the first takes both. And when `tickShift` finds nothing free it
falls straight through (`simWorld.ts:2206-2208`, "yielding to autonomy is the
whole fallback") — into the toilet queue of problem A. **B and A are the same
crowd seen from two angles.**

**(c) It reads as static — true, and this is the main one.** Two independent
reasons:

- **`freeStation` always picks the nearest** (`simWorld.ts:2170-2173`, `if
  (!best || distance < best.distance)`). A sawyer standing at the saw bench is
  at distance 0 from the saw bench, so the next task is the saw bench again, and
  the one after that. **A shift is one animation on a loop.** There is no
  variety in it by construction, and the seeded `Rng` — which exists precisely
  for this — is not consulted anywhere in the shift path.
- **At the zoom the town is played at, every sim is a three-box stand-in.**
  `packages/renderer/src/Character.tsx:29` `const FAR_METRES = 44`: past 44 m
  the articulated body (elbows, knees, sixteen hand activities from E8) is
  swapped for `stub`, three boxes with no arms. `packages/renderer/src/…
  views.tsx:189` `OBJECT_DRAW_DISTANCE = 95` plus a frustum test does the same
  to furniture. A stand-in cannot saw, teach, or churn butter; every sim in
  frame is literally identical. HANDOFF records that raising this to 70 m took
  the headless suite from 147 to 519 visible sim meshes and knocked it over — so
  this is a real constraint, not a number to nudge.

**(d) A third of the village has no programme at all, and that is most of what
he is seeing.** `atWork` peaks at **9** out of 52. Five farmhands have no career
(BACKLOG E10: *"the paddocks are open ground with no door"*), the homemakers,
the retired and, after 13:00, the fifteen students have nothing scheduled
whatsoever. `idle` measured 20–30 across the whole evening. **The town reads as
idle because most of it is idle**, and no amount of station polish changes that.

**One more real bug found while reading, which belongs here:**
`tickNeedsDecay` still skips at-work sims (`simWorld.ts:1240`, *"the
rabbit-hole workplace covers basic needs"*). That comment is a survivor of the
rabbit hole F1 deleted. A worker with no free station therefore has needs
**frozen** and separation **off** (A5) — half a rabbit hole, still there.

### Proposed change, per file

#### `packages/core/src/sim/simWorld.ts`

1. **`freeStation` picks with the dice, not with a ruler.** Gather every free
   station in the building, drop the one the sim used last, and `rng.fork(
   'shift-' + careerId).pick(...)` from the rest — falling back to nearest when
   only one is free. Store `lastStationDefId?: string` on `CareerData` (optional
   field, saves load unchanged) so "the same tool twice running" is avoidable
   rather than guaranteed.
2. **Delete the `atWork` skip in `tickNeedsDecay` (`:1240`).** Needs decay at
   work like everywhere else. This is what makes `SHIFT_BREAK_NEED` (34,
   `:2124`) mean something — and it is why it must land *after* G3 gives venues
   more than one lavatory, or every workplace gets problem A at 15:00.
3. **`tickShift`'s "every bench taken" branch stops being a shrug.** Either take
   a place in the `WaitingFor` line for a station, or do the trade's non-station
   work (tidy, talk to a colleague) — never fall silently through to generic
   autonomy, which is what routes a worker to the staff toilet.

#### `packages/content/src/careers.ts`

4. Widen `stations` where the building already has usable tools the career does
   not list — `culinary` gains `stove-basic`; `business`/`education` gain `desk`
   / `computer` if those have a `careerPerformance` interaction (they do not
   today — see step 5).

#### `packages/content/src/bases.ts`

5. Give the two-or-three "surplus" fittings a work interaction so a second
   worker has somewhere to be, using the existing `station()` helper at
   `bases.ts:29` (which already forces `advertised: {}` so the neighbours never
   wander in to have a go). New content must carry a Spanish name and a sound —
   GOTCHAS, *"new content fails the coverage tests until it is finished, on
   purpose"* (`apps/game/src/i18n-content.test.ts`, `sound.test.ts`).

#### `packages/content/src/interiors.ts` — **collides with G3 step 5**

6. Scale each venue's `work` list so it is at least `workers + 1`. **This edits
   the same `PROGRAMME` table G3's `furnishVenue` rewrite reorganises. It must
   land after G3 step 5, not beside it.**

#### `packages/renderer/src/Character.tsx`

7. **Measure before changing `FAR_METRES`.** Boot the running dev server, put
   the camera where the owner plays, and read
   `window.__simper.getRenderStats()` — if the `sims` census is stand-ins at
   that zoom, the LOD is the answer to *"todos iguales"*. If it is, prefer a
   **screen-space size** test (project the sim's height; articulate while it
   covers more than N pixels) over a raw metre threshold, so the far zoom stays
   as cheap as it is today and the indoor zoom is always articulated. Gate any
   change behind the existing `isSoftwareRenderer` escape so the headless suite
   does not go from 147 to 519 meshes again.

### Couplings and risks

- Steps 1–3 are in `simWorld.ts` → the **G3-B collision** applies.
- Step 2 (needs decay at work) **must not ship before G3 gives venues more than
  one lavatory**, or it manufactures problem A inside every workplace at once.
- Step 6 collides with G3 step 5 by construction.
- Step 7 is a performance change wearing a behaviour hat. HANDOFF's F4 numbers
  are the baseline; anything here is re-measured with `getRenderStats` and
  `m8-perf --workers=1`, never with a frame-rate impression.
- Steps 4/5 add content → i18n and sound coverage tests fail until finished.

### How B is verified

1. **New test in `packages/testkit/src/shifts.test.ts`: *a shift is varied.***
   Over four sim-hours, at least half the workers who are on shift use **two or
   more distinct station `defId`s**. Fails today by construction — `freeStation`
   returns the nearest, which is the one they are standing at.
2. **New test: *a worker never joins the bathroom queue.*** No sim with
   `Career.atWork === true` has a current action targeting a `plumbing`-category
   object while a station in their building is free.
3. **New test: *needs move at work.*** A worker's `hygiene` at the end of a
   shift is lower than at the start (fails today: frozen).
4. `shifts.test.ts`'s four existing tests green **unchanged**.
5. `apps/game/src/i18n-content.test.ts` and `sound.test.ts` green for any new
   interaction.
6. **Browser, and this is the one that answers the owner.** Headed, camera on
   the sawmill and the school at the zoom he plays at; run a shift; screenshot
   at 09:00, 10:00 and 11:00 and confirm the same worker is doing **different
   things** and that arms are visible. `getRenderStats` before/after.

---

## C. Sims teleport at doors

### Symptom

Following an NPC home: at the door the sim vanishes; later it is inside. On
leaving, it walks to the door, vanishes, and is nowhere in a wide view.

### Root cause — one mechanism, and it is a game-state flag inside a renderer filter

**Yes. This is the exact mistake HANDOFF and GOTCHAS record as the worst bug the
project has shipped, in a second flag.**

`apps/game/src/SimDriver.tsx:334`:

```ts
.filter((s) => !s.dormant && !s.driving)
```

The comment directly above it explains, correctly and at length, why `atWork`
was removed from that list. `dormant` was left in.

`packages/core/src/sim/simWorld.ts:1097-1119` — `tickNpcs` sets it:

```ts
const distHome = Math.hypot(npc.homeSpot.x - pos.x, npc.homeSpot.z - pos.z)
if (distHome < 1.5) {
  npc.dormant = true
  queue.current = null
  queue.queue.length = 0
  this.world.removeComponent(e, Movement)
}
```

and `homeSpot` **is the front door**: `apps/game/src/game.ts:167`
`const home = house?.door ?? spec.homeSpot`, passed as `homeSpot` at `:177`
(same in `packages/testkit/src/townScenario.ts:151`). GOTCHAS: doors sit ~2 m
*off* the building face so the navmesh erosion band does not swallow them — so
the sim disappears standing on the doorstep, outdoors.

Measured transitions (`HIDE` = `dormant` became true, `SHOW` = false):

```
HIDE Julio Benítez  h=11.1 at -12.78,36.22  door=-13.0,36.0  dist=0.31
HIDE Marta Benítez  h=11.1 at -13.22,35.78  door=-13.0,36.0  dist=0.31
SHOW Julio Benítez  h=13.4 at -12.78,36.22  door=-13.0,36.0  dist=0.31
SHOW Marta Benítez  h=13.4 at -13.22,35.78  door=-13.0,36.0  dist=0.31
HIDE Bruno Cabrera  h=13.6 at  16.98,37.46  door= 17.0,36.0  dist=1.46
HIDE Kevin Maidana  h=13.6 at  17.00,51.50  door= 17.0,53.0  dist=1.50
HIDE Iván Ibarra    h=14.0 at  50.59,35.23  door= 52.0,35.0  dist=1.43
```

Every one of them within **1.5 m of their own front door**, and reappearing at
the identical coordinates hours later. While hidden they do not move — the
dormant branch (`simWorld.ts:1050-1057`) regenerates every need at
0.6/sim-minute, which keeps every score below `minScore` so autonomy never picks
anything. **A dormant sim is a person standing invisibly on their own doorstep
for two hours while their needs refill by magic.** There is no entering
animation because there is no entering: the house interior is never used.

This is *also* why the game reads as emptier than it is: measured, **37 of 51
NPCs are dormant at midnight and 16 at 16:00**.

Secondary, and **owned by G3-B, not by this plan**: `tickCars`
(`simWorld.ts:2564-2571`) teleports the car from the end of the road route to
`freeParkingNear` while the rider stays where the route ended. That is a visible
jump of the *car*. G3 step 14 removes the cause by routing to the slot.

### Proposed change, per file

The principle, stated the way F1 stated it: **if a sim should not be seen, it is
because they are somewhere else, not because they are invisible where they
stand.** Every house has been furnished since E3 — a bed per resident, a toilet,
a stove, a table (`interiors.ts:422 furnishHome`) — and those belong to that
household, so `mayUse` already lets the residents use them and keeps everyone
else out. There is a real room to walk into. Home stops being a rabbit hole the
same way work did.

1. **`apps/game/src/SimDriver.tsx:334` → `.filter((s) => !s.driving)`**, with
   the comment extended to say that `dormant` was the second such flag and that
   the filter is now closed to game state permanently.
2. **`packages/core/src/sim/simWorld.ts` — `tickNpcs` rewritten around going
   *inside*.**
   - Night: instead of `npc.dormant = true`, `queueInteraction` on a free bed
     belonging to this sim's household (`mayUse` + the `isTaken` predicate from
     A), falling back to any household object with an `energy` interaction, and
     only then to standing at home. The walk from the door to the bed is a
     normal path on the real navmesh, so it is a walk on screen.
   - Errand: the same, aimed at the need that triggered it (toilet, fridge,
     shower) — which is what the `advertised` scoring in `tickAutonomy` already
     does well; the errand branch can simply hand the sim to autonomy once they
     are inside, rather than parking them.
   - The dormant needs-regeneration block (`:1050-1057`) is deleted with it. Its
     replacement is the furniture that is already in the house.
3. **`NpcData.dormant` stays in the component**, always `false`, so old saves
   load without a migration; `listSims()` keeps reporting it (the debug API and
   `m5-social.spec.ts:54` read it). Deprecate it in a comment; delete it in a
   later pass with a save migration, not in this one.
4. **`tickPersonalSpace` (`:1440`) drops the `dormant` skip** once nobody is
   dormant, so families inside one 10 × 8 room do not stand in each other.
5. **The cost, stated up front.** Every NPC is live and drawn all night. Two
   things get more expensive and both are measured, not guessed: the autonomy
   scan (A's coupling table) and the sim mesh census. Mitigation if it bites:
   round-robin the autonomy scan, and lean on `Character.tsx`'s existing LOD —
   **never** by hiding a sim again.

### Couplings and risks

| Risk | Why | Mitigation |
| --- | --- | --- |
| **Perf: 51 sims live 24 h instead of ~15 at night** | dormancy was doing real work | Measure `getRenderStats` and the tick cost before and after; HANDOFF's own conclusion is that *"the sims are worth three frames"*, but that was measured with dormancy on. **Re-measure, do not assume** |
| Interior walkability | GOTCHAS: the testkit's town mesh has **no furniture**, the app's does | A sim can path to their bed headless and be stuck in the doorway in the game. **Browser check is mandatory**, and G3-A is adding partitions to the same rooms |
| `m5-social.spec.ts:54` asserts on `!dormant` | it counts non-dormant sims | Still true and trivially satisfied; check it does not now over-count |
| Old saves carry `dormant: true` | a loaded save would hide those sims forever | Clear `dormant` on `restore()`, or ignore it in `tickNpcs` — one line, and it must be in the same commit |
| Needs no longer refill for free at home | dormancy was giving 0.6/min on every need | This is the point, but it changes the balance of `career.test.ts` (*"stays financially afloat over 2 sim-weeks"*). BACKLOG already flags that test's margin. Run it directly, three times |

### How C is verified

1. **New `packages/testkit/src/coming-home.test.ts`:**
   - *nobody blinks out* — over a sim-day, `simWorld.listSims()` never reports
     `dormant: true` for any sim.
   - *arriving home is a walk* — sampling every 0.5 sim-minutes, no NPC's
     position moves more than `walkSpeed × 0.5 × 1.5` in one sample, excluding
     ticks where the sim has a `CarTrip` rider relationship. GOTCHAS warns not
     to poll `CarTrip` itself — filter on the rider link, not on the component's
     presence in a poll.
   - *home is used* — by 02:00, at least three-quarters of NPCs are performing
     an interaction on an object owned by their own household (i.e. they are in
     bed), and their position is inside their own house rect.
2. `career.test.ts` run **directly and three times** (`cd packages/testkit &&
   npx vitest run src/career.test.ts`), because it is the test the removed
   free-needs regeneration will move. A *"hunger collapsed"* failure is a real
   balance signal; *"Test timed out"* is the host.
3. `saveMigration.test.ts` and `replan.test.ts` green with the committed v0
   fixture.
4. `npx playwright test --workers=1 m5-social.spec.ts m8-town.spec.ts smoke` —
   never judge the suite at `workers: 2` on this host (BACKLOG, open).
5. **Browser, and this is what the owner asked for.** Follow one NPC home at
   evening with `walls: down`: they should walk to the door, **through** it, and
   to their own bed, with no cut. Then follow one out in the morning.
   Screenshots, and look at them.

---

## Implementation steps

Each is one pass for one agent. **Every step that names
`packages/core/src/sim/simWorld.ts` collides with G3 steps 13–14** — sequence
with that workstream or take the file when it is free. Steps are ordered so the
cheapest measurements land first and nothing depends on work that has not
shipped.

1. **Land the measurement before the fix.** New
   `packages/testkit/src/crowding.test.ts` with the four assertions from A's
   verification section, plus the "the school empties" assertion in
   `school.test.ts`. **They must fail**, with the numbers this document quotes.
   *Files:* `packages/testkit/src/crowding.test.ts` (new),
   `packages/testkit/src/school.test.ts`. *Verify:* `cd packages/testkit && npx
   vitest run` — five red tests, and the failure messages carry the real
   numbers. A regression test that has never been seen to fail is not evidence.

2. **Balance numbers first, consumed by nothing.**
   *Files:* `packages/content/src/balance.ts`, `packages/core/src/sim/types.ts`
   (`SimBalance['autonomy']`). *Verify:* `pnpm check`.

3. **Claim-on-selection.** `WorldObjectData.claimedBy` /
   `claimedUntilMinutes`; `claim`/`releaseClaim`/`isTaken` in `SimWorld`; the
   four selector call sites switched to `isTaken`; claim set in
   `queueInteraction`, cleared in `tickMovingPhase`/`releaseObject`/
   `cancelAction`/failure paths; the per-tick sweep in `tickActions`.
   *Files:* `packages/core/src/sim/components.ts`,
   `packages/core/src/sim/simWorld.ts`. *Verify:* the *no two sims chase the
   same object* test turns green; `saveMigration.test.ts` green; a new unit test
   that no object is left claimed by a sim not pursuing it.

4. **Unreachable is remembered.** `AutonomyData.avoid`; populated on `no-path`
   in `startAction`; honoured in `tickAutonomy` and `freeStation`; pruned.
   *Files:* `packages/core/src/sim/components.ts`,
   `packages/core/src/sim/simWorld.ts`. *Verify:* the `no-path` failure budget
   drops from 235 to under 20 in the crowding test.

5. **Personal space applies to everybody; the day ends and people go home.**
   Delete the `atWork` skip at `simWorld.ts:1441`; students go home after
   `school.endHour`; NPCs go home when `atWork` clears at `endHour`.
   *Files:* `packages/core/src/sim/simWorld.ts`. *Verify:* *the school empties*
   goes green; `maxCluster` in the crowding test drops; `shifts.test.ts` and
   `townLife.test.ts` unchanged and green.

6. **The idle fallback — nobody freezes.** The (a) go home / (b) socialise /
   (c) short seeded wander ladder in `tickAutonomy`. All randomness through
   `this.rng.fork(...)`.
   *Files:* `packages/core/src/sim/simWorld.ts`. *Verify:* *nobody freezes*
   green (235 sim-minutes → under 20); a lint pass confirming no `Math.random()`
   entered sim code.

7. **`WaitingFor` and `tickQueues` — the actual turn-taking.** New component via
   `defineComponent`; the system registered after `actions` and before `npcs`
   with a comment saying why; lateral stand slots; patience eviction.
   *Files:* `packages/core/src/sim/components.ts`,
   `packages/core/src/sim/simWorld.ts`. *Verify:* *nobody stacks* green
   (10 → ≤ 3); `saveMigration.test.ts` green; a new test that a queue of four
   for one toilet is served in order and empties.

8. **Browser check for A.** Headed, school and dairy, evening, a few sim-hours
   at speed. **A line, not a heap** — and the line is not standing inside the
   furniture, which headless cannot tell you (GOTCHAS). Screenshots into
   `docs/shots/`; look at them.

9. **A shift is varied.** `freeStation` picks with a forked `Rng` among the free
   stations in the building, avoiding `Career.lastStationDefId`; `tickShift`'s
   "all taken" branch takes a place in the line instead of falling through.
   *Files:* `packages/core/src/sim/simWorld.ts`,
   `packages/core/src/sim/components.ts` (`CareerData.lastStationDefId?`).
   *Verify:* new *a shift is varied* test in `shifts.test.ts`; the four existing
   ones green unchanged.

10. **Needs decay at work.** Delete the `atWork` skip at `simWorld.ts:1240`.
    ⚠ **Land this only after G3 step 5 has given venues more than one
    lavatory**, or it manufactures problem A inside every workplace.
    *Files:* `packages/core/src/sim/simWorld.ts`. *Verify:* new *needs move at
    work* test; new *a worker never joins the bathroom queue* test;
    `career.test.ts` directly, three runs.

11. **More tools per trade.** `careers.ts` `stations` widened; any new work
    interaction added through `station()` in `bases.ts` with its Spanish name
    and sound; the venue `work` programme scaled to `workers + 1`.
    ⚠ **`interiors.ts` collides with G3 step 5 — after it, never beside it.**
    *Files:* `packages/content/src/careers.ts`, `packages/content/src/bases.ts`,
    `packages/content/src/interiors.ts`. *Verify:* `cd packages/content && npx
    vitest run` **directly** (Turbo cache); `i18n-content.test.ts` and
    `sound.test.ts` green; `interiors.test.ts`'s *"puts every trade the tools its
    career sends it to use"* green.

12. **Home stops being a rabbit hole.** `tickNpcs` sends NPCs to their own bed /
    their own toilet instead of setting `dormant`; the regeneration block goes;
    `dormant` is cleared on `restore()` and deprecated in place.
    *Files:* `packages/core/src/sim/simWorld.ts`. *Verify:* new
    `coming-home.test.ts` (*nobody blinks out*, *arriving home is a walk*, *home
    is used*); `career.test.ts` three runs; `saveMigration.test.ts`,
    `replan.test.ts`.

13. **The renderer stops hiding people.** `SimDriver.tsx:334` →
    `.filter((s) => !s.driving)`, comment extended; drop the `dormant` skip in
    `tickPersonalSpace`.
    *Files:* `apps/game/src/SimDriver.tsx`, `packages/core/src/sim/simWorld.ts`.
    *Verify:* `pnpm check`; `npx playwright test --workers=1 m5-social.spec.ts
    smoke`; `getRenderStats()` town-wide before/after, recorded — the `sims`
    census will rise and the number belongs in HANDOFF.

14. **Browser check for C.** Follow one NPC home at dusk and one out at dawn,
    `walls: down`, no cut at the threshold. Then `pnpm screenshot` and look at
    the montage.

15. **Character LOD, measured not guessed.** Read `getRenderStats()` at the
    owner's play zoom; if sims are stand-ins there, move `Character.tsx` to a
    screen-space size test behind the `isSoftwareRenderer` gate.
    *Files:* `packages/renderer/src/Character.tsx`. *Verify:* headless suite's
    visible-sim census stays near 147 (HANDOFF: 519 knocked it over);
    `npx playwright test --workers=1 m8-perf.spec.ts` still clears the 50 fps
    bar town-wide; screenshots at play zoom, and look at them.

16. **Docs.** `docs/HANDOFF.md` (the before/after crowding, failure-budget and
    census numbers — this document's tables are the "before"),
    `docs/BACKLOG.md` (stage G2 closed), `docs/GOTCHAS.md` with at minimum:
    - *Reserve on selection, not on arrival.* Every selector in `SimWorld`
      filters on `inUseBy`, which is written when a sim **arrives**. Autonomy
      runs over every idle sim inside one tick, so without a claim they all pick
      the same free object and only one of them can have it. Six sims walking at
      one toilet forever is what that looks like from the street.
    - *`dormant` was the second game-state flag in the renderer's filter.*
      `atWork` cost the owner his own sim; `dormant` made every neighbour vanish
      on their own doorstep. The filter is `!driving` and nothing else — if a
      sim should not be seen, they are somewhere else.
    - *An action that fails to path is silently discarded, and repeats.*
      `startAction` returns without setting `queue.current`, so the action is
      lost and re-chosen next grace period; 235 identical failures in fifteen
      sim-hours. Anything that can fail to path needs a memory.

17. **Commit.** Conventional, small and scoped — at least one commit per
    problem (A, B, C), never one for all three.
