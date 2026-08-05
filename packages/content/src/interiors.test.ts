import { describe, expect, it } from 'vitest'
import { CAREERS } from './careers'
import { HOUSEHOLDS, VILLAGE_POPULATION } from './households'
import { STUDENTS } from './padron'
import { HOME_SHELL, TOWN_FURNITURE, boxOf, furnitureIn, standingSpot } from './interiors'
import { OBJECTS } from './objects'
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
