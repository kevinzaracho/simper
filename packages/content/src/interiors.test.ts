import { DOORWAY, WALL_THICKNESS } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { LAYOUT } from './balance'
import { CAREERS } from './careers'
import { HOUSEHOLDS, VILLAGE_POPULATION } from './households'
import { STUDENTS } from './padron'
import {
  HOME_SHELL,
  TOWN_FURNITURE,
  TOWN_PARTITIONS,
  boxOf,
  furnitureIn,
  partitionsIn,
  standingSpot,
  standingSpots,
  stripFor,
} from './interiors'
import type { Box, PartitionWall, RoomCell } from './interiors'
import { OBJECTS } from './objects'
import { VENUE_HEIGHT } from './town'
import { HOUSE_LOTS, VENUE_LOTS, lotById } from './townPlan'

const WALKABLE = new Set(OBJECTS.filter((o) => o.walkable).map((o) => o.id))
const solid = (items: typeof TOWN_FURNITURE) => items.filter((i) => !WALKABLE.has(i.defId))

const overlap = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1e-6 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 1e-6

const shellOf = (id: string) => {
  const lot = lotById(id)!
  return lot.kind === 'home'
    ? { x: lot.x, z: lot.z, ...HOME_SHELL }
    : { x: lot.x, z: lot.z, w: lot.w, d: lot.d }
}

