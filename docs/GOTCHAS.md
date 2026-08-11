# GOTCHAS — read before touching anything

Non-obvious couplings and landmines, learned the hard way. Format: what →
why → what to do. `[enforced]` = a test/lint rule guards it; `[TODO-guard]` =
no cheap enforcement yet, tread carefully.

## A ghost that only redraws on mouse-move is a ghost you cannot aim

`rotateBuy` used to bump `buyRotation` and stop. The ghost read that number on
the next `moveBuyGhost`, so pressing R did nothing visible until the pointer
crossed into another grid cell. Any state a preview depends on has to redraw
the preview itself.

## Repositioning excludes the piece from its own collision check

`checkPlacement` takes an `exclude` entity for exactly this: without it, a
sofa being nudged half a metre collides with where it already stands and the
ghost is red everywhere. `moveObject` passes it; anything else that moves a
placed object must too.

## A chair is approached from behind

`standOffset` is where a sim stands to use a piece, in the piece's own frame.
For a chair it must point **away** from the seat: a dining chair faces its
table, so an offset in front of it is a spot inside the table, and the
pathfinder answers `no-path` to every seat in every dining room. This was
invisible until something made a sim want to sit down at a table.

The interior generator enforces the matching rule — a chair needs 0.6 m clear
behind it (`needsBack`) — and `reachability.test.ts` walks from each front door
to a chair in each house.

## …and every object in the catalogue faces its own local +z

This is the convention the whole game leans on and it was never written down.
A chair's backrest, a bed's pillow and headboard, a toilet's cistern and a
sofa's back are all at **−z**; a fridge's door, a bookcase's books and a shop
till's counter face **+z**; `rotation` is quarter-turns from there, and
`objectHeading(rotation)` is `rotation × π/2`. `boxOf`, the economy's placement
check, `TownView` and `views.tsx` all already agreed on it — nothing had ever
had to *state* it, because nothing had ever asked which way a piece was facing.

Two things fall out of it, and both are why there is no table of hand-typed
angles anywhere in this change:

- **Arriving is a place *and* a direction.** `startAction` used to write a
  position and leave `facing` at whatever `tickMovement` had last put there —
  and `tickMovement` only writes it on a *partial* step, so it was not even the
  final approach, it was the direction of whichever corridor the path came
  down. Played: a sim sat on a dining chair facing the way they had been
  walking, lay across their own bed at the angle they reached it from, sat on
  the lavatory looking at the cistern, and stood at the fridge with their back
  to it. `facingForUse` answers it in one place: **`performSpot: 'on-object'`
  takes the object's own heading; `'stand'` faces the object from wherever the
  body actually stopped.** Nothing else writes `facing` during `performing`, so
  one assignment holds for the whole interaction. [enforced:
  `testkit/facing.test.ts` — five of its six tests are red on the old code]
- **A `lying` sim is placed by their feet.** `rootPitch` tips the rig about its
  own origin, so the head swings out to the sim's local −z and lands 1.24 m
  behind the position core gave them — the middle of the mattress. That is what
  `PostureClip.rootZ` (0.52) is for. If you ever change `rootPitch`, this number
  changes with it.

## Recast builds walkable floor on top of the furniture, too

The lake and the roofs have their own entry below; the furniture is the same
fact and it bites differently. A nav obstacle is a solid box, so every bed,
table and saw bench in the village gets walkable polygons on its **top surface**
— `closestPoint` snaps onto them with ~0 lateral error and `findPath` routes
there happily, so nothing in the navmesh's answer is wrong. The question is.

The owner watched a sim potter across the bedroom on an idle wander and stop
**standing in the middle of the bed**. Measured on the town with the furnished
navmesh (`createTownScenario({ furnishedNav: true })`, seed 20260804, 900
sim-minutes): of 458 autonomy go-heres, one landed strictly inside a footprint
and twenty-five within a body's width of one. It is the same family as the
casualty who was left *lying* in a bed — a sim on top of an obstacle has no
polygon under their feet once recast erodes a cell, and `findPath` then answers
null to everywhere, permanently.

`SimWorld.insideFurniture(point, pad)` is the question, and it applies
`liveNavObstacles`' rule (floor slot, not walkable, not a vehicle) because those
are the boxes recast is given. The idle wander is the **only** rung of
`idleFallback` that invents a coordinate rather than being handed one, so it is
the only rung that consults it — but anything new that picks a bare destination
out of the air has to. `performSpot: 'on-object'` puts a sim inside furniture on
purpose and must never be routed through it.

## Anything a sim can hold, they can hold forever

`Carrying` is only cleared when the meal is eaten or the sim stands up. Every
other way a chain can break — the chair was taken, a shift started, the player
gave another order — used to leave a plate in their hands permanently, and
cooking is refused while carrying. A working sim starved to death over two
sim-weeks that way. `tickMeals` repairs it every tick: find a table again, and
failing that eat standing up. **If you add another carried thing, give it the
same repair, or the same deadlock is waiting.**

## Turbo's cache will tell you the suite is green when it is not

`pnpm check` reported 20/20 immediately after the roster grew from ten
residents to fifty-one. The testkit tests had not run — they were served from
cache — and thirteen of them were broken. This has now happened twice on this
project. **When a change could plausibly break a package, run that package's
tests directly** (`cd packages/testkit && npx vitest run`) before believing the
summary.

## A test that names a resident is a test with a shelf life

The roll is dealt from the plan, so which house a job lands in changes whenever
the map does. `NPCS.findIndex(n => n.firstName === 'Yaya')` broke the moment
the village got its own padrón. Select by the property the test actually cares
about — a career, a role, the longest commute — and derive names from
`simWorld.simName()`.

## Nothing about a building is written by hand any more

Positions, rotations, doors, parking and now furniture are derived from
`packages/content/src/townPlan.ts` and `interiors.ts`, and both throw at import
rather than shipping a bad map. Three families of bug all came from typing
coordinates: a car parked inside the canteen, chairs with their backs to the
table, a computer inside a desk, and houses with no bed at all.

If you add a piece of furniture, add it to the equipment list — never to a
coordinate table. Two rules the generator enforces that are easy to break by
hand:

- **A quarter turn is `rotation % 2`, and 0 faces +z.** `boxOf` and the
  economy's placement check must agree or furniture overlaps only in one axis.
- **Standing room is part of a placement.** A piece records the spot its user
  stands on, and nothing may be put there. Without it a sofa ended up parked
  in front of a shower. A table and a rug record no such spot — reserving one
  for the table silently cost a household its fourth chair.

## A default that hides a failed lookup will hide it for months

`meshId: \`sign-${lotById(id)?.kind ?? 'store'}\`` flew a grocer's awning over
the plaza, because the plaza's lot is called `plaza` and not `venue-plaza`.
Prefer throwing over `??` when the fallback is not a real answer.

## Simulation core

- **System order in `SimWorld` constructor is load-bearing.** clock before
  needs; movement before actions; mortality before funerals; moodlets/autonomy
  last. Reordering "for readability" changes behavior (e.g. autonomy must see
  post-decay needs). [TODO-guard: no test asserts the order]
- **Component renames break saves.** `world.serialize()` keys stores by
  component NAME via `componentRegistry`; renaming `defineComponent('X')`
  orphans old saves. Add a save migration when renaming. [enforced partially:
  `packages/testkit/src/saveMigration.test.ts` fails if the committed v0
  fixture stops loading]
- **Any new component MUST go through `defineComponent`** or it silently
  won't survive save/load (hydrate only knows the registry).
- **`SimWorld.restore()` assumes identical construction options** (catalog,
  moodlets, careers, funeralSpots…). Loading a save into a world built with a
  smaller catalog throws or silently drops objects. The app always builds the
  full-town world, so this only bites in tests — build scenario, then restore.
- **`bury()` needs `'gravestone'` in the catalog** — silently no grave if a
  test scenario passes a trimmed catalog. Cemetery plots are round-robin
  (`gravesPlaced % plots.length`): after 12 deaths graves overlap (BACKLOG).
- **`deathEnabled` defaults true.** Any harness that starves/freezes a sim
  for days (billing tests, AFK scenarios) must pass `deathEnabled: false` to
  `createStarterScenario` or the sim dies mid-assert. This broke
  `career.test.ts` ("unpaid bills") the day mortality landed.
- **Clock uses float minutes** — exact-time math needs the EPSILON (1e-6)
  pattern already in `clock` floor computations. In E2E never assert exact
  clock text while the game runs: `setSpeed(0)` first, use `setTimeOfDay(h)`
  for exact values (boot alone costs ~2 sim-minutes).
- **Seeded RNG discipline**: all sim randomness via `Rng` (forked per
  subsystem, state saved in `SimWorldSave.rngState`). `Math.random()` in sim
  logic breaks determinism AND save/load repro. Renderer-only visual jitter
  (WeatherParticles) uses local LCGs on purpose — that's fine.
- **`setSeason`-style debug clock jumps re-roll weather.** `setWeather()`
  resets `lastWeatherRollMinutes` so a forced weather isn't instantly
  overridden; any new debug that jumps `clock.totalMinutes` must do the same.
- **Social pathing uses `stopShort()`** (trims 0.75 m off the last segment)
  because plain `path.pop()` stalled 2-point paths when the target moved.
  Don't "simplify" it back.
- **Reserve on selection, not on arrival.** `inUseBy` used to be written when a
  sim *arrived*, and every selector filters on that same flag — while
  `tickAutonomy` walks every idle sim inside a single tick. So six sims saw one
  free washbasin, six chose it, and one got it. `queueInteraction` marks the
  object at enqueue time and `isTaken` is now the only question `tickAutonomy`,
  `freeStation`, `seatFor`, `tryAutoSeat` and `sendToBed` ask. A claim is
  released on arrival, on failure and on cancel, and a per-tick sweep clears
  orphans — the same repair `tickMeals` gives a plate left in a hand, and for
  the same reason. Measured seed 41, 08:00→midnight: six sims walking at one
  desk → two, `no-path` 304 → 0, `in-use` 72 → 7. [enforced:
  `testkit/crowding.test.ts`]
- **An action that fails to path is discarded in silence, and re-chosen for
  ever.** `startAction` returns without setting `queue.current`, and the action
  was already `shift()`ed off the queue, so nothing remembers it failed — 304
  identical `no-path` failures in sixteen sim-hours from one bed whose standing
  room landed inside a wall, and 6,062 in six sim-hours from the shelter
  instinct queueing an unreachable tile. `Autonomy.avoid` remembers for
  `avoidMinutes`; `tickAutonomy`, `freeStation` and `sendToBed` consult it.
  **Anything new that can fail to path needs the same memory**, and anything
  that queues a *position* must ask the pathfinder before committing.

  **…and remembering it is only half of it: somebody has to be told.**
  `Autonomy.avoid` stops the loop; nothing ever told the *player*. `actionFailed`
  has been on this bus since the first action queue and for the whole life of
  the game its only subscriber was the dev-only ring buffer in
  `installDebugApi` — so an order a person gave, that the interface accepted and
  drew as a chip, could be discarded on `no-path` or `in-use` and the game's
  entire response was a line in `window.__simperEvents`. An autonomous sim
  changing its mind is the simulation working. **A player's instruction is the
  one thing that must never vanish quietly.** `SimWorld.refuse` puts the
  order-time refusals on the same bus (player-sourced only — autonomy is refused
  thousands of times a day and a banner each would train the player to ignore
  it), `apps/game/src/refusalBridge.ts` is the two filters, and the words live
  in `AlertBanner`'s `REFUSAL` table, read off it by the i18n coverage test so a
  new reason cannot ship in English. [enforced:
  `testkit/playerOrders.test.ts`, `game/store.test.ts`]
- **`completeWhenFull` answers a question autonomy asked, and nobody asked it of
  an order.** The bug that cost the owner an instruction, and the one this
  project got wrong by looking at the right sentence in the wrong place: the
  named cause was the silent discard above, and the actual cause was a
  *completion*. `read-book`, ordered while a ninety-minute `watch-stream` was
  running, waited its turn correctly, started correctly, and ended on the next
  tick — because `completeWhenFull: 'fun'` and the very programme it had been
  queued behind had filled `fun` to 100 on its way out. **One sim-minute of a
  sixty-minute book**, which at any interval a person can watch at is
  indistinguishable from an order that disappeared; two separate 400-minute
  measurements, with autonomy on and off, both reported "simply gone" because
  both sampled the state instead of logging the events. `SimWorld.staysOn` sits
  one line in front of `lingers`: a **player-sourced** action whose
  `completeWhenFull` is `fun` is not ended by a full bar. Scoped to `fun` for the
  same reason `lingers` is (a player-ordered nap that ignored a full energy bar
  would run its authored fourteen hours), and it surrenders the licence the
  moment `stopLingering` writes `linger: false`, so **duty still un-lingers**.
  The visible consequence: a player-ordered pastime runs its authored length —
  *Maratón de Streamflix* is ninety minutes, not the twenty-five it takes to
  fill the bar. Autonomy is untouched; it still goes through `lingers`.
- **A claim lapses on autonomy's clock, and a player's order waits on the
  game's.** `claimMinutes` is 20; `watch-stream` is 90. Measured: the bookcase
  the player had just been told to read from was `claimedBy: null` again
  **thirty-five sim-minutes before its sim was free to walk to it**, so anybody
  could take it and the order would then die on `in-use`. `sweepClaims` asks
  `pursuitSource`: an order still in the queue renews its own claim, so the
  claim cannot outlive the order, and autonomy's twenty-minute give-up is
  unchanged. **If you add another reason a sim can be made to wait, ask what it
  costs the things they have already been promised.**
- **An action left in `moving` with nothing moving it is a queue that never
  empties.** `driveStage: 'driving'` made `tickMovingPhase` return unconditionally
  — the car system moves us — and `CarTrip` is **one component per car** while
  `tickCars` only ever asks a trip's *current* rider. Two adults of one household
  both walked out to the same hatchback, the second `addComponent(CarTrip)`
  overwrote the first's trip, and nothing told the first: no `Movement`, no car,
  no progress, ever. Measured seed 20260804, **six residents, one per
  two-commuter household, motionless to the centimetre from 09:15 to midnight**;
  the owner found five of them in the browser. Nobody boards an occupied car now,
  and every tick of a drive re-checks that the car is still carrying *this* sim,
  falling back to walking (`resumeOnFoot`). **Any new state that suspends a
  sim's own movement needs the same liveness check** — "somebody else moves me"
  is a promise, and the thing that made it can vanish.
- **`queue.current = null` is not how you empty a queue.** `releaseObject` is
  what returns a sim to their `returnSpot`, and `performSpot: 'on-object'` moves
  them onto the bed, the chair or the toilet. Five places cleared a queue
  directly — a shift starting, a call going out, an injury, a guest shown out, a
  responder returning — and every one left a sim standing in the middle of the
  furniture. Recast rasterises each of those and then erodes a cell, so that sim
  has **no polygon under their feet and `findPath` answers null to everywhere,
  permanently**. It is also how an incident came to be reported at a coordinate
  inside a bed: `workLeft` unmoved at 25 for three sim-hours and a save/load,
  with the alert pinned on screen and ~3 `no-path` per tick from the dispatcher.
  Use `clearQueue`.

  **…and being right about the sim is not the whole job.** Everything cleared
  there was *asked for* by somebody, and when that somebody is the player, three
  orders went at once with the game saying nothing — the same silence as
  `startAction`'s, one layer out. `clearQueue` takes an `OrderCancelReason` and
  emits `ordersCancelled` with a **count of the player-sourced actions only**,
  once per clearing. Two rules in that count, both load-bearing: an **action is
  a pair** (a posture in `current` plus its pastime in `companion`, or in
  `pendingCompanion` waiting on a seat that is itself in `queue`) and one
  instruction must be counted once, not twice; and it is counted **before**
  anything is released, because the fields are nulled a few lines later.
  **Anything new that empties a queue has to name a reason**, and the words for
  it go in `AlertBanner`'s `CANCEL_REASON`, which the i18n coverage test reads
  off the table itself. [enforced: `testkit/playerOrders.test.ts`,
  `game/store.test.ts`, `ui/panels.test.tsx`]
