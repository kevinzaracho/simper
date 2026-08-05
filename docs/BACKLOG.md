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