describe('village interiors', () => {
  it('furnishes every house and every venue', () => {
    for (const lot of [...HOUSE_LOTS, ...VENUE_LOTS]) {
      expect(furnitureIn(lot.id).length, `${lot.label} is an empty shell`).toBeGreaterThan(0)
    }
  })

  it('gives every resident a bed and a chair', () => {
    for (const house of HOUSEHOLDS) {
      const items = furnitureIn(house.lotId)
      const beds = items.filter((i) => i.defId.startsWith('bed-')).length
      const chairs = items.filter((i) => i.defId.startsWith('chair-')).length
      expect(beds, `${house.lotId} sleeps ${house.size}`).toBeGreaterThanOrEqual(house.size)
      expect(chairs, `${house.lotId} seats ${house.size}`).toBeGreaterThanOrEqual(
        Math.min(house.size, 4),
      )
    }
  })

  it('gives every house a kitchen, a bathroom and a table', () => {
    for (const house of HOUSEHOLDS) {
      const ids = furnitureIn(house.lotId).map((i) => i.defId)
      for (const need of ['fridge-', 'stove-', 'toilet-', 'shower-', 'table-']) {
        expect(ids.some((id) => id.startsWith(need)), `${house.lotId} has no ${need}`).toBe(true)
      }
    }
  })

  /**
   * The owner's rule, and he is right: "cómo un aserradero no va a tener un
   * baño". Before this, no workplace in the village had one. It is not
   * decoration — `tickShift` hands the tick back to autonomy whenever a
   * worker's needs drop, and autonomy can only act if the building holds
   * something to act on. A workshop with no lavatory is a nine-hour shift you
   * cannot survive without walking home.
   */
  it('gives every building in the village a lavatory and a washbasin', () => {
    for (const lot of VENUE_LOTS) {
      const ids = furnitureIn(lot.id).map((i) => i.defId)
      expect(ids.some((id) => id.startsWith('toilet-')), `${lot.label} has no toilet`).toBe(true)
      expect(ids.some((id) => id.startsWith('sink-')), `${lot.label} has no sink`).toBe(true)
    }
  })

  /**
   * A shift is a loop over `CareerDef.stations`, and `freeStation` only ever
   * looks *inside the workplace*. A career naming a tool its building does not
   * contain is a career whose holder walks in, finds nothing to do, and stands
   * there — which is the bug this whole stage exists to kill, one level up.
   */
  it('puts every trade the tools its career sends it to use', () => {
    for (const career of CAREERS) {
      if (!career.workplaceId || !career.stations?.length) continue
      const ids = new Set(furnitureIn(career.workplaceId).map((i) => i.defId))
      const missing = career.stations.filter((s) => !ids.has(s))
      expect(missing, `${career.name} has nowhere to ${missing.join(' / ')}`).toEqual([])
    }
  })

  it('seats the class at its own desks rather than on the doorstep', () => {
    const desks = furnitureIn('venue-school').filter((i) => i.defId === 'pupil-desk')
    // the padrón's children, all of whom turn up at once at eight o'clock
    expect(desks.length, 'the classroom cannot seat the village').toBeGreaterThanOrEqual(
      STUDENTS.length,
    )
  })

  it('keeps every piece inside its own walls', () => {
    for (const item of TOWN_FURNITURE) {
      const shell = shellOf(item.building)
      const box = boxOf(item.defId, item.x, item.z, item.rotation)
      expect(
        Math.abs(box.x - shell.x) + box.w / 2,
        `${item.defId} sticks out of ${item.building}`,
      ).toBeLessThanOrEqual(shell.w / 2 + 1e-6)
      expect(
        Math.abs(box.z - shell.z) + box.d / 2,
        `${item.defId} sticks out of ${item.building}`,
      ).toBeLessThanOrEqual(shell.d / 2 + 1e-6)
    }
  })

  /**
   * Quadratic over every piece in the village, and the village grew.
   *
   * The budget is not the assertion's — it is the module import's. Building
   * `TOWN_FURNITURE` is a placement scan per piece, and F3 roughly doubled
   * the pieces, which took a cold import from ~1 s to ~4.5 s alone and past
   * five under Turbo's parallel load. If this starts failing again, look at
   * the *import* time in the vitest summary before touching the assertion:
   * a slow generator is a real regression, a slow host is not.
   */
  it('never puts two things in the same place', { timeout: 60_000 }, () => {
    const byBuilding = new Map<string, typeof TOWN_FURNITURE>()
    for (const item of TOWN_FURNITURE) {
      byBuilding.set(item.building, [...(byBuilding.get(item.building) ?? []), item])
    }
    for (const [building, items] of byBuilding) {
      const boxes = solid(items).map((i) => ({ i, b: boxOf(i.defId, i.x, i.z, i.rotation) }))
      for (let a = 0; a < boxes.length; a++) {
        for (let b = a + 1; b < boxes.length; b++) {
          expect(
            overlap(boxes[a]!.b, boxes[b]!.b),
            `${boxes[a]!.i.defId} runs through ${boxes[b]!.i.defId} in ${building}`,
          ).toBe(false)
        }
      }
    }
  })

  it('leaves standing room in front of everything you use standing up', () => {
    const standing = ['fridge-', 'stove-', 'sink-', 'counter-', 'shower-', 'wardrobe-']
    for (const item of TOWN_FURNITURE) {
      if (!standing.some((p) => item.defId.startsWith(p))) continue
      const spot = standingSpot(item.defId, item.x, item.z, item.rotation)
      const shell = shellOf(item.building)
      expect(
        Math.abs(spot.x - shell.x) <= shell.w / 2 && Math.abs(spot.z - shell.z) <= shell.d / 2,
        `you cannot stand at the ${item.defId} in ${item.building}`,
      ).toBe(true)
      const others = solid(furnitureIn(item.building)).filter((o) => o !== item)
      for (const other of others) {
        const box = boxOf(other.defId, other.x, other.z, other.rotation)
        expect(
          Math.abs(spot.x - box.x) < box.w / 2 && Math.abs(spot.z - box.z) < box.d / 2,
          `the ${other.defId} blocks the ${item.defId} in ${item.building}`,
        ).toBe(false)
      }
    }
  })

  /**
   * The bed in the wall, and the general rule it broke.
   *
   * A bed is got into from the side — `bed-basic` says `{x: 1.15, z: 0.3}` —
   * and the generator was checking the aisle in front of it instead. Eight
   * houses came out with a bed whose sleeper stood 0.35 m inside the back
   * plaster, off the navmesh: `bed-basic-cheap` at z 33.25 in a shell whose
   * wall face is 32.90 put them at 32.10. Autonomy picked the nearest free bed,
   * could not path to it, dropped the action and queued the same walk again on
   * the next tick — 29,116 `no-path` failures in eight sim-hours, all `sleep`.
   *
   * So this asserts the general thing rather than the bed: **every** stand spot
   * of **every** piece in **every** building is on floor a sim can reach —
   * inside the plaster, and never inside a partition.
   */
  it('puts every stand spot on the floor and not in a wall', () => {
    const PLASTER = WALL_THICKNESS / 2
    for (const item of TOWN_FURNITURE) {
      const shell = shellOf(item.building)
      const walls = partitionsIn(item.building)
      for (const spot of standingSpots(item.defId, item.x, item.z, item.rotation)) {
        expect(
          Math.abs(spot.x - shell.x) <= shell.w / 2 - PLASTER + 1e-6 &&
            Math.abs(spot.z - shell.z) <= shell.d / 2 - PLASTER + 1e-6,
          `you would stand in the wall to use the ${item.defId} in ${item.building}`,
        ).toBe(true)
        for (const wall of walls) {
          expect(
            Math.abs(spot.x - wall.x) < wall.w / 2 && Math.abs(spot.z - wall.z) < wall.d / 2,
            `the partition in ${item.building} stands where you use the ${item.defId}`,
          ).toBe(false)
        }
      }
    }
  })

  it('seats every chair facing its table', () => {
    for (const lot of [...HOUSE_LOTS, ...VENUE_LOTS]) {
      const items = furnitureIn(lot.id)
      const tables = items.filter(
        (i) => i.defId.startsWith('table-') || i.defId.startsWith('desk'),
      )
      for (const chair of items.filter((i) => i.defId.startsWith('chair-'))) {
        const dir = [
          { x: 0, z: 1 },
          { x: 1, z: 0 },
          { x: 0, z: -1 },
          { x: -1, z: 0 },
        ][chair.rotation % 4]!
        const looksAt = tables.some((t) => {
          const to = { x: t.x - chair.x, z: t.z - chair.z }
          const distance = Math.hypot(to.x, to.z)
          return distance < 2 && (to.x * dir.x + to.z * dir.z) / distance > 0.7
        })
        expect(looksAt, `a chair in ${lot.label} has its back to the table`).toBe(true)
      }
    }
  })

  it('houses the whole village', () => {
    expect(VILLAGE_POPULATION).toBeGreaterThanOrEqual(45)
    expect(VILLAGE_POPULATION).toBeLessThanOrEqual(56)
    expect(HOUSEHOLDS.length).toBe(HOUSE_LOTS.length)
  })
})