- **A name is not a word, and no type will tell them apart for you.** `labelFor`
  composed a social order as `` `${social.label} (${simName(target)})` `` — one
  string, half a catalogue term and half a proper noun dealt at spawn — so every
  conversation in this game printed *"Tell a Joke (Rosana Núñez)"* inside a
  Spanish interface, in the queue chip and in the refusal banner, from the day
  socials were written. **The obvious fix walks into the same bug**:
  `translate()` splices parameters and *never* translates them (this is the
  third time — see the agenda's weekday names), so handing the composed string
  in as `{what}` renders the identical English and looks like a repair. The two
  halves are kept apart all the way to the pixel: `labelFor` returns
  `ActionLabel` (`{ label, name? }`) and `packages/ui/src/i18n.tsx`'s
  `actionText` is the only place they are joined — `t(ACTION_WITH_NAME, { what:
  t(label), name })`. **Anything that wants a person in a label adds a field
  beside it; nothing may glue one in.** `SimWorld.refuse` synthesises the action
  it puts on the bus, so it has to be *passed* the target — it had none, and a
  refused conversation was reported without the person it was with.
- **A go-here that cannot be pathed has nothing for `avoid` to key on.** The
  object memory above only remembers entities; a bare destination is a
  coordinate. `startAction` discards an unpathable go-here in silence, so the
  caller queued the identical doomed walk on the next tick, for ever.
  `queueGoHere` asks the pathfinder before committing (autonomy-sourced trips)
  and `AutonomyData.avoidSpots` remembers the place. Pass `checked: true` when
  the caller has already asked — the idle wander does, because a random tile it
  could not reach is noise, not a grievance.
- **Autonomy scores the whole village, so anything that confines a sim must
  say so.** `freeStation` has kept a shift's *work* inside the workplace
  footprint since F1 and nothing kept the *break* there: `tickShift` hands the
  tick back whenever a need dips, and the best-advertised lavatory in town won.
  Measured: a worker walking **120.8 m to a toilet**, and four more walking
  130–190 m home to their own beds mid-shift — which is where "nine at work at
  09:15, three by 16:20" came from. `tickAutonomy` takes the same
  `WorkplaceSpot` while `career.atWork`, and `idleFallback` will not send
  somebody home during a shift.
- **A need's urgency can depend on the hour, and sleep's does.** A bed
  advertises 80–90, more than anything else in the catalogue, and the score was
  `urgency² × advertised` with no clock in it — so a sim up at seven scored a
  bed at `0.14 × 90 = 12.9` by one in the afternoon, over `minScore` 8, and the
  village went to bed at lunchtime (0 asleep at 09:15, 21 of 52 at 13:00, 30 at
  15:00). `autonomy.daytimeEnergyWeight` scales energy outside the sim's own
  `sleepHour`/`wakeHour`, and `exhaustedEnergy` is the floor below which the
  hour stops mattering. **If you add another need whose object out-advertises
  everything, ask whether it is always equally urgent.**
- **A need is a clock, so a starting value is a time — and one starting value
  is one alarm for the whole village.** `spawnSim` created every sim at exactly
  80 of everything. 80 energy at 08:00 is fifty points above `exhaustedEnergy`,
  which at 0.105/min is seven hours fifty-five minutes, so all fifty-two crossed
  it between half three and four and went to bed: measured, **0 asleep at 15:00,
  17 at 16:00, 45 at 17:00, 49 of 52 at 18:00** on day one. Hunger did the same
  thing an hour later. Energy comes from the sim's own `wakeHour` now (they got
  up, they have been up since) and every other need from a seeded fraction of
  its own cycle — `balance.needs.start`, `SimWorld.startingNeeds`, forked per
  sim so a seed still reproduces the village exactly. **Anything that creates a
  sim must go through it rather than writing a flat number.**
- **`exhaustedEnergy` is a bedtime, and its arithmetic was wrong by five
  hours.** It carried the comment "a sim who woke at 100 reaches it about
  sixteen hours later — their own bedtime, give or take" while sitting at 30,
  which is 11.1 h of drain: five past five in the afternoon for a village that
  gets up at six or seven. That is *every* day and not only the first —
  measured on unmodified code, 27–37 of 52 asleep at 20:00 on days two and
  three. The decay rate is what decides when bedtime is (0.105/min empties a
  full sim in 15.9 h, and their `sleepHour` is 22), so **a daytime floor is only
  honest near the bottom**; it is 10. Staggering the spawn without this moved
  the collapse by exactly one hour and no further. [enforced:
  `testkit/villageDay.test.ts > is still working through its first afternoon`]
- **`completeWhenFull` turns an interaction into a duration, and a night is not
  a duration.** `sleep` ended at `completeWhenFull: 'energy'` and nothing else,
  so the hour a sim got up was a function of the hour they lay down: a waking
  day of 14.3 h plus a night of two to six is a cycle of eighteen to twenty
  against a clock of twenty-four, and **it slides earlier every day and never
  comes back**. Measured, seed 20260804, five days: the village woke at 18:30,
  21:00, 23:30, 00:40, 02:40 and 04:15 — every hour there is — and 28–31 of 52
  were still asleep at 07:00 on days two, three and four, with the workforce at
  ten in the morning down from twelve to eight. `InteractionDefinition.
  untilMorning` ends a night at the sleeper's own `wakeHour` and suppresses the
  full-energy exit while their night is on; outside their night it is an
  ordinary nap and `completeWhenFull` applies, which is what keeps an afternoon
  lie-down an afternoon lie-down. **A cycle that is not anchored to the clock is
  not a cycle — and anchoring the phase is something a rate change cannot do at
  any value.** [enforced: `testkit/sleep.test.ts`,
  `villageDay.test.ts > the mornings after`]
- **…and then the rate has to be able to fill the night the anchor defines.**
  This is the other half and it is easy to skip. Once a night ends at `wakeHour`
  it is a fixed 9.7 h, and the *budget* bed — which is what `interiors.ts`
  furnishes every house in the village with, ×0.7 — netted 0.14 a minute against
  a day that costs 90 points, i.e. 10.7 h in bed if nothing goes wrong. Measured
  after the anchor landed and before the rate moved: sims in bed a median of
  **9.3 h and still getting up on 58 energy**, exhausted by four in the
  afternoon (21 of 52 asleep at 16:00) — the collapse moved from the morning to
  the afternoon and looked like a different bug. A night is fragmented by
  `interruptWhenCritical` (bladder empties in six hours, so everybody gets up
  once), and the trips cost about twenty points of fill and drain together.
  **Price a bed against the worst tier of it, a broken night, and the whole
  day.**
- **A rested sim at three in the morning is not a rested sim at three in the
  afternoon, and only NPCs knew that.** `NPC_SATED_NEED` (72) said "above this,
  energy is not worth going to bed for" and was written when a night ended
  wherever the bar filled; with a night that ends at `wakeHour` it kept anybody
  woken by their own bladder up until dawn. It is deleted. The player is the
  other half of the same hole: they have **no `Npc`**, so `tickNpcs` has never
  run for them, and autonomy scores a bed on `urgency²` — 0.09² × 80 = 0.65
  against `minScore` 8 for a sim on 91 energy. Played: the player got up at
  01:00 on day three, cooked, and was still pottering about at 03:05 with the
  whole village asleep. `idleFallback`'s first rung is now "it is your own
  night, go back to bed". **Anything that models a routine has to cover the sim
  with no `Npc` component too.**
- **Confining a sim is two rules, and only one of them was written.**
  `freeStation` and `tickAutonomy` will not *offer* a worker anything outside
  their own building, and nothing at all said what to do about a worker who is
  already outside it — so such a sim can pick nothing, and cannot even wander,
  because `idleFallback`'s last rung also requires the destination to be inside
  the workplace. It happens because **a conversation follows its partner**:
  `tickAutonomy` checks the other person is in the building at the moment it
  chooses them, they walk out, the chase follows, and `tell-joke` fails with
  `target-moved` twenty-five metres up the road. Measured seed 41: a farmhand
  motionless at (55.7, 35.6) — outside the dairy, on shift — for **ninety
  sim-minutes**, until her shift ended. `idleFallback` walks a stranded worker
  back, and **to the middle of the floor, not to the door**: a venue's door
  anchor sits ~1.5 m *outside* its own face for the navmesh erosion band, so
  walking to it and stopping leaves them exactly as far out as before and the
  whole ladder runs again twelve minutes later (the ninety minutes became three
  thirty-one-minute laps of the same doorstep). [enforced:
  `testkit/crowding.test.ts > never leaves a sim standing still`]
- **Nobody can be late for a shift that started before the world did.** The
  clock starts at 08:00 on day one; the dairy starts at five and the farm at
  six. `tickCareers` handed every milker and every farmhand `missed-work`, −10
  performance and the rest of the day off on the first tick — 7 of 52 on the
  only day a new player is guaranteed to look at, with the biggest shed in the
  village standing empty. `SimWorld.bornMinutes` is what the penalty is now
  measured against. Anything else that penalises a sim for missing a moment
  must ask whether the moment was reachable.
- **A work station's `perMinute` energy is a rate against a bar that is already
  spoken for.** `decayPerMinute.energy` (0.105) is tuned so the waking day and
  the energy bar are the same length — a sim up at six on a full bar is ready
  for bed at ten at night, by construction. So **every point a job takes comes
  off the far end of the evening**, and the authored station rates (−0.04 to
  −0.11 a minute) cost 27–59 over a nine-hour shift: measured, 16 of 52 asleep
  at 18:00 on day one, *every one of them a wage earner* — no retired resident,
  no homemaker and no child was tired at all, which is the tell. The authored
  numbers are kept, because they say which trades are heavy; `WORK_ENERGY_SCALE`
  in balance.ts decides what a whole shift may add up to. **If you add a new
  per-minute energy cost anywhere, price it against the whole day, not against
  the interaction.**
- **A routine is a shift without wages, and it must claim a chair.** Sending a
  dozen people to a venue's *door anchor* is the bug F1 dug out of the school —
  one lesson and fourteen children on the step — and `routines.ts` avoids it
  the only way that works: a block names objects, `freeStation` claims one, and
  a chapel with twelve pews takes twelve people. A block that finds nothing free
  does **nothing**; it must never queue a consolation walk to the door, which
  is how a doorstep crowd comes back.
- **Autonomy is O(sims × objects) per tick and `idleTicks` only resets on
  success.** With the village awake and nobody dormant, a sim with nothing
  worth doing rescanned every object and every body every tick, for ever:
  measured, **52 s of a 67 s run**. The two lists are gathered once per pass and
  an idle sim reconsiders once per sim-minute, staggered by entity id — except
  the player's sim, which is the one being watched.
- **The reward half of the score scales with `urgency²`; the distance half must
  too.** `score = Σ urgency² × advertised − distance × distanceCost` looks
  balanced and is not: the *gap* between a good object and a poor one grows as
  `urgency²` while the walk between them stays the same price, so **a sim who
  needs something badly walks further for a marginally better one of it** —
  exactly backwards. A child at her own front door turned round and walked 34 m
  back to the school's lavatory past a free one of her own at 6 m, and a
  snapshot at 14:00 read as a pupil who was never dismissed. Her two options are
  a reward gap of `24 × u²` against a travel gap of a flat `28 × 0.3 = 8.4`, so
  the far one wins for every bladder under 41. `distanceUrgencyWeight` (3)
  charges the walk as `d × distanceCost × (1 + 3u²)`. Two is not enough — it
  leaves the worst case a coin flip. Keyed on urgency and not on the score on
  purpose: leisure has no urgency, so `leisureAppetite`'s 13 m reach is
  untouched. Measured over a village day, trips where a free identical object
  stood at under half the distance: **121 → 67, lavatories 42 → 5.** [enforced:
  `testkit/nearestFirst.test.ts`]
- **A pastime lives on `queue.companion`, and almost nothing looks there.**
  `tryAutoSeat` sits a sim down first, so `queue.current` holds the *posture*
  (`sit`, `sit-relax`) and the television, the book, the stereo and the console
  run as the companion beside it. Three consequences, and the first cost a
  session: a guard written against `queue.current` — `stopLingering` was —
  touches the one action in the pair that has no `completeWhenFull` and is
  therefore a no-op; `getQueue`, `getSims().doing`, the store and the HUD's own
  action queue reported `current` only for two stages, so a sim watching
  television showed a chip reading *"Sentarse"* (fixed in stage X — all four
  report the pair, and `doing` joins the two with `" + "`); and
  `getAnimation().hands` was for a long time the only thing in the debug API
  that knew, because the hands come from the companion.

  **The rule this leaves behind: anything that asks "what is this sim doing"
  and reads one field is asking the wrong question.** It has now been three
  separate bugs in three different layers — a guard, an interface and a
  screenshot tool — and each one was written by somebody who had the pair in
  front of them and reached for `current`.
- **"Do not end early" is a licence; staying is a length.** `completeWhenFull`
  ends a pastime the tick its bar fills, and the owner asked for the opposite —
  *"¿si se pudiera quedar viendo igual?"*. The first version of `lingers`
  suppressed the exit outright and defended it in writing: *nothing can outlast
  its own `durationMinutes`, so the worst case is the full ninety minutes of
  television the definition allows.* True, and the bug: `watch-tv` and
  `watch-stream` **are** ninety minutes and fill `fun` in twenty-five, so that
  is an hour and a half of somebody's morning. Measured, the median session went
  50 → **90** minutes and four residents missed a shift, two of them in front of
  a television when the whistle went. `lingerMinutes` is the length,
  `leisureBudget` is the cap, and the duration is only the ceiling.
- **Anything that fires on an *empty queue* is competing with everything else
  that does.** `tickCareers` queues the commute, `tickNpcs` walks a child to
  school, `tickRoutine` claims a pew — all of them only when nothing else is
  running. So a sim who is enjoying themselves is *busy*, and the timetable
  never reaches them. `leisureBudget` is the one ladder that answers "may they
  please themselves right now, and for how long", and both the appetite and the
  linger go through it. **If you add a commitment, add it there** — the school
  clause was missing for exactly this reason, because a child has no `Career`
  for the career clause to catch.
- **A shift's fallback was written to find a worker a chair, and leisure was
  switched off for exactly them.** Autonomy only ever sees a worker on a shift
  when `tickShift` has already had its turn and found them nothing — every bench
  taken, or a need low enough to hand the tick back. Measured minute by minute
  from 09:30 to 10:30, between 3 and 15 of fifty-two had an empty queue at any
  instant and **almost every one was a worker standing in their own workshop**:
  the schoolmaster idle 50 minutes of 60, four milkers 27–35. `leisureBudget`
  returns `SHIFT_LEISURE_MINUTES` (45) while confined rather than zero — the
  staff-room sofa and the stereo, not a book or the television. A free bench
  still wins, because `tickShift` runs first. A **linger** still gets nothing on
  the firm's time.

## A test that samples an instant is a stopwatch, and the village moves

Two tests went red on the branch that gave every house a garden and **neither of
them was about a garden**. Both asked, at one instant, a question that only means
something over an interval, and moving fifty-two people by a metre each was
enough to change the answer. The general shape is worth recognising before you go
looking for a bug in the commit that turned the light red.

- **`school > empties when the bell goes`** read the school's footprint at 14:00.
  Measured, seed 41: all fifteen students *do* leave in the hour after the bell.
  The one it named got home at 13:30 and walked 34 m back to use the school's
  public lavatory — a snapshot cannot tell that from a child who was never
  dismissed. It asks about the hour now, plus "nobody is still in
  `attend-class`".
- **`coming-home > without anyone blinking out`** excluded ticks where another
  body was inside `tickPersonalSpace`'s 0.62 radius, because being shoved is not
  walking. But 0.62 is what the *simulation* sees at the instant it pushes, and
  the test only sees a sim at the two ends of a tick — **both bodies walk up to a
  stride in between**, so a pair 0.88 m apart at the start can close to 0.61, be
  pushed, and be back outside 0.62 before anything looks. The exclusion is
  `0.62 + 2 × stride`. Measured over eight sim-hours on both arms: excluding at
  0.62 the worst step is 0.2075 with gardens and 0.1339 without; excluding at
  0.88 it is **0.1300 — exactly one stride — on both**. Every step over a stride
  in the whole run is a nudge.

**If a claim is about a sim's own motion, price the sampling error of everything
else that moves in the same tick.**

## Navigation

- **`closestPoint` will happily measure a roof, so a walkable-width sweep must
  ask the pathfinder too.** Recast builds walkable polygons on top of every solid
  box it is given (the entry above about beds and lakes, in a third place: hedges).
  A sweep that accepts any point `closestPoint` returns within a few centimetres
  therefore reports **every garden in the village as wide open**, because the
  top of the boundary is a perfectly good polygon. `gate.test.ts` counts a point
  as ground only if `findPath` reaches it from the plaza.
- **Vehicles are excluded from nav obstacles** (`liveNavObstacles` filters
  `category === 'vehicles'`): a car parked as an obstacle blocks the path to
  itself and no one can ever board. Walkable objects (rugs) also skip
  collision/obstacles.
- **Venue/NPC doors must sit ~2 m off building faces.** The navmesh erosion
  band (walkableRadius) makes flush doors unreachable — sims path forever.
  Town data in `content/src/town.ts` already has the nudge; keep it when
  adding venues.
- **Stairwell geometry is deliberately weird**: ramps widened ±0.3 m
  nav-only, `walkableRadius: 1` cell (not 2). Both were required to defeat a
  navmesh pinch at the stairwell; "cleaning up" either strands sims upstairs.
  Door lintels are passable (2.1 m), window sills block — in
  `nav/src/lotNavMesh.ts` geometry builder.
