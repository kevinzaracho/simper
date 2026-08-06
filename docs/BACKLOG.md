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
- [~] **E5 · Routines** — the school day works and is tested (children walk to
      class between 08:00 and 13:00, adults do not). On the branch, **not on
      main**: one test is red, see below. Siesta and sleeping in one's own bed
      are still to do.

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
- [~] **E11 · Performance, sound, i18n, docs.** Sound, i18n and docs are done.
      **Performance is measured and improved but short of target: 20 → 33 fps
      against a 50 fps bar.** The received wisdom ("52 sims took the town from
      55 to 33; stop ticking sims nobody can see") was wrong — the sims are
      worth three frames. It is E3's 517 placed objects. Two distance culls are
      in; the next three things to try, in order, are in HANDOFF.md.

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

### Open

- **The Playwright suite does not pass at `workers: 2` on this host.** It
  passes serially. This is the P1 flakiness below ("two headed GPU contexts
  starve each other"), now easier to hit because the scene is heavier in
  software GL. Re-check `m4-buy > catalog search and quality filters`
  (`buy-item-bathtub`) on a rested machine before assuming it is only load —
  it is the one failure that did not clear serially every time.

### Next, for whoever picks up F4

1. **Fill rate.** 302 draw calls and 18k triangles with shadows *and*
   postprocessing off should not be 9–19 fps on a discrete card. Suspect
   overdraw — the river and lake are large transparent planes and
   `WeatherParticles` runs with frustum culling deliberately off.
2. **Name the remaining 119 `unlabelled` meshes** so `getRenderStats` can
   attribute them. Unattributed is unmeasured.
3. **Shadow camera** is still 160×160 m at 2048².
4. **Instance the sims** — 147 meshes for 51 identical three-box stand-ins.
5. **The interior generator got 4.5× slower at import** (~1 s → ~4.5 s cold)
   because F3 roughly doubled the pieces and placement is a scan per piece.
   It blew the 5 s default budget on two content tests under parallel load;
   they carry 60 s now with a comment. Making the scan cheaper would be
   better than the timeout.

## Stage G3 — rooms with walls (2026-08-06)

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

### Open — P1, and both were found by the same measurement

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
      all also reachable. **545/568 now, and all 23 are paintings, lamps, plants
      and tables: pieces with no interaction anybody is sent to. Of what a sim
      is actually sent to, 403/403.** Held by
      `packages/testkit/src/furnishedReach.test.ts`, the second test in the repo
      that builds the town mesh **with the furniture in it**.

## P1 — known bugs / risks

- **Lighthouse mobile score is 0.34** (desktop 0.97): the synchronous recast
  WASM navmesh boot dominates TBT under 4× CPU throttle. Real fix is the
  worker navmesh below; acceptable for a desktop-first game meanwhile.
- **Perf specs flake when run in parallel with each other** (two headed GPU
  contexts), and under load the build specs can time out clicking a button
  that is demonstrably clickable when the machine is idle. Cheap fix: move
  `m1-perf`/`m8-perf` into a dedicated Playwright project with `workers: 1` /
  `fullyParallel: false`.
- **Lighthouse mobile score is 0.34** (desktop 0.97): the synchronous recast
  WASM navmesh boot dominates TBT under 4× CPU throttle. Real fix below
  (worker navmesh); acceptable for a desktop-first game meanwhile.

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