// ── the partitions ─────────────────────────────────────────────────────────

/** Do two footprints share any ground? */
const hits = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1e-6 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 1e-6

/** The cell's own doorway, from the middle of the room out into the hall. */
const doorwayOf = (cell: RoomCell): Box => {
  const acrossZ = Math.abs(cell.door.z - cell.inner.z) > Math.abs(cell.door.x - cell.inner.x)
  const span = DOORWAY - 0.1
  const reach = acrossZ
    ? Math.abs(cell.door.z - cell.inner.z)
    : Math.abs(cell.door.x - cell.inner.x)
  return acrossZ
    ? { x: cell.inner.x, z: (cell.inner.z + cell.door.z) / 2, w: span, d: reach }
    : { x: (cell.inner.x + cell.door.x) / 2, z: cell.inner.z, w: reach, d: span }
}

/**
 * A room you cannot walk into is worse than no room.
 *
 * The owner's bug was a toilet and a basin standing in the corner of the
 * classroom, in full view of twenty desks. The fix is real walls — and the way
 * real walls go wrong is that somebody squeezes in one more cell until the
 * doorway is a slot nobody fits through, or lays a wall across the front door.
 * These hold the geometry to the promise: every cell is enterable **by
 * construction**, and the strip never reaches the way in.
 */