- **Navmesh rebuilds are synchronous WASM** → they would freeze the main
  thread mid-drag. `scheduleNavRebuild()` debounces 250 ms and serializes; in
  build mode rebuilds are deferred until mode exit (`afterBuildEdit`,
  store.ts). Both meshes (home + town) must rebuild together or they disagree
  about walls.
- **`CompositeNav` stitches at the gate `{x:0.5, z:12}`** — also the carpool
  spot. Moving the front gate means updating both.
- **A road route's last waypoint is the destination, not a road node.**
  `RoadGraph.route` appends its `to` verbatim, and `SimWorld` passed the trip's
  destination — for a venue, the door anchor. So the last leg of every drive
  left the carriageway, crossed the setback and stopped on the doorstep: six
  cars measured at **0.00 m** from a door at 600 sim-minutes, and four more at
  exactly 3.40 m, which was `PARKING_SPACE` and nothing else. Trips aim at a
  `ParkingSlot` now and the rider walks the last stretch through the `to-door`
  stage. **Anything that consumes a route must decide for itself where the road
  ends.** [enforced: `core/traffic.test.ts`]
- **`parkCar` is the only place in the game that writes a stationary car's
  rotation, and before it existed nothing did.** Cars were placed at rotation 0
  and `tickCars` only writes `heading` while moving, so a 1.9 × 4.2 m hatchback
  had its long axis along z and **every car on an east–west street was parked
  broadside**, ~2.1 m into the carriageway and ~2.1 m into the verge. A slot
  carries its street's rotation; a car placed anywhere without one is a car
  parked sideways.
- **`PARKING_SPACE` was 3.4 m and a car is 4.2 m long**, so
  `traffic.test.ts > never parks two cars in the same space` passed for months
  at a threshold where two cars overlap by 80 cm. It asserts the real length now.
- **`npcParkingSpots` was never the parking bug** — `home-1`'s car sits at
  exactly `lot.kerb.x`, because a door is 1.5 m off the face and the setback is
  6 m, so `door + 3` lands on the kerb. Initial positions were right; only
  orientation was wrong, and only *driving* put a car on a doorstep. Don't
  "fix" it again.

## App / bridge

- **The Zustand store is the only sim↔React bridge.** Sync is throttled
  (0.15 s) in `SimDriver`. Never put per-frame data (positions) in the store —
  views read the ECS directly inside `useFrame`. Putting positions in React
  state was the difference between 60 fps and slideshow.
- **`SimsView` has no filter at all, and that is the fix, not an oversight.**
  *Three* game-state flags have taken a turn at it and all three were the same
  bug. `atWork` deleted the player's own sim for eight hours a day while their
  needs drained and their menu still worked. `dormant` was worse because it was
  everybody: `tickNpcs` set it within 1.5 m of `homeSpot`, and `homeSpot` *is*
  the front door — nudged ~2 m off the façade for the navmesh erosion band — so
  fifty neighbours evaporated **on the doorstep, outdoors**. Measured HIDE/SHOW
  distances from the sim's own door: 0.31 m, 0.31 m, 1.46 m, 1.50 m, 1.43 m;
  37 of 51 dormant at midnight, 16 at 16:00. While hidden they regenerated
  every need at 0.6/sim-minute, so nothing ever scored high enough for autonomy
  to fire — a person standing invisibly on their own step for two hours.
  Neighbours walk indoors to their own bed now (`tickNpcs`), and `restore()`
  clears the flag so old saves do not load with twelve invisible residents.
  `driving` was the third, and this very entry used to defend it — "not a
  game-state flag at all: the sim is drawn as the car they are inside". It is
  one. A play-test measured five named neighbours frozen at byte-identical
  coordinates from 14:00 on **day one**, invisible, still there five sim-hours
  later, in a game with no debug calls in it, because a wedged drive leaves the
  flag set for ever. Riding is a **pose**: `tickCars` glides the rider's
  Position with the car, so the sim is drawn sitting in it (`SEAT_HEIGHT` in
  `views.tsx`). **Never put a game-state flag back in this filter** — if a sim
  should not be seen, it is because they are somewhere else, not because they
  are invisible where they stand. A sim wedged in a car is a bug you can see; a
  sim wedged in a car and invisible costs a session to find.
- **`game.ts` runs at import in Node (vitest)** — anything touching `window`
  must stay behind `typeof window !== 'undefined'` / `import.meta.env.DEV`.
- **The debug API (`window.__simper`) is dev-only.** Prod smoke tests must
  drive the real UI. `runMinutes` is capped at 3 sim-days; `focusCamera`
  needs `cameraHolder.controls`, which SimDriver sets per-frame → returns
  false before the canvas mounts.
