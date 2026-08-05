# HANDOFF — to the next session

Updated: 2026-08-05.

## The village rebuild — all twelve stages have landed

E0 through E11 are on `main`. The plan of work in BACKLOG.md is finished, with
one number still short of its target: see **Performance** below, which is the
only thing anybody needs to pick up.

- **E0 `9b0a805`** — save schema v2. An old save keeps its sims, needs,
  memories, relationships and money; the old town is dropped and a banner says
  so. `wasReplanned()` is what the UI reads.
- **E1 `a9fcd0b`** — `packages/content/src/townPlan.ts` is the source of truth
  for the map: it allocates 36 lots along eight named streets, derives every
  door, kerb and parking spot, and throws on import if two things overlap.
- **E2 `b8aafd2`** — all fifteen places have a definition and their own sign.
- **E3** — `interiors.ts` furnishes all 33 buildings from their own walls: 471
  pieces, a bed and a seat at the table for each of the 51 residents. Nothing
  is hand-placed. **This is also where the frame rate went** — see below.
- **E4** — the padrón: 51 residents with age, household and occupation.
- **E5** — the school day. Children walk to class between 08:00 and 13:00.
- **E6** — a meal is a thing: cook, carry the plate, sit, eat a mouthful at a
  time. `Carrying` in core; `produces` / `requiresCarried` on an interaction.
- **E7 `92d7ed8`** — the volunteer brigade. `Volunteer` is the standing fact
  about a person; `OnCall` is the transient state, and it applies to the paid
  crew too. `crewTarget` is deliberately larger than the payroll, so an
  ordinary fire reaches past it to the neighbours.
- **E8 `7855236`** — elbows, knees and a neck. `getAnimation` returns a posture
  *and* an activity, blended independently, because a sim is nearly always
  doing two things and one pose word can only name one of them.
- **E9** — buy mode: R turns the ghost there and then, and the sell popup
  offers "Reubicar".
- **E10 `2580e2b`** — the player's own week. Five village trades became real
  careers, studying buys the promotion, and `SchedulePanel` shows what claims
  your week and where it does not fit.
- **E11** — performance (below), plus the coverage that comes with new content.

## Performance — measured, improved, still short

**The one number that is not where it should be.** With the whole town in
frame, `m8-perf.spec.ts` wants ≥50 fps.

| state | fps |
| --- | --- |
| before this session | 20 |
| after sim LOD | 23 |
| after culling placed objects | **33** |

**The received wisdom was wrong and cost time.** This file used to say "52 sims
took the town view from ~55 fps to 33", and the recorded next move was "do not
tick sims nobody can see". Measured, the fifty-two neighbours are worth three
frames of it. The weight is E3's furniture: 517 placed objects, and with the
whole map in frame nothing falls outside the frustum, so every wardrobe in
every bedroom was drawn — and drawn again into the shadow map.

Two culls are in, both by distance and both by toggling `visible` inside one
shared `useFrame` rather than by re-rendering:

- `CulledObject` in `apps/game/src/views.tsx`, 46 m.
- The stand-in body in `Character.tsx`, 32 m: three boxes, one shadow, and the
  joint maths is skipped entirely.

**Where to look next, in order.** Nothing below has been tried, and the numbers
above are the baseline to beat:

1. The 33 building shells. They are per-building meshes with `castShadow`;
   merging the static ones into a single geometry is the obvious win, and the
   walls already come from one function (`buildingShell`) so there is one place
   to do it.
2. The directional light's shadow camera is 160×160 m at 2048² — about 8 cm a
   texel across the whole town. Cascades, or simply a tighter box that follows
   the camera, would cut the shadow pass.
3. Only then the sim tick. It has never been shown to matter.

## What is left over

`docs/BACKLOG.md` P1–P3 hold engineering work nobody has asked for. The owner's
request list is empty and the plan of work is done.

**Top traps** (full list in GOTCHAS.md):

1. **Nav obstacles are solid boxes**, so recast generates walkable polygons on
   _top_ of them. Proximity to the navmesh is not reachability; use `findPath`.
2. **`placeObject` takes `null`, not `undefined`, for public property.**
3. **Saves serialize ECS components by NAME** — still the biggest landmine.
   New components (`Volunteer`, `OnCall`, `Carrying`) are the save-safe way to
   add state.
4. **Anything that earns or spends must be household-scoped.** `this.funds` is
   the player's wallet and there is exactly one of them. Four separate bugs
   have now been this same mistake; the volunteer stipend was nearly the fifth.
5. **A building's walls come from `buildingShell` in core**, called by both the
   navmesh and the renderer.
6. **Verify like a player.** Headless green is not done. E8 shipped two bugs
   that only a screenshot could find: the held plate overrode the eating clip,
   and sitting drops the root 0.2 m, which put dinner nine centimetres *inside*
   the tabletop.
7. **Measure before you optimise.** See the table above. The wrong culprit was
   written down here for a fortnight and believed.
