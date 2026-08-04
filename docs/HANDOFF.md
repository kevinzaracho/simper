# HANDOFF — to the next session

Updated: 2026-08-05.

## The village rebuild — E0 to E6 and E9 are on main

Seven of the twelve stages have landed. **E7, E8, E10 and E11 have not been
started**; nothing about them is written except the plan in BACKLOG.md.

A third play-testing pass opened a much larger front: the houses were empty
shells, every commercial building showed the same blank board, the neighbours
had no bed to sleep in, and one of them had a car parked inside the canteen.
The agreed answer is a twelve-stage plan of work, listed in BACKLOG.md. Four
stages have landed:

- **E0 `9b0a805`** — save schema v2. An old save keeps its sims, needs,
  memories, relationships and money; the old town is dropped and a banner says
  so. `wasReplanned()` is what the UI reads.
- **E1 `a9fcd0b`** — `packages/content/src/townPlan.ts` is now the source of
  truth for the map: it allocates 36 lots along eight named streets, derives
  every door, kerb and parking spot, and throws on import if two things
  overlap. Eleven invariants are tested, including "no parking spot inside a
  building" — the bug that put the car in the canteen.
- **E2 `b8aafd2`** — all fifteen places have a definition and their own sign.
  Seven of twelve had none at all and fell through to the fallback box: the
  flat grey rectangle the owner saw outside every door.
- **E3** — `interiors.ts` furnishes all 33 buildings from their own walls: 471
  pieces, a bed and a seat at the table for each of the 51 residents, a
  kitchen, a bathroom, a television with the sofa placed by reading the line
  between them, and decoration. Nothing is hand-placed; a required piece that
  will not fit throws rather than shipping a house with no bed.

- **E4** — the padrón: 51 residents with age, household and occupation, dealt
  from `households.ts`. One `Resident` component rather than an `Age` and a
  `Student`. It also caught a live bug from E1: two careers still reported to
  `venue-office` and `venue-hospital`, which the new plan had renamed.
- **E5** — the school day. Children walk to class between 08:00 and 13:00;
  adults do not. Three parking bugs fell out on the way.
- **E6** — a meal is a thing now. Cooking leaves a plate in the cook's hands,
  they carry it to a table, sit down, and eat a mouthful at a time. `Carrying`
  in core; `produces` / `requiresCarried` on an interaction. The player's own
  house finally has a table and two chairs.
- **E9** — buy mode: R turns the ghost immediately, and the sell popup offers
  "Reubicar" — lift, follow the cursor, R to turn, click to set down, Escape to
  put it back.

**Next is E7** (volunteer firefighters as a second role over a day job), then
E8 (animation: articulated limbs, per-action clips, held props — the plate in
hand belongs there), E10 (the player's own timetable: village jobs with real
hours, studying, a schedule panel) and E11 (performance — see below — sound,
i18n, docs).

**Performance is the one number going the wrong way.** 52 sims took the town
view from ~55 fps to 33. Nothing has been done about it; the obvious first move
is not ticking sims nobody can see.

**Where the project stands.** SIMPER shipped its 13 planned milestones as
v1.0.0. Everything since has come from the owner play-testing it and finding
that the game _worked_ but did not _feel_ like a place. Two long passes have
landed on `main`: the first fixed the camera, the world and the day/night
cycle (`75930d2..381e800`); the second, below, closed out every remaining item
on the owner's list.

**The owner's request list is empty.** That was the goal, and it is met. What
it took, in the order it landed:

1. **`e785b4f` — i18n, properly.** Six panels never called the translator at
   all, so half the Spanish build stayed English regardless of what was in the
   dictionary. Three kinds of string needed a shape change rather than a
   dictionary entry: memories (built in core as finished sentences), catalogue
   variant names (concatenated — 78 names for 26 objects, with the adjective
   in the English place), and menu labels built the same way. Three tests keep
   it honest: every literal handed to `t()` exists, every component that
   renders words is wired to the translator, and no bare words sit in the JSX
   (parsed with the TypeScript parser — a regex cannot tell markup from an
   arrow function, and reports half the codebase).
2. **`871553c` — simultaneous actions, automatically.** Picking "Watch TV" on
   your feet finds a seat, walks there, sits, and switches the set on. Two
   live bugs surfaced while wiring it: a companion action skipped the
   utilities check entirely, and applied per-minute needs but no skills,
   moodlets or completion. Both paths share the effect functions now. Same
   commit: a cue when an action starts, a loop while it runs, a cue when it
   ends, so the whole catalogue makes noise.
3. **`dfc0e0f` — residents with lives.** Ten of them in eight houses, nine
   holding jobs that staff the clinic, school, fire station, police station,
   diner and offices. Careers name their workplace, so the streets empty
   around nine and refill from four. Neighbours duck home when a need drops
   rather than moving into the player's kitchen.
4. **`05753b7` — real traffic.** One car per household, parked outside its own
   door. Long trips are driven; cars park where they arrive, and never two in
   the same space.
5. **`72c8d14` — emergencies.** Fires and injuries, with crews and medics who
   turn out, work the scene in parallel and clear it. Flames, smoke, a pulsing
   medical marker, and an alert banner that takes the camera there.
6. **`d990a48` — buildings you can walk into.** Shells with a doorway instead
   of solid boxes, furnished, with the wall toggle applying town-wide.

Three wallet bugs of one family fell out along the way, none of them findable
before NPCs had jobs and the town had public furniture: a neighbour's wage, an
NPC officer's duty pay, and every meal a neighbour ate from a public fridge
were all charged to the player. Income and costs are household-scoped now.

**What to do first.** Nothing is outstanding from the owner. `docs/BACKLOG.md`
holds only engineering work nobody has asked for — pick from P1 if you want
something concrete, or ask what they want next. If you add content, expect the
coverage tests to fail until it is translated and given a sound; that is
deliberate.

**Top traps** (full list in GOTCHAS.md):

1. **Nav obstacles are solid boxes**, so recast generates walkable polygons on
   _top_ of them — water surfaces, every roof. Proximity to the navmesh is not
   reachability; use `findPath`.
2. **`placeObject` takes `null`, not `undefined`, for public property.** A
   default parameter treats an explicit `undefined` as "not supplied".
3. **Saves serialize ECS components by NAME** — still the biggest landmine.
   New components (`Guest`, `Emergency`, `Injured`) are the save-safe way to
   add state.
4. **Anything that earns or spends must be household-scoped.** `this.funds` is
   the player's wallet and there is exactly one of them. Three separate bugs
   have now been this same mistake.
5. **A building's walls come from `buildingShell` in core**, called by both the
   navmesh and the renderer. Computing them twice gives you a doorway drawn
   open and blocked on the mesh.
6. **Verify like a player.** Headless green is not done. Every commit above was
   confirmed in a real browser, and several were wrong first time in ways only
   a screenshot revealed: the fire's smoke read as a dark triangle glued to the
   roof, and cutting every wall in town by default turned the place into a
   floor plan with roads on it.