- **Autosave fires from SimDriver's sync** when `hourOfDay ≥ 3 && day >
lastAutosaveDay(ref, starts 0)` — after loading a day-N save it autosaves
  once immediately. Intentional (fresh autosave after load), don't "fix".
- **Graphics preset changes remount the Canvas** (`key={graphics}`) — R3F
  doesn't reliably re-apply `shadows` live. Anything holding refs into the
  old GL context must re-acquire (cameraHolder does, via useFrame).
- **There is one right-hand dock and one panel in it.** `rightPanel`
  (`'buy' | 'saves' | 'settings' | 'relationships' | 'schedule' | null`) is the
  whole of it; the `toggleX` actions are wrappers over `openDock`. This entry
  used to read "save/settings panels are mutually exclusive — if you add
  another top-right panel, extend the exclusivity in both store toggles", and
  then three more panels were added and not one of them did, so the agenda drew
  itself on top of the relationships list and neither toggle closed the other.
  A single value cannot be got wrong that way. **`buyMode` stays
  authoritative** — it also drives `BuyController`, the placement cursor and
  the ghost — and the dock mirrors it; opening any other panel turns it off,
  because a live placement ghost with its catalogue hidden is worse than a
  closed one.
- **`simWorld.listCatalog()` is not a shop.** It is every definition the sim
  needs a footprint and an interaction list for, and two families of those are
  not things a player owns: `trade` (the tools of the village's trades) and
  `venue` (the door anchor of every building). The venue anchors cost Ƶ0 and
  `BuyCatalog` sorts by price, so for two releases the first screen of the buy
  panel was ten rows of the village's own buildings under a chip reading
  *lugares*, and clicking one armed a placement ghost for a second school. The
  rule lives in `apps/game/src/catalog.ts`; it is a **category** rule and not
  `price > 0`, because a free thing is a legitimate catalogue entry and a
  building is not merchandise at any price. [enforced: `game/catalog.test.ts`]
- **No piece of HUD chrome may declare its own position, full stop.** The
  toolbar was fixed once (below) and the bug came straight back one layer out:
  the action queue centred itself on the viewport with a translate while the
  toolbar pinned itself to the right edge, and neither knew the other was
  there. Measured at 1440 with five orders queued, **the queue ran 277 px
  underneath the toolbar** and `elementFromPoint` at its centre answered
  `schedule-toggle` — the chips could not be read and could not be cancelled.
  At 800 the same arithmetic put the queue over all six buttons and the debug
  readout, and the needs panel through the clock bar by 77 × 62 px. Every
  widget lives in a slot of `HudFrame` now (`packages/ui/src/HudFrame.tsx`, grid
  in `theme.tsx`), because **two items in different tracks of one grid cannot
  occupy the same pixels** at any label length, in any language, at any width.
  Two rules that fall out of it: a widget in a slot needs an internal way to
  give ground (wrap, or `min-width: 0` plus an ellipsis) or it will overflow its
  track and the guarantee is void; and **the right-hand dock is not a slot** —
  it floats over the frame, so the middle band steps aside by `--dock-w`, which
  is the same declaration the panels are sized from. [enforced:
  `e2e/g1-ui.spec.ts`, both locales, 1440 and 800]

  The build bar was the last hold-out and joined in stage U — it had been at
  `top: 128; left: 12` with `maxHeight: calc(100vh - 128px - 320px)`, where 128
  was "the debug readout above me" and 320 "the needs panel below me". **A
  number typed about a neighbour you cannot see is the whole family of bug**,
  and it does not stop being one because it happens to be right today.
- **A widget gives ground by scrolling or by wrapping. One that can do neither
  must not be capped.** The corollary of the rule above, and it cost a round.
  The middle band's slots were made to stretch and their children capped at
  `max-height: 100%` — correct for the build bar, which has `overflow: auto` and
  scrolls. Applied to the whole row it **squashed the zoom rail**: at 800×600
  the band is 162 px, the rail is ~290, and a flex column of 26 px buttons and a
  150 px slider shell has no scroll and no wrap, so it *shrinks*. Measured:
  `zoom-in` too thin to click and the two buttons below it drawn as slivers. The
  rail cannot give ground at all — its slider is a rotated `<input>` of fixed
  length, so shrinking the shell leaves the control sticking out of it — and the
  right answer for such a widget is to let it overflow the band into empty
  scene, which is what it has always done. The cap is scoped to
  `.ui-hud__row--mid > .ui-hud__cell--start`. [enforced: `g1-ui.spec.ts` checks
  the rail's three buttons are the top element at their own centres]
- **The dock is one thing and must be declared once.** Five panels live in
  `rightPanel` and each wrote its own geometry: `zIndex` 20, 20, 14, **10**,
  **10** — so two of them drew *under* the HUD frame (z 12) and three over it —
  and heights `82vh`, none, `70vh`, `60vh`, `bottom: 76`. The `82vh` reached
  y 550 at 800×600 where the clock bar starts at 544, i.e. it covered the clock.
  `DOCK_STYLE` in `theme.tsx` is the whole of it. Two properties of it worth not
  re-guessing: it is a **`max-height` and not a `bottom`** (pinned to the floor,
  a three-row agenda is 600 px of empty panel), and its reserve for the bottom
  rail steps from 76 px to 112 under 1020 px wide because **the clock wraps to
  two lines there** — the centre track is `100vw - 512px` against 509 px of
  Spanish. That breakpoint is a measurement, like the toolbar's icon-only rule,
  not a device size.
- **Chrome buttons do not place themselves.** Every top-right toggle used to be
  `position: fixed` at a hand-typed `right:` offset declared inside the panel it
  opened, and two of them were given the same number — the save menu became
  unclickable and `m11-saves` failed both its tests. They live in `Toolbar`
  now, laid out by flexbox and composed in `App.tsx`. The suite could not see
  the bug because the offsets were tuned to English label widths and every spec
  ran in English; the Spanish labels overlapped their neighbours too.
- **Postprocessing**: auto-disabled on software GL (`isSoftwareRenderer`) AND
  gated to the 'high' preset. **Never gate a test on effects being on** — the
  E2E suite pins `medium`, and on a machine without a card `isSoftwareRenderer`
  is true and switches them off regardless. (The suite is no longer SwiftShader
  itself; see "Tests".)

## Ownership & navigation reachability

- **Nav obstacles are solid boxes, so recast builds walkable polygons on TOP of
  them** — the surface of the lake and the river, and every roof in town.
  `closestPoint` snaps onto those islands with ~0 lateral error, which made open
  water look clickable and queued walk orders no sim could ever complete.
  Proximity is not reachability: ask `findPath`, which already returns null when
  the route cannot reach the goal. [enforced: `store.ts` `reachablePoint`]

  **…and `findPath` only answers the lake half.** Open water is an *island*, so
  there is no route to it and the pathfinder says so. A bed is not: it stands in
  a room with a door, so the route to the roof of it is perfectly real and the
  sim walks there and stands on the mattress. The owner found it in one session
  — *"se para donde está la cama, fue solo con Ir acá y quedó parado atravesando
  la cama"* — and measured over 900 sim-minutes on the furnished mesh, one in
  eighteen autonomy destinations lands within a body's width of a footprint.
  `SimWorld.insideFurniture(point, pad)` is the second question and it applies
  `liveNavObstacles`' own rule, because those are the boxes recast is given.
  A **player click slides** to the nearest floor around the furniture rather
  than being refused (the player aimed at a place; a step to the side of the bed
  is what they meant); the idle wander rejects outright, because a random tile
  is not a wish. `performSpot: 'on-object'` puts a sim inside furniture on
  purpose and must never be routed through either.
- **`placeObject(..., household)` takes `null` for public property, never
  `undefined`.** A default parameter treats an explicit `undefined` as "not
  supplied" and hands the object to the player's household — which quietly
  deeded every venue and gravestone to the player. [enforced:
  `testkit/household.test.ts`]
- **Autonomy must go through `mayUse()`.** The player's house holds the only
  furniture in the world, so any code path that scores objects without an
  ownership check sends the whole town in to sleep in the player's bed. The
  severe-temperature shelter instinct was a second such path — it sent every
  sim into `this.build`, which is the player's house.
- **`Guest` is an ECS component on purpose.** Per-sim state added to
  `SimWorldSave` needs a schema bump and a migration; a component serializes
  through the registry and old saves just load with nobody invited.
- **Anything that earns or spends must check the household first.**
  `this.funds` is the played household's wallet and there is exactly one of
  them, so every unguarded `this.funds +=` or `-=` bills the player for
  somebody else's life. This has now been three separate bugs: a neighbour's
  wage, an NPC officer's duty pay, and every meal a neighbour ate from a
  public fridge. Guard with `householdOf(sim) === PLAYER_HOUSEHOLD`.
  [enforced: `testkit/townLife.test.ts`]

## Buildings

- **A building's walls come from `buildingShell()` in core, and only from
  there.** Both the town navmesh and `TownView` call it. Two copies of that
  geometry is how you get a doorway drawn open and blocked on the mesh, or a
  wall you can see through and not walk through. Content owns where buildings
  are and how big; core owns what "a building with a door in it" means.
- **Wall slabs must be at least `WALL_THICKNESS` (0.9 m) thick.** The town
  navmesh voxelises at `cs: 0.35`; anything much thinner is not reliably
  blocked, and the wall exists in the data but not on the mesh.
- **An aisle narrower than ~1.05 m is not an aisle.** Same voxel size, the
  other way round: recast erodes one cell (0.35 m) around every obstacle, so
  two solid boxes with a 1.0 m gap between them leave 0.30 m of band — under
  one voxel — and it collapses to nothing. **Furniture spacing is a navmesh
  number, never a furniture number.** Twenty classroom desks spaced at
  `footprint + 0.65` produced **three desks a child could path to**, and a
  `standOffset` of 0.85 on a desk 1.15 deep put the child outside its own edge
  and inside the band. `ROW_AISLE` (1.25) and the desk's own offset are
  measured from the erosion band now. The generator's `overlaps(..., pad =
  0.05)` still permits two solid pieces five centimetres apart everywhere else,
  which is why 180 of the village's 575 pieces stand on floor nobody can reach
  (BACKLOG P1). [enforced for the classroom only: `testkit/lavatories.test.ts`]
- **Separation may push a walker sideways, never backwards.** `tickMovement`
  pulls a sim toward the next path vertex and `tickPersonalSpace` pushes bodies
  apart at `RADIUS` 0.62 — and for two sims walking at the *same* point those
  two are exactly equal and opposite, so both stop dead. Recast's funnel gives
  every path through a doorway the same jamb-corner vertex, which is how it
  happens: measured, seven sims 0.62 m apart to the centimetre with
  byte-identical coordinates for forty consecutive ticks, all still in phase
  `moving`, and three married couples doing it on their own doorsteps in the
  browser. It reads as a jammed doorway and has nothing to do with doorways —
  the school's is 1.9 m of walkable width. A walking body now keeps only the
  part of the push square to its heading (`giveWay`), and when there is none —
  dead ahead, dead astern — takes a step to its own left or right instead; the
  hand is fixed, so a pair always separates and no dice are rolled. **If you
  ever restore a push that opposes the heading, the village freezes at its
  doors again.** [enforced: `testkit/personalSpace.test.ts > two sims walking
  at the same spot do not deadlock on it`, and `crowding.test.ts`]
- **Applying separation pair by pair is load-bearing.** Accumulating every
  pair's push and applying it once per body at the end looks tidier and breaks
  the worst case: fifty-two sims on the identical square centimetre have no
  line between them, and the deterministic tie-break only works because each
  pair sees where the pairs before it have already moved everybody to. Summed,
  the opposing pushes cancel to zero and the pile never separates.
  [enforced: `testkit/personalSpace.test.ts > sims stacked on one another`]
- **Venue furniture is a nav obstacle.** Keep interiors sparse and against the
  back wall — a shop furnished to taste is a shop nobody can walk into.
  [enforced: `testkit/interiors.test.ts`]
- **…and "against the back wall" is the wrong shape for a shed.** Every fitting
  method in the generator was `againstWall`, so the dairy (22 × 16) and the
  sawmill (20 × 14) came out as a perimeter of machines round an acre of bare
  boards — correct by every test and wrong to look at. `VenueProgram.floor` +
  `Room.spine` deal a trade's tools into two ranks down the room's own long
  axis, each piece turned to face the aisle between them so its operator stands
  in it. Two things not to re-guess: the ranks stand at a quarter of the room's
  width from the centre line (closer and there is no aisle, further and it is a
  perimeter again), and `floor` pieces are **not** counted by `lavatoriesFor` —
  a second saw bench is another thing for the same sawyer to do, not another
  person on site. Counting them moves the service strip and re-plans the
  building. [enforced: `testkit/furnishedReach.test.ts`]
- **…but only in the app.** `createTownScenario` builds its town mesh from
  `townNavObstacles(TOWN)` alone, while `buildRuntime` adds
  `liveNavObstacles(simWorld)` — the furniture. So an interior that is
  unwalkable in the real game can be perfectly green headless. Anything that
  adds furniture to a venue has to be looked at in a browser. **A test about
  *reaching* something must pass `furnishedNav: true`**, which builds the same
  mesh the app does: without it, "an emergency inside a bed gets cleared"
  passes, because with the furniture off the mesh the middle of a bed is
  perfectly good walkable floor. It costs a second recast build, so it is off
  by default and every older test in the suite is still on the bare mesh.
- **An approach spot is a navmesh number, not a furniture number.** `act()` in
  `bases.ts` defaults `standOffset` to `{x: 0, z: 0.8}` and cannot see a
  footprint, so every deep piece in the catalogue stood its user inside itself:
  the brick kiln (1.6 m deep) put its worker **0.0 m** off its own edge, the
  repair bay 0.1 m, `bed-basic` 0.4 m off the side of the bed. Recast rasterises
  an obstacle out to the voxel grid and *then* erodes a cell, so anything within
  ~0.7 m of a box has no polygon under it. `APPROACH` (0.75) and
  `clearOwnFootprint` push every spot clear — **outwards only, direction
  untouched**, so a bed is still entered from the side and a chair from behind.
  Write the direction you mean and let the rule do the distance.
- **Nothing used to ask whether a piece was still reachable once the next piece
  went down beside it.** Every check in the interior generator was about a piece
  and its neighbours; none was about the room, so the piece that closed the last
  route was placed *after* the twelve it stranded and nobody was ever in a
  position to notice — that is how `venue-restaurant`'s eastern third became a
  walkable island. Each `Room` now keeps its own eroded walkability grid, floods
  it from the doorway, and `commit` **undoes a placement that strands
  anything**, its own approach spot included. Three numbers not to re-guess:
  `BAND` 0.35 (the erosion), `FOOTING` 0.7 (floor under a sim's feet), `SLACK`
  0.35 (half the clear width a corridor keeps). [enforced:
  `testkit/furnishedReach.test.ts`]
- **A room without a doorway is worse than no room.** Partition cells are only
  emitted when they are long enough to hold a `DOORWAY` gap plus two `minPier`s
  — 2.6 + 1.4 = 4.0 m. Never relax that to squeeze in one more lavatory; a
  building that cannot be divided is not a crash, it is one big room.
- **A station is an object with a `careerPerformance` interaction, and nothing
  else.** A `CareerDef.stations` entry naming an object without one names
  nothing: the sim walks in, finds no work interaction, and stands there. That
  is exactly how the canteen came to have a stove its cook never used.
  [enforced: `testkit/shifts.test.ts`]
- **A workplace needs a lavatory, and it is not decoration.** `tickShift`
  hands the tick back to autonomy whenever a worker's need drops below
  `SHIFT_BREAK_NEED`, and autonomy can only act on what is in the building. A
  workshop with no toilet and nowhere to sit is a nine-hour shift nobody can
  survive without walking home. [enforced: `content/interiors.test.ts`]

## Rendering

- **A directional light's `target` is homeless, and its `far` is what kills the
  shadows.** Moving the sun's shadow volume needs three things and the attempt
  that was reverted had two of them. (a) `DirectionalLight.target` defaults to a
  bare `Object3D` that belongs to no scene, so nothing ever calls
  `updateMatrixWorld` on it and its world position stays the origin whatever you
  write into `.position` — it has to be a real child of the scene. (b) **The far
  plane is what removed every shadow in the game last time**, at the origin
  included, while every piece of introspection reported a correct shadow camera:
  push the light out to follow the camera and the scene ends up beyond
  `shadow.camera.far`, so the camera is right and clips everything in front of
  it. Derive `far` from the volume; never write it down. (c) Changing
  `left/right/top/bottom` needs `shadow.camera.updateProjectionMatrix()` — three
  calls `updateMatrices` every frame and it does *not* do that for you.
  `aimSun` in `TestLot.tsx` is the whole of it.
- **A shadow volume fitted to the camera must be quantised.** Its half-extent
  follows the camera's ground focus, and a value that follows continuously
  rebuilds the projection every frame while the player zooms *and* makes every
  shadow in the world crawl by a fraction of a texel. Eight-metre steps; no step
  is visible. Same reason `shadow-bias` is now a **`normalBias`** — a constant
  depth bias has to be tuned against a texel size that is no longer constant
  (4.4 cm at street range, 15 cm town-wide).
- **`EffectComposer` sets `gl.toneMapping` to `NoToneMapping` while it is
  mounted.** So with the post chain on, this game had *no* tone mapping at all,
  and `low` — which mounts no composer — kept R3F's ACES default: two presets of
  the same game graded differently, for its whole life, with nothing in the repo
  saying so. Both paths now come from one token (`ART.post.toneMapping`) and
  `TONE_MAPPING` holds both columns. **Never write an integer**, and read the
  next bullet before you touch the table.
- **`CINEON` and `OPTIMIZED_CINEON` are the same value in `postprocessing`, and
  an out-of-range tone-mapping mode is silent.** The enum is
  `… UNCHARTED2: 4, OPTIMIZED_CINEON: 5, CINEON: 5, ACES_FILMIC: 6, AGX: 7,
  NEUTRAL: 8` — an alias for one slot, not two. Counting them as two is what put
  `TONE_MAPPING`'s `post` column one too high in every row for the whole of stage
  Z, one line under the comment written to prevent exactly this. It did not
  throw, because `ToneMappingEffect`'s `mode` setter has **no error path**: it
  falls through to `default: defines.set('toneMapping(texel)', 'texel')`, i.e. a
  straight copy. So `voxel` and `flat` shipped with *no tone mapping at all* on
  `medium` and `high`, and `diorama` was graded with Neutral there and AgX on
  `low` — which is what the owner was reporting as *"en bajo pierde color"*. He
  was comparing two different film curves and had been since the treatments were
  written. `packages/renderer/src/toneMapping.test.ts` asserts both columns
  against the installed `three` and `postprocessing`; **this bug is bump-shaped,
  so a hand-written table is not a guard.** The general rule: a table of magic
  integers copied out of a dependency can only be held by asserting it against
  that dependency, and a library that degrades silently rather than throwing will
  never tell you the table is wrong.
- **Neutral and "no tone mapping" look nearly identical, which is why nobody
  caught it.** Khronos Neutral is close to a straight copy below about 0.8 and
  only rolls the highlights, so `voxel` and `flat` — which ask for Neutral —
  barely moved when the table was fixed. **ACES and AgX are the loud ones**: both
  desaturate as they roll up, so on a palette authored at full saturation they
  arrive chalky, and town-wide, where the fog already carries most of the frame,
  they read as a wash. If a treatment looks washed out, check its curve before
  you touch its palette.
- **A module-level cache derived from `ART` must have the treatment in its
  key.** The art treatment is switchable at runtime now (settings panel →
  `applyTreatment` → the `<Canvas key>` remount), and a remount rebuilds
  everything React owns and **nothing a module owns**. Half a look lives in
  module state: `parts.ts` bakes `ART.color(...)` into vertices, and
  `surfaceMaterial` bakes the palette, Lambert-or-standard, the roughness and
  `flatShading` into a material. A cache that forgets the look keeps handing out
  the old one, and the symptom is *"the houses changed and the sofas did not"* —
  which reads as a fussy rendering detail rather than as a stale cache. The
  complete list, swept and exhaustive as of this tree:

  | where | what |
  | --- | --- |
  | `parts.ts` `cache` | ~70 merged furniture geometries |
  | `surface.ts` `shared` | every material shared across hundreds of meshes |
  | `TownView.tsx` `villageMaterials` | one per colour in the village |
  | `TownView.tsx` `merged()` | the merged shells / roads / fences / gardens |
  | `BuildView.tsx` `houseMaterials` | the player's own house |
  | `ObjectMesh.tsx` `solid()` | all 677 pieces of furniture |
  | `TestLot.tsx` `trunk()` / `canopy()` | the trees |
  | `ground.ts` `planeCache` | the patched ground planes |
  | `ground.ts` `groundVaried()` | **a function, not a constant** |

  Two rules fall out. **Put a shared material in `sharedMaterial(id, build)`**
  rather than in a `const` at module scope — that is the one place the key is
  written correctly. And **key on `ART.name`, not on the token you happen to
  read**: `planeCache` keyed on `groundVariation`, whose four values are
  distinct today, so it was *accidentally* right and would have collided
  silently the day two looks agreed about the ground. `groundVaried` was a
  frozen `true` for the same reason and is now evaluated per call.
- **`applyTreatment` runs before the `set()`, never after.** The `set()` is what
  schedules the Canvas remount, and the remount's render must already see the
  new tokens. Reversed, the village is rebuilt in the old look and then never
  rebuilt again — a bug with no error and no second chance. `store.ts`
  `setArtStyle` is the one caller.
- **`?art=` wins over the stored choice for one page load and never writes to
  storage.** It is the screenshot tools' way in (`art.mjs` builds one page per
  treatment); a tool photographing `voxel` must not change what the player next
  opens the game in. The store is the **only** writer of `simper-art`, and the
  store seeds itself from `currentTreatment()` rather than reading storage a
  second time — a second reader is a second copy of the fact, free to disagree
  with the picture.
- **Caches are keyed and kept, never disposed on a switch.** R3F's frame loop is
  rAF-driven and independent of React's commit, so a frame can be drawn between
  `applyTreatment` and the remount; disposing on the way out would draw it with
  a material that no longer has a program. Four looks' worth of geometry is a
  bounded ~18 MB. If VRAM ever becomes the constraint, evict **after** the
  remount has committed, not before.
- **`shadowSoftness` is not a softness dial, and past ~1.5 it is a stipple.**
  three r185's PCF branch spends `light.shadow.radius` on **five** taps — a Vogel
  disk of `shadowRadius × texelSize`, rotated per pixel by interleaved gradient
  noise keyed on `gl_FragCoord.xy` — each one a hardware `sampler2DShadow` fetch,
  i.e. bilinear over about a texel. Five footprints of radius ~1 tile a disk only
  while adjacent taps stay under about two texels apart; past that they stop
  touching and the edge is a **dither that sticks to the screen while the shadow
  slides under it**. `diorama` asked for 2.4 and the owner reported *"las sombras
  tienen mucho diente de sierra"*. **The corollary is the part to remember: no
  value of this token buys a genuinely soft shadow.** Five taps is five taps; a
  real soft shadow needs a custom chunk with many more, or `shadows="variance"`,
  which also makes every `receiveShadow` object render into the map.
  `SHADOW_SOFTNESS_CEILING` is derived from the tap geometry and
  `shadowSoftness.test.ts` holds all four treatments to it, because this is a
  *taste*-shaped bug — the next person wanting a softer shadow reaches for this
  exact number for this exact reason.
- **…and the texel is not the suspect it looks like.** The same complaint reads
  equally well as "the shadow map is too coarse", and it is not: photographed at
  four zooms with an arm that **doubled `SHADOW_MAP` while holding the kernel's
  width in world units**, the picture was indistinguishable. `aimSun` fits the
  volume to the camera, so one shadow texel is **under one screen pixel at every
  zoom except the near stop** (0.74–0.84 px; 2.72 px at 7 m, where the 26 m
  half-extent floor bites). Steps that keep the same size *in metres* as you zoom
  are texels; a band a fixed few *pixels* wide is the kernel. Photograph both
  ends before choosing.
- **A fix and the measurement it invalidates have to travel together, or the
  retraction ships as the finding.** This entry used to say *"`<N8AO>` produces
  no occlusion in this game"*, with a table of byte-identical frames behind it.
  It was **wrong**: the pass changes **39–53% of the pixels** in every view
  (`medium` against `high`, `diorama`, three cameras). What produced the finding
  was the `Number(null)` reader further down this file — the tool had switched
  the pass off from inside its own instrument, radius 0 and intensity 0, and
  `pow(texel.r, 0)` is exactly 1.0, which is N8AO's word for *no occlusion*. The
  same commit found that bug, fixed it, said the pictures had been retaken, and
  they had not been. **After changing an instrument, re-run every measurement it
  produced, from the top, as a separate act.** (The unexplained *"isolated
  near-black specks"* in that table were `pow(0, 0)`, which is undefined in
  GLSL.)
- **Before tuning any screen-space pass, render it on its own and diff it against
  itself bypassed.** `?ao=1` is N8AO's occlusion term alone, `?ao=2` bypasses the
  pass, and `tools/screenshots/ao.mjs` + `diff.mjs` is the two-command form of
  the question. Two stages walked past this: stage K's *"`high` and `medium`
  differ by a vignette"* was literally true and was read as "subtle", and stage Z
  re-measured the pass's **cost** rather than photographing its **output**.
  `tools/screenshots/ao-probe.mjs` now **fails** if the shipped arm's on/off pair
  is identical — run it after any change to the composer, to `three` or to
  `postprocessing`.
- **N8AO's internal state is only readable off the running pass, and every
  suspect anybody has reasoned out of the shipped shader has been wrong.**
  `?ao-debug=1` publishes the `N8AOPostPass` on `window.__simperAo`. Measured
  there, against the theories: the depth texture is *fine*
  (`EffectComposer.StableDepth`, sampled `min 0.9879 max 0.9964`, so
  `blitDepthBuffer` works); `transparencyAware` is auto-detected **on** in this
  village (it traverses for any `material.transparent`, and there is water, glass
  and glow) but both its buffers are empty, so its `mix(finalAo, 1.0, …)` does
  nothing and turning it off changes **0 pixels**; `depthAwareUpsampling` off
  changes 0; and `capabilities.reverseDepthBuffer` **does not exist in three
  0.185.1** at all.
- **Reading a render target back needs a buffer of the target's own type.**
  `gl.readRenderTargetPixels` on a `HalfFloatType` target with a `Uint8Array`
  makes `readPixels` refuse the view and leave it untouched — which reads as
  *"the whole buffer is zero"*, i.e. exactly like a broken pass, in the middle of
  an investigation into a broken pass. HalfFloat comes back as `Uint16Array` and
  has to be decoded; `FloatType` as `Float32Array`.
- **`distanceFalloff: 1` on a screen-space occlusion pass is a wash, not contact
  shading.** The shipped shader is
  `distanceFalloffToUse = radiusToUse * distanceFalloff` under
  `screenSpaceRadius`, so 1 means *a sample a whole radius away still occludes at
  full weight*: at `diorama`'s 42 px that is one building shading the next, and
  the darkening ran across the road and into the far half of the village. It was
  the owner's *"en gráficos altos las sombras están muy oscuras"*. Two more
  things compound with it and are easy to under-rate: `intensity` is an
  **exponent** (`pow(texel.r, intensity)`), and with `colorMultiply: true` full
  occlusion **multiplies** the pixel by `aoColor` — so a black `aoColor` removes
  all the light, and `base`'s `#000000` makes it the heaviest of the three
  treatments despite the lowest intensity.
- **A screen-space pass whose radius is in metres is invisible at the zoom people
  play at.** N8AO's `aoRadius` was 0.9 m, which town-wide is a fraction of a
  pixel — so the most expensive thing the renderer does was doing nothing in the
  only view the owner uses, and the backlog's "`high` and `medium` differ by a
  vignette" was literally true. `screenSpaceRadius` makes the radius *pixels*,
  which costs and shows the same at every zoom.
- **An `InstancedMesh`'s per-instance colour is not `vertexColors`.** three
  wires up `instanceColor` on its own; setting `vertexColors: true` asks for a
  per-*vertex* `color` attribute, and WebGL supplies **(0, 0, 0)** for a missing
  attribute. Every tree in the village went pure black the day the canopy
  material was routed through a shared factory.
- **A palette's saturation floor must be gated well clear of grey.** Multiplying
  saturation cannot make a beige town colourful — 1.5 × almost nothing is almost
  nothing — so a committed palette needs a floor. But tarmac is `#8d939c`, a grey
  with a whisper of blue at 0.062 saturation, and kerb stone 0.043: a gate
  anywhere under ~0.15 makes the *roads* eligible and the whole village gets a
  cornflower street network. `SATURATION_GATE` is 0.22, measured off the palette.
- **Rotating every hue toward one anchor collapses the wheel.** A "warm paint
  set" at 0.42 turned the blue cars green and the tarmac purple: the
  *relationships* between colours are what a palette is, and a strong pull
  destroys them. It is a tint (≤0.1), not a remap.
