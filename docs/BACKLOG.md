# BACKLOG

Ordered by priority. Locate your task here before coding (add it if missing);
move items to "Done" with the commit hash when finished.

## Owner requests — all delivered

Raised during play-testing on 2026-08-04 and worked through in the agreed
order. **Nothing here is open.** Kept as a record of what was asked for, so a
future change that quietly undoes one of them is recognisable as a regression.

Camera (pan/WASD/zoom rail/follow), horizon and fog, town-wide ground clicks,
water and roofs no longer clickable, walk speed, the mood halo, visible rain,
confirmed movement, rolling autosave, household ownership + guest invitations,
the smooth day/night and weather cycle, personal space, wall z-fighting, the
shifted front door, interior lighting, English/Spanish i18n across every panel
and every catalogue string, automatic simultaneous actions, sound on the whole
catalogue, ten residents with jobs and routines staffing every institution,
real traffic with parking, emergencies with responders, and buildings that can
be entered and are furnished — with the wall toggle applying town-wide.

## Plan of work — the village rebuild (E0–E11)

Agreed 2026-08-04 after a second play-testing pass: empty houses, buildings
with no identity, no daily life, and animation that is only raised arms.

- [x] **E0 · Saves** — schema v2, replan migration, a notice on loading an old
      save (`9b0a805`).
- [x] **E1 · Plan** — `townPlan.ts` allocates every lot and throws on overlap;
      the town derives from it (`a9fcd0b`).
- [x] **E2 · Identity** — fifteen venue definitions, a sign per trade
      (`b8aafd2`).
- [x] **E3 · Interiors** — furniture generated from each building's own walls;
      a bed and a chair per resident.
- [x] **E4 · Padrón** — 51 residents with age, household and occupation, dealt
      from `households.ts`; one `Resident` component rather than an `Age` and a
      `Student`, since every system that wants one wants the other.
      **Costs frames: 52 sims took the town view from ~55 fps to 33.** E11 owns
      the fix (the obvious one is not ticking sims nobody can see).
- [x] **E5 · Routines** — the school day works and is tested (children walk to
      class between 08:00 and 13:00, adults do not). Closed in stage G:
      `school.test.ts > empties when the bell goes` went green with `3f9e3b5`
      (leaving a shift or a lesson sends you home), and sleeping in one's own
      bed arrived with `d46d2bf`, which is what replaced dormancy. A siesta was
      never implemented and nobody has asked for one.

### Watch: the meal chain has less slack than the old one

Splitting cooking from eating doubled the wall-clock between "I am hungry" and
"I am fed": thirty minutes at the stove became thirty plus a walk plus
twenty-five at the table. `career.test.ts > stays financially afloat over 2
sim-weeks` failed intermittently on that margin — "hunger collapsed" — passing
alone at 89 s and failing at 122 s and 128 s on the same code, which is a
timing margin, not a logic bug.

Cooking is 22 minutes now and the meal fills at 4 points a minute over 18
rather than 2.4 over 25, so the chain costs about what the old one did. Three
consecutive runs green afterwards. **If this test starts flaking again, it is
the same margin — measure the elapsed sim-minutes from `cook-meal` starting to
hunger recovering, do not just widen the assertion.**

### Closed: two cars parked 2.28 m apart

Green since E6 — the whole testkit passes, parking included. It was never one
bug. Three separate ones stacked, all fixed and all worth keeping:

1. `npcParkingSpots` handed neighbouring houses on a narrow frontage spots two
   metres apart. It slides along the kerb now, and `townPlan.test.ts` holds
   every pair over 3.5 m.
2. `freeParkingNear` searched four rings (14 m) — plenty for a town with two
   cars, filled instantly by eighteen households driving to the same handful of
   buildings. Ten rings now.
3. Its "car park is full" fallback returned the requested spot **unchecked**.
   It returns the roomiest candidate it found.

And the test itself was measuring cars mid-journey: a car halfway through a
trip passes within a couple of metres of every parked car on the street, which
is driving, not parking. It filters on `CarTrip` now. Kept here as the record
of what the failure actually was.

### The old note, for reference

`traffic.test.ts > never parks two cars in the same space`, seed 15,
`home-1` and `home-7`. The distance is byte-identical across every attempt,
which says the collision is deterministic and not a race.

Three things were fixed on the way past and none of them was the cause — keep
them, they are all real:

1. `npcParkingSpots` handed neighbouring houses on a narrow frontage spots two
   metres apart. It now slides along the kerb, and `townPlan.test.ts` holds
   every pair over 3.5 m.
2. `freeParkingNear` searched four rings (14 m). Eighteen households driving to
   a handful of buildings filled them; it searches ten now.
3. Its "car park is full" fallback returned the requested spot **unchecked**.
   It now returns the roomiest candidate it found.

So the two cars are put there by something else. Next place to look: whatever
moves a car when a trip *starts* (the owner walking to it, or it being brought
to the owner) — that path does not appear to go through `freeParkingNear` at
all. Reproduce with
`npx vitest run src/traffic.test.ts -t "never parks"`.
- [x] **E6 · Action chains** — cook → plate → carry → sit → eat, a mouthful at
      a time. `Carrying` component; `produces` / `requiresCarried` on an
      interaction. Shopping, showering and washing up are still one-shot.
- [x] **E7 · Volunteer firefighters** as a second role over a day job
      (`92d7ed8`). `Volunteer` + `OnCall`; `crewTarget` reaches past the
      payroll on purpose. Fixed a bug that predated it: a responder pulled off
      a shift was never put back and never paid for the day.
- [x] **E8 · Animation** (`7855236`) — elbows, knees and a neck; sixteen hand
      activities blended against four postures, so sitting *and* eating is one
      thing the rig can say; held props; a per-sim phase.
- [x] **E9 · Buy mode** — R turns the ghost there and then; "Reubicar" in the
      sell popup lifts a placed piece, follows the cursor, R turns it, a click
      sets it down and Escape puts it back. No money changes hands.
- [x] **E10 · Player life** (`2580e2b`) — five village trades became real
      careers reporting to buildings the plan had drawn empty, studying buys
      the promotion, and `SchedulePanel` shows what claims the week. The
      farmhands still have no career: the paddocks are open ground with no
      door, so there is nowhere to clock in.
