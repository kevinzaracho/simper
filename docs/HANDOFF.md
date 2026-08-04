# HANDOFF — to the next session

Updated: 2026-08-04.

**Where the project stands.** SIMPER v1.0.0 shipped all 13 planned milestones.
Since then a play-testing pass by the project owner opened a second, much larger
front: the game _worked_ but did not _feel_ right, and a series of camera,
world, simulation and localisation fixes landed on `main`
(`75930d2..e7d4dce`, six commits). `pnpm check` is 20/20 green.

**What the last session did.** Six commits, each browser-verified and covered by
tests. In order:

1. `1346ac7` — camera: ground-anchored pan, WASD driving, a fixed zoom rail with
   hard stops, centre-on-sim and follow lock. World: real horizon, fog rebuilt
   for the ±130 m town, buildings ghost when the player walks inside.
   Interaction: the ground click-catcher now spans the town (was 90×90, so every
   click past the neighbourhood hit nothing), reachability via a real path query,
   contextual cursors. Sim: the mood halo, and `walkSpeed` 7 → 2.6 m/s.
2. `5be8825` — rain was a fixed box at the world origin (invisible anywhere else
   in town) and drawn as ~2 px dots; it now follows the camera and draws as
   streaks. Ground clicks open a "Go here" popup. Rolling autosave.
3. `615487f` — household ownership. Autonomy had no notion of who owned an
   object, and the player's house holds the only furniture in the world, so the
   whole town came to sleep in the player's bed.
4. `ea7547f` — the day/night cycle had three separate discontinuities (linear
   keyframe interpolation, a teleporting sun light, un-eased weather). Also gave
   testkit a realistic vitest timeout; the "flaky" acceptance tests were purely
   the 5 s default.
5. `1b3b7a7` — personal-space separation (sims stacked at identical
   coordinates), wall z-fighting (1.1-long segments on a 1.0 grid), the
   apparently-shifted front door (the path was centred half a metre off it), and
   per-room interior lighting.
6. `e7d4dce` — i18n: English + rioplatense Spanish, keyed on source strings.

**What to do first.** The owner's outstanding request list is large and is now
tracked at the top of docs/BACKLOG.md under "Owner requests". The next item in
the agreed order is **simultaneous actions** (sit _and_ watch TV; cook _and_
talk), which needs a companion-action slot in `ActionQueueData` plus a
concurrency tag on interactions in content. After that: real simulated cars with
parking, NPC daily lives and town institutions, then emergencies.

**Top traps** (full list in GOTCHAS.md, which gained new entries):

1. **Nav obstacles are solid boxes**, so recast generates walkable polygons on
   _top_ of them — water surfaces, every roof. Proximity to the navmesh is not
   reachability; use `findPath`.
2. **`placeObject` takes `null`, not `undefined`, for public property.** A
   default parameter treats an explicit `undefined` as "not supplied".
3. **Saves serialize ECS components by NAME** — unchanged, still the biggest
   landmine. New components (`Guest`) are the save-safe way to add per-sim state.
4. **Verify like a player.** Headless green is not done. Every commit above was
   confirmed against a real browser, and two of them were wrong on the first
   attempt in ways only a screenshot revealed.