- **…and that same floor will silently undo a night wash.** A colour transform
  applied *before* the palette (`nightWash` is, so the treatment keeps the last
  word) has to end up **under `SATURATION_GATE`**, or three of the four palettes
  floor it straight back to 0.34–0.42. Measured: at `nightDesaturation: 0.42`
  voxel's spring grass came out at 0.233 saturation, over the gate, and the
  palette put it back to 0.42 — *greener at midnight than the base game*. A
  gentler wash is worse than no wash at all. [enforced, all four treatments:
  `renderer/ground.test.ts > lands under the gate`]
- **A dim light darkens a colour and cannot take the colour out of it.** Ambient
  at 0.22 of a saturated green is a saturated green, which is why the village's
  lawns were noon-green at half past nine at night and the whole picture read as
  "daylight colours under a dark sky". Eyes lose chroma before they lose
  lightness; something has to say so, and it has to be on the *colour*
  (`nightWash`), not on the lights.
- **A ground variation baked into vertices cannot follow the clock — and the
  value that drives it must be quantised at its source.** `nightAmount()`
  returns four steps for exactly this: it rides on `WorldSurface`, two merged
  geometries (`gardens`, `fences`) are `useMemo`d on that object, and
  `hourOfDay` arrives every sim-minute — so an unquantised wash would rebuild
  and re-upload both of them four hundred times a night. Same rule stage T
  settled for the lit windows: **ramp on the material colour, merge key on
  something that changes a handful of times a night.**
- **Ground variation is a *world* hash, not a per-vertex stream.** `patchRoll(x,
  z, patch)` answers for a point, and that is what lets a plane (the terrain),
  a merged slab (a garden lawn strip) and six separate meshes (the plaza, the
  paddocks, the cemetery) carry one pattern. A per-vertex roll gives every mesh
  its own private noise: two paddocks of the same size come out as the same
  picture, and a lawn does not know what the field on the other side of its
  hedge is doing. It also means the cache key for a patched plane has to carry
  **where it stands**, not just its size.
- **A smooth mottle does not survive an 8-level posterise.** `flat`'s ground
  variation reads as fields by day and as camouflage blotches at night, because
  the wash moves the ground onto a quantiser boundary in two channels at once.
  Whether it blotches is *luck* about where a colour lands, not a property of
  the variation — do not tune it by nudging the wash. It wants dithering, or the
  mottle quantised in the same space as the posterise pass.
- **Anything wrapped round the whole world must refuse the raycaster.** A sky
  dome is a 400 m sphere and therefore the largest click target that has ever
  existed in this game — same family as the lake and the roofs, which this repo
  has already had to make unclickable twice.
- **`flatShading: false` on the merged town geometry changes nothing.**
  `MeshBuilder` writes one normal per face and duplicates the vertices, so there
  are no shared normals to average. Softening a box here means bevelling the
  geometry, not flipping a material flag.
- **A back face reads exactly like a dim one.** Every pool of light under every
  street lamp in the village was invisible because `MeshBuilder.disc` wound its
  fan clockwise seen from above, and `meshBasicMaterial` is `FrontSide`. The
  symptom was three lamps with pools and forty-eight without — and the three
  were the three that have a *real* `pointLight` on them, which is as close to a
  written confession as a bug gets. **When some copies of one thing draw and the
  rest do not, look for the thing that is different about the ones that draw**
  before touching brightness, radius or blending.
- **A triangle fan interpolates linearly, so a "falloff" from a fan is not a
  falloff.** The first pool was a centre vertex at full brightness and a rim at
  black: at half the radius it is still at half brightness, so fifty lamps read
  as fifty flat cream blobs the size of a house. Three concentric rings with
  `(1 − t)^2.2` gives a small bright core and a soft edge, which is what a lamp
  on a pole throws. Costs ~108 triangles a lamp, still one draw call for all of
  them.
- **Additive glow must set `fog={false}`.** Fog mixes a fragment *toward* the fog
  colour, and an additive blend then adds that — so a distant lamp brightens the
  haze instead of the ground. `toneMapped={false}` belongs on anything meant to
  read as a light source (the lamp head, the pools) and **not** on a lit sign:
  at `emissiveIntensity` 1.75 with tone mapping off, every pale venue colour
  clamps to pure white and the sign stops reading as a sign.
- **A venue sign is a `full`-walls thing, and showing it in *cutaway* is a bug
  that looks like a feature.** The board hangs at 3.2 m; `cutaway` cuts the wall
  to 1.2 m. Photographed, that is thirteen white slabs floating in the air over
  roofless buildings. What identifies a building after dark is the light in its
  own windows.
- **A wall slab is centred on the footprint line, so `w / 2` is not the wall's
  face.** `buildingShell` straddles the line with `WALL_THICKNESS` (0.9), so
  the outer face is at `w / 2 + 0.45`. Every venue door leaf (`w / 2 + 0.02`)
  and every venue sign (`+ 0.05`) in this game was therefore **inside the
  plaster** for its whole life — not missing, buried, which is why the owner
  reported *"no hay puertas"* about buildings that had door meshes. Anything
  hung on a wall must clear `WALL_THICKNESS / 2`.
- **A pitched roof needs a gable end, and nothing in this game had one.** Two
  tilted slabs meeting at a ridge leave a triangle of open air at each end of
  it: 1.4 m over every neighbour's bed and 2.2 m over the player's own, and you
  see straight through the roof into the room. `MeshBuilder.gable` /
  `gableGeometry` (`renderer/src/geometry.ts`) is the prism; the gable base
  must be the **full span the roof plane reaches**, or a wedge of daylight
  opens along the slope instead.
- **A roof's base must be derived from the wall's top, never written down.**
  `AutoRoof` sat at `(topFloor + 1) * LEVEL_HEIGHT + 0.05` = 3.05 while the
  walls ran 0.1 → 2.95: ten centimetres of daylight round the whole house, from
  a constant nobody had checked against the thing it sits on.
- **The three wall modes are metres, and `TownView` and `BuildView` share
  them.** They were fractions of each building's own height in the town
  (`cutaway` was ×1) and metres in the player's house, so the default view cut
  the player's house to a metre and left every other building at full height
  with the roof off — reported as *"buildings with no roof"* and *"his own house
  looks right and the others look like a different, taller storey"*, which are
  one line. `CUT_WALL_HEIGHT` / `DOWN_WALL_HEIGHT` / `FULL_WALL_HEIGHT` are
  exported from `TownView`; change them together.
- **Two roads crossing at the same height are coplanar, and separating them
  is the wrong fix.** Every carriageway was at one `y`, so each junction had two
  identical top faces, with a kerb 2 mm above. The depth buffer resolves about
  **1.3 cm** at the town-wide camera (`d² / (near · 2²⁴)`, near 0.1, d 150), so
  no plausible offset saves you. `MergedRoads` **clips** a street where another
  crosses it, draws the junction once as a pad, stops the kerbs short and fills
  the four corners with squares neither street owns, and omits centre-line
  dashes inside a junction. Anything new on the tarmac must clip the same way.
- **A pane of glass exactly as thick as its wall is coplanar with it** on both
  faces — the "fighting vertically" at every window. Glass is a third of the
  wall and centred in it.
- **Four faces each running their full length share a `t × t` square at every
  building corner**, and two boxes sharing a square share their top face —
  which is what you are looking at the moment the walls are cut down.
  `faceLength` in `core/sim/buildings.ts` trims the east and west faces by a
  thickness so they butt into the corners the north and south faces already
  cover. Navmesh coverage is unchanged; do not "restore" the symmetry.
- **A lintel must never reach `buildingShell`'s return.** Those slabs go
  straight to the town navmesh as solid boxes, so a wall above a door among
  them is a building nobody can enter. The renderer builds the doorway from
  `doorwayOf`, which describes the opening without adding to it.
- **Wall segments are exactly 1.0 long and butt-jointed.** They were 1.1 on a
  1.0 grid, so every neighbouring pair overlapped by 10 cm — two coplanar boxes
  fighting for the same pixels, visible as flicker along every wall and around
  every door and window. Corners are closed by de-duplicated `WallPosts`, never
  by overlapping geometry. Stacking two posts in one spot re-creates the bug.
- **…and a post belongs on a corner, not on every node.** The de-duplication
  above stopped two posts stacking and not a post burying the wall it stands
  in: a post is centred on the node, so on a straight run it sank 7 cm into
  each of the two collinear segments with its long faces exactly coplanar with
  theirs — a fighting strip every metre, along every wall of the player's
  house, for as long as the posts have existed. `WallPosts` emits only where
  the directions meeting at a node differ, and the post stands 1 cm proud.
- **Weather particles follow the camera's ground focus.** A volume parked at the
  world origin only ever rains over the player's lot; anywhere else in the
  ±130 m town it rains audibly and invisibly. Frustum culling is off there
  because the bounding sphere is computed once while positions are rewritten
  every frame.
- **The atmosphere is eased in the frame loop, not derived from props.**
  `hourOfDay` arrives in 0.15 s steps and jumps outright on any weather change
  or debug clock move, so declarative sky/fog/lights snapped. Anything new that
  reacts to the clock belongs in `Atmosphere`, not in fresh JSX props.
- **Doorways separate rooms for lighting.** `roomsOf` treats every wall as a
  boundary including doors — light does not pour through a doorway, and
  treating doors as passable merges the bathroom into the living room and
  leaves it dark.
- **Invisible click-catchers must use `transparent opacity={0}`**, never
  `material.visible={false}` (visible=false skips raycast entirely). The
  ground catcher sits at y 0.03 (above the dirt path mesh, which otherwise
  eats clicks).
- **Upper-floor slab clicks must `stopPropagation()`** (BuildView slab
  onClick) or the ray continues to the ground catcher and queues a second
  GO_HERE to the ground floor — sim walks up, then immediately back down.
- **R3F v9 JSX types need a side-effect `import '@react-three/fiber'`** in
  renderer files or `<mesh>` etc. fail typecheck.
- **New object bases need a mesh case** in `renderer/src/ObjectMesh.tsx`
  keyed by `meshId` (tiers/tints share the base meshId) — otherwise they
  render as the fallback purple box, which is deliberately ugly so you notice.
  It is not much of an alarm: `space-heater` and `ac-unit` shipped as purple
  boxes and lived there until somebody photographed the whole catalogue.
- **A piece of furniture is a `Part[]`, not a tree of `<mesh>`.** `parts.ts`
  merges the boxes into one vertex-coloured geometry, cached per mesh id and
  shared by every copy in the village, so **detail costs triangles and not draw
  calls** — forty books on a shelf draw in one call, and the catalogue as a
  whole went 823 → 507 calls in the player's house and 743 → 292 inside the
  school while roughly doubling its triangles. Two rules fall out:
  - **Flat shading means a reveal has to be a colour, not a step.** Two coplanar
    faces get the same normal and therefore the same light, so a drawer front
    standing a centimetre proud of its carcass is *invisible*. `shade()` is why
    every panel, plinth and shadow line in the catalogue can be seen at all.
  - **The `id` must name every variant.** The geometry is baked, so an open
    fridge door, an accent colour and a lit hob are separate cache keys. An id
    that forgets one hands the wrong geometry to every instance of the piece.
- **`rotation-z` lays a cylinder along x.** The log stack was five 1.9 m logs at
  five *x* offsets — i.e. the same log, three times, inside itself — and had
  been since it was written. If a cylinder is turned, offset it along an axis it
  is not now lying on.
- **`Number(null)` is 0, and 0 is finite and non-negative.** So the reader that
  looks exactly like a guard —
  `const n = Number(params.get(k)); return Number.isFinite(n) && n >= 0 ? n : fallback`
  — returns **zero** for every parameter nobody passed. Written to give the
  occlusion pass a URL override, it handed `aoRadius: 0` and `intensity: 0` to
  `<N8AO>` on every ordinary page load, i.e. it switched the pass off from inside
  its own reader, and produced an afternoon of photographs of a blank occlusion
  buffer that no parameter could change — **and then a whole stage's conclusion,
  because the fix and the re-measurement did not travel together.**
  **`URLSearchParams.get` answers `null` for absent, and absent has to be tested
  before the cast, never after it.** `?ao-radius=` with nothing after it is the
  same bug one step in: `URLSearchParams` reports it *present* with a value of
  `''`, and `Number('')` is also 0 — found by
  `packages/renderer/src/urlOverrides.test.ts`, whose every case passes an
  **empty query string**, because a reader is guarded by the call nobody makes
  and not by the call it was written for. The string-valued readers in the same
  file (`?art=`, `?tone=`) were never at risk, because `includes()` on a `null`
  is simply false — it is the numeric ones that bite.
- **A screenshot tool must say which module failed to load, not time out.** A
  frozen dev server serves the whole tree, three agents commit into it, and a
  half-finished rename in a package your work has never heard of arrives as *"the
  creation screen never appeared"* two minutes later. Listen to `pageerror` for
  `does not provide an export`, and to `console` for a **5xx** — the `theme.tsx`
  backtick landmine is a vite 500 with no exception at all. Scope the 5xx guard
  to 5xx: this game logs a benign 404 on every boot, and a guard that fires on it
  never lets anything run.
- **`#boot` is hidden now, not removed.** The document's own curtain in
  `index.html` learned to come back for a save load (`735f7f6`), so it carries
  `data-hidden` instead of being deleted on React's first commit. A probe written
  against `getElementById('boot') === null` — which was correct when it was
  written — silently became a sixty-second wait for something that will never
  happen again, and the symptom is *"the Start Living button is not clickable,
  `<div id="boot">` intercepts pointer events"*. Ask **gone or `data-hidden`**.
- **A frozen dev server is a snapshot of the whole tree, not of your file.**
  Two runs against two servers measure the other three agents' work as well as
  yours: a first before/after here "found" thirteen venue signs appearing and
  the player's house losing 24 meshes, none of which had anything to do with the
  catalogue. A before/after pair is *one* tree with only your own files swapped
  (`git checkout -- <file>`, restart, measure, restore, restart, measure) — and
  a server somebody else started may be older than your last edit, so check the
  thing you changed is actually in what it serves.

## Tests

- **New content fails the coverage tests until it is finished, on purpose.**
  A new object, career, moodlet or venue must have a Spanish entry
  (`apps/game/src/i18n-content.test.ts`) and a sound
  (`apps/game/src/sound.test.ts`). Both were added because things shipped
  without them and nobody noticed: whole panels in English, and "Binge
  Streamflix" keyed under `binge` when its id is `watch-stream`, so the longest
  activity in the game played in silence for a release.
- **Don't assert on a `CarTrip` component from a polling loop.** A car covers
  44 m per tick, so a cross-town drive is over in two ticks and any practical
  poll lands either side of it. Assert on what it leaves behind: the car
  moved, it recorded `parkedAt`, the tank went down.
- **Don't measure emergency timings on the wall clock.** Incidents roll on
  their own every couple of sim-hours, so an unrelated one resolving nearby
  makes "how long did that take" meaningless. Measure the scene's own
  `workLeft`.
- **A world coordinate in a spec is a fact with a shelf life, and so is the
  height you aim at.** `m8-town` clicked `(-48, 2, -38)` for a "Zimbo-Mart
  Supermarket": E1 redrew every lot from `townPlan.ts`, the supermarket became
  the General Store on the other side of the map, and that point is now inside
  the Village Office — so a menu opened with the wrong name in it and the spec
  said "menu never opened". The second half is newer: `y: 2` in the middle of a
  venue used to be empty air and is now a shop shelf, because E3/F3/G3
  furnished every building. Measured at the town zoom, `(22, 2, -41.5)` opens
  *Shop Shelving*, `(22, 0.2, -41.5)` opens the venue. **Aim at the floor or at
  the doorstep, and take the coordinates from the plan.**
- **Playwright viewport must be set AFTER `...devices['Desktop Chrome']`**
  in `apps/game/playwright.config.ts` — the spread resets it to 1280×720 and
  all viewport-relative clicks land wrong.
- **Playwright's default headless browser has no GPU process at all.**
  `chromium-headless-shell` rasterises WebGL on SwiftShader, on the same four
  cores that run the sim — measured, 83–100% CPU with a single worker. That is
  where every headless frame-rate number this repo ever recorded came from, and
  every "the machine was under load" diagnosis of an E2E timeout. `channel:
  'chromium'` runs the full browser in `--headless=new`, which keeps its GPU
  process: **median frame 183 ms → 17, a `page.evaluate` round trip ~700 ms →
  ~15, boot 14.0 s → 5.5, whole suite 32.2 min → 9.7.** Two things fall out of
  it and both have bitten already: `isSoftwareRenderer` is now **false** in the
  suite, so anything gated on it (postprocessing, `SOFTWARE_BUFFER_SCALE`, the
  adaptive step-down) behaves the way it does for a player; and on a machine
  with no card Chromium falls back to SwiftShader, so this degrades to the old
  behaviour at the old speed rather than failing.
