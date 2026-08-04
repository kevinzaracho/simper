# HANDOFF — to the next session

Updated: 2026-08-05.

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