describe('the service strip', () => {
  const strips = VENUE_LOTS.map((lot) => ({ lot, strip: stripFor(lot) }))

  /**
   * The census, measured on the plan as it stands (cells = lavatories plus the
   * staff room). Left here as a record rather than as an assertion, because the
   * allocator is free to move a lot and these follow the floor plan:
   *
   *   chapel 12×15 2 · office 16×11 2 · school 22×13 **4** · first-aid 12×9 2
   *   police 12×9 2 · fuel 18×13 2 · canteen 17×11 **3** · fire 11×14 2
   *   store 14×10 2 · club 18×12 2 · dairy 16×22 2 · sawmill 20×14 2
   *   brickworks 16×12 2
   */
  it('divides every venue into rooms', () => {
    for (const { lot, strip } of strips) {
      expect(strip.cells.length, `${lot.label} is still one open room`).toBeGreaterThanOrEqual(1)
    }
    // the school is the building the owner complained about, and the one whose
    // 22 m far wall makes more than one lavatory physically possible
    const school = strips.find(({ lot }) => lot.id === 'venue-school')!.strip
    expect(
      school.cells.filter((c) => c.kind === 'lavatory').length,
      'the school still has one bog for twenty children',
    ).toBeGreaterThanOrEqual(2)
  })

  it('gives every cell a doorway wide enough to walk through', () => {
    for (const { lot, strip } of strips) {
      for (const cell of strip.cells) {
        const doorway = doorwayOf(cell)
        for (const wall of strip.walls) {
          expect(
            hits(doorway, wall),
            `a wall in ${lot.label} closes the way into its ${cell.kind}`,
          ).toBe(false)
        }
      }
    }
  })

  it('never emits a cell too short to hold a doorway and its piers', () => {
    for (const { lot, strip } of strips) {
      for (const cell of strip.cells) {
        const run = Math.max(cell.inner.w, cell.inner.d)
        expect(run, `a ${cell.kind} in ${lot.label} is narrower than its own door`).toBeGreaterThanOrEqual(
          DOORWAY + 2 * LAYOUT.minPier - 1e-6,
        )
      }
    }
  })

  it('leaves the way in clear', () => {
    for (const { lot, strip } of strips) {
      // straight in from the front door, as far as the middle of the building
      const dx = lot.door.x - lot.x
      const dz = lot.door.z - lot.z
      const alongZ = Math.abs(dz) / (lot.d / 2) >= Math.abs(dx) / (lot.w / 2)
      const corridor: Box = alongZ
        ? { x: lot.x, z: lot.z + Math.sign(dz) * (lot.d / 4), w: DOORWAY, d: lot.d / 2 }
        : { x: lot.x + Math.sign(dx) * (lot.w / 4), z: lot.z, w: lot.w / 2, d: DOORWAY }
      for (const wall of strip.walls) {
        expect(hits(corridor, wall), `a wall in ${lot.label} stands across its front door`).toBe(
          false,
        )
      }
    }
  })

  it('keeps every wall inside the building it divides', () => {
    for (const { lot, strip } of strips) {
      for (const wall of strip.walls) {
        expect(
          Math.abs(wall.x - lot.x) + wall.w / 2,
          `a wall sticks out of ${lot.label}`,
        ).toBeLessThanOrEqual(lot.w / 2 + 1e-6)
        expect(
          Math.abs(wall.z - lot.z) + wall.d / 2,
          `a wall sticks out of ${lot.label}`,
        ).toBeLessThanOrEqual(lot.d / 2 + 1e-6)
      }
    }
  })

  it('builds walls the navmesh can see, as tall as the shell they divide', () => {
    // GOTCHAS: the town mesh voxelises at cs 0.35, so anything much thinner
    // than this exists in the data and not on the mesh
    expect(LAYOUT.wallHeight, 'a partition shorter than its shell is a wall with a gap over it').toBe(
      VENUE_HEIGHT,
    )
    for (const wall of TOWN_PARTITIONS) {
      // one axis is exactly the shell's own thickness — thinner than that and
      // the wall exists in the data and not on the mesh
      const slab =
        Math.abs(wall.w - WALL_THICKNESS) < 1e-6 || Math.abs(wall.d - WALL_THICKNESS) < 1e-6
      expect(slab, 'a partition the mesh would let a sim walk through').toBe(true)
      // and a pier narrower than this is a seam rather than a wall
      expect(Math.min(wall.w, wall.d)).toBeGreaterThanOrEqual(LAYOUT.minPier - 1e-6)
      expect(wall.h).toBe(VENUE_HEIGHT)
    }
  })

  /**
   * The owner's bug, stated as a test.
   *
   * "está el inodoro y una bacha ahí en una esquinita, sin paredes sin
   * puerta!!!" — the toilet stood 0.8 m from the east wall of the classroom, in
   * the open, twenty desks away and in full view of all of them. A toilet is
   * now inside a room or it is a bug.
   */
  it('puts every lavatory in a room and not in a corner of the hall', () => {
    for (const { lot, strip } of strips) {
      if (strip.cells.length === 0) continue
      for (const item of furnitureIn(lot.id).filter((i) => i.defId.startsWith('toilet-'))) {
        const box = boxOf(item.defId, item.x, item.z, item.rotation)
        const housed = strip.cells.some(
          (cell) =>
            Math.abs(box.x - cell.inner.x) + box.w / 2 <= cell.inner.w / 2 + 1e-6 &&
            Math.abs(box.z - cell.inner.z) + box.d / 2 <= cell.inner.d / 2 + 1e-6,
        )
        expect(housed, `the toilet in ${lot.label} is standing in the open`).toBe(true)
      }
      const inCells = furnitureIn(lot.id).filter(
        (i) =>
          i.defId.startsWith('sink-') &&
          strip.cells.some(
            (cell) =>
              Math.abs(i.x - cell.inner.x) <= cell.inner.w / 2 &&
              Math.abs(i.z - cell.inner.z) <= cell.inner.d / 2,
          ),
      )
      expect(inCells.length, `nothing to wash your hands in in ${lot.label}`).toBeGreaterThan(0)
    }
  })

  it('never puts a piece of furniture inside a wall', () => {
    for (const lot of VENUE_LOTS) {
      const walls = partitionsIn(lot.id)
      for (const item of furnitureIn(lot.id)) {
        const box = boxOf(item.defId, item.x, item.z, item.rotation)
        for (const wall of walls) {
          expect(hits(box, wall), `the ${item.defId} in ${lot.label} is inside a wall`).toBe(false)
        }
      }
    }
  })

  it('leaves every cell door clear of the hall furniture', () => {
    for (const { lot, strip } of strips) {
      for (const cell of strip.cells) {
        for (const item of furnitureIn(lot.id)) {
          const box = boxOf(item.defId, item.x, item.z, item.rotation)
          // pieces in the cell itself sit behind the doorway, not in it
          const inCell =
            Math.abs(item.x - cell.inner.x) <= cell.inner.w / 2 &&
            Math.abs(item.z - cell.inner.z) <= cell.inner.d / 2
          if (inCell) continue
          expect(
            hits(box, cell.approach),
            `the ${item.defId} in ${lot.label} blocks the way into its ${cell.kind}`,
          ).toBe(false)
        }
      }
    }
  })

  it('accounts for every wall it built', () => {
    const counted = VENUE_LOTS.reduce(
      (n, lot) => n + partitionsIn(lot.id).length,
      0,
    )
    expect(counted).toBe(TOWN_PARTITIONS.length)
    expect(TOWN_PARTITIONS.length).toBeGreaterThan(0)
    const stray: PartitionWall[] = TOWN_PARTITIONS.filter(
      (w) => !VENUE_LOTS.some((lot) => lot.id === w.building),
    )
    expect(stray).toEqual([])
  })
})