- **A spec that clicks at a world coordinate must pin the graphics preset.**
  `adaptQuality` steps the preset down after five sustained seconds under the
  floor, the preset is the `<Canvas key>`, and a Canvas remount recreates the
  camera — so a point projected with `screenPosAt` before the remount aims at a
  camera that no longer exists. It was invisible for the suite's whole life
  because software GL disabled adaptation; the day the suite got a real card it
  turned three specs red at once (a wall drag placing **0** segments, a delete
  click missing its wall, a computer's menu opening as the desk's). `bootGame`
  writes `simper-graphics = medium` before the first navigation, which sets
  `graphicsChosen` and makes `downgradeGraphics` refuse. **`medium` is what the
  suite has always rendered** — software GL forced postprocessing off and left
  shadows on, which is `medium` exactly — so this is determinism, not a
  downgrade. The perf specs opt out (`bootGame(..., { adaptiveGraphics: true })`)
  because adaptation is the thing they assert.
- **Perf specs (`m1-perf`, `m8-perf`) run headed and must never run beside each
  other.** Two headed GPU contexts really do starve each other — measured, at
  `workers: 2` `m8-perf` was scheduled beside `m1-perf`, stepped its preset to
  `low` and still read 42 fps against a floor of 50. That is the *whole* of the
  old "the suite cannot run in parallel" folklore: every other spec tolerates a
  neighbour. They live in a `perf` project with `testProject.workers: 1` (a per
  project cap, global limit still 2). No `dependencies` on that project — a
  failed dependency **skips** its dependents, and a perf spec quietly skipped
  because something unrelated went red is a hole in the suite.
- **A perf spec must outwait the step-down it is measuring.** `m1-perf` warmed
  up for four seconds and then polled for ten, and `adaptQuality` needs five
  sustained seconds before it acts — so the poll straddled the remount and the
  spec read whichever side of it the machine landed on: **38, 45, 46 and 53 fps
  on unmodified `main`, against an assertion of 55.** Fourteen seconds, the same
  as `m8-perf`, and for the same stated reason: the claim is that the game holds
  the frame rate, not that one preset does.
- **Do not edit source files while a Playwright run is going.** The suite reuses
  the `:5199` dev server, so Vite HMR full-reloads the page mid-test and you get
  a failure that looks like a layout bug — a spec reported a missing toolbar
  button and the page snapshot showed the character-creation screen, because the
  bundle had been swapped underneath it. Measured again on 2026-08-07: a run on
  the ordinary server came back 40 of 45, with four extra reds scattered across
  `g1-ui` (both Spanish widths), `m10-death` and `m4-buy`, purely because another
  agent saved `bases.ts`, `simWorld.ts` and `types.ts` during those twelve
  minutes; the same specs on a frozen snapshot of the same tree were 16 of 17.
  **Unrelated specs failing together is the signature of a reloaded page.** When
  another agent is committing beside you, start `apps/game/vite.e2e.config.ts` on
  5199 first (`hmr: false`, blind watcher) and Playwright will reuse it. It
  serves a **frozen** tree by design, so never judge your own edits against it.
- **A test budget is part of the scene, and a budget failure impersonates a
  wedged main thread.** `m3-build > 2-floor annex` was twice reported as
  "hanging inside `floor-up.click()`, the main thread is wedged" and twice it was
  the budget running out against whatever call happened to be in flight — run it
  again and it "hangs" somewhere else, which is the tell. A liveness probe found
  the page answering at every step. The arithmetic behind it: on the software
  renderer a frame cost 450–500 ms whatever was on screen, so a `page.evaluate`
  round trip cost 1.2–1.7 s and that spec makes about forty of them. On the real
  card the same spec is **65 s** and its budget is 180. **A timeout failure is
  not a behaviour failure; prove a wedge with a probe before naming a culprit —
  and size the budget on a measured run, because a budget seven times the cost
  cannot fail before the whole suite does.**
- **The village is not what boot costs.** Measured: `goto` 1.9 s, then the
  entire module graph *plus* `buildRuntime` — 51 sims, 649 objects, two recast
  navmeshes — **0.7 s**, and then **6.1 s to type two names into two text
  inputs**. Boot is Playwright actions waiting on frames, not the sim starting.
  Anyone about to optimise the interior generator or the navmesh build "because
  boot is slow" should measure the phases first; the 113-request module graph is
  not the story either.
- **`--workers=1` is not serial if you start a second browser.** The suite
  reuses the `:5199` dev server (`reuseExistingServer`), so a second
  `npx playwright test` — or a "quick" one-off spec run — while a suite is going
  puts two headed GPU contexts on the same machine, which is the flakiness the
  P1 above describes. One run reported 14 failures across six unrelated specs
  for exactly that reason; re-run alone, the same specs passed but for the one
  test that was already open. **Nothing else may hold a browser while you are
  judging the suite**, and deleting a spec file mid-run counts as a failure of
  that spec.
- **Long E2E must `setAutonomy(false)`** or free will hijacks the queue
  mid-test.
- **E2E clicks are viewport-relative and the camera has damping** — the
  existing retry-click helpers exist for that reason; reuse them.
- **vitest must not pick up Playwright specs**: `test.include` is limited to
  `src/**/*.test.{ts,tsx}` in each vitest config. Keep E2E under `e2e/`.
- **Regenerating the save fixture**: if `SimWorldSave` changes shape, bump
  `SAVE_SCHEMA_VERSION`, add a migration, and regenerate
  `packages/testkit/fixtures/save-v0.json` via a temporary test (see git
  history of `__genfixture.test.ts` in commit `28098ab`) — but keep the OLD
  fixture loading through migrations; that's the whole point of the test.
- **Starter lot has no computer** — tests needing `doomscroll` place
  `'computer'` manually (see `death.test.ts`).
- **`THREE.Clock` deprecation warning** in browser console is drei noise —
  benign, don't chase it.

## Toolchain

- **TypeScript is pinned to 5.9.x** — typescript-eslint rejects TS 7.
  `exactOptionalPropertyTypes` was removed repo-wide after repeated friction;
  don't reintroduce either without checking `pnpm check` across all packages.
- **Dependency direction is lint-enforced** (`eslint.config.js`
  `no-restricted-imports`): core/content/nav/save/procgen/testkit must not
  import react/three/zustand/renderer/ui. If eslint fails there, the fix is
  moving code, not silencing the rule. [enforced]
- **tsconfig lib quirks**: `save` and `audio` need `"DOM"` (IndexedDB /
  WebAudio types); `testkit` needs `"DOM"` + `types:["node"]` (it typechecks
  save's sources cross-package because package exports point at `.ts`).
- **Docker build needs `tsconfig.base.json` COPY'd** (vite transform resolves
  it). Compose uses port **8930** because 8080 collided with a local Adminer.
  nginx serves `/assets/` with `immutable` — never emit non-hashed files
  there.
- **`pnpm check`** = turbo typecheck+test then root `eslint .` — it's the
  single gate; run it after every change.
- **The whole of `packages/ui/src/theme.tsx` is one template literal, so a
  backtick in a CSS comment ends the stylesheet.** Writing ``/* `flex: 1` is
  flex-basis: 0 */`` in there — the ordinary way this repo quotes an identifier
  in prose — produced a parse error a hundred lines further down, a 500 from
  vite, a blank page and a sixty-second Playwright timeout on
  `creation-screen`, i.e. a failure that reads as "the game did not boot".
  Quote identifiers bare inside that file. And **a screenshot tool should log
  `console`/`pageerror`** for exactly this reason: without it the diagnosis is a
  guess.

## Performance

- **On a real graphics card the frame is paid per React re-render, and it is not
  close.** Measured town-wide on the owner's RX 550, 947 draw calls, four-second
  windows: hiding **every mesh in the scene** took the frame rate from 17.5 to
  22.0 fps, and stubbing out `__simperUi.setState` took it from 17.5 to **60.1**
  (the vsync ceiling), with p90 220 ms → 19 ms. The sim tick was 0.5–1.7 ms a
  frame and the sync's own work inside `useFrame` 0.1–0.3 ms; **neither was ever
  the story.** The cause: `Game` in `App.tsx` selects ~90 store keys, of which
  `ticks`, `fps`, `timeLabel`, `hourOfDay`, `needs`, `queue` and `playerPos`
  change on every 0.15 s sync — and `Game` also renders the whole `<Canvas>`
  subtree, so the clock reconciled 677 objects, 52 sims and the house's 113
  meshes 6.7 times a second. The tell is arithmetic: **the number of frames over
  20 ms per four-second window (27–31) equals the number of syncs in it (26.7).**
  Three rules fall out and all three are load-bearing:
  - **A store array that is rebuilt every sync is a change every sync.**
    `SimDriver` hands back the previous `placedObjects`/`sims` when nothing in
    them moved (`keepIdentity`, `keepSims`). Any new per-entity array in the
    bridge needs the same or it undoes this.
  - **`memo` on a view is worthless if its props are built in a `map`.** A
    closure or an object literal per item is a new reference per render.
    `PlacedObject` and `SimView` take primitives and module constants only, and
    their handlers call `useGameStore.getState()` at the moment of the click.
  - **Anything heavy under the Canvas must be memoised.** `ObjectsView`,
    `SimsView`, `HouseLayer`, `TownLayer` and `GroundClickCatcher` all are.
  - **One subscriber to ninety keys re-renders on all ninety, and no amount of
    memoising downstream fixes that.** The measurement that names it: freezing
    all the HUD's store keys, or all the scene's, changed **nothing** (46–50
    late frames per four seconds either way) while not calling `setState` left
    three. `App.tsx` is a tree of small bridges now — `GameCanvas` and `Hud` are
    `memo`ised **with no props**, so the clock cannot reach the village and a
    wall being dragged cannot reach the needs bars. The file opens with the map;
    read it before adding a `useGameStore` call to anything that renders more
    than one widget.
  - **A selector should return an answer, not a subject.** `s.rightPanel ===
    'settings'`, `s.playerPos === null`, `s.duty?.target ?? null`. Subscribing
    to `s.playerPos` in the camera *bar* re-renders it every sync for as long as
    the player is walking, to decide whether one button is greyed out.
- **Every value the bridge rebuilds each sync must go through `stable()`, and
  some of them need a quantum as well.** Zustand notifies on reference change,
  so a freshly built array of the same 677 objects is a change. Stage O gave two
  keys hand-written comparators; it turned out to be fourteen — `needs`,
  `queue`, `moodlets`, `weather`, `relationships`, `memories`, `schedule`,
  `emergencies`, `duty`, `gameOver` and `playerPos` were all rebuilt every sync.
  One `stable(key, value)` in `SimDriver` does the lot against a structural
  comparison (~8,000 primitive tests a sync, against a render measured in
  milliseconds). **A comparison cannot hold a float still**, so two values carry
  a quantum: `needs` are rounded to whole points, which is what `NeedsPanel`
  draws, and **`hourOfDay` is quantised to the sim-minute** — it is a prop of
  `LotScene`, `TownView` and every interior light, so unquantised the clock
  alone redrew the village 6.7 times a second, for a sun that turns 0.25° in a
  sim-minute. That is not the bridge lying about the simulation; it is the
  bridge refusing to report a difference nothing downstream can draw.
- **The default graphics preset is `medium`, and that is a startup decision.**
  It was `high` — the most expensive pass the renderer has, handed unasked to a
  card nobody had measured (17 fps on the starter lot, 32–39 town-wide on an
  RX 550) — and the remedy, an `adaptQuality` step-down, is a `<Canvas key>`
  change, i.e. rebuilding every geometry and shader in the village several
  seconds into the first thing a player ever sees. `QUALITY_WARMUP` (8 s) exists
  for the same reason: boot compiles shaders, uploads the village and runs two
  synchronous WASM navmesh builds, so judged over that window every machine
  looks like one that cannot hold the frame rate, and turning the picture down
  is not a remedy for a boot.
- **Average the periods, never the rate — and never let an instrument grade its
  own homework.** `fpsEma` used to average `1/delta` **per frame**, which in a
  bimodal frame distribution is dominated by the cheap frames: measured
  town-wide with **every mesh in the scene hidden**, on a 60 Hz display, the rAF
  period said 60.0 fps and the HUD said **70**. A counter that reports seventy
  frames a second on a screen that presents sixty is not approximately right. It
  is the mean frame *period* inverted now, with a **one-second time constant**
  rather than a per-frame weight — a per-frame weight remembers a different
  amount of *time* on a fast machine than on a slow one, which is backwards for
  the number you use to judge a machine.
  **The consequence nobody had thought through: `adaptQuality` read that
  counter.** So on exactly the machines that needed rescuing, the game was told
  it was fine and never stepped the preset down — measured, two boots in three
  sat on `high` for a full thirty-two seconds with a third of their frames over
  25 ms. A dishonest instrument does not merely mislead the reader; it disables
  whatever acts on it.
- **Instancing the placed objects would buy nothing, and this is measured.**
  The obvious next step after merging each catalogue piece into one shared
  geometry is `InstancedMesh` in `views.tsx`. It is not worth taking. Measured
  town-wide on the owner's card, camera asserted at (117.6, 92.4, 117.6),
  `medium`, 616 draw calls with the `objects` group down to 144 meshes:
  **hiding every object mesh changes nothing** (60.03 fps / p90 18.9 ms / 10
  late frames, against 60.05 / 18.9 / 12 with them drawn), and **hiding every
  named group in the scene changes nothing either** (59.78 / 18.4 / 12). The
  frame sits on the vsync ceiling with the whole village in shot; the entire
  picture is free and there is nothing for a draw-call optimisation to win.
  Take this up again only if a measurement shows the picture costing something
  — on a weaker card, or at a preset with the occlusion pass on.
- **A mean cannot see a hitch, and a hitch is what a player feels.** The owner's
  complaint was *"anda bien pero no es completamente estable"* against a mean of
  55–58 fps. Report **p90 and the count of frames over 20 ms**, and pair every
  measurement against a control in the same page — `tools/perf/frame-budget.mjs`
  runs `setState`-stubbed as its ceiling. Town-wide at `medium` the mean was
  59.85 before and 60.0 after, i.e. it could not tell the two apart, while the
  late-frame count was 26 and 2.
- **Do not assert a frame-time distribution in the Playwright suite.** Measured
  rather than assumed: three runs each, the *fixed* game logged 12, 14, 26
  frames over 20 ms and the *broken* one 3, 1, 20. The trace recorder and a
  second browser context are worth more variance than the bug. `m8-perf` logs
  the distribution and asserts only the mean and that the HUD counter agrees
  with an independent rAF measurement within six.
- **"Slow to start" is not the world build, and there is a table now.**
  `tools/perf/startup.mjs` walks a boot like a player and reads back the
  `performance.measure` entries `game.ts` lays down. On the owner's card:
  `goto` 2.2 s (Vite serving 115 unbundled modules — **not** what the built game
  costs, and nobody has measured that yet), first paint 95 ms, the whole village
  610–660 ms, `create` → needs panel 720–1,020. Inside the village build: 52
  sims and 677 objects are **3–6 ms**; the two synchronous WASM navmeshes are
  **600**. So recast is 96% of the world build and 27% of the boot — real, but
  the loading screen is already on the glass 95 ms in and it is not what the
  complaint was about. **What "cuesta arrancar" meant was the row that was not
  in any table: how long until the game stops hitching.** The probe measures it
  as the first one-second window with no frame over 25 ms, and it went from
  **never** (3 of 3 runs, inside 32 s) to about 5 s.
- **Nothing else may hold a browser, and "nothing else" includes last night's
  agent.** A previous session had backgrounded a playtest harness (`node
  launch.mjs` under `%TEMP%\simper-pt`) and never killed it; it was still
  driving a headed game eleven hours later, GPU process at 982 s of CPU. Run
  `Get-Process chrome,node` before believing a frame rate, and kill your own
  `vite` when you are done — `server.kill()` with `shell: true` on Windows kills
  the shell, not the server.
- **The frame is paid per pixel, not per object — on software GL.** Measured town-wide, 408 draw
  calls, headless at 1440 × 900: hiding **every mesh in the scene** takes the
  frame from 456 ms to 16 ms, and from there it tracks the pixel count almost
  exactly (1.30 Mpx 456 ms · 0.73 Mpx 267 · 0.32 Mpx 194 · 0.08 Mpx 143) —
  about 125 ms of per-object cost plus 255 ms per megapixel. Hiding all 144 sim
  meshes saves **9 ms**; hiding the player's entire 113-mesh house saves **3**.
  Two sessions were spent merging geometry and one backlog entry blamed the
  weather; the answer was the two ground planes, which cover the whole screen at
  every zoom. **Before optimising anything here, hide it and time the frame.**
  Every number in this entry was taken **headless on SwiftShader**, where the
  raster runs on the CPU and really is the frame — which is why
  `SOFTWARE_BUFFER_SCALE` is worth 456 → 166 ms. On the owner's card the same
  view draws in ~16 ms and hiding everything buys four frames per second; see
  the React entry above. **Both are true; neither generalises to the other
  machine.**
