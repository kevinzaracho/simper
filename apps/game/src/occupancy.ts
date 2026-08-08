import { Position } from '@simper/core'
import type { SimWorld } from '@simper/core'
import type { TownDefinition } from '@simper/content'

/**
 * Which buildings in the village have somebody in them.
 *
 * `TownView` lights a window after dark, and until this existed it decided
 * which windows from a **stable per-building habit** — a hash of the building's
 * id against an hour-of-night curve, 85 % lit at nine, half at midnight, 15 %
 * before dawn. That looks exactly right and it is a lie: a house is lit whether
 * or not anyone is home, and a village where the lights never track the people
 * is a painting of a village. The whole point of lighting a window is that it
 * is information.
 *
 * So this answers the real question, from where the sims actually are. Two
 * things it is deliberately *not*:
 *
 * - **It is not a filter.** Nothing is drawn or not drawn because of what this
 *   returns; a building nobody is in is still a building with its lights off.
 *   That distinction has cost this project four separate bugs (GOTCHAS —
 *   `atWork`, `dormant`, `driving`) and it is worth restating every time a
 *   game-state fact reaches the renderer.
 * - **It is not a room test.** A footprint is a rectangle and a sim standing on
 *   the doorstep is close enough to count as in — a door anchor sits ~1.5 m off
 *   the face for the navmesh erosion band, so a strict test would leave the
 *   lights off for somebody who is visibly walking in. `PAD` is that band.
 */
const PAD = 1.5

/** The id each building answers to, matching `homeId` in `TownView`. */
const homeIdAt = (home: { id?: string }, i: number): string => home.id ?? `home:${i}`

interface Box {
  id: string
  x1: number
  x2: number
  z1: number
  z2: number
}

/**
 * The village's footprints, built once.
 *
 * `TOWN` is a module constant and this is O(buildings); rebuilding it 6.7 times
 * a second to ask an O(sims × buildings) question would be most of the cost of
 * asking it.
 */
export function occupancyBoxes(town: TownDefinition): Box[] {
  const boxes: Box[] = []
  for (const venue of town.venues) {
    boxes.push({
      id: venue.id,
      x1: venue.x - venue.w / 2 - PAD,
      x2: venue.x + venue.w / 2 + PAD,
      z1: venue.z - venue.d / 2 - PAD,
      z2: venue.z + venue.d / 2 + PAD,
    })
  }
  for (const [i, home] of town.npcHomes.entries()) {
    const w = home.w ?? 8
    const d = home.d ?? 7
    boxes.push({
      id: homeIdAt(home, i),
      x1: home.x - w / 2 - PAD,
      x2: home.x + w / 2 + PAD,
      z1: home.z - d / 2 - PAD,
      z2: home.z + d / 2 + PAD,
    })
  }
  return boxes
}

/**
 * The ids of the buildings with somebody **awake** in them, sorted.
 *
 * Awake, and that word was earned by looking at the picture. The first version
 * counted anybody inside, which is what the prop's name says — and at 03:12 it
 * lit **every house in the village**, because at three in the morning everybody
 * is home. It was true and it looked worse than the hash it replaced, which at
 * least thinned out before dawn. A person lying down does not have the light
 * on: that is the same fact, told properly, and it gives the small hours their
 * two or three lit windows for a reason rather than by a curve.
 *
 * Sorted because the caller runs it through `stable()`, which compares the
 * value it produced last time — and an array whose order wobbles with entity
 * iteration is an array that is never equal to itself, which would re-render
 * the whole village every sync and rebuild the merged glow geometry with it.
 */
export function occupiedBuildings(simWorld: SimWorld, boxes: Box[]): string[] {
  const lit = new Set<string>()
  for (const [entity, pos] of simWorld.world.query(Position)) {
    if (simWorld.getPose(entity) === 'lying') continue
    for (const box of boxes) {
      if (lit.has(box.id)) continue
      if (pos.x >= box.x1 && pos.x <= box.x2 && pos.z >= box.z1 && pos.z <= box.z2) {
        lit.add(box.id)
      }
    }
  }
  return [...lit].sort()
}