- [x] **E11 · Performance, sound, i18n, docs.** Closed by F4 below. The
      received wisdom recorded here ("52 sims took the town from 55 to 33; stop
      ticking sims nobody can see") was wrong twice over — the sims are worth
      three frames, and the 33 was a close-up of the player's lot with a
      town-wide label on it.

## Stage F — the owner played it (2026-08-05)

Raised after taking the Yard Hand job at the sawmill and watching his own sim
disappear on the doorstep.

- [x] **F1 · Going to work deleted your sim.** `atWork` was in the renderer's
      filter, so a shift was the *absence* of a sim: needs draining, menu
      working, nobody there. Replaced with `CareerDef.stations` + `tickShift`,
      a loop over the tools of the trade inside the building. The school had
      the same bug — one door anchor, one child, fourteen on the step — and
      now has twenty desks. Tests: `testkit/shifts.test.ts`.
- [x] **F2 · Twenty-one trade objects**, each with a mesh, a work interaction,
      a Spanish name and a sound.
- [x] **F3 · A programme of rooms per building**, and a lavatory in every one
      of them. The owner's question — "cómo un aserradero no va a tener un
      baño?" — is now a test.
- [x] **F4 · Performance — the 50 fps bar is met.** `m8-perf` passes three
      runs in a row, in a town-wide view it had never actually reached: the
      spec zoomed out with the mouse wheel and the camera moved eighty
      centimetres, so every fps number this repo ever recorded was a close-up
      of the player's lot. Both distance culls were therefore culling nothing
      (733 visible object meshes town-wide; now 0). Draw calls 980 → 432 after
      merging the village's walls, floors, roofs and roads into two geometries
      each. The dominant cost is the ambient-occlusion pass, not geometry —
      idle, whole village in frame: high 38, medium 70, low 65 — so quality
      steps itself down to hold the target. Full account in HANDOFF.

### Next, for whoever picks up F4 — closed 2026-08-07, with the numbers

1. [x] **Fill rate — confirmed, and it is not overdraw from the water.**
      Measured: hiding every mesh takes the town-wide frame from 456 ms to
      16 ms, and it then tracks pixels (1.30 Mpx 456 ms → 0.32 Mpx 194 ms).
      The two ground planes are half of it. The water is worth 10–18 ms and
      **the weather draws nothing at boot** — `weather.kind` is `clear` in every
      probe run, so `WeatherParticles` returns `null`. Fixed by Lambert on the
      big matte surfaces (14%), a click-catcher that writes no colour (23–32 ms)
      and a half-resolution buffer on software GL (456 → 166 ms).
2. [x] **The 119 `unlabelled` meshes were the player's own house** (113), plus
      the click-catcher, the terrain and the trees. There is no `unlabelled`
      bucket now, and the `town` group is split into eight named ones.
3. [x] **Shadow camera — measured, and it is not a fill question either.**
      Cycling the live light town-wide on the owner's card: the whole shadow
      pass is worth **1-2 ms of a ~13 ms frame** and the map size about one
      (off 9.6-14.7 ms · 2048²/±80 13.3-14.1 · 1024²/±80 12.3-12.9 · 512²/±45
      11.7-13.0). There is no frame time to win here; the 4.2 Mpx map is not
      three screens' worth of cost on a GPU. What the measurement *did* find is
      a coverage bug, now carried as its own item below.
4. [~] **Instancing the sims is not worth doing.** Measured: all 144 sim meshes
      town-wide are worth **9 ms of a 456 ms frame**, and the player's entire
      113-mesh house is worth 3. Closed as a non-issue; reopen only with a
      measurement that contradicts this one.

### And one F4 claim that was a bug, not a win

**"objects 733 → 0 town-wide"** was recorded as a draw-call victory. It was the
object cull removing the contents of the world from the only view the owner uses
to look at his town — the play-test found the village with no cars and no
furniture in it, reading as abandoned. `MIN_OBJECT_PIXELS` (10) culls by
apparent size instead: 590 object meshes town-wide, 1,150 calls, +13% of a
software frame, and nothing lost indoors. Full table in HANDOFF.

## Stage G — the interface, behaviour and the world (2026-08-06)

Branch `feat/camera-world-ux`, three parallel workstreams. The three plan files
(`docs/plans/g1-ui.md`, `g2-behaviour.md`, `g3-world.md`) are **deleted** —
folded into HANDOFF and into GOTCHAS, per CLAUDE.md. Full account with the
measured numbers is in `docs/HANDOFF.md`; this is the index.

### G1 — the interface

- [x] **The save button could not be clicked** (`a46fde0`, `2140ba6`). Six
      chrome buttons `position: fixed` at hand-typed `right:` offsets — 392,
      296, **296**, 200, 110, 12 — each declared inside the panel it opened, and
      E10 gave the schedule toggle the save button's number. `m11-saves` had
      been failing both tests. The offsets were also tuned to **English** label
      widths, so in Spanish every chip overlapped its neighbour, and **no spec
      in the repo ran in Spanish**. Now one `Toolbar` laid out by flexbox and
      one `rightPanel` enum for the dock.
- [x] **Regression guard, in both locales** (`f65cd82`).
      `apps/game/e2e/g1-ui.spec.ts`: no two `[data-toolbar-item]` boxes
      intersect, each is the top element at its own centre, and the dock never
      shows two panels at once. Plus a Spanish pass in the montage.
- [x] **Weekday in the bottom bar, and a Spanish agenda** (`c82f303`,
      `ed86f4e`). `translate()` splices `t()` parameters and never translates
      them, so a Spanish sentence carried an English day name by construction.
- [x] **The token layer** (`5b6973b`, and steps 6–12). 70 hand-typed colour
      literals, eighteen shades of one panel background, three box-shadows and
      **zero interaction states** — inline `style={}` cannot express `:hover`.
      `theme.tsx` is the design system as one injected string.
- [x] **Contrast measured, not eyeballed** (`86e0764`). All **86** text-on-
      background pairs in both themes; **30 failed**. `--text-3` at 3.08:1 was
      every section label and placeholder; vino as text was 2.21:1 and it is the
      price you cannot afford and the delete button.
- [x] **The day theme** (`f21093c`). `night` / `day` / `auto`, persisted like
      the locale; the five colours ground thicker rather than a second palette.
- [x] **The action queue ran underneath the toolbar** (`8c2ac8e`). The same
      class of bug as the save button, one layer out: the queue centred itself
      on the viewport and the toolbar pinned itself to the right edge, and
      neither knew the other existed. Measured at 1440 with five orders queued:
      queue x 360→1080, toolbar from x 803 — **277 px underneath**, toolbar on
      top, `elementFromPoint` at the queue's centre answering `schedule-toggle`.
      A previous session predicted this one in writing and left the coordinates
      in place. `HudFrame` is nine grid slots and **no piece of chrome declares
      a `position: fixed` of its own any more**; two items in different tracks
      of one grid cannot occupy the same pixels at any label length.
- [x] **The HUD collapsed below ~900 px** (`8c2ac8e`). At 800×600, measured
      before: the queue over all six toolbar buttons *and* the debug readout,
      and the needs panel through the clock bar by **77 × 62 px**. Now: the
      toolbar goes icon-only under 1180 px (an icon is the same width in every
      language; the label survives as the accessible name), the queue wraps, the
      needs panel scrolls, the clock is centred on the screen rather than on
      what was left over, and the zoom rail steps aside from the dock once, for
      everything in the middle band.
- [x] **The catalogue clipped a name mid-word** (`8c2ac8e`). "Teléfono de pared
      Chatterbox (econón": `.ui-row__grow` ellipsises its own inline text and
      the name is a *block* child of it. Truncation belongs on the box holding
      the words.
- [x] **You could not choose Spanish before naming your sim** (`8c2ac8e`).
      Every chrome button is behind the creation scrim and dead
      (`elementFromPoint` at `settings-toggle` returns the scrim), so the game
      booted in English with no way out. The creation modal carries its own
      language switch — raising the whole toolbar over the scrim would have made
      build, buy, save and the agenda clickable before a household exists.
- [x] **The guard grew to the whole HUD** (`24dcb76`). `g1-ui.spec.ts` compared
      `[data-toolbar-item]` boxes only against each other and never queued an
      action. It now queues five, and asserts no intersections, everything on
      screen, and every button and chip topmost at its own centre — in `en` and
      `es`, at 1440×900 and 800×600.

### G2 — behaviour

- [x] **`dormant` in the renderer's sim filter — the same landmine as `atWork`,
      a third time** (`d46d2bf`). Set within 1.5 m of `homeSpot`, which *is* the
      front door, so the whole village evaporated on its own doorstep: measured
      HIDE distances 0.31–1.50 m, 37 of 51 dormant at midnight. It hid three
      other bugs — beds whose standing room is inside a wall (**29,116 `no-path`
      in eight sim-hours**), `isIndoors` counting only the player's roof so 46
      buildings were not shelter, and autonomy costing **52 s of a 67 s run**.
- [x] **Reserve on selection, not on arrival** (`2cacd81`). `no-path` 304 → 0,
      `in-use` 72 → 7, six sims walking at one desk → two.
- [x] **An unreachable action is remembered** (`4d88fe5`). 19 identical failures
      in forty sim-minutes → 1.
- [x] **An idle floor, and four deadlocks found while measuring it**
      (`40deb92`). Longest stationary-with-empty-queue streak **484 → under 20**
      sim-minutes.
- [x] **The shelter instinct asks the pathfinder** (`ac27766`). **6,062
      `no-path` in six sim-hours → 0**, and a player frozen to −100 on his own
      lawn.
- [x] **Personal space applies to everybody, and the day ends** (`3f9e3b5`).
      `tickPersonalSpace` skipped `dormant` and `atWork`; leaving a shift now
      sends you home.
- [x] **A trade has more than two tools** (`143ae1b`, `ec1c7a6`). `freeStation`
      returned the *nearest* free station, and a sawyer at the saw bench is at
      distance zero from the saw bench. Fifteen new stations, four per career.
      Median distinct stations per shift **2 → 4**, tools touched 13/20 → 22/35.
      Also unfroze `tickNeedsDecay` for sims on shift.
- [~] **The queue was built, measured and reverted.** `WaitingFor` +
      `tickQueues` with lateral stand slots and patience eviction made crowding
      *worse* and never reached a commit; its orphan `queuePatienceMinutes: 25`
      is deleted (`5741c98`). **Read HANDOFF before building another one.**

### G3 — the world

- [x] **The classroom had three usable desks out of twenty.** Not a school bug
      and not a furniture bug: `Room.rows` spaced desks by `footprint + 0.65`
      and `pupil-desk`'s `standOffset` put the child outside its own edge, both
      inside the navmesh's 0.35 m erosion band, so seventeen desks had no
      walkable polygon under them. 3 → 15 of 20 reachable, measured on a town
      mesh built with the furniture in it (`fe0e98b`). HANDOFF's F1 claimed the
      opposite for a day; the claim is corrected in place.
- [x] **Partitions cost nothing to draw.** Town-wide `getRenderStats`: 410
      calls / 27,904 triangles / `town` group still 56 meshes, against F4's 432
      baseline. `m8-perf --workers=1` green at 64 fps. Inside the school:
      1,203 calls, 39,036 triangles, 596 object meshes, 279 sim meshes — a new
      baseline, nothing to compare it to.
- [x] **No furniture is inside a partition and none is outside its shell.**
      575 stand spots checked across every venue and every house: 0 and 0.

- [x] **Cars parked on doorsteps** (`c5c14e2`, `46d64fb`, `faf1312`,
      `a6f1e9c`). Three stacked causes. A road route's last waypoint is the
      **destination**, and for a venue trip that is the door anchor, so the last
      leg of every drive left the carriageway and stopped on the doorstep;
      `freeParkingNear` only ever avoided other *cars*, at 3.4 m, which is
      shorter than a car (4.2 m), so "never parks two in the same space" was
      passing at an 80 cm overlap; and **nothing anywhere ever set a stationary
      car's rotation**, so every car on an east–west street was parked broadside,
      2.1 m into the carriageway. Measured at 600 sim-minutes: **six cars at
      0.00 m from a door**, four more at exactly 3.40 m. `PARKING_SLOTS` now
      walks both kerb lines of every street — 217 slots, 31 claimed, checked at
      import. `npcParkingSpots` was never the bug; do not re-fix it.
- [x] **Two sims meeting nose to nose stopped dead** (`6ec086d`) — see below.

### Both of these were found by the same measurement

- [x] **Separation deadlocked sims on shared path waypoints** (`6ec086d`). Two
      sims converging on one recast funnel vertex sat at exactly `RADIUS`
      (0.62 m) with byte-identical coordinates for forty consecutive ticks,
      both in phase `moving`; three married couples did it on their own front
      doorsteps. A walking body now keeps only the part of the separation push
      square to its heading, and takes a fixed-hand sidestep when there is no
      square part — so a walker is steered and never braked, and no dice are
      rolled. `crowding.test.ts` green: largest clump 4 → 3, sims walking at
      one object 3 → 1, `in-use` failures 11 → 3, and the 16-sim-hour town run
      17.6 s → 9.1 s. Guarded by a new `personalSpace.test.ts` case.
- [x] **180 of the village's 575 pieces of furniture stood on floor no sim
      could reach** (`3ef70a9`). Reproduced exactly — 395/575, venues 210/232,
      houses 185/343 — and `venue-restaurant`'s eastern third really was a
      walkable island. The root cause was broader than the `pad = 0.05`: the
      generator reasoned about furniture where it had to reason about the mesh,
      and **nothing anywhere asked whether a piece was still reachable once the
      next piece went down beside it**. Every `Room` now keeps its own eroded
      walkability grid and floods it from the doorway; a placement that strands
      anything is undone. `APPROACH` in `bases.ts` pushes every approach spot
      clear of its own footprint (the brick kiln stood its worker 0.0 m from
      its edge, the bed 0.4 m). The village house grew to 11 × 9 — its own lot —
      because 10 × 8 could not hold four beds, a table and a bathroom that were
      all also reachable. **559/581 as measured today, and all 22 are paintings,
      lamps, plants and tables: pieces with no interaction anybody is sent to.
      Of what a sim is actually sent to, 417/417** (venues 207/207, houses
      210/210). Those totals move whenever the catalogue does — they read
      545/568 and 403/403 before the fifteen trade stations landed, so read them
      off the run. Held by `packages/testkit/src/furnishedReach.test.ts`, the
      second test in the repo that builds the town mesh **with the furniture in
      it**.

### Stage H — the camera, and a hang that was not one (2026-08-06)

- [x] **The camera snapped back to the player's lot.** Player-visible: zoom out
      to look at the village and 1.8 s later you are on your own doorstep.
      `adaptQuality` steps the graphics preset down under the frame-rate floor,
      the preset is the `<Canvas key>`, and the town-wide view is precisely the
      view heavy enough to trigger it — **zooming out caused the remount that
      undid the zoom**, and the remount recreated `<PerspectiveCamera>` on its
      JSX literal. Re-issuing the zoom command on the preset change (the earlier
      attempt) cannot work: `appliedSeq` is a ref, so the *stale* command
      replays on the first frame against whichever camera OrbitControls holds at
      that instant. `CameraRig` now keeps a module-level `lastView` — position,
      pan target, orbit angle — written every frame and re-asserted over the
      first three frames of each mount, skips any frame where
      `ctrl.object !== state.camera`, seeds `appliedSeq` from the incoming
      command, and derives its default position from the store's `cameraZoom`
      rather than a literal. `m8-perf --workers=1` green with the camera
      asserted at (117.6, 92.4, 117.6): **490 calls, 28,560 triangles, 0 object
      meshes, 56–71 fps**. Verified 30 s in a real browser
      (`docs/shots/g4-camera-30s-later.png`).
- [x] **The store and the camera disagreed by 26 cm from the first frame.**
      `cameraZoom` was seeded with `tForDistance(Math.hypot(16, 13, 16))` — the
      literal measured from the origin, not from the orbit target. Harmless
      while nothing obeyed the store; the moment the rig did, the camera moved
      26 cm and `m3-build > delete tool` missed its wall. Seeded from the rig's
      exported `HOME_DISTANCE` now.
- [x] **`m3-build > 2-floor annex` was never a wedged main thread.** Both
      previous diagnoses were the Playwright budget expiring against whatever
      call happened to be in flight. A rAF gap monitor plus a liveness probe
      after every step: the page answers at all of them; **a frame costs
      450–500 ms headless regardless of view**, so a `page.evaluate` round trip
      costs 1.2–1.7 s and the spec makes ~40 of them. It passes in **4.1
      minutes**. The deferred WASM navmesh rebuild is worth one 717 ms frame
      against a 500 ms baseline — real, ~200 ms of block on build-mode exit, and
      not this. Budgets raised to the measured cost: annex 420 s, `delete tool`
      150 s, `m4-buy > catalog search` 150 s.

### Stage I — the four sim bugs the playtest found (2026-08-07)

From `docs/plans/playtest.md` items 1–4, all four measured on the town
scenario at seed 20260804 before and after. Regressions in
`packages/testkit/src/villageDay.test.ts` — five tests, four of which fail on
unmodified `main` with the reported symptom in the message.

- [x] **Five neighbours froze into permanent statues on day one.** `CarTrip` is
      one component per car and `tickCars` only ever asks a trip's *current*
      rider, so when two adults of one household both walked out to the same
      hatchback the second `addComponent` overwrote the first's trip and the
      first was left in `driveStage: 'driving'` with no `Movement`, no car, and
      a queue that could never empty. Measured: **6 residents, one per
      two-commuter household, motionless to the centimetre from 09:15 to
      midnight → 0 all day**; the houses and coordinates match the five the
      owner found in the browser (Benítez −22.2/32.5, Escobar 51.3/−26.0).
      Three parts: nobody boards a car that already carries a `CarTrip`;
      `tickMovingPhase` checks every tick that the car it thinks is carrying it
      still is, and walks (`resumeOnFoot`) when it is not; `queueInteraction`
      applies the same occupied-car test `driveableCar` always had.
- [x] **`FAILED __go_here (no-path)` three times a tick, for ever.**
      `queueGoHere` committed without asking the pathfinder, `startAction`
      discards an unpathable go-here in silence, and a bare destination had
      nothing for `Autonomy.avoid` to key on — so the caller re-queued the
      identical doomed walk on the next tick. `queueGoHere` asks first for
      autonomy-sourced trips and `AutonomyData.avoidSpots` remembers a place
      the way `avoid` remembers an object.
- [x] **Half the village went to bed at lunchtime.** Two causes, both fixed.
      (a) A bed advertises 80–90, more than anything in the catalogue, and the
      autonomy score had no hour in it: a sim up at seven was worth
      `0.14 × 90 = 12.9` to a bed by 13:00, over `minScore` 8.
      `autonomy.daytimeEnergyWeight` (0.12) and `exhaustedEnergy` (30) put the
      clock into the urgency, using the sim's own `sleepHour`/`wakeHour`.
      (b) A worker on a shift break could see the whole village, so a bed at
      home outscored the staff-room from 190 m. Measured: **asleep 0 at 09:15,
      15 at 11:45, 21 at 13:00, 30 at 15:00 → at most 1 between 10:00 and
      16:00**, and the workforce holds at 11–12 instead of falling 9 → 3.
- [x] **A shift's toilet break was a trip across town.** `freeStation` has
      confined a shift's *work* to the workplace footprint since F1; nothing
      confined the break. `tickAutonomy` now takes the same `WorkplaceSpot`
      while `career.atWork`, and `idleFallback` will not send somebody home
      mid-shift. Measured: **a 120.8 m walk to a toilet and four workers
      walking 130–190 m home to bed → nothing further than 11.6 m from the
      middle of their own workplace**.
- [x] **Emergencies were never worked and the banner never cleared.** Five
      places force-cleared a queue without going through `releaseObject`, so a
      sim taken off a bed, chair or toilet was left standing in the middle of
      it — no navmesh polygon under their feet, `findPath` null to everywhere.
      An injury was therefore reported at a coordinate inside a bed, which no
      responder could reach. `clearQueue` is the one way to empty a queue now,
      the incident is placed after the casualty stands up, and the scene is
      snapped to walkable ground. Measured with the furniture on the mesh:
      **`workLeft` 25 of 25 after three sim-hours → cleared**.
- [x] **`createTownScenario({ furnishedNav: true })`** puts the village's
      furniture on the town navmesh the way the app does. GOTCHAS has warned
      since F3 that the headless town cannot see furniture; the emergency test
      passes for the wrong reason without it. Off by default — every other test
      in the suite was tuned against the bare mesh.

### Stage I, the two loose ends — closed 2026-08-07

- [x] **Day one's synchronised evening nap.** Closed, and the diagnosis this
      entry carried was only half of it. Two causes, both measured on seed
      20260804 before and after.
      (a) Every sim was created at exactly 80 of every need, and 80 is a
      *time*: fifty points above `exhaustedEnergy` is seven hours fifty-five
      minutes of drain, so the whole village crossed it inside the same half
      hour. Energy now comes from the sim's own `wakeHour` and every other need
      from a seeded fraction of its own cycle (`balance.needs.start`,
      `SimWorld.startingNeeds`).
      (b) **The cold start was the smaller half.** `exhaustedEnergy: 30` is
      reached 11.1 h after waking — five past five in the afternoon — while its
      own comment claimed sixteen hours, i.e. bedtime. That fires nearly five
      hours early *every day*: unmodified, 27–37 of 52 asleep at 20:00 on days
      two and three. Fixing only the spawn moved the collapse one hour and no
      further (6 asleep at 16:00, 40 at 18:00, 47 at 19:00). At 10 the floor
      lands at 20:17 for a six-o'clock riser, an hour and a half before their
      `sleepHour`.
      Headless day one, before → after: **16:00 17 → 0, 17:00 45 → 3, 18:00
      49 → 7, 22:00 → 47**, and the workforce holds at 11–12 through the
      afternoon instead of falling to 2. Played in a real browser, same day,
      same numbers (`docs/shots/day1-*.png`). Guarded by two new tests in
      `villageDay.test.ts`, both of which fail on the old code with the reported
      symptom.
- [x] **Responders kept their autonomy while on a call.** They do not now.
      `tickAutonomy` skips `OnCall` beside `Duty` and `Criminal` — a skip and
      **not** `Autonomy.enabled = false`, because `enabled` is saved and
      `OnCall` is removed from five places, so a single missed restore would
      strand a sim through a save file. Measured: a volunteer standing on a
      burning building started three `__go_here`s in the first hour, walking
      home. `volunteers.test.ts > stays at the scene instead of wandering off
      it`.

### Stage M — the night, closed 2026-08-07

- [x] **The village's sleep cycle precessed off the clock.** `sleep` ended at
      `completeWhenFull: 'energy'` and nothing else, so *the hour a sim got up
      was a function of the hour they lay down*. A waking day is 14.3 h
      (`exhaustedEnergy` 10 at 0.105/min) and a night was 2–6 h, i.e. a cycle of
      eighteen to twenty hours running against a clock of twenty-four: it slides
      earlier every day and never comes back. Measured on seed 20260804 over
      five days, unmodified, the village woke at **18:30, 21:00, 23:30, 00:40,
      02:40 and 04:15** — every hour there is.

      | asleep of 52 | d2 | d3 | d4 | d5 |
      | --- | --- | --- | --- | --- |
      | 07:00 | 28 → **1** | 31 → **1** | 31 → **0** | 28 → **0** |
      | 08:00 | 19 → **1** | 19 → **1** | 26 → **0** | 19 → **0** |
      | 22:00 | 31 → **41** | 29 → **48** | 35 → **46** | 26 → **48** |
      | at work 10:00 | 8 → **15** | 12 → **15** | 11 → **18** | 9 → **12** |

      **Both levers were needed and they do different jobs.**
      `InteractionDefinition.untilMorning` ends a night at the sleeper's own
      `wakeHour` and suppresses the full-energy exit while their night is on —
      that fixes the *phase*, and it is self-correcting, which a rate change can
      never be. But once the night is pinned to the clock it is a fixed 9.7 h,
      and the budget beds every house in the village is furnished with restored
      only 78 of the 90 points a day costs: measured, sims in bed a median of
      **9.3 h and still getting up on 58 energy**, then exhausted by four in the
      afternoon (21 of 52 asleep at 16:00). The bed rate is 0.5/0.56 now, so the
      worst bed in the catalogue carries two and a half hours of slack for a
      broken night. Median morning wake: **06:35 on 100 energy.**

      Two smaller things fell out of it. `NPC_SATED_NEED` (72, "above this,
      energy is not worth going to bed for") was written for the old rule and
      kept a sim woken at 2 a.m. by their own bladder up for the rest of the
      night; it is gone. And `idleFallback` gained a first rung — *it is the
      middle of your own night, go back to bed* — because `tickNpcs` has always
      done that for the neighbours and **the player has no `Npc` and was never
      covered**: played in a browser, the player got up at 01:00 on day three
      and was still pottering about at 03:05 on 91 energy.

      Tests: `testkit/sleep.test.ts` (three, cheap, no navmesh) and
      `villageDay.test.ts > the mornings after` (three, one town scenario, two
      days). Four of the six fail on unmodified code with the symptom in the
      message. Played: `docs/shots/k1-*.png`.

### Still open after stage G

- [x] **The dairy and the sawmill read as mostly empty floor.** Closed: every
      machine in the village was fitted with `againstWall`, which is the right
      answer for a shop and the wrong one for a shed. `VenueProgram.floor` +
      `Room.spine` deal a trade's tools into two ranks down the room's own long
      axis, each turned to face the working aisle between them. The dairy is a
      parlour of eight stalls with the churns, presses and crates down the
      middle (15 pieces in the hall, was 10); the sawmill is a saw line — logs
      in, three benches and two planers, racks and pallets out (16, was 9).
      Nothing is hand-placed and no new object was added, so no new mesh, sound
      or i18n string. Reachable stand spots **417/417 → 439/439** (venues
      207 → 229) on the furnished recast mesh.
- [x] **The buy catalogue opened on ten things you could not buy.** Reported
      twice, never fixed. `BuyCatalog` sorts by price, the fifteen `venue` door
      anchors cost Ƶ0, so the first screen of the shop was *Almacén de Ramos
      Generales*, *Escuela Rural Nº 7* and the rest under a chip reading
      *lugares* — and selecting one armed a placement ghost for a second copy of
      the village school. `apps/game/src/catalog.ts` now owns the rule (`venue`
      and `trade` are not merchandise) and `catalog.test.ts` holds it. 115 rows,
      thirteen categories, first screen Ƶ40–Ƶ120 of real furniture.
- **Two questions for the owner nobody has asked.** (a) The clinic is a 12 × 9
  first-aid post and he named "the hospital" alongside the school — two
  lavatories in a first-aid post would be a lie about the building. The honest
  change is one line in `townPlan.ts` (`w: 12, d: 9` → e.g. `20 × 12`), which
  the import-time overlap check re-verifies for free. (b) Houses are
  deliberately unpartitioned ("cocina-comedor-living todo junto") and
  `furnishHome` **throws** if a bed, stove or toilet will not fit, which at
  import takes the game down at boot. If houses are ever partitioned it must be
  with a fallback, never a throw.
- **The interior generator is ~4.5 s cold at import** (was ~1 s): F3 roughly
  doubled the pieces and placement is a scan per piece. Two content tests carry
  a 60 s timeout with a comment because of it. A cheaper scan beats the timeout.

## Stage J — the graphics presets, measured properly (2026-08-07)

- [x] **The "six times" AO claim was two variables reported as one.** HANDOFF,
      GOTCHAS and `Effects.tsx` all carried "high 2 fps, medium 12, low 19 —
      six times the frame time", and a later note suspected the real cause was
      `dpr`: `high` passed no `dpr` at all, and R3F's default is `[1, 2]`, i.e.
      the display's `devicePixelRatio` clamped. Both are wrong, and the second
      is wrong arithmetically on this machine: Windows is at 96 DPI, so
      `gl.getPixelRatio()` reads **1 for all three presets** — measured, not
      inferred. With the ratio pinned so every arm draws the same 1.30 Mpx, the
      whole high↔medium gap is the ambient-occlusion pass and nothing else
      (chain with AO 25-43 ms, chain without `<N8AO>` 11-17, no composer 9-13).
      The honest ratio is **2.4-2.7×, not six**. `3b20502`.
- [x] **`dpr` is pinned per preset.** It changes nothing on the owner's display
      and stops `high` from silently taking 2× — four times the pixels of `low`
      — on any scaled laptop, on the one preset that is fill-bound (1.30 →
      2.92 Mpx took `high` from ~28 ms to 50-130 while `medium` went 11 → 13).
- [x] **`medium` gets the colour grade.** The look costs 2-5 ms and the
      occlusion 14-20, so the ladder is now one change per step and the
      automatic step-down no longer desaturates the game mid-play. Verified in a
      browser: `docs/shots/g6-lot-medium.png` at 66 fps against
      `g6-lot-high.png` at 17.
- [x] **Half the village casts no shadows — closed in stage Z**, and the
      warning below was right about the symptom and wrong about the cause: the
      reverted attempt failed on **`shadow.camera.far`**, not on the ortho box.
      Push the light out to follow the camera and the scene ends up behind the
      far plane, so every shadow in the game disappears *while the shadow camera
      is genuinely correct* — which is exactly the contradiction that entry
      records. The volume is fitted to the camera's ground focus now, quantised
      to 8 m so nothing crawls, with the light's target as a real child of the
      scene and `far` derived rather than written. Original entry kept below.
- [x] **Is `high` worth its price? — answered in stage Z: it is now, and it was
      not before.** The occlusion radius was 0.9 *metres*, which town-wide is a
      fraction of a pixel, so "the two town shots differ by a vignette" was
      literally true. `screenSpaceRadius` makes it pixels.
- [ ] ~~**Half the village casts no shadows.**~~ The sun's shadow volume is
      160 × 160 m centred on the world **origin** and the town runs to ±130 m,
      so past ~80 m nothing casts: `docs/shots/g6-shadow-gap.png` (09:00, the
      longest shadows of the day) is a quarter of the village lying flat on the
      lawn. Not a cost problem — the whole pass is 1-2 ms. **A first attempt at
      the obvious fix is reverted and worth reading about in GOTCHAS before
      trying again**: moving the light with the camera's ground focus removed
      every shadow in the game while every piece of introspection said the
      shadow camera was correct.
- [ ] ~~**Is `high` worth its price?**~~ Now that `medium` carries the look, the
      only thing `high` adds is contact occlusion — invisible town-wide (the
      two town shots differ by a vignette) and worth roughly four times the
      frame time there. Either make the AO zoom-aware, or make `high` mean
      something a player can see at the zoom they play at. *(Closed above: the
      radius is zoom-aware — it is in pixels now.)*

### Stage N — the roster, not the clock (2026-08-07)

Three independent agents arrived at the same sentence from three directions:
**the workforce at ten in the morning is 12–18 of 52, and a workplace usually
holds one or two people.** Every fix since the owner's first complaint had been
mechanical — sims no longer freeze, vanish, teleport, pile up, nap at noon or
drift off the clock — and what was left is that most of the village had no
trade and no routine at all.

- [x] **Five residents had a job title and no job.** `occupation: 'Farmhand'`
      with `careerId: undefined`, on the grounds that the paddocks are open
      ground with no door to clock in at. They stood idle from dawn to dusk,
      every day, for ever. The paddocks still have no door; the **dairy is the
      farm's yard**, and that is where the feed bins, the parlour and the
      pallets are. A `farming` career, four posts, 06:00–15:00. The dairy holds
      **1 → 6** at ten in the morning.
- [x] **A village office takes one clerk, not two.** The spare post went to the
      saw line: the sawmill is 3 → 4.
- [x] **`routines.ts` — a day for everybody the payroll does not account for.**
      Six retired, three homemakers, fifteen children after one o'clock and
      half the wage earners after their shift. The chapel in the morning, the
      club in the afternoon, the canteen after four. It is a shift without
      wages and runs on the same machinery — `place` is a `WorkplaceSpot`,
      `freeStation` confines it, and a claimed chair *is* the capacity, which
      is what stops it becoming the school's doorstep crowd. The chapel and the
      club go 8 → 14 seats, the canteen 12 → 16.
- [x] **Nobody can be late for a shift that started before the world did.** The
      clock starts at eight and the dairy at five, so day one handed 7 of 52
      *"Faltó al trabajo"* at the first tick.
- [x] **A shift cost half a day's energy.** `decayPerMinute.energy` is tuned so
      the waking day and the bar are the same length, so every point a job takes
      comes off the far end of the evening — and the station rates cost 27–59
      over a nine-hour shift. With the dairy and the fields staffed: 16 of 52
      asleep at 18:00 on day one, **all of them wage earners**.
      `WORK_ENERGY_SCALE` (0.2) prices a whole shift at about nine points.
- [x] **Confinement was a rule about choosing and not about being.** A chat
      follows its partner out of the building; the worker who followed could
      then pick nothing and walk nowhere. Ninety motionless sim-minutes,
      measured.

Occupancy, seed 20260804, day two (before → after): clocked in at 10:00
**15 → 22**; empty queue at 10:00 **11 → 9**, at 16:00 **15 → 8**. Per venue at
10:00: dairy **1 → 6**, sawmill 4 → 4, chapel **0 → 3**, club **1 → 3**, school
16 → 16. The chapel, the club and the canteen held **nobody at any hour of any
day** before this. Headless cost: a town day **10.8 s → 13.0 s**.

Tests: `villageDay.test.ts > a village with somewhere to be` (three, all three
red on the old code with the symptom in the message).

**Still open, and worth someone's afternoon:**

- [x] **`m8-perf` was marginal — closed in stage O, and both candidates in this
  entry were wrong.** Neither the twenty-six extra object meshes nor the busier
  sim was worth measuring: the sim tick is 0.5–1.7 ms of a frame and hiding
  *every mesh in the scene* bought four fps, while stubbing out the store's
  `setState` bought **forty-two**. The clock was re-rendering the whole React
  tree — 677 objects, 52 sims, the house's 113 meshes — 6.7 times a second,
  because `Game` selects `ticks`, `fps`, `hourOfDay` and eighty other things
  *and* renders the `<Canvas>`. Fixed by reference-stable store arrays and
  per-item `memo` with primitive props. Town-wide on the owner's card
  **17.5 → 55.7–58.0 fps** (p90 220 ms → 23), `m8-perf` **4/6 → 6/6**, and the
  game now settles at `medium` instead of stepping down to `low`. No furniture
  was deleted and the sim is byte-identical. Full account and method in
  HANDOFF stage O; the instrument is `tools/perf/frame-budget.mjs`.

- **The evening is the thinnest hour left.** 26 of 52 occupied at 19:00 on day
  two, against 47 at 10:00. `NPC_ERRAND_NEED` sends everybody home for dinner
  at about six and nothing brings them out again; the `after-shift-*` blocks run
  to 20:00–20:30 and mostly lose to a hungry sim. A supper at the canteen —
  `eat-out` is already there and already costs money — would be the honest fix,
  and it needs household-scoped spending to be safe.
- **The plaza and the pitch have no capacity.** Both are open ground with a
  single door anchor, so a routine cannot send anybody there: one sim at a time.
  Benches would give the retired somewhere outdoors and put people on the street
  rather than only in buildings. One new object (mesh, Spanish name, sound,
  i18n) plus a scatter path for furniture on open ground.
- **The works still shut at four.** At 16:00 only 6–8 are on a payroll, which is
  the honest schedule for this village and is now covered by routines rather
  than by an empty street. If it ever needs to look busier, the lever is
  `endHour`, not another routine.

## Stage O — the frame was paid per re-render (2026-08-07)

- [x] **The town-wide frame rate, and the third wrong diagnosis in a row.**
      See the closed entry above and HANDOFF stage O.
- [x] **The last five frames per second are still React — closed in stage Q.**
      `Game` held the HUD *and* the `<Canvas>` and selected ~90 keys. The
      diagnostic that named the shape: freezing all the HUD's keys, or all the
      scene's keys, changed nothing (46–50 late frames per four seconds either
      way) while not calling `setState` left three — one subscriber to ninety
      keys re-renders on all ninety. `App.tsx` is a tree of small bridges now,
      `GameCanvas` and `Hud` are `memo`ised with no props. Paired in one page,
      town-wide at `medium`: **p90 20.4 → 18.5 ms, frames over 20 ms 26 → 2 of
      241**, which is the `setState`-stubbed ceiling exactly.
- [x] **The fps counter over-reads a stuttering frame rate — closed in stage Q,
      and it was worse than "optimistic".** Measured town-wide with every mesh
      hidden on a 60 Hz display: the rAF period said 60.0 fps and the HUD said
      **70**. And `adaptQuality` read that counter, so on the machines that most
      needed it the step-down never fired — two boots in three sat on `high` for
      32 s with a third of the frames over 25 ms. It is the mean frame *period*
      inverted, with a one-second time constant, and **no assertion had to be
      relaxed**: `m8-perf` 59/60/59/57/60/60 against a floor of 50, `m1-perf`
      60/58/59 against 55.
- [x] **`SYNC_INTERVAL` was the wrong knob — closed in stage Q with a
      measurement.** Every rebuilt value goes through `stable()` now, so a sync
      in which nothing visible changed writes no new references. Turning the
      dial in one page: 0.05 s / 0.15 s / 0.40 s all read 60.01 fps with p90
      18.3 / 18.4 / 17.4 ms. Tripling the rate is free; it stays at 0.15 as a
      *feel* decision. Dial: `window.__simperSync(seconds)`, dev only.
- [ ] **Kill your browsers.** A previous session's playtest harness was still
      driving a headed game eleven hours later and would have made a fine false
      culprit. `server.kill()` with `shell: true` on Windows kills the shell,
      not `vite`.

## Stage Q — the instrument was lying, and boot was never measured (2026-08-07)

Boot has a table now: `tools/perf/startup.mjs`. Full account in HANDOFF stage Q.

**Still open, in the order I would take them:**

- [x] **Instancing the placed objects — asked for, measured, and not worth
  doing.** The object-mesh work left all 677 pieces sharing ~70 geometries and
  one material, which is the shape `InstancedMesh` wants, and the step lives in
  `views.tsx`. Measured town-wide on the owner's card at `medium`, 616 draw
  calls and the `objects` group at 144 meshes: hiding **every object mesh**
  moves nothing (60.03 fps / p90 18.9 ms / 10 late, against 60.05 / 18.9 / 12),
  and hiding **every named group in the scene** moves nothing either (59.78 /
  18.4 / 12). The frame is on the vsync ceiling with the whole village in shot.
  There is no draw-call cost left to win. Revisit only if a measurement shows
  the picture costing something again.
- **Nobody has measured the production boot.** `goto('/')` is 2.2 s and 115
  requests, which is Vite serving an unbundled module graph in dev and is not
  what a player of the built game pays. `docker compose up` serves the real
  thing on :8930. Measure that before optimising a single import.
- **The two recast navmesh builds are 0.6 s of synchronous WASM on the main
  thread** (home 220–260 ms, town 380–395) and they are **96% of the world
  build and 27% of the whole boot**. The loading screen is already painted 95 ms
  in, so nobody is looking at a white page while it happens. Moving them to a
  worker is a real 0.6 s and a real week; it is *not* what "cuesta arrancar"
  meant and it is not the next thing to do.
- **`create → needs panel` is 0.7–1.0 s and unattributed.** It is the first
  Canvas mount — shader compilation and geometry upload for the whole village.
  It is the largest single unexplained phase left in boot.
- **The E2E suite cannot measure a frame-time distribution on this host, and
  that is now measured rather than suspected.** Three runs each: the fixed game
  logged 12, 14, 26 frames over 20 ms and the broken one 3, 1, 20. Playwright's
  trace recorder is worth more variance than the bug was. Steadiness belongs in
  `tools/perf/frame-budget.mjs`, which pairs both arms inside one page.

## Stage P — a sim never turned to face the thing they were using (2026-08-07)

Raised by the owner in his own words: he "va a sentarse en la silla, y el body
es como que se sienta en la dirección hacia donde estaba yendo"; on the bed
"no se ubica en la cama sino que simplemente se acuesta, entonces queda siempre
atravesado"; "el inodoro, lo mandas a cagar y queda mirando hacia atrás"; and at
the fridge "depende de donde va se queda mirando hacia la misma dirección, no se
acomoda como para agarrar algo".

- [x] **Arrival is a place *and* a direction.** `startAction` wrote a position
      and nothing else, so `facing` was left at whatever `tickMovement` had last
      put there — and `tickMovement` only writes it on a *partial* step, so it
      was not even the final approach but the direction of whichever corridor
      the path came down. `facingForUse` derives it from the object instead:
      **on the object you take the object's own heading, standing at it you face
      it.** No per-object angle table — the whole catalogue is modelled facing
      local +z and `rotation` is quarter-turns from there.
      [enforced: `testkit/facing.test.ts`, five of six red before the change]
- [x] **A sleeper's body was also a head-length down the bed.** The rig lies
      down by pitching about its feet, so the head ends up 1.24 m behind the
      sim's position — which is the middle of the mattress. `PostureClip.rootZ`
      (0.52 for `lying`) puts the head on the pillow and the feet inside the
      footboard.
- [x] **An idle wander could stop inside the furniture.** Recast builds walkable
      polygons on top of every solid box it is given, so `closestPoint` hands
      back the top of a bed with no lateral error and `findPath` routes there.
      Measured on the town with the furnished navmesh, seed 20260804, 900
      sim-minutes: of 458 autonomy go-heres, **one landed strictly inside a
      footprint and twenty-five within a body's width of one**. The wander rung
      of `idleFallback` — the only rung that invents a coordinate rather than
      being handed one — now rejects them (`SimWorld.insideFurniture`).
- [ ] **A sleeper is drawn on top of the covers, not under them.** Pre-existing
      and visible in `docs/shots/facing-bed.png`: the `inUse` blanket sits at
      y 0.62 and so does the body. Cosmetic, and nobody has complained.
- [ ] **`insideFurniture` is not wired into the player's own "Ir acá".** The
      store's `reachablePoint` still only asks the pathfinder, so a *click* on
      the top of a bed is still accepted. The method is public for exactly this;
      it belongs to whoever owns `apps/game/src/store.ts`.

## Stage R — the architecture of the world (2026-08-07)

The owner's five complaints about the *village* rather than the simulation, all
of them prefaced with *"pasa en mi casa y en todos los edificios — debe ser un
problema del mundo directamente."* He was right: five complaints, four lines of
arithmetic. Full account with the measured census in HANDOFF stage R.

- [x] **Walls did not reach the roof, because there were no gable ends.** Two
      tilted slabs meeting at a ridge leave a triangle of open air at each end
      of it and nothing in this game ever drew one: **1.4 m over every
      neighbour's bedroom, 2.2 m over the player's own**, seen straight through
      into the room. Second, smaller cause in the same place: `AutoRoof` sat at
      3.05 while the walls ran to 2.95 — ten centimetres of daylight round the
      whole house from a constant nobody had checked. `MeshBuilder.gable` in the
      new `renderer/src/geometry.ts`.
- [x] **"Buildings with no roof" and "walls: low is inconsistent" were the same
      line.** `SHELL_HEIGHT` was a *fraction* of each building's height —
      `cutaway` ×1 — while `BuildView` used metres. So the mode the game boots
      into left every building in the village at full height with its roof taken
      off, and cut only the player's house. `CUT_WALL_HEIGHT` (1.2) and
      `DOWN_WALL_HEIGHT` (0.25) are now shared by both.
- [x] **There were no doors, and the venues' doors were buried.** The 2.6 m
      opening had no lintel, so the wall stopped at the ground; and a wall slab
      is centred on the footprint line, so `venue.w / 2 + 0.02` put the door
      leaf **43 cm inside the plaster**. Every venue sign had the same
      arithmetic. Doors are a lintel, jambs, two leaves, a mullion and a step,
      with the jambs inside the navmesh's own erosion band. Windows and sills
      on every wall in the village while the walls are up.
- [x] **Z-fighting, four independent coplanar surfaces.** Two carriageways with
      identical top faces at every junction (and a kerb 2 mm over one); a wall
      post buried in the wall at *every* node rather than at corners; window
      glass exactly as thick as its wall; and the `t × t` square two building
      faces share at every corner. All four fixed by removing the coplanarity,
      not by nudging: streets are clipped at junctions and the junction drawn
      once, posts go on corners only and stand proud, glass is a third of the
      wall, and `faceLength` butts the side walls into the corners the front and
      back already cover.
- [x] **The paddocks had park benches and a fountain in them.** `Grounds` drew
      the plaza's furniture for every `kind: 'park'`, and three of the four
      parks are open country — the *"six red-brown slabs lying flat in the
      outlying fields next to small pale-blue discs"* of the play-test.
- [x] **The merge is tighter, not looser.** Town group, default `cutaway` view:
      **56 → 31 meshes**; `full`: 70 → 44; the player's house 113 → 89. All the
      new geometry (doors, windows, sills, gables, pitched venue roofs, kerbed
      junctions) is **+14,700 triangles** town-wide inside the same two merged
      geometries and costs **no** draw calls. `m8-perf --workers=1` 6/6 at
      **60 fps** town-wide.

**Left deliberately undone:** venue roofs are gabled slate like the houses'
terracotta; a chapel with a spire or a tower would need a per-kind roof style,
which is a content decision and not a bug.

## Stage S — the furniture was made of blocks (2026-08-07)

*"la biblioteca wordsworth, es un rectángulo relleno, no se le ven libros"* and
*"la heladera lo mismo, cuando la abre es un bloque macizo."* He was laughing at
it, which is worse than complaining. The audit found the same thing everywhere:
seventy meshes, every one of them a handful of boxes with nothing on them.

- [x] **Detail is paid for in triangles now, not in draw calls.**
      `renderer/src/parts.ts` describes a piece as a list of boxes and merges it
      into one vertex-coloured geometry, cached per mesh id and shared by every
      copy of it in the village. Forty books on a shelf cost the same as one
      plank. Measured on one tree with only `ObjectMesh.tsx` swapped: the
      player's house **823 → 507** calls, inside the school **743 → 292**,
      town-wide **743 → 442**; the `objects` group 491 → 90, 544 → 95, 320 → 76.
      Triangles roughly double (35 k → 67 k in the house). `m8-perf
      --workers=1` twice, **55 and 59 fps** town-wide with the owner playing on
      :5173 at the same time.
- [x] **The bookcase and the fridge**, first, because they were named. Books of
      varying width, height, depth and lean with gaps and flat stacks; a fridge
      whose carcass is hollow when the door is open, with a freezer, three
      shelves, a crisper, groceries and shelves on the back of the door itself.
- [x] **Everything else that read as a block**: wardrobe, dresser, counter,
      microwave, stove, sink, toilet, bath, TV cabinet, sofa, armchair, chair,
      tables, desk, beds, car, and every trade station. Carcasses got plinths,
      doors got panels and handles, drawers got reveals, shelving got stock.
- [x] **`space-heater` and `ac-unit` had no mesh case at all** and had been
      rendering as the deliberately-ugly purple fallback box. Both exist now.
- [x] **The log stack was five copies of one log inside itself.**
      `rotation-z` lays a cylinder along **x**, and the five logs were offset
      along x — so a 1.9 m log at x = −0.6, 0 and +0.6 was the same log three
      times. It is a pyramid across the depth of the stack.

**Left undone, and none of it is a block:** the *backs* of wall-mounted pieces
(notice board, case board, blackboard, hose rack, kit locker) are plain — they
stand against a wall and are only seen from behind in a debug camera. The
pallet stack's crates still read as one lump close up. `mirror`, `gravestone`
and the two venue anchors were changed but could not be verified in a browser:
no grave exists in a fresh game and a wall mirror does not show up as a buy
ghost. **Instancing is the next lever** — 677 objects share ~70 geometries and
one material, which is exactly the shape `InstancedMesh` wants, but it belongs
to `views.tsx` and not to the catalogue.

## Stage U — the last widget that placed itself (2026-08-07)

Five interface leftovers earlier agents found and could not reach, plus two
handed over mid-session. Full account with the measurements in HANDOFF; the
instrument is `tools/screenshots/hud.mjs` (56 layouts: two locales × two themes
× two widths × seven states, each photographed and each widget's box recorded).

- [x] **The build bar was the last piece of chrome that placed itself.**
      `top: 128; left: 12`, capped at `calc(100vh - 128px - 320px)` — two
      numbers hand-typed about neighbours it cannot see, which is the exact
      arithmetic the toolbar and the action queue each got wrong before it. It
      is `HudFrame`'s new middle-left slot; both numbers are gone.
      `g1-ui.spec.ts` measures it at rest **and** in build mode with the wall
      tool open, which is nearly four times as tall and had never been checked.
- [x] **…and the trap that set.** Capping every child of the middle band
      squashed the zoom rail — 162 px of band, ~290 px of rail, and a flex
      column shrinks where it cannot scroll: zoom-in too thin to click, the two
      buttons below it slivers. **A widget gives ground by scrolling or by
      wrapping; one that can do neither must not be capped.** Scoped to the
      left slot alone. `g1-ui` caught this, which is the guard working.
- [x] **The alert's progress meter read as an empty unlabelled button**
      (playtest §10). A bare 60 px pill beside something that is a button, with
      nothing saying what it measured or what its value was, and at 0 % nothing
      in it at all. Captioned line now — **RESPUESTA · trough · 33 %** — with
      `role="progressbar"`. `data-testid="alert-progress"` unchanged.
- [x] **One dock, five different answers about it.** `zIndex` 20/20/14/10/10, so
      the catalogue and the relationships list drew *under* the HUD frame and
      settings and saves drew *over* it. Height `82vh`/none/`70vh`/`60vh`/
      `bottom: 76` — and the `82vh` covered the clock at 800×600. One
      `DOCK_STYLE` in `theme.tsx`, a **cap** rather than a height (pinning
      `bottom` gave the jobless sim's agenda 600 px of empty cream).
- [x] **At 800 px the dock left the middle band 206 px.** The honest fix the
      finding agent named: a narrower dock on a narrow window.
      `--dock-w: min(320px, calc(100vw - 96px), max(240px, calc(100vw -
      550px)))` — 250 px at 800, unchanged 320 at 1440, every term a
      measurement so there is no width where the layout changes its mind. Test
      per panel per width that the rail survives it.
- [x] **`m8-town.png` was a photograph of the starter lot**, for as long as the
      montage has existed, because `capture.mjs` zoomed with
      `mouse.wheel(0, 2600)` — the nudge HANDOFF has twice recorded as worth
      eighty centimetres. `setCameraZoom(0)` now.
- [x] **Nothing that does nothing is drawn.** Playtest §10's other half: on the
      creation screen every control in the HUD is behind the scrim and dead
      (`elementFromPoint` answers `DIV.ui-scrim`) and all of them were drawn at
      full strength. The frame renders none until `created`; the debug readout
      stays, being the only thing there that tells rather than asks.
- [x] **A player click could park a sim on top of a bed** (handover).
      `reachablePoint` asked `findPath`, which is right for the lake and wrong
      for furniture — a bed stands in a room with a door, so the path is real.
      It asks `SimWorld.insideFurniture` too and **slides to the nearest floor**
      over four rings rather than refusing.

## Stage W — the inner life, finished and tuned (2026-08-07)

The owner's two sentences: *"si está a full no hace otra cosa que 'Ir acá'"* and
*"se puso a ver la tele solo… llega al 100% y lo deja. ¿Si se pudiera quedar
viendo igual?"* `5732f7f` answered both and was committed half-calibrated with
four tests it knew were red. It was six. Full account with the tables in
`docs/HANDOFF.md` stage W.

- [x] **Staying is a length, not a licence.** `lingers` suppressed
      `completeWhenFull` outright, and the television is a **ninety-minute**
      interaction that fills its bar in twenty-five: median session at a screen
      50 → **90** → 62 sim-minutes, and the 90 cost the village four shifts.
      `lingerMinutes` (40) is the length, the interaction's duration is the
      ceiling and `leisureBudget` is the cap. `taste.linger` scales the length
      rather than the odds, so a couch potato visibly sits through more of it.
- [x] **`stopLingering` was written against the wrong half of the queue.** An
      ambient pastime is `queue.companion`; `queue.current` is the posture, and a
      chair has no `completeWhenFull` to linger past. The guard is real and was a
      no-op. It clears both now.
- [x] **`leisureBudget` learned about school, and about staying.** A child has no
      `Career`, so nothing stopped a morning programme from being a child who
      never goes to school. And a routine block that is *running* now forbids
      starting a pastime and permits finishing one — you should be at the club,
      and you are *at* the club.
- [x] **A shift buys a spare moment.** Autonomy only sees a worker when
      `tickShift` has already found them nothing, and that fallback was written
      to "find them a chair or a coffee" while leisure was switched off for
      exactly them. Sampled every sim-minute 09:30–10:30: idle **3–15 → 2–10**,
      almost all of it workers standing in their own workshop (the schoolmaster
      idle 50 minutes of 60). Clocked in at 10:00 on day two **18 → 20**, empty
      queue **11 → 5**.
- [x] **`social.test.ts` and `survival.test.ts` timed out on the WIP** — 206 s
      against 85 s on the code before it — and nobody had run the whole file.
      Back to 81 s.
- [x] **A desperate sim takes the near one** (handed over from the gardens
      stage). Not a constant, a model: the reward half of the autonomy score
      scales with `urgency²` and the distance half did not, so a sim who needed
      something walked **further** for a marginally better one of it — 34 m back
      to the school's lavatory past a free one of her own at 6 m.
      `distanceUrgencyWeight` (3) charges the walk in the same currency. Trips
      where a free identical object stood at under half the distance **121 → 67**,
      lavatories **42 → 5**, mean walk 11.4 → 9.5 m. Leisure untouched — it has
      no urgency. [`testkit/nearestFirst.test.ts`]
- [x] **Bare walking, measured end to end.** "Ir acá" was **17.5%** of every
      autonomous action in the village and is **6.8%**; pastimes 5.6% → 11.7%;
      chases that ended in `target-moved` 3 → 0. Played with no orders at all,
      **26 things started in a sim-day and not one was "Ir acá"**
      (`docs/shots/vida-log.txt`).
- [x] **Played, not just measured.** `tools/screenshots/inner-life.mjs` drives a
      frozen dev server on :5197, never touches the owner's 5173 and kills its
      own process tree. A neighbour walking somewhere stops, talks for twelve
      minutes and goes back to his errand (`vida-charla-*`); the player's sim
      puts a streaming binge on by himself and is still watching nineteen
      sim-minutes after *Diversión* hits 100 (`vida-tele-*`).

**Open:**

- **`idle at 16:00` is 9 against a ceiling of 10** in `innerLife.test.ts`. The
  evening is already this backlog's thinnest hour (it was 13 before any of this)
  and there is no margin left there.

## Stage AG paso 2 — la apariencia, del lado de los datos (2026-08-11)

The owner asked that creating a character let you choose skin colour, hair
colour and male/female, *"y que funcione de verdad"*. Step 2 of
`docs/plans/ag-puerta-de-entrada.md` — the data end. The interface that will
call it is steps 3 and 4 and belongs to somebody else. Full account in
`docs/HANDOFF.md` stage AG-2; shots are `docs/shots/apariencia-*.png` and the
tool is `tools/screenshots/apariencia.mjs` (frozen server on 5311, pins
`simper-art` beside the preset, kills its own tree).

- [x] **A sim's face is a property of the sim.** `Identity` gained optional
      `sex` and `appearance` (four swatch ids), so it rides the save with no
      `SAVE_SCHEMA_VERSION` bump and no migration — and it is on `Identity`
      rather than in a new `Appearance` component because `PERSONAL_COMPONENTS`
      is what the v1→v2 replan keeps and silently drops everything else.
      `40f7320`
- [x] **`NPC_COLORS` is gone.** The module-level Map that joined a person to
      their own face **by first name**, and the reason the player's sim was
      passed `undefined` and every player-created sim in this game's history
      looked identical. `3f2cd50`
- [x] **The village's fifty-one faces are unchanged, and pinned.**
      `padron.test.ts` asserts all fifty-one *resolved* hexes plus three
      neighbours by name, so a rename cannot repaint anybody quietly.
- [x] **A chosen face reaches the picture, not only the component.** Proved by
      photograph and by `__simper.getAppearance()`. `2403edf`
- [x] **`sex` is real data on day one**, dealt for the padrón from the pool
      each name came out of, with exactly one visible consequence:
      `Character`'s new `hairStyle`.
- [x] **The sims no longer slide in from the origin on boot.** Unrelated to
      appearance, reported separately by the owner, fixed in the same file.
      `9afd593`

### Open, and small

- **The swatch tables have no Spanish.** `SKIN_TONES` / `HAIR_COLORS` carry an
  id, a hex and an English `label` that is explicitly *not for display*.
  `packages/ui` is banned from importing `@simper/content`, so the swatches
  arrive as props from the composition root and must be translated **by id**
  (the `ART_STYLES` precedent), with the i18n coverage test reading that table
  off the source. Nothing ships in English today because nothing draws a swatch
  yet — the day one does, this becomes real.
- **`sex` is `'male' | 'female'`, not the `'f' | 'm'` §3.4 of the plan wrote.**
  Deliberate: it is stored data and an abbreviation buys nothing. The wiring
  step has to know, and it is one map if the picker emits the short form.
- **Shirt and trousers are stored and not offered.** The tables exist because
  the padrón wears them. A wardrobe is two more swatch lists and one more pair
  of ids — no schema change, no migration.
- **Nothing reads `sex` but the haircut.** No pronouns, no names, no body
  shape. A body shape means the rig's fixed geometry *and* `clips.ts`' tuned
  stride and hip constants (stage Y), which is a session of its own.
- **Every neighbour who is female now has long hair.** New, deliberate, and one
  line in `views.tsx` to revert if the owner dislikes it. Photographed with the
  one variable isolated in `docs/shots/apariencia-despues-pelo-{male,female}.png`
  — same skin, same hair colour, same camera, one extra mesh (1019 → 1020).
- **No E2E covers any of this.** `__simper.getAppearance()` and
  `setAppearance()` exist for exactly that and step 6 of the plan is where it
  belongs; today it is held by unit tests on three packages and by photographs.

## Stage AG pasos 4-8 — la puerta de entrada, cableada (2026-08-11)

The wiring: a phase machine in `store.ts`, the front door composed in `App.tsx`,
the 3-D portrait (`SimPreview.tsx`), the suite, and the tools. Steps 4-8 of
`docs/plans/ag-puerta-de-entrada.md`, which is **deleted** — everything in it
that is still true is in `docs/HANDOFF.md` stage AG or in `docs/GOTCHAS.md`.
Shots are `docs/shots/puerta-*.png` and `docs/shots/perfil-*.png`; the tool is
`tools/screenshots/puerta.mjs` (frozen server on 5317, refuses to start if the
port is taken).

Delivered: the loading bar is the first paint and **comes back** for the world
build; the creation screen has no village behind it, one canvas, inside the
panel; a returning player lands on a list of saved lives with a big *Jugar*;
*Configuración* opens on the front door; skin, hair and sex reach the sim and
survive save → reload → load.

### Open, and none of it is blocking

- **Eight swatch labels have no Spanish**, so eight tooltips and accessible
  names on the creation screen read in English: `Cream`, `Amber`, `Clay`,
  `Cocoa` (skin) and `Jet`, `Coal`, `Espresso`, `Caramel` (hair).
  `packages/ui/src/i18n.tsx` was written against a *guessed* swatch list —
  `Fair`, `Pale`, `Olive`, `Tan`, `Bronze`, `Ebony`, `Dark`, `Brown`, `Blond`,
  `Red`, `Gray`, `Silver`, `White` are all in the dictionary and none of them is
  an id `packages/content` ships. **The guard for this belongs in
  `apps/game/src/i18n-content.test.ts`** (both i18n test files say so in
  comments) and it is deliberately **not** written yet, because it would be red
  on arrival: writing it is one commit *with* the eight dictionary lines, not
  before them.
- **The hair row wraps 9 + 1.** `packages/ui` laid the swatch grid out against
  five stand-in swatches; content ships eight skins (one row, fine) and ten
  hairs, and a lone chip on its own line reads as a mistake rather than as a
  wrap. Measured: the picker is 370 px wide at **both** 1440 and 800, so this is
  not a narrow-window case. Recommendation is in HANDOFF stage AG.
- **`?facing=<rad>` is undocumented in-game**, on purpose — a tool affordance
  for the contact sheet, read once at module load, never persisted. Same shape
  as `?art=` and `?tone=`.
- **The other 14 tools under `tools/` were left alone.** They run in fresh
  profiles, so they still land on the creation screen; what changed is that
  their post-click wait now spans the world build. The tightest is Playwright's
  30 s default (`capture.mjs`, `facing.mjs`, `furniture.mjs`, `measure.mjs`)
  against a measured ~2 s, so none needed raising. Only `tools/perf/startup.mjs`
  had to change, and it had to: it read the `performance.measure` marks *before*
  the click, where they no longer are.
- **A ~16 m outlier between a drawn body and its own sim around frame 80**,
  reported by step 2 as present in **both** arms of their measurement, so it is
  neither the mount slide nor appearance. Nobody owns it. Not seen again here.

## Stage X — the inner life, said out loud (2026-08-08)

Stage W's two open interface items, closed, plus the traits and tastes that had
never reached a pixel. Full account in `docs/HANDOFF.md` stage X; shots are
`docs/shots/hud-vida-*.png` and the tool is
`tools/screenshots/hud-inner-life.mjs` (port 5199, frozen server, kills its own
tree).

- [x] **The companion is visible now, in all four places.** An action is a pair
      — `queue.current` is the posture, `queue.companion` is what the hands are
      doing — and every window onto it reported the posture, so a sim watching
      television showed a chip reading *"Sentarse"*. Pre-existing since E6. The
      HUD half had quietly landed in `8ae6c7e` and nobody had noticed; the debug
      API had not. `getSims().doing` joins the pair with `" + "`, which is the
      format `tools/screenshots/inner-life.mjs` was already parsing. Photographed
      in Spanish: *Sentarse a relajar · Maratón de Streamflix*, *… · Leer un
      libro*, *Cocinar una comida*.
- [x] **The linger has a tell.** `ActionInstance.linger` is already a boolean, so
      the chip's icon becomes **☕** and its rim goes olive — the palette's word
      for free time — against the clay of an action still working on something.
      Hover says *se queda un rato más*. Verified with *Diversión* at 100 and the
      programme still on (`hud-vida-tele-linger.png`). No countdown: the minutes
      would re-render the bar 6.7 times a second to say the same thing.
      `--brass` was the first choice and is **the same warm rim as `--clay` at
      1 px** — looked at, side by side, and changed.
- [x] **Traits and tastes reached a screen.** The needs panel carries the sim's
      one taste and one temper as chips above the bars; the interaction menu
      marks each row `♥` / `♡` from `SimWorld.tasteToward`, which reads the cache
      `tasteOf` already keeps. Nine Spanish words, checked against
      `balance.autonomy.traits` itself in `i18n-content.test.ts` rather than a
      copied list, so a tenth trait fails a test instead of shipping in English.
      `♡` and not `✗`: photographed, a grey cross inside a row that is itself a
      button reads as a dismiss control, and clicking it orders the interaction.
- [~] **Quality tiers were already visible.** `BuyCatalog` prints ★★☆ on every
      row and has a three-way tier filter. Nothing to do; recorded so the next
      person does not go looking.

**Open, found while photographing this:**

- [x] **A player order was dropped in silence when it was queued behind a long
  pastime** — closed in stage AA, and **the cause named here was not the
  cause**. `startAction` really does discard on `no-path` / `in-use` without
  telling anybody, and it is fixed too, but it is not what ate this order.
  Logged rather than sampled: the order *ran*, for **one sim-minute** of a
  sixty-minute book, because `read-book` carries `completeWhenFull: 'fun'` and
  the ninety-minute stream it had been queued behind had filled `fun` to 100 on
  its way out. At any interval a person can watch at, that is indistinguishable
  from having vanished. `SimWorld.staysOn`: a **player's** order is not ended by
  a bar somebody else filled. Two more holes measured on the way — a player's
  claim lapsed at `claimMinutes` (20) in the middle of a 35-minute wait the game
  itself imposed, and **nothing anywhere had ever listened to `actionFailed`**
  except a dev-only ring buffer. An impossible order now costs the `deny` cue
  and a sentence in the alert banner, in Spanish. Full account in HANDOFF stage
  AA; three tests in `testkit/playerOrders.test.ts` are red on the old code with
  the symptom in the message. Played: `docs/shots/orders-*.png`.

**Left open by stage AA, all the same shape:**

- [x] **A shift, a call-out, an injury and a guest being shown out cleared a
  player's queue without a word** — closed in stage AB. `clearQueue` counts the
  **player-sourced** actions it is throwing away and emits `ordersCancelled`
  once per clearing with a reason, so three orders lost to one shift bell is one
  sentence: *"Se cancelaron 3 órdenes: empezó tu turno."* Core does the counting
  because only core knows an **action is a pair** — a posture plus its pastime
  is one instruction, and counting rows told the player two orders had gone when
  they gave one. **The bell in that list was never real**: it calls
  `stopLingering` and `queueGoHere` and empties nothing. Words in `AlertBanner`'s
  `CANCEL_REASON`, read off it by the i18n test. Played:
  `docs/shots/ordenes-turno-banner.png`.
- **`queueGoHere` asks the pathfinder only for autonomy's trips.** A player's
  destination is pre-checked by `reachablePoint` in the store, so the gap only
  opens if the route dies while the order waits — caught at `startAction`, which
  now says so, rather than at the click.
- [x] **`labelFor` composed a social order's label as `` `${label} (${name})` ``**
  — closed in stage AB, and **not** with `t(label, { name })`, which is the same
  bug one level in: `translate()` splices parameters and never translates them.
  `labelFor` returns `ActionLabel` (`{ label, name? }`) and `actionText` in
  `packages/ui/src/i18n.tsx` is the only place the two are joined — the label
  through the dictionary, the name verbatim. Found on the way: **a refused
  social order carried no partner at all**, because `SimWorld.refuse`
  synthesises its action and never set `targetSim`. Played:
  `docs/shots/ordenes-charla-chip.png`, `ordenes-charla-banner.png`.

**Left open by stage AB:**

- **No E2E watches the cancellation banner.** It is held by unit tests on both
  sides of the bridge, by `testkit/playerOrders.test.ts` on the event and by a
  photograph. A `g1-ui` case asserting the alert band still fits with two rows
  in it is the honest addition and was not made.
- **A social order refused with `missing-target` still has no name in it**, on
  purpose — `simName` on a sim who may not be alive. It reads *"Contar un
  chiste: ya no está por acá."*, which is thin rather than wrong.

## Stage V — the eighteen gardens, verified (2026-08-07)

`3f8ea69` gave every house a plot, a boundary and a gate, was committed
unverified and turned two tests red. Full account with the numbers in
`docs/HANDOFF.md` stage V.

- [x] **Every gate measured on the eroded mesh, per house.** The town mesh
      voxelises at `cs: 0.35` and erodes a cell, which is the arithmetic that
      has bitten this project four times, and eighteen gates went in without
      anybody applying it. Measured: **2.00 m at the narrowest, 2.45 m at the
      widest**, against 1.24 m for two sims abreast. `gate.test.ts` fails under
      1.6 m now, and checks that every household's kerbside space is outside its
      own garden and reachable (all eighteen, 5.6 m from their own door).
      **Not one gate is the reason for anything.**
- [x] **The "teleport" was a separation nudge escaping the test's own exclusion
      by 2 cm.** Excluding pairs within 0.62 the worst step is 0.2075 with
      gardens and 0.1339 without; excluding within `0.62 + 2 × stride` it is
      **0.1300 — one stride exactly — on both arms**. Both bodies move during
      the tick the push is computed in.
- [x] **The school does empty.** All fifteen students leave in the hour after
      the bell; the one the snapshot named was home at 13:30 and came back to use
      the school's lavatory. Asked of the hour now, plus "nobody is still in
      `attend-class`".
- [x] **Photographed, day and night** (`docs/shots/jardines-*.png`,
      `tools/screenshots/gardens.mjs`). Two draw calls for nineteen gardens;
      town-wide 622 calls at 59–60 fps, `m8-perf --workers=1` green three runs.

**Still open, and not this session's territory:**

- **A sim walks past a free lavatory of their own to a better one 34 m away.**
  Guada Gómez's own `toilet-basic-cheap` is free and paths in three points; she
  goes to the school's `toilet-basic`. `distanceCost` 0.3 makes 28 m worth 10.5
  points and one tier of lavatory at high urgency is worth about that. Same
  family as stage I's 120.8 m toilet break, and it happens on the old geometry
  too. Lives in autonomy and in the catalogue's tiers.
- **`eslint .` has six pre-existing `no-undef` errors** in
  `tools/screenshots/night.mjs` and `hud.mjs` (`performance`,
  `requestAnimationFrame`, `document`, `getComputedStyle`), so `pnpm check`'s
  lint step is red before anything on this branch touched it. The honest fix is
  browser globals for `tools/screenshots/*.mjs` in `eslint.config.js`.

## Stage T — the night, and the way off the property (2026-08-07)

Two complaints from the same session. *"De noche, veo solamente que hay luz en
mi casa… las luces de la calle, no tienen/emiten luces!"* and *"para irse de la
propiedad, sí o sí tiene que pasar por donde está la entrada, que es donde
termina el caminito, que llega CASI hasta la calle."* The play-test had listed
"unlit streets" independently. `docs/shots/luz-antes-pueblo-noche.png` is the
first one photographed: 21:30, the whole village dark, one lit building, and
every lamp a yellow pinprick with nothing under it.

- [x] **The village is lit, and none of it is a light.** A pool is an additive
      disc with a black rim, a lit window is a box a shade bigger than its own
      glass, and a room with the lamp on is a warm sheet just above its
      floorboards — which is what *cutaway*, the mode the game boots into,
      actually shows you. All of it merges into **one geometry and one draw
      call** (`MergedGlow`), and the dusk ramp is the material's colour, so
      nothing is rebuilt as the sun goes down. Measured on one tree with only
      the seven files of this stage swapped, town-wide at 21:30: **621 → 623
      draw calls**, 114,560 → 117,270 triangles, and **60 fps with 0 frames
      over 20 ms in both arms** — the whole thing is inside the vsync ceiling on
      the owner's RX 550. `m8-perf --workers=1` six runs: 60, 60, 60, 59, 57, 59
      against a floor of 50.
- [x] **Three real lights, on the three lamps nearest the camera's ground
      focus** (`LampLights`). Geometry does not light a person: without them a
      sim walking home under a lamp is a flat silhouette in a bright patch.
      Three because every light in the scene is a term in every material's
      fragment shader and the two ground planes cover the screen at every zoom.
- [x] **The property has a boundary and one gate.** `PLAYER_LOT` runs from the
      back of `PLAYER_GROUND` to the verge of Calle Sarmiento, hedged at 0.9 m
      (a wall's thickness — thinner and the town navmesh at `cs: 0.35` does not
      believe in it), with a 3 m gap on the front door's own centre line. The
      front path runs to the kerb instead of stopping eleven metres short of it.
      `PLAYER_GROUND` itself is untouched: every lot in the village was dealt
      against it.
- [x] **Proof nobody is sealed in.** `packages/nav/src/gate.test.ts` builds the
      village the way the app does and measures where a route from the front
      room to the plaza steps over the property line — out through the gate, and
      back in through it. Its third test builds the same village with
      `fences: []` and asserts the crossing is *not* at the gate, which is what
      the old code did. `pnpm check` 20/20 with all 125 testkit tests green;
      `furnishedReach` still reports every stand spot reachable.

**Still open — the first two closed in stage U:**

- [x] **`occupancy` is a prop nobody passes** — closed in stage U.
      `apps/game/src/occupancy.ts` answers it from where the sims actually are,
      pushed through `stable()` from `SimDriver`. Sorted, because it is the key
      the merged glow geometry is memoised on and an array that is never equal
      to itself would rebuild that geometry every sync. A footprint plus 1.5 m,
      because a door anchor sits off the face for the erosion band and a strict
      test would leave the lights off for somebody visibly walking in.
- [x] **The trees scatter inside the garden** — closed in stage U. The
      exclusion comes off `TOWN.fences` and `TOWN.paths` now rather than a
      coordinate somebody measured before the path was extended.
- **Street lamps are scenery, not merchandise.** The owner wants to buy them.
  See HANDOFF stage T for exactly what `bases.ts` needs; the rendering and the
  lighting are done and the pool is `MeshBuilder.disc`.
- **Only the player's lot has a boundary.** Every other lot in the plan *is* its
  building — `HOUSE.w/d` and `HOME_SHELL` are the same rectangle — so there is
  no garden to fence. Giving the neighbours gardens is a plan change, not a
  renderer one.

## P1 — known bugs / risks

- [x] **Fill rate — settled 2026-08-07.** The suspicion in this entry (overdraw
  from the water and the weather) was wrong; the cost is the two full-screen
  ground planes and, generally, pixels. Headless town-wide frame **456 → 166 ms**
  and `m3-build > 2-floor annex` **4.1 min → 2.1**. Evidence and method in
  HANDOFF, rules in GOTCHAS "Performance".
- **`m8-town.png` in the montage is a picture of the starter lot.** It still
  zooms with `mouse.wheel(0, 2600)`, which F4 measured at eighty centimetres of
  camera travel. Same landmine as the perf spec, different file.
- [x] **The Playwright suite does not pass at `workers: 2` on this host —
  closed 2026-08-07, and the cheap fix in this entry was the right one.** The
  premise ("two headed GPU contexts starve each other") was true of exactly two
  specs and had been generalised to forty-five. Measured at `workers: 2`: the
  whole suite green **except** `m8-perf`, which was scheduled alongside
  `m1-perf` — the only other test holding a headed context — stepped its preset
  down to `low` and still reported 42 fps. `playwright.config.ts` now has a
  `perf` project with `testProject.workers: 1` (Playwright 1.61 caps workers per
  project; no `dependencies`, because a dependency failing *skips* its
  dependents). Suite **32.2 min → 9.7 min**, 43 → 44 passing. Full account in
  HANDOFF stage L.
- [x] **Under load the build specs can time out clicking a button — closed.**
  Not load: the headless renderer was SwiftShader, so a `page.evaluate` round
  trip cost ~700 ms and a spec making forty of them spent half its budget
  waiting on frames. `channel: 'chromium'` gives headless the real card
  (17 ms frame, ~15 ms round trip) and every raised budget has been brought
  back to 2.5× its measured cost.
- **`m3-build > delete tool` deletes nothing, and has since stage H.** The
  `clickWorld(8.5, 0.6, 8)` that should remove one wall segment leaves all
  four: `walls` comes back 32 where 31 is expected, byte-identical across six
  runs on three different browser configurations, so it is deterministic and
  not a flake. It is the 1% projection margin GOTCHAS describes — the camera
  moved 26 cm when the rig started reading `initialZoom` and this click has
  missed ever since. **Do not "fix" it with a retry loop**: it is the canary for
  camera regressions in the build specs, and a retry is precisely what would
  stop it chirping. Find where the ray lands.
- **`m8-town.png` in the montage is a picture of the starter lot.** It still
  zooms with `mouse.wheel(0, 2600)`, which F4 measured at eighty centimetres of
  camera travel. Same landmine as the perf spec, different file.
- **Lighthouse mobile score is 0.34** (desktop 0.97): the synchronous recast
  WASM navmesh boot dominates TBT under 4× CPU throttle. Real fix is the
  worker navmesh below; acceptable for a desktop-first game meanwhile.
- **Do not edit source files while a Playwright run is going.** Vite HMR
  full-reloads the page mid-test and the failure looks like a layout bug. Cost
  one five-minute run this session. `apps/game/vite.e2e.config.ts` is the
  answer when another agent is committing beside you: same server, `hmr: false`
  and a blind watcher, so the page under test cannot be swapped mid-run. It
  serves a **frozen** tree by design — never use it to check your own edits.

## P2 — improvements, framework-ready

- **Web Worker navmesh.** Move `LotNavMesh.create/rebuild` off the main
  thread. Wins: mobile TBT, and removes the build-mode rebuild deferral hack
  (`afterBuildEdit` in store.ts + GOTCHAS "Navigation").
- **Mortality thresholds → `content/src/balance.ts`.** Currently hardcoded in
  `tickMortality` (starvation 36 h, temperature 4 h). Flagged as a refactor
  candidate in SIMPER.md M10 decisions; do it if they ever need tuning.
- **More playable careers (doctor, firefighter).** The framework is pure
  content: `CareerDef.playable: true` + a duty script closure (see
  `policeDutyScript` in `content/src/town.ts`) + optional crime-spot analog.
  No core changes expected.
- **Police car chases.** Chases are on-foot (criminal 0.72× speed, 14
  repaths). A car chase needs a road-graph pursuit mode in `tickCars`.
- **System-order guard test.** SimWorld's system registration order is
  load-bearing but untested (GOTCHAS "Simulation core"). A cheap test could
  assert the registered system name sequence.
- **Rebindable keybinds.** SettingsPanel shows a static list; wiring real
  rebinds means routing the two hardcoded key handlers (R/Esc in App.tsx
  buy-mode effect) through a settings map.
- **Error-boundary E2E.** `main.tsx` ErrorBoundary is untested — an E2E that
  forces a render throw and asserts the reload screen would close it.

## P3 — ideas (discussed, not committed to)

- **Custom music hook**: `@simper/audio` was left open for user-supplied
  music (M11 spec "optional hook later"); a `<input type=file>` → decode →
  loop through the ambience gain would do it.
- **Save export/import as file** for sharing towns (JSON download/upload
  around `encodeSave`/`decodeGameSave`).
- **README GIFs**: the M12 criterion was satisfied with screenshots; short
  GIFs (Playwright `gif_creator`-style capture of a chase or a funeral) would
  sell it better.
- **Delete SIMPER.md**: the goal's win condition ("file can be deleted") is
  met; it's kept as the historical plan + decision log. Safe to remove if it
  ever confuses more than it helps — decisions worth keeping are also in
  docs/ now.

## Housekeeping

- The git worktree `.claude/worktrees/simper-plan` (branch
  `worktree-simper-plan`) duplicates `main` — safe to
  `git worktree remove` + delete the branch once nothing references it.
- Remote is `github.com/kvnzrch/simper`; `main` is pushed and current.

## Stage G7 — sound, and the meshes with no back (2026-08-07)

The owner asked for the game to be *más jugable — tipo efectos, cosas así*, and
`packages/audio` was the one package nobody had touched all day: 399 lines,
twelve one-shots written as literals, one weather loop. Full account with every
measured number in `docs/HANDOFF.md`, stage G7.

- [x] **The soundscape follows the world.** A layered outdoor bed — wind, rain,
      snow, a dawn chorus, an evening one, crickets after dark, cicadas in a
      summer afternoon — scaled by the hour and the season, with rain and wind
      getting their own *indoor* voices rather than being turned down. Nine room
      tones, one per kind of building, mapped from `townPlan.ts`'s own `kind` by
      `roomToneFor()`.
- [x] **Spatialisation, and it was worth the cost.** `audio.setMachines()` takes
      the array the renderer already gets, keeps the six nearest in-use machines
      within 85 m and puts each through an `equalpower` panner plus a
      distance-dependent lowpass. Measured RMS for one saw bench: **0 m −31.3 dB,
      8 m −32.9, 25 m −44.6, 60 m −58.4, 95 m −66.0**, and the pass over 677
      objects costs **75 µs at 2 Hz**.
- [x] **Nothing plays twice the same.** Every one-shot takes its pitch, length,
      filter and noise offset from a seeded `Rng`. Repetition is what makes
      synthesised audio grating and the old table was twelve literals.
- [x] **The mix is a measurement.** `tools/audition.mjs` renders the real
      `Synth` on an `OfflineAudioContext` in a real Chromium and fails if
      anything clips, renders silence, never decays, holds a NaN or carries DC.
      Everything at once went **−14.7 dBFS → −3.8**; the spread between the
      loudest and quietest cue is 18.6 dB.
- [x] **Four interface cues, sparingly**: `place` (wooden, not a beep), `deny`,
      `critical` (capped at one every 25 s) and `newDay`.
- [x] **It costs 3.3 µs of a 16,000 µs frame** per store sync. The old code
      allocated a fresh noise buffer per one-shot — thirty thousand
      `Math.random()` calls for a flush, on the main thread.
- [x] **Five wall fittings had no back**, and the game boots into `cutaway`, so
      you look down at them. `wallBack()` gives boards a batten frame; the kit
      locker gets a ribbed pressed back.
- [x] **The pallet stack was one lump** because its crates touched on one axis
      and overlapped by two centimetres on the other, and flat shading gives
      coplanar faces the same light.

**Open, and small:**

- **The wiring.** `SimDriver.tsx` and `store.ts` were held by other agents this
  session, so `setScene` / `setListener` / `setMachines` and the four new cues
  are not called yet. The exact four edits, with the code, are in HANDOFF stage
  G7 under "THE WIRING". Until they land the bed runs at a fixed 08:00 with no
  room tone and no spatial machine — everything else already works through the
  `setAmbience` shim.
- **Nobody has listened to it.** `node packages/audio/tools/audition.mjs --page`
  writes a self-contained page with a button per sound and the hour, weather and
  room on controls. It needs a human with speakers; a machine can only prove the
  graph is sane.
- **No interface volume slider.** The three channels in `SettingsPanel` are
  master/sfx/ambience and `packages/ui` was another agent's; the new cues ride
  sfx.

## Stage AF — the art treatment in the settings panel (2026-08-08)

The owner picked `diorama` off the contact sheet and asked for the obvious next
thing: *"estaría bueno que lo de estilos al final se incorpore como una sección
en ajustes… sería un bonus enorme, gigante."* Steps 1-5 of
`docs/plans/ab-art-en-ajustes.md`, shipped. Full account in `docs/HANDOFF.md`
stage AF. Commits `49f6ade`, `869f035`, `19661eb`, `5effb0b`, `bc3a214`,
`bdcc804`.

- [x] **`ART` is mutable in place and `applyTreatment` swaps it.** Every
      `ART.x` call site is untouched; the table `ALL` stays pristine and a test
      says so.
- [x] **Nine module-level caches got the treatment in their key** — the
      furniture geometry, four material caches, the trees, the ground planes,
      and `GROUND_VARIED` became a function. This is the whole of the risk and
      it is now a GOTCHAS rule with the list in it.
- [x] **A section under Graphics**: Pintado · Bloques · Plano · Clásico, four
      Spanish strings, read off `ART_STYLES` by the i18n coverage test so a
      fifth look cannot ship in English. `store.test.ts` holds the two mirrored
      lists (`Treatment` / `ArtStyle`) to each other.
- [x] **`getArt()`**, which reads the material class off the merged shells and
      off the 677 pieces of furniture *in the scene* — the setting changing and
      the caches turning over are two different facts.
- [x] **The camera does not move**, asserted in `m11-settings` town-wide and
      looked at in a browser. It rides stage H's `lastView`; `CameraRig.tsx` is
      untouched.
- [x] **Four segments in a dock sized for three.** At 700 px the dock is 240 and
      "Clásico" was drawn over the panel's edge; `ui-seg--wrap` gives it a
      second row rather than clipping a word.

**Deliberately not done — step 6, the default flip to `diorama`.** Two reasons.
It is the only step that can cost frames (`diorama` puts physically-based
shading on the shells, the house, all 677 objects and the tree trunks), so it
needs a paired measurement on an idle machine. And **the owner's choice was made
on a mis-graded picture**: the sheet was shot at `high`, where stage AE's
off-by-one meant `diorama` was graded with a curve it does not ask for. He
should look again before it ships. The flip itself is two lines —
`DEFAULT_TREATMENT` in `artDirection.ts` and `ART_DEFAULT` in `e2e/helpers.ts`,
which must move together or the suite stops rendering what ships.

**Also open:**

- **`m5-social > AC: the full social loop` is red, and it is not this stage's.**
  The spec asserts `Chat (Ramón Álvarez)`; the chip reads
  `⋯Chat · Ramón Álvarez✕`. `ACTION_WITH_NAME = '{what} · {name}'` was
  introduced by `16115ef` — which is exactly the *"`labelFor` composes a social
  order's label as `` `${label} (${name})` ``"* item stage AA left open, fixed
  in the UI and not in the spec. The spec wants the new format.
- **Sims and venue signs are ungraded in every treatment.** `Character.tsx` and
  `VenueSigns.tsx` build inline `meshStandardMaterial` and never import `ART`,
  so fifty-two wardrobes and thirteen signs look identical in all four looks.
  Found while writing `getArt()` — the first mesh under the `objects` group is a
  sign, which is why that call filters on `vertexColors`.
- **The screenshot tools will start shooting whatever the default is.** Every
  one of them writes `simper-graphics` in an init script and none writes
  `simper-art`. That is right — they should photograph what ships — but any tool
  used for a **before/after** must pin `simper-art` the way it pins the preset.

## Stage AE — the curve was off by one (2026-08-08)

Track C of `docs/plans/ac-sombras-y-color.md`, shipped. The owner's *"en bajo
básicamente pierde color"* was `TONE_MAPPING`'s `post` column being one too high
in every row, because `CINEON` and `OPTIMIZED_CINEON` are the **same value** in
`postprocessing` and the comment counted them as two. Consequence: `diorama` was
graded Neutral on `medium`/`high` and AgX on `low`, and `voxel`/`flat` asked for
an out-of-range mode that `ToneMappingEffect` resolves **silently** to a straight
copy — no tone mapping at all. Full account in `docs/HANDOFF.md` stage AE; the
finding is in GOTCHAS under "Rendering". Commits `825aba4` (the guard; the table
itself landed swept into `49f6ade`), `f2290a1`, `79bbfe8`.

### OPEN — the owner has to choose, and `diorama` is worse for him until he does

**`docs/shots/curva-diorama-agx-vs-neutral.png`** (full resolution:
`tools/screenshots/out/art/curva.html`), five rows, one variable. The sheet he
picked `diorama` from was shot at `high`, where the bug graded it **Neutral** —
so what he approved was Neutral, and the corrected token says AgX. Recommendation
on the table, deliberately not applied: **`DIORAMA.post.toneMapping` →
`'neutral'`**, one word in `packages/renderer/src/artDirection.ts`. He can judge
it himself with `?art=diorama&tone=neutral` against `?art=diorama` before anyone
edits anything.

Until it is decided, `medium` on `diorama` is a *visible regression* for him:
correcting the table took away the grade he liked. That is the price of a
correctness fix and it is one word to reverse.

### OPEN — what `low` still lacks is shadows, not colour

Measured by looking, same treatment/camera/clock: with both arms now on the same
curve, the remaining difference is that **nothing casts a shadow at `low`**
(`apps/game/src/App.tsx:523`). The colour gap left is the grade chain
(`HueSaturation` +0.06, `BrightnessContrast`, the vignette), and it is small.
**So the plan's "give `low` a grade-only composer" does not fix what the eye
sees** — the composer (line 545) and the shadows (line 523) are two independent
switches. Whichever is done, `low` keeps `effectsOn === false` under software GL
and `disableAdaptiveQuality` must still fire.

No frame time was taken: another agent was committing and running Playwright in
the same worktree throughout. When somebody measures it — paired, alternating
arms in one page, camera asserted at (117.6, 92.4, 117.6), `gl.getPixelRatio()`
printed per arm, idle machine — **do not assume stage K's "`low` is not faster
than `medium`" still holds**; that predates the sky dome, the subdivided ground
and a town-wide shadow volume.

### Closed: tracks A and B — stage AH, 2026-08-11

`docs/plans/ac-sombras-y-color.md` is folded into `docs/HANDOFF.md` stage AH and
deleted. Track B shipped; track A turned out to be a different bug and is below.

## Stage AH — the saw-tooth, and an occlusion pass that occludes fine (2026-08-11)

Full account in `docs/HANDOFF.md` stage AH. Territory:
`packages/renderer/src/{TestLot.tsx,artDirection.ts,Effects.tsx}` plus
`tools/screenshots/{shadows,shadow-sheet,ao,diff}.mjs`. Sheets:
`docs/shots/sombras-*.png` and `docs/shots/oclusion-*.png`.

- [x] **B1 · `shadow.radius`/`shadow.intensity` out of the frame loop**
      (`54d48d6`). Declarative props on the `<directionalLight>`. Pure refactor,
      and it is what makes the light experimentable at all — a value poked from a
      tool used to be gone on the next frame.
- [x] **B3 · `diorama`'s `shadowSoftness` 2.4 → 1.2** (`5e4e06f`). three r185
      lays **five** Vogel-disk taps over `shadowRadius × texelSize`, rotated per
      pixel by screen-keyed noise, so past ~1.5 texels the taps stop touching and
      the "blur" is a stipple. Photographed at four zooms against a ladder, and
      against an arm that **doubles `SHADOW_MAP` while holding the kernel's world
      width — indistinguishable**, which rules the texel out. Guarded for all four
      treatments by `SHADOW_SOFTNESS_CEILING` + `shadowSoftness.test.ts`, red on
      the shipped 2.4 with the arithmetic in the message.
- [x] **A1 · the occlusion photographed on its own** (`68cab8f`). `?ao=0..4`
      exposes N8AO's `renderMode`; `?ao-radius/intensity/falloff/color/halfres/msaa`
      run a ladder without editing a token in a shared tree.
- [x] **`aoFalloff` is a token**, 1 in all four treatments, replacing the literal
      `distanceFalloff={1}`. No change to the picture.

**RETRACTED — see `docs/HANDOFF.md` stage AI. `<N8AO>` occludes fine and always
did.**

Everything this entry used to claim — the blank field, the byte-identical
frames, the black specks — was photographed through the `Number(null)` reader
bug that the *same commit* found and fixed. The pictures were never retaken.
Measured properly, `high` against `high` with the pass bypassed changes
**39.3% of the classroom, 33.0% town-wide and 53.4% at the boot zoom**, and
`medium` against the bypassed arm is the same picture to 0.03%. Every suspect
named here was refuted by reading the running pass back (`?ao-debug=1`,
`tools/screenshots/ao-probe.mjs`): the depth texture is fine, `blitDepthBuffer`
lands, `transparencyAware` is inert, and `three` 0.185.1 has no
`reverseDepthBuffer` at all.

- [x] **A2 · the AO tokens retuned against a working pass** — `diorama` goes
      `aoIntensity` 3.4 → **2**, `aoFalloff` 1 → **0.4**, radius unchanged, off a
      four-rung ladder photographed one variable at a time against `medium`.
      `distanceFalloff: 1` was the owner's *"muy oscuras"*: it means a sample a
      whole radius away still occludes at full weight, i.e. a wash across the
      road and into the far half of the village.
- [x] **A3 · the price, measured** — paired, alternated in one page, **vsync
      off**: the pass roughly **doubles** the frame (10.1/10.1/12.7 ms against
      5.8/5.8/5.7 at an indoor zoom, 1280×800, shared machine, quote the ratio).
      `high` is worth it on this card at this window and is still the first
      preset that will fall over elsewhere.
- [x] **A guard** — `packages/renderer/src/urlOverrides.test.ts` (15 tests, every
      one passing an *empty* query string) holds the reader, and found a second
      live instance of the same bug: `?ao-radius=` present-but-empty also
      returned 0. `ao-probe.mjs` **throws** if the shipped on/off pair is
      identical. A vitest cannot hold the pass itself — that needs a GPU, a
      village and two frames.

**Still open here:** `base` and `voxel` keep `aoFalloff: 1`. Measured at `high`,
`base` is the **heaviest** of the three (worst pixel 433 of 765 at the boot zoom,
against `diorama`'s retuned 202) because its `aoColor` is pure black and full
occlusion multiplies — and `base` is `DEFAULT_TREATMENT`. Left alone on purpose:
it is the control stages K, Z and AI all measured against. Somebody should decide
with the owner. `docs/shots/oclusion-base-alto.png`.

**Also open, smaller:**

- **The near stop (7 m) is the only zoom where a shadow texel is visible** —
  2.72 screen pixels, because `aimSun` floors its half-extent at 26 m. At 1.2 the
  kernel covers it. If a *hard* shadow treatment is ever wanted, that floor is
  the lever, and it must still contain the casters whose shadows fall on screen.
- **A genuinely soft shadow is not a token.** Five taps is five taps; it needs a
  custom shader chunk or `shadows="variance"` (which also makes every
  `receiveShadow` object a caster — a cost and a correctness change).
- **Track C's decision is still the owner's** — AgX or Neutral for `diorama`.
  Untouched by this stage; see stage AE's entry above.

## Stage AD — the ground the game is played on (2026-08-08)

The two items stage Z left open about the largest surface in every screenshot.
Full account in `docs/HANDOFF.md` stage AD; the sheet is
`docs/shots/cesped-contact-sheet.png` and the pair that matters is
`cesped-base-townnight-antes.png` against `cesped-base-townnight.png`.
Territory: `packages/renderer/src/{ground.ts,TestLot.tsx,TownView.tsx,
season.tsx,sun.ts,artDirection.ts}` plus `tools/screenshots/{art,contact-sheet}
.mjs`. **Nothing is switched on**; `base` is still the default and all four
treatments were photographed.

- [x] **The village's own lawns are patched now** — the plaza, the two paddocks,
      the pitch, the cemetery and the nineteen front gardens. Stage Z's loop
      answered for a *vertex index*, which only a plane can offer;
      `patchRoll(x, z, patch)` answers for a **point in the world**, so a merged
      garden slab and six separate meshes can use the same one, and the pattern
      is continuous across them. A patched plane's cache key now carries **where
      it stands** as well as its size.
- [x] **Grass is no longer noon-green at midnight.** A dim light is a multiply
      and a multiply cannot remove chroma. `nightWash` swaps a surface's chroma
      for a small cool one built from its own luminance; `nightAmount(hour)` is
      derived from the light rig's own `sunIntensity` so the two cannot disagree
      about the time, and each treatment owns how far it goes.
- [x] **A fifth view in `art.mjs`: the whole village after dark.** Four of its
      cameras were daylight or a street corner, so nothing on the sheet could
      show whether a third of the town-wide frame still reads as grass at night.

**Cost: no draw calls at all.** Paired on one tree, `base`, control by stashing
only the five renderer files: town-wide **728 → 728 calls**, 170,481 → 174,675
triangles (+2.5%), census identical, 60.0 → 60.1 fps at the vsync ceiling; night
town-wide 621 → 621 calls. `pnpm check` 19/20 with the red being two testkit
*timeouts* under three agents' load — all four files green alone in 60–77 s.

**Still open:**

- **`flat`'s night is still a failure, and the cause is now known.** A smooth
  mottle cannot survive an 8-level posterise: the wash moves the ground onto a
  quantiser boundary and ±5.5% straddles it, so the countryside comes out as
  camouflage blotches. Whether it blotches is luck about where a colour lands —
  **do not tune it by nudging the wash.** It wants dithering, or the mottle
  quantised in the same space as the pass.
- **At street level away from the origin the ground is the horizon plane**, whose
  patches are 30 m by stage Z's decision, so the fine variation is invisible
  where a player walks. Finer means lifting the 64-segment cap (128² = 32k
  triangles on one plane); unmeasured.
- **The wash stops at the ground and what grows on it.** Walls, roofs, cars and
  sims keep full chroma at midnight. Defensible; the token is there if not.
- **The open grounds are a brighter green than the countryside they are cut
  into** — `lawnColor`'s `#7cc47a` against `SEASON_GRASS`'s `PALETTE.grass`, two
  season tables that were never reconciled. Most visible on the plaza.

## Stage Z — art direction: three treatments, and a shadow that covered a third of the town (2026-08-08)

Raised by the owner twice: the game *"da la sensación de que es un juego muy
barato"*, then **"QUIERO UN JUEGAZO CON GRÁFICOS HERMOSOS"**. Full account with
the measured table in `docs/HANDOFF.md` stage Z. Territory: the renderer's
lighting, palette, materials and post chain plus `tools/screenshots/**`.

~~**The choice is waiting for him**~~ — **he chose `diorama`, and it is
switchable from the settings panel now** (stage AF below). The contact sheet
(`tools/screenshots/out/art/contact-sheet.html`) is still the way to compare
four rows side by side, and `?art=voxel|diorama|flat` still runs one look for
one page load. **The default is still `base`**: the sheet he chose from was
graded with the wrong film curve (stage AE), so flipping the default is queued
behind him looking again.

- [x] **Half the village cast no shadows** (the open J-stage item). The volume
      was 160 × 160 m on the world origin and the town is ±130. It is fitted to
      the camera's ground focus now. The reverted attempt failed on **`far`**,
      not on the ortho box: push the light out and the scene goes behind the far
      plane, so every shadow in the game disappears while the shadow camera
      reports itself correct. Three preconditions in GOTCHAS.
- [x] **Occlusion that can be seen at the zoom the game is played at.** The AO
      radius was 0.9 *metres* — sub-pixel town-wide — so the most expensive pass
      in the renderer was invisible in the only view the owner uses. In screen
      space it is pixels. This closes the J-stage question "is `high` worth its
      price?": it is now, and it was not before.
- [x] **A named film curve.** `EffectComposer` sets `gl.toneMapping` to
      `NoToneMapping` while mounted, so with the post chain on the game had none
      and `low` kept R3F's ACES: **two presets of the same game graded
      differently**, silently, for its whole life.
- [x] **The haze stopped eating the town.** `fogNear` 110 m against a camera
      117 m out meant every building in frame drew through 0-35% of the fog.
- [x] **The ground is not one colour any more.** The biggest object in every
      screenshot of this game was an unbroken slab of green over a third of the
      frame. Patch variation in the vertices: same one draw call.
- [x] **A sky with a top and a bottom.** One draw call, a grey ramp in the
      vertices so the frame loop drives the whole day by writing one colour.

Cost, town-wide at `medium` on the RX 550, paired against a control taken by
stashing only these files: **fps 60.02 → 59.99, p90 18.7 → 19.2 ms, census
identical**, draw calls 594 → 690 — and the 96 are the shadow pass covering the
village instead of a box round the origin. `m8-perf --workers=1` green at 59.

**Still open:**

- **Flat illustration has no outlines**, which is half of what the idiom means.
  It needs a screen-space depth-and-normal edge pass, i.e. a custom
  `postprocessing` `Effect` and a direct dependency on `postprocessing` (already
  a transitive dep at the same version). Not taken on with two other agents
  committing into this worktree.
- **Flat's night is a failure** — a dark scene spends its whole range in the
  bottom two posterise steps and the village comes out as flat black and red
  blocks. It needs its own level, or quantisation in a perceptual space.
- **The diorama's "softened edges" do not happen.** `flatShading: false` on the
  merged town geometry changes nothing; there are no shared normals to average.
  Softening a box means bevelling it. **Re-ranked up by stage AF**: this is the
  look the owner picked, so its unmet promise stops being experimental the day
  the default flips.
- ~~The village's **own lawns** (`grounds`, `gardens`) are still flat~~ — closed
  by stage AD below.
- **`m3-build > delete tool` is red and it is red on the control too** — verified
  by stashing these files and re-running. Not this stage's.

## Stage Y — weight, timing and idle life (2026-08-08)

The rig had joints and no timing. Full account in `docs/HANDOFF.md` stage Y;
the sheets are `docs/shots/anim-*.png` and the tools are `tools/anim/strip.mjs`
(frame strips) and `tools/anim/cost.mjs` (what the rig costs, vsync off).
Territory: `packages/renderer/src/Character.tsx` + `clips.ts` only.

- [x] **The gait runs on ground covered, not on the clock.** `sin(t x 9)` was a
      cadence with no relationship to the floor, so every speed but 2.6 m/s
      skated and a shoved sim pedalled on the spot. `STEP_LENGTH` and
      `POSTURES.walking.stride` are the same fact twice and `clips.test.ts`
      holds them to each other. The speed is the rig's *own* world-position
      derivative — the only reading that stays true when core is not the thing
      moving the body.
- [x] **Stopping is a deceleration.** Stride amplitude comes off the body's
      speed, not off the posture word, so the legs stop because the body did
      rather than because `startAction` wrote `standing`.
- [x] **The bob was in the opposite phase and never went down.** `|sin|` peaks
      at the widest part of the stride and has no negative half: a body bouncing
      upwards off nothing. `gaitBob` is `cos 2phi / 2`, mean zero.
- [x] **A pose change has a beginning, a middle and an end.** `postureBlend`:
      a wind-up hold, an eased run-through, a tenth of overshoot. It reaches
      exactly 1 (a curve that only approaches its target leaves every sleeper
      off their own pillow), and it snapshots where the body *is*, so an
      interruption carries on rather than snapping. Plus a settle spring kicked
      by deceleration.
- [x] **Nobody stands perfectly still.** A clamped slow sine (holds at the
      extremes, moves quickly between) drives a weight shift, the unloaded knee
      and a held gaze — for seated sims too, which is the classroom and the
      chapel.
- [x] **Per-sim variation from the entity id**: phase, step length, arm swing,
      fidget rate and a postural bias, all seeded, all reproducible.
- [x] **Gesture is four optional clip fields** — `twist`, `push`, `nod`,
      `burst`. `twist` is the one that carries: at forty pixels a forearm is not
      there and a torso is most of the silhouette.
- [x] **It is 30% cheaper than what it replaced.** Town-wide frame 8.6 -> 5.9 ms,
      crowd 6.3 -> 4.0 ms with 343 sim meshes. The exponential blend factor is
      the same number for every sim in a frame and was being computed twelve
      times per sim; eight of the twelve damps are gone entirely.

**Open, and small:**

- **No conversation strip.** `strip.mjs`'s `talk` scene has never caught a
  conversation — a social action chases its partner, so two takes were sixteen
  tiles of somebody walking with `activity: 'talking'` perfectly true. The
  gesture fields are guarded by `clips.test.ts` and by nothing else.
- [x] **The far stand-in is completely static** — closed by stage AC below.
- **Sims are still not instanced** (P1, unchanged): 187 meshes town-wide for
  stand-ins that are three identical boxes each.

## Stage AC — the far stand-in walks (2026-08-08)

Full account in `docs/HANDOFF.md` stage AC; sheets are `docs/shots/anim-stub*.png`
(`-antes` are the control, and carry the tool's own caption). Territory:
`packages/renderer/src/Character.tsx` + `clips.ts` + `tools/anim/strip.mjs`.

- [x] **Photographed before deciding, at both ends of the band.** The hand-over
      is a size, not a distance, so the stand-in is shown from 42 px down to
      nothing. At 190 m (~8 px) nothing reads either way and the old note was
      right; at 46 m (~35 px) the control is two neighbours whose lower halves
      are the identical rectangle in every frame.
- [x] **A compass gait**: legs, `stubStride` (the swing that covers one
      `STEP_LENGTH` on a straight leg) and `stubHipDrop` (`L(1 − cos θ)`, where
      the pelvis has to be for the foot to stay planted). Both held by
      `clips.test.ts`. Plus lean, roll, idle weight shift and a body turn from
      the activity's `twist`, all off numbers the near rig already computed.
- [x] **It costs nothing measurable.** +52 sim meshes and +51 draw calls
      town-wide; the rig's share 2.60/2.40 ms → 2.30/2.10, crowd 0.90/1.00 →
      0.90/0.90, two paired runs. The control's own run-to-run spread is larger
      than any gap in that table. `m8-perf` 59–60 fps alone.
- [x] **`sheet()` takes a `mag`** — nearest-neighbour magnification, so a
      35 px figure can be judged from the pixels the player was actually shown.

**Open, and both small:**

- **A seated stand-in is not seated** — it is the box stack dropped 20 cm, as
  it always was. Folding one straight leg forward sticks it out horizontally,
  so this wants a knee or a second segment shown only when sitting. The
  classroom of fifteen and the chapel of twelve are the biggest crowds in the
  village and both are seated.
- **The town-wide postcard is unchanged**, deliberately. If the streets there
  are ever to read as inhabited the lever is a minimum on-screen size or a
  marker, not more articulation.