- **An off-loop `gl.render()` does not measure the frame.** Timing
  `gl.render(scene, camera)` with a `finish()` after it reads 7 ms for a scene
  whose frames are 456 ms apart: through Chromium's command buffer the raster
  happens in the GPU process and `finish()` does not wait for SwiftShader. The
  instrument that works is the **rAF-to-rAF period** with things hidden.
  `window.__simperPerf` (`renderProfile.ts`) has `nodes()`, `setScale()`,
  `toLambert()` and `groups()` for exactly this; `render()` is for draw-call
  bookkeeping only.
- **A cull is a level of detail, not a delete.** `CulledObject` used a flat
  radius from the camera and HANDOFF recorded "object meshes town-wide 733 → 0"
  as a victory. It was the village being emptied: the postcard view of the town
  had no cars and no furniture in it. Cull by **apparent size in pixels**
  (`MIN_OBJECT_PIXELS`, and `MIN_PIXELS` in `Character.tsx` before it) — a metre
  is not a size, and the same object at the same distance covers twice as many
  pixels in a maximised window. Aiming too high brings the old bug back wearing
  new clothes: at 16 px a big room lost half its furniture at an ordinary indoor
  zoom.
- **Materials: nothing in this game needs to be physically based.** Every
  surface is matte, flat-shaded and roughness ~1, and there is no environment
  map, so `meshStandardMaterial` computed a GGX specular lobe per pixel for a
  highlight that cannot appear. Lambert on the big matte surfaces alone
  (terrain, roads, shells, lawns) is worth 14% of the frame and swapping *every*
  material buys exactly the same 63 ms. Keep standard where the sheen is the
  point — the water is the only such case.
- **Headless screenshots are half resolution on purpose.** `SOFTWARE_BUFFER_SCALE`
  halves the drawing buffer when the renderer is SwiftShader/llvmpipe (`softwareGl.ts`),
  because there is no card, nobody is looking, and the frame is paid per pixel:
  456 → 166 ms, and `m3-build > 2-floor annex` 4.1 min → 2.1. The canvas keeps
  its CSS size so every viewport-relative click is unaffected. **Judge the
  picture with `pnpm screenshot`, which runs headed.**
- **Check that the measurement measures what it says.** `m8-perf.spec.ts`
  zoomed out with `page.mouse.wheel(0, 3000)` and asserted on "the whole town
  view". Measured, that moved the camera eighty centimetres — from
  `(16, 13, 16)` to `(16.8, 13.7, 16.8)`. Every frame-rate number this project
  recorded before 2026-08-05 is a close-up of the player's lot under a
  town-wide label. Drive the zoom through `setCameraZoom(0)`, the same store
  action the camera bar's slider uses.
- **Anything that measures the town-wide view must check the camera at the
  moment it reads its number**, not when it asked for the zoom.
  `getRenderStats().camera` exists for that and `m8-perf` asserts on it. The
  census tells you too: town-wide is ~490 calls with **0** object meshes, a
  close-up is ~1,000 calls with several hundred.
- **Zooming out used to cause the remount that undid the zoom.** `adaptQuality`
  steps the graphics preset down under the frame-rate floor, the preset is the
  `<Canvas key>`, and the town-wide view is exactly the view heavy enough to
  trigger it — so `setCameraZoom(0)` put the camera at 190 m and 1.8 s later it
  was back on the `<PerspectiveCamera position>` literal with the store still
  saying 0. **The camera's view now lives in a module-level `lastView` in
  `CameraRig.tsx`, written every frame and re-asserted over the first three
  frames of every mount.** Two rules fall out of it: a one-shot `CameraCommand`
  must never be replayed on a remount (`appliedSeq` is seeded from the incoming
  command for exactly that), and the rig skips any frame where
  `ctrl.object !== state.camera`, because drei's two `makeDefault`s agree an
  effect apart and a write to the loser is thrown away.
- **There is exactly one default camera distance and the rig exports it.**
  `store.ts` used to seed `cameraZoom` with `tForDistance(Math.hypot(16,13,16))`
  — the literal measured from the origin, while camera distance is measured from
  the orbit target (0, 0.5, 0). 26.10 against 25.85, harmless only because
  nothing obeyed the store. The day the rig started placing the camera from
  `initialZoom`, the camera moved 26 cm and `m3-build > delete tool` missed its
  wall: **a world-point click in the build specs has about a 1% margin.** Use
  `HOME_DISTANCE` from `@simper/renderer`; do not write a camera position down.
- **A distance cull is only a LOD if the camera moves.** `CulledObject` and the
  `Character` stand-in both measure distance from the camera *position*, and
  in the view they were written for the camera had not moved, so they culled
  nothing: 733 visible object meshes town-wide. The test must be 3-D — height
  is most of the distance when you are looking down at a village.
- **`gl.info` auto-resets at the top of every `render()`, and a frame is three
  of them** (shadow, scene, postprocessing). Read from outside the loop it
  reports the last pass: one fullscreen triangle. `SimDriver` sets
  `autoReset = false` and resets once a frame so `getRenderStats` is the
  frame's total.
- **Ambient occlusion is the most expensive thing the renderer does — but it
  is not six times, and it was never resolution.** The "high 2 fps, medium 12,
  low 19" this entry used to carry was measured with a game running on the
  other half of the GPU, and HANDOFF's own later idle table (38/70/65) already
  disagreed with it. Re-measured town-wide on the RX 550 with the **pixel ratio
  pinned**, so every arm draws the same 1.30 Mpx: the whole postprocessing chain
  25-43 ms, the same chain without `<N8AO>` 11-17, no composer at all 9-13. The
  occlusion is 14-20 ms; everything else in the chain — SMAA, the grade, the
  vignette, i.e. the entire *look* — is 2-5. Do not optimise geometry before
  checking whether the pass is the cost. On an **idle** machine, town-wide:
  `high` 25.9-31.0 ms (32-39 fps), `medium` 13.0-14.6 (68-77), `low` ~13 (~77)
  — and **`low` is not faster than `medium`**, so neither the shadow pass nor
  the colour grade is worth anything on this card. Only the occlusion is.
- **A missing `dpr` is not `dpr={1}`.** R3F's default is `[1, 2]`, i.e. the
  display's own `devicePixelRatio` clamped — so `high`, the one preset that is
  fill-bound, was the one preset whose pixel count nobody had written down. On
  this machine (96 DPI) it resolves to 1 and always has, which is why it could
  never have explained the preset gap here; on a 150% laptop it resolves to 2
  and the AO pass goes from ~28 ms to 50-130. `GRAPHICS_DPR` in `App.tsx` pins
  all three. **When you compare two graphics presets, print
  `gl.getPixelRatio()` for both first** — otherwise you are comparing two
  variables and attributing the result to one.
- **The sun's shadow volume is 160 × 160 m centred on the world origin, and the
  town is ±130 m.** Everything past ~80 m from the origin casts nothing:
  photographed at 09:00 with the shadows at their longest, the far quarter of
  the village — houses, trees, parked cars — sits flat on the lawn
  (`docs/shots/g6-shadow-gap.png`). It is a **coverage** bug, not a cost one:
  measured by cycling the live light, the whole shadow pass is 1-2 ms of a
  ~13 ms frame and the map size about one, so there is no frame time to win by
  shrinking it. Nobody had seen it because every screenshot in `docs/shots` and
  every camera in the E2E suite starts at the origin.
- **Making the sun follow the camera is not the two-line change it looks like.**
  Tried and reverted: moving `light.position`/`light.target` with the camera's
  ground focus (the way `WeatherParticles` already does) removed **every shadow
  in the game**, at the origin included — while `getRenderStats`-style
  introspection reported a perfectly correct shadow camera (right position,
  right target, ortho box and projection matrix consistent, `shadowMap.enabled`
  and `autoUpdate` both true, 3,076 visible casters). Writing the same ortho box
  from *outside* the frame loop brought the shadows straight back, so the state
  is right and something about applying it per-frame is not. Whoever picks this
  up: start from that contradiction, and screenshot the origin before believing
  any of it works.
- **Frame rate on this host is worth a factor of two.** Identical builds
  measured 19 and 11 fps in consecutive runs, and unmodified `main` measured 3
  where the notes claimed 33. Draw calls and the visible-mesh census are
  deterministic; fps is not. Conclude from the former.
- **Measure before you optimise; the file you are reading can be wrong.**
  HANDOFF carried "52 sims took the town view from ~55 fps to 33, so stop
  ticking sims nobody can see" for a fortnight and it was believed. Measured,
  the sims are worth three frames. It is E3's **517 placed objects**: with the
  whole map in frame nothing falls outside the frustum, so every wardrobe in
  every bedroom in the village is drawn, and drawn again into the shadow map.
- **Cull by toggling `visible` inside one shared `useFrame`, never by React
  state.** Re-rendering five hundred groups as the camera moves costs more than
  the draw calls it saves. `CulledObject` (views.tsx, 46 m) and the stand-in
  body (Character.tsx, 32 m) both work this way. An invisible object is skipped
  by the shadow pass too, which is half the win.
- **A per-frame `new Vector3()` is 52 allocations a frame.** `Character.tsx`
  keeps one module-level scratch vector for the distance test.

## Animation

- **A pose is one word for a body doing two things.** `getPose` names the
  posture, so a sim at the dinner table sat with their arms at their sides.
  `getAnimation` returns a posture (from `current`, the action that owns the
  body) and an activity (from `companion`, the one that owns the attention).
  Add `activity` to an interaction; `pose` still drives the legs.
- **Holding something must not override what the hands are doing.** Drawing
  `carrying` unconditionally rendered a sim eating dinner as a sim ferrying a
  plate. It only wins when the activity would otherwise be `none`.
- **Sitting drops the root by 0.2 m.** Anything positioned in torso space —
  a held plate, a prop — is then below a 0.755 m tabletop, i.e. inside the
  furniture. `HeldProp` takes a `seated` flag for exactly this.
- **The knee is load-bearing.** Without it a seated sim's legs go straight
  through the table; `POSTURES.sitting` folds the hip forward and the knee back
  by nearly the same amount, and `clips.test.ts` holds that pair.
- **A leg with no knee must drop the hips or the feet leave the ground.** The
  far stand-in is a compass: the foot spread is `2·L·sin θ` and the pelvis
  height is `L·cos θ`, so `stubStride` and `stubHipDrop` are one model and not
  two constants. Take the swing without the drop and both feet float 12 cm at
  full stride; take the articulated rig's 0.72 rad instead of the derived angle
  and the body creeps forward through its own feet by 5% a step. Same family as
  `STEP_LENGTH` ↔ `POSTURES.walking.stride`, and `clips.test.ts` holds it by
  asserting the foot is on the ground at every angle.
- **"Past the level-of-detail threshold" is a range of sizes, not a size.**
  `MIN_PIXELS` hands over at 42 px, and the town-wide stop is 8 — a factor of
  five. A judgement made from the town-wide view alone ("nobody can see it
  anyway") is a judgement about the smallest 2% of the band. Photograph the
  hand-over as well; on this game that is 46 m, which is the zoom the owner
  plays at.
- **You cannot judge a 35-pixel figure printed at 35 pixels.**
  `tools/anim/strip.mjs`'s `sheet()` takes a `mag` that scales the crop with
  `image-rendering: pixelated` — the same pixels the player was shown, larger.
  Re-rendering the scene closer instead answers a different question.
- **`strip.mjs`'s follow lock follows the *player's* sim, not your subject.**
  Used to frame a neighbour it photographs a bedroom. For anything happening to
  somebody else, keep the camera still and derive the crop from where that sim
  actually went — project their position before and after the recording with
  the camera untouched in between.

## Emergencies and second roles

- **`atWork = false` is not "off shift".** Pulling a responder out of the
  station used to set it, and `tickCareers` then skipped them for the rest of
  the day because `lastWorkedDay` already said they had been in: they stayed
  out and were never paid. `OnCall` carries `wasAtWork` and walks them back.
- **An incident is reported wherever the casualty is standing, so stand them
  up first.** `startEmergency` read the victim's `Position` before clearing
  their queue, and a sim mid-`performSpot: 'on-object'` is standing in the
  middle of the bed. The scene was therefore a coordinate no responder could
  path to, the dispatcher re-queued three walks a tick for ever, and `workLeft`
  never moved off 25. The `Injured` block runs before the coordinate is read
  now, and the spot is snapped to the navmesh besides.
- **Being on a call switches autonomy off — as a skip, not a stored flag.**
  This entry read "was supposed to and does not" for two stages, and it was
  true: nothing in `callOut` ever touched `Autonomy`. It stayed invisible
  because the dispatcher re-queues the walk to the scene every tick while a
  responder is still travelling, which keeps their queue non-empty and
  `tickAutonomy` out of it — but the moment they *arrive* the dispatcher stops
  queueing and the queue is empty for good. Measured: a volunteer standing on a
  burning building started **three `__go_here`s in the first hour**, the first
  rung of `idleFallback`'s ladder being "go home". `tickAutonomy` now skips
  anybody holding `OnCall`, beside `Duty` and `Criminal`, on the same grounds:
  they answer to another system. **Do not "fix" this by writing
  `Autonomy.enabled = false` in `callOut`**, which is what the documents used to
  imply. `enabled` is a saved field and `OnCall` is removed from five different
  places; one of them forgetting to hand free will back strands a sim for the
  rest of the game and through a save file. Nothing stored, nothing to leak.
  [enforced: `testkit/volunteers.test.ts > stays at the scene instead of
  wandering off it`]
- **A call has a ceiling for a reason.** Two
  overlapping incidents held a volunteer at a scene indefinitely — through
  dinner, through bed, and eventually into the starvation clock.
  `maxCallMinutes` sends them home and `restUntilMinutes` keeps the next tick
  from calling them straight back.
- **Stand-down is a recomputation, not a message.** A responder is released
  when no live scene still wants them, so two fires at once cannot strand
  somebody at the second because the first went out.
- **A test that stands somebody on a fire is not deterministic by default.**
  The dice roll their own incidents every two sim-hours; a stray second one is
  correct behaviour and makes "after three hours they are home" a coin toss.
  Pass `randomIncidents: false` to `createTownScenario`.

## Test budgets

- **`career.test.ts` is the longest test in the repo and its wall-clock is the
  host's.** The same commit measures 89 s idle and 152 s with a browser suite
  running beside it. Its timeout is 420 s for that reason. If it fails with
  *"hunger collapsed"* that is the balance margin BACKLOG warns about and is a
  real signal; if it fails with *"Test timed out"* it is the machine.

## Audio

- **`exponentialRampToValueAtTime(0, …)` throws in a browser and is fine in a
  stub.** Every envelope in the package ends at `1e-4` for that reason, and
  `fakeContext.ts` throws on a target of zero too — a test that passes in Node
  and takes the audio graph down in Chrome is worse than no test at all.
- **A one-shot with no end is an oscillator that never stops.** Nothing in
  WebAudio garbage-collects a running source: `stop()` is the only thing that
  ends one, and an `onended` that disconnects is the only thing that frees the
  nodes behind it. The offline render asserts every cue's tail dies before its
  buffer does; the unit tests assert every source that starts also stops, and
  that `synth.live` returns to zero. [enforced: `packages/audio/src/audio.test.ts`,
  `tools/audition.mjs`]
- **Every `setTargetAtTime` is a cross-thread message.** Six ambient layers at
  the store sync's 6.7 Hz is four hundred messages a second for a mix that
  changes when the *hour* does; `Ambience.apply` short-circuits when the hour,
  season, weather, room and speed have not materially moved. Anything new that
  the sync drives per-frame has to do the same.
- **Do not build a noise buffer per sound.** The old `noiseBurst` allocated a
  fresh `Float32Array` and filled it with `Math.random()` for every one-shot —
  a flush was thirty thousand calls on the main thread. There is one three-
  second seeded buffer, read from a different offset at a jittered rate, and it
  is indistinguishable.
- **Levels are a table, not a habit.** The `gain` in every cue recipe is
  *relative*; `BUS_TRIM` in `synth.ts` sets the absolute loudness once. Before
  it existed, the whole village making every noise it has peaked at −14.7 dBFS,
  i.e. inaudible over a fan — and the only way to fix that one cue at a time is
  to re-tune all twenty-one.
- **A repeated grain is a buzz, not a sound.** The sim can complete four actions
  in a tick and the interface can reject six clicks in a second. `COOLDOWN` in
  `engine.ts` floors how often each cue may fire, and `critical` is 25 s because
  a warning repeated is wallpaper.
- **Peak is not monotone with distance and that is the panner working.** A
  source on top of the listener is centred and equal-power splits it across both
  channels; the same source eight metres east is hard-panned and *peaks higher*
  in one of them while carrying less energy. Measure attenuation on RMS. (The
  first version of the audition tool also read only channel 0 and reported a saw
  to the east at −340 dBFS, which is not attenuation, it is the other speaker.)
- **`about:blank` is an opaque origin**, so touching `localStorage` there throws
  a SecurityError — and the audio settings loader touches it at import, so the
  whole package failed to evaluate in the harness with no symptom but an
  undefined global. Any Playwright harness that loads app code needs a real
  origin; `page.route(...).fulfill()` gives one without taking a port.
- **An `OfflineAudioContext`'s clock does not move while it renders.** Anything
  that schedules itself against "now" — the whole ambient scatter — piles a
  morning's birdsong onto sample zero. `Synth.offset` is wound on by hand in the
  audition tool and is always zero in the game.
- **A game-state flag in the renderer's sim filter has a sibling here**: a
  sound keyed to an object that no longer exists. `setMachines` diffs by a
  position-derived id and stops what is not in the new set; a loop keyed by
  anything mutable would leak a voice per object per session.

## Rendering — the backs of things

- **The default view is `cutaway`, so the back of a wall fitting is on screen
  as often as its front.** Five pieces — notice board, case board, blackboard,
  hose rack, kit locker — were modelled from the front only and read as flat
  coloured rectangles floating in the room from above. `wallBack()` in
  `ObjectMesh.tsx` is the batten frame; use it for anything new that hangs.
- **Two boxes that touch are one box.** Flat shading gives coplanar faces the
  same normal and therefore the same light, so the pallet stack's eight crates —
  spaced at ±0.24 and ±0.20 while measuring 0.44 × 0.42, i.e. touching on one
  axis and *overlapping* on the other — drew as a single brown lump. A gap is
  not a detail, it is what makes the pieces countable.

## An exponential damp is not an animation curve

`current += (target - current) * (1 - exp(-k dt))` is the shape with no
beginning and no end: fastest at the instant it starts, and never arriving.
Every joint in `Character.tsx` was one of these at speed 10, which is why a sim
dropped towards a chair the moment they decided to and then crept the last
centimetres for ever. Three things follow, and the last one is a correctness
bug rather than a matter of taste.

- **A damp cannot anticipate or follow through**, and those are most of what
  makes a body look like it has mass. `postureBlend` holds the pose for the
  first fifth of a sit (the wind-up), eases through, and overshoots by a tenth.
- **A damp destroys a fast cycle.** At speed 6 the blend factor over a 16 ms
  frame is ~0.09, so a 3.3 Hz walk bob comes out at a fraction of its amplitude
  and lagging. Anything periodic must be *written*, not damped towards.
- **A damp never reaches its target, and `rootPitch`/`rootZ` must.** They lay a
  sleeper along their own bed; a curve that only approaches 1 leaves every
  sleeper in the village a few centimetres off the pillow, for ever.
  [enforced: `renderer/clips.test.ts > winds up, swings through, overshoots and
  then stops exactly on the pose`]

**…and the blend factor is the same number for every sim in the frame.** It
depends on nothing but the speed and `dt`. The old code paid for twelve
`Math.exp` calls per sim per frame to compute three distinct answers — with two
hundred sim meshes on screen that is 2,400 exponentials a frame, on the thread
that is this game's actual bottleneck. It is cached on `dt` in `Character.tsx`.

## A gait driven by the clock is a gait that skates

`sin(t x 9)` had no relationship to the ground: right at exactly
`balance.walkSpeed` and wrong at every other speed, so a sim slowed by a crowd
slid and a sim held still by `tickPersonalSpace` pedalled on the spot. The
phase advances **pi per step of ground covered** now, which makes
`STEP_LENGTH` (0.78 m) and `POSTURES.walking.stride` (0.72 rad) one fact stated
twice — they are the reach of the rig's own 0.59 m hip-to-ankle, and moving
either without the other buys skating.

Two rules fall out of it:

- **Per-sim stride variation must scale the ground and the swing together.** A
  neighbour with a longer stride takes fewer, bigger steps at the same speed.
  Scale only the amplitude and you have bought variety with sliding.
- **The renderer measures the body's speed itself**, from its own world
  position's derivative, and not from the store. That is the only reading that
  stays true when core is not the thing moving the sim — a separation shove, a
  car gliding a rider along. It is also why stopping is a deceleration: the
  amplitude comes off the speed, so the legs stop because the body did, rather
  than because `startAction` wrote the word `standing`. [enforced by shape, not
  by a test: `docs/shots/anim-stop.png`]

## Motion cannot be reviewed from a still, and screenshots are too slow to see it

A screenshot round-trips in 100–200 ms. A sit is 0.62 s, so a strip of
screenshots is four samples of a curve — and four samples of a curve is not a
curve. `tools/anim/strip.mjs` records with CDP `Page.startScreencast` instead
(40–60 real fps) and lays the frames out as a contact sheet. Four traps it hit,
all of which produce a *plausible* sheet of the wrong thing:

- **A posture change is measured in real seconds, not sim ones.** `poseAge +=
  dt` counts render deltas, so `setSpeed(0.3)` stretches a walk (which is driven
  by ground covered) and does nothing whatsoever to a sit.
- **`__simper.focusCamera` writes into OrbitControls and the rig overwrites it
  next frame.** Aim through the store (`focusOn` + `setCameraZoom`) or use the
  follow lock. The first take was twenty-four frames of empty sky.
- **`getObjects()` and `queueByDefId` enumerate different arrays** —
  `simWorld.listObjects()` against `runtime.objects` — so "the first
  `chair-dining`" framed a chair in the canteen while the sim sat down at home.
- **A social action chases its partner.** `activity: 'talking'` is perfectly
  true while a sim walks up the street after somebody. `setSpeed(0)` freezes the
  pair without freezing the renderer, because the activity cycle runs off
  `state.clock.elapsedTime`.

CDP's `metadata.timestamp` is seconds since the epoch and therefore directly
comparable with `Date.now()`, which is what lets a five-second recording be
trimmed to the second either side of the frame core changed the posture.

## Frame rate with vsync on cannot answer "what does this cost"

Every arm of a probe reads 16.7 ms and 60 fps when the frame is *capped* rather
than full, which is the one thing that makes the measurement useless. Launch
Chromium with `--disable-gpu-vsync --disable-frame-rate-limit` to see the
headroom (`tools/anim/cost.mjs`), and keep the vsynced run for the question the
owner actually cares about — whether the floor of 50 fps holds.

And note that **`frame-budget.mjs` measures the one view a character change
cannot affect**: town-wide, every sim in the village is past the pixel LOD and
drawn as three boxes. The rig has to be priced with a crowd close enough to
have elbows.

## A face is a property of the sim, and it is stored as an id

`Identity.appearance` is four **swatch ids** (`{ skin, hair, shirt, pants }`)
into `packages/content/src/appearance.ts`, plus `Identity.sex`. Three rules
come with it and each one has a bug behind it:

- **Never write a hex into an entity.** A colour copied into a component is
  frozen into every save that ever holds it, and no retune can reach it.
  `appearanceColors(ids)` resolves; `swatchHex` **warns and falls back** rather
  than throwing, because it is on a render path — so the guard against a
  retired id is `padron.test.ts`, which walks every field of every resident,
  and not the console.
- **Both fields are optional and undefined is a real answer.** It means "this
  save predates appearance", and `Character`'s own `DEFAULT_COLORS` is exactly
  what those sims looked like. Never guess a sex from a first name at load.
- **They live on `Identity` rather than in an `Appearance` component**, and the
  reason is `PERSONAL_COMPONENTS` in `packages/save/src/index.ts`: it is the
  list of what the v1→v2 replan migration *keeps*, everything else is silently
  dropped, and `Identity` is already on it. A new component is one forgotten
  list edit away from a save that loads with a stranger's hair — a failure
  whose symptom is "the creation screen did not save my choice".

## Reading a per-sim fact off the ECS in a view does not re-render the view

`SimView` cannot take its colours as a prop: an object resolved inside
`SimsView`'s `map` is a new reference every render and kills the `memo` that
protects fifty-two skeletons (stage O). So it reads them off the ECS — which is
free and stable, and means **nothing tells React when they change**. Measured:
`__simper.setAppearance()` repainted the component and the frame kept the old
face indefinitely, because with the sim standing still nothing else in `sims`
moved.

`SimView`'s frame loop therefore watches `Identity.appearance` **by reference**
and bumps a `useReducer` when it changes. Two consequences: **repaint by
replacing the object, never by mutating a field of it** (an in-place edit is
invisible to this, exactly as it is invisible to `stable()` everywhere else in
the bridge), and any *other* per-sim fact read this way needs the same watch or
it will be stale in the same silent way.

## A `<group>` that is only ever damped is born at the world origin

`SimView`'s `useFrame` eased toward the ECS position and never wrote it, so
every resident mounted at a fresh `THREE.Group`'s default transform — the
origin, which is the player's own lawn — and travelled to their address with a
1/14 s time constant: 0.49 s to close 99.9% of it. Measured, worst distance
between a drawn body and its sim over the first ten frames: **6.45 → 0.76 m,
falling by exp(-14/60) per frame**, against 0.06–0.25 m with the fix (ordinary
lag behind a walker). Objects and cars never had it — they write their
transform in the JSX.

It fired on **every `<Canvas key>` remount**, i.e. every graphics preset and
every art style, and it came with two riders: `dampAngle` is the same bug on
the other axis, and the tail of the slide runs at ~2.5 m/s — under
`TELEPORT_SPEED`, over `FULL_SPEED` — so the rig played a full walk cycle over
it and the village marched into place.

The fix is a `placed` ref written inside `useFrame` (never during render): the
first frame of a body is *written*, with the `SEAT_HEIGHT` lift included, or a
sim who was in a car when the canvas remounted lands on the tarmac and then
rises 42 cm. **Anything else that damps toward a simulation quantity needs the
same guard.** The three fixes that look reasonable and are not: a position
prop (kills `memo`), a faster damp (it is smoothing real walking and cannot
reach zero), and seeding the JSX `position` from the store (a second copy of a
fact the ECS owns).

## The front door — one WebGL context, and the world behind a button

- **There is no runtime until the player presses a button.** `loadRuntime()`
  used to run in `App`'s mount effect, so `rt()` was safe as soon as anything
  rendered. It is not any more: the store's `phase` is `boot → menu | creating
  → loading → playing`, and only the two paths into `playing` build a world.
  Anything that reaches for `rt()` outside `<Game/>` must `await
  ensureRuntime()` first. The two that already did and were broken by this are
  `createSim` and `loadGame`.
- **`window.__simper` does not exist on the front door.** `installDebugApi` is
  the last statement of `buildRuntime`, so every tool and every spec that reads
  the debug API before pressing Play throws. Two specs did. **Do not add a
  partial shim** — a debug API that is half there is worse than one that is
  absent; move the question to where a runtime exists.
- **`needs-panel` is not "the game is running".** It used to be a fair proxy —
  the village was built before the creation screen appeared, so the Canvas had
  been drawing for seconds by the time anybody clicked Start. Now `createSim`
  sets `created` and `phase: 'playing'` in one commit and the HUD is on screen
  before a single frame. Three specs found it, all with **`tick 0 fps 0`** in
  the failure snapshot: `screenPos` answered `null` because `cameraHolder` is
  written per frame, and `funds-bar` read 0 because funds arrive on the 0.15 s
  sync. `helpers.ts`'s `waitForRunning` polls the tick counter, which moves only
  when a frame has been drawn *and* a sync has run.
- **At most one WebGL context may be alive, ever.** `<Game/>` and the front door
  are mutually exclusive branches and `loading` renders **nothing at all**, so
  the count goes 1 → 0 → 1. This is not tidiness: `e2e/helpers.ts` and
  `m11-settings` wait on `page.locator('canvas')`, and a second one alive for a
  frame is a Playwright strict-mode violation that fails most of the suite at
  once — which GOTCHAS elsewhere teaches you to misread as a reloaded page.
  Note that `set({ phase: 'loading' })` only *schedules* the unmount: measured,
  320 ms after the click the preview canvas was still there, because
  `buildRuntime` blocks the main thread in the same task. `store.ts`'s
  `painted()` yields two frames first.
- **A dock panel rendered beside the front door is drawn and dead.**
  `SettingsPanel` spreads `DOCK_STYLE` at `DOCK_Z = 16`; `.ui-frontdoor` is its
  own stacking context at 30. As a *sibling* the panel is painted underneath the
  screen and every click lands on the screen — byte for byte the failure that
  made the whole toolbar unusable behind the old creation scrim. It goes in
  `MainMenu`'s `children`. [enforced: `g1-ui.spec.ts` asserts `graphics-medium`
  is the top element at its own centre]
- **The boot screen must animate `transform` and nothing else.** Building the
  world runs two *synchronous* WASM navmesh builds — 220 ms and 390 ms — which
  block the main thread. A bar animated on `left` or `width` is re-laid-out on
  that same thread, so it stands still for exactly the six tenths of a second it
  exists to fill. A transform is handed to the compositor and keeps moving
  through the block.
- **`visibility: hidden` on a delay does not stop clicks; `pointer-events` does.**
  The boot screen fades over 220 ms and flips `visibility` only when the fade
  finishes, which is right for what is *drawn* — and for those 220 ms it was
  still hit-testable at `z-index: 100` over the whole viewport, so everything it
  had just uncovered was drawn and dead. It cost four E2E failures
  (`elementFromPoint` at the language switch answered `loading-screen`) and it
  would have eaten any click a player made in the first fifth of a second on
  every screen the bar uncovers. **Any full-screen overlay that hides by fading
  needs `pointer-events: none` in the hidden state, undelayed.**

## A leftover dev server on your port serves a stale copy of the whole tree

Every screenshot tool here starts its own frozen vite and kills it in a
`finally`. That is not enough. `shell: true` means `child.pid` is the *shell's*,
so a crashed run can leave the vite itself alive; `--strictPort` then makes the
next run's server exit **silently**; and `waitForServer` connects happily to the
old one. Because a frozen server is a snapshot of the whole tree by design, the
symptom is that **your change is simply not there** — here, the panel the tool
exists to photograph was missing from the DOM, three runs in a row, in a build
where it was demonstrably present, and the same page loaded by hand on a
different port was correct.

`fetch` answering on the port proves *a* server, never *your* server. Refuse to
start if anything already answers (`tools/screenshots/puerta.mjs`), and check
`netstat -ano | findstr :<port>` before believing any tool that photographs
something you cannot find.

## You cannot tell this rig's front from its back by eye

`Character`'s head is a plain box with no face on it, so the front and the back
are the same two planes in a different order and the only asymmetries are a
0.02 m offset on the hair slab and a shoe that sticks out 0.13 m. Two people
looked at the same contact sheet of the creation-screen portrait and reached
opposite conclusions about which way the sim was facing.

The rig faces its own local **+z**: `Character.tsx`'s shoe sits at `z +0.03`
with a depth of 0.2 (toe at +0.13), and the `hairStyle: 'long'` block is at
`z −0.13`, down the back. A camera on +z therefore sees the face at
`rotation-y = 0`, and a **positive** turn carries the front towards +x, which is
the viewer's right.

Settle it with a number, not a picture: `window.__simperPreview` publishes the
subject group's world forward vector (`forwardZ > 0` is the face towards the
viewer, `forwardX > 0` is angled right). If you must judge it by eye, shoot with
**long hair on a dark skin** — a big pale block covering the whole head is the
back — and shoot a ladder wide enough that a 180° error cannot hide in it.

## A widget you just clicked is a widget under the pointer, and hover moves it

Every layout tool in this repo clicks something before it measures, and this
interface has hover states that change geometry: `.ui-swatch:hover` is
`transform: translateY(-1px)`.

Measured consequence, stage AG-4: a row counter that clustered the chips on an
exact `top` reported the ten hair colours as **three rows, of eight and one and
one** — which flexbox cannot produce, and the impossible answer was the only
tell. Playwright leaves the mouse wherever the last `click()` put it, so the
ninth chip was one pixel high.

So, for anything measured off a bounding box after a click: `await
page.mouse.move(2, 2)` first, and cluster with a few pixels of tolerance rather
than on an exact coordinate. And treat a geometrically impossible reading as an
instrument fault before you treat it as a layout bug.

## A swatch's English `label` is its translation key, not documentation

`SKIN_TONES` / `HAIR_COLORS` in `packages/content/src/appearance.ts` carry an
`id` (what the sim stores), a `hex` (the pigment) and a `label`. The picker puts
`t(option.label)` on the chip as its accessible name and its tooltip, so **the
label is a dictionary key** — same as `ART_STYLES` and `SEX_OPTIONS`, and same
as every other string in `packages/ui/src/i18n.tsx`, which is keyed on the
English source gettext-style.

Adding a swatch therefore means adding a word to `ES`. The guard is
`apps/game/src/i18n-content.test.ts`, which reads the labels off the tables —
it cannot live in `packages/ui`, which is lint-banned from importing
`@simper/content`. It covers skin and hair only, because those are the two the
creation screen offers; `SHIRT_COLORS` and `PANTS_COLORS` are stored on every
sim and drawn by nobody, and the day a wardrobe ships that list has to grow.

Two shapes to keep in mind when you write the Spanish. A skin is *la piel* and
a hair colour is *el pelo*, so skin words are colour **nouns** (Arena, Ámbar,
Arcilla) and hair words are **masculine** (Rubio, never Rubia — that one
shipped). And an untranslated label degrades to a readable English word, which
is exactly why the key is the label and not the id.
