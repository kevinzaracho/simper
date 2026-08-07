import { describe, expect, it } from 'vitest'
import { PARKING } from './balance'
import {
  ARROYO,
  FENCE_THICKNESS,
  HOUSE_LOTS,
  LOTS,
  PARKING_SLOTS,
  PLAYER_FENCE,
  PLAYER_GATE,
  PLAYER_GROUND,
  PLAYER_LOT,
  PLAYER_PATH_X,
  ROAD_GRAPH,
  STREETS,
  TOWN_EXTENT,
  VENUE_LOTS,
  parkingSlotFor,
} from './townPlan'

/**
 * The plan's invariants.
 *
 * A hand-drawn version of this town had ten collisions in twenty-three
 * buildings — a school in the lake, offices in the river, a cemetery across an
 * avenue, four houses on the tarmac. None of it was visible while typing the
 * coordinates and all of it was obvious the moment something measured them.
 * These are that measurement, kept.
 */

interface Rect {
  x1: number
  x2: number
  z1: number
  z2: number
}
const rectOf = (b: { x: number; z: number; w: number; d: number }): Rect => ({
  x1: b.x - b.w / 2,
  x2: b.x + b.w / 2,
  z1: b.z - b.d / 2,
  z2: b.z + b.d / 2,
})
const overlap = (a: Rect, b: Rect) => ({
  x: Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1),
  z: Math.min(a.z2, b.z2) - Math.max(a.z1, b.z1),
})
const hits = (a: Rect, b: Rect) => {
  const o = overlap(a, b)
  return o.x > 0.01 && o.z > 0.01
}

const streetRects = STREETS.map((s) =>
  s.x !== undefined
    ? { tag: s.name, x1: s.x - s.w / 2, x2: s.x + s.w / 2, z1: s.from, z2: s.to }
    : { tag: s.name, x1: s.from, x2: s.to, z1: s.z! - s.w / 2, z2: s.z! + s.w / 2 },
)

const toSegment = (p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const vx = b.x - a.x
  const vz = b.z - a.z
  const len2 = vx * vx + vz * vz
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / len2))
  return Math.hypot(p.x - (a.x + t * vx), p.z - (a.z + t * vz))
}

describe('parking', () => {
  // same story as interiors.test.ts: the budget is the import's, not the test's
  it('never hands two houses the same space', { timeout: 60_000 }, async () => {
    const { TOWN, npcParkingSpots } = await import('./town')
    const spots = npcParkingSpots(TOWN)
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const a = spots[i]!
        const b = spots[j]!
        expect(
          Math.hypot(a.x - b.x, a.z - b.z),
          `${TOWN.npcHomes[i]!.id} and ${TOWN.npcHomes[j]!.id} park inside each other`,
          // a hatchback is 4.2 m long, so the old 3.5 m bar passed on two cars
          // overlapping by seventy centimetres
        ).toBeGreaterThanOrEqual(PARKING.slotPitch - 0.01)
      }
    }
  })

  it('gives the village a street full of spaces', () => {
    expect(PARKING_SLOTS.length).toBeGreaterThan(40)
    for (const street of STREETS) {
      expect(
        PARKING_SLOTS.some((s) => s.street === street.name),
        `no room to park anywhere on ${street.name}`,
      ).toBe(true)
    }
  })

  it('never parks a car on a doorstep', () => {
    // the owner's complaint, stated as an invariant: two cars measured 0.00 m
    // from a venue door before the table existed
    const bad: string[] = []
    for (const slot of PARKING_SLOTS) {
      for (const lot of LOTS) {
        const toDoor = Math.hypot(slot.x - lot.door.x, slot.z - lot.door.z)
        if (toDoor < PARKING.doorClear) {
          bad.push(`espacio en ${slot.street} a ${toDoor.toFixed(2)} m de la puerta de ${lot.label}`)
        }
        if (lot.kerb && toSegment(slot, lot.door, lot.kerb) < PARKING.pathClear) {
          bad.push(`espacio en ${slot.street} sobre la vereda de ${lot.label}`)
        }
      }
    }
    expect(bad, bad.join(' | ')).toEqual([])
  })

  it('gives every parking spot clear ground', () => {
    // the bug that put a neighbour's car inside the diner
    const bad: string[] = []
    for (const slot of PARKING_SLOTS) {
      const car = {
        x: slot.x,
        z: slot.z,
        w: slot.rotation === 0 ? PARKING.carWidth : PARKING.carLength,
        d: slot.rotation === 0 ? PARKING.carLength : PARKING.carWidth,
      }
      for (const other of LOTS) {
        if (hits(rectOf(car), rectOf(other))) bad.push(`un auto en ${slot.street} está en ${other.label}`)
      }
    }
    expect(bad, bad.join(' | ')).toEqual([])
  })

  it('points every parked car along its street', () => {
    // rotation 0 runs the car's long axis along z, which is broadside on an
    // east–west street: every car on Calle Alvear used to sit across it
    const bad: string[] = []
    for (const slot of PARKING_SLOTS) {
      const street = STREETS.find((s) => s.name === slot.street)!
      const want = street.x !== undefined ? 0 : 1
      if (slot.rotation !== want) bad.push(`${slot.street}: rotación ${slot.rotation}`)
    }
    expect(bad, bad.join(' | ')).toEqual([])
  })

  it('gives every house a space outside its own frontage', () => {
    const bad: string[] = []
    for (const lot of HOUSE_LOTS) {
      const slot = parkingSlotFor(lot.id)
      if (!slot) {
        bad.push(`${lot.label} no tiene dónde estacionar`)
        continue
      }
      const gap = Math.hypot(slot.x - lot.kerb!.x, slot.z - lot.kerb!.z)
      if (gap > 12) bad.push(`${lot.label} estaciona a ${gap.toFixed(1)} m de su propio cordón`)
      if (slot.street !== lot.street) bad.push(`${lot.label} estaciona en otra calle`)
    }
    expect(bad, bad.join(' | ')).toEqual([])
  })
})

describe("the player's boundary", () => {
  /**
   * Sample the whole property line and ask, at each metre, whether a hedge
   * stands there. Exactly one stretch may be open, and it has to be the gate.
   */
  const solidAt = (x: number, z: number): boolean =>
    PLAYER_FENCE.some(
      (f) => Math.abs(x - f.x) <= f.w / 2 + 0.01 && Math.abs(z - f.z) <= f.d / 2 + 0.01,
    )

  it('closes the whole boundary except at the gate', () => {
    const open: string[] = []
    for (let x = PLAYER_LOT.x1; x <= PLAYER_LOT.x2; x += 0.25) {
      for (const z of [PLAYER_LOT.z1, PLAYER_LOT.z2]) {
        const inGate = z === PLAYER_LOT.z2 && Math.abs(x - PLAYER_GATE.x) < PLAYER_GATE.width / 2
        if (solidAt(x, z) === inGate) {
          open.push(`(${x.toFixed(2)}, ${z}) ${inGate ? 'has a hedge across the gate' : 'is open'}`)
        }
      }
    }
    for (let z = PLAYER_LOT.z1; z <= PLAYER_LOT.z2; z += 0.25) {
      for (const x of [PLAYER_LOT.x1, PLAYER_LOT.x2]) {
        if (!solidAt(x, z)) open.push(`(${x}, ${z.toFixed(2)}) is open`)
      }
    }
    expect(open, open.slice(0, 8).join(' | ')).toEqual([])
  })

  it('puts the gate on the front door and the front path', () => {
    expect(PLAYER_GATE.x).toBe(PLAYER_PATH_X)
    expect(PLAYER_GATE.z).toBe(PLAYER_LOT.z2)
    // wide enough that two sims pass through it once recast has eroded a cell
    // off each jamb — the same reason a doorway is 2.6 m
    expect(PLAYER_GATE.width - 2 * 0.35).toBeGreaterThan(2)
  })

  it('keeps the garden in front of the house and short of the kerb', () => {
    expect(PLAYER_LOT.z2).toBeGreaterThan(PLAYER_GROUND.z2)
    const car = PARKING_SLOTS.filter((s) => s.street === 'Calle Sarmiento')
    expect(car.length).toBeGreaterThan(0)
    for (const slot of car) {
      const front = slot.z - PARKING.carWidth / 2
      if (slot.x < PLAYER_LOT.x1 || slot.x > PLAYER_LOT.x2) continue
      expect(front, `a car at (${slot.x}, ${slot.z}) stands in the hedge`).toBeGreaterThan(
        PLAYER_LOT.z2 + FENCE_THICKNESS / 2,
      )
    }
  })

  it('is thick enough for the navmesh to believe in', () => {
    // the town mesh voxelises at cs 0.35 and then erodes a cell: a boundary
    // thinner than a wall exists in the data and not on the mesh
    for (const run of PLAYER_FENCE) {
      expect(Math.min(run.w, run.d)).toBeGreaterThanOrEqual(0.9)
      expect(run.h).toBeGreaterThan(0.5)
    }
  })
})

describe('the town plan', () => {
  it('places a village worth of lots', () => {
    expect(LOTS.length).toBeGreaterThan(30)
    expect(HOUSE_LOTS.length).toBeGreaterThanOrEqual(16)
    expect(VENUE_LOTS.length).toBeGreaterThanOrEqual(12)
  })

  it('never puts a lot on a carriageway', () => {
    const bad: string[] = []
    for (const lot of LOTS) {
      for (const s of streetRects) {
        if (hits(rectOf(lot), s)) bad.push(`${lot.label} invade ${s.tag}`)
      }
    }
    expect(bad, bad.join(' | ')).toEqual([])
  })

  it('never puts a lot in the water', () => {
    const water = {
      x1: ARROYO.x - ARROYO.w / 2,
      x2: ARROYO.x + ARROYO.w / 2,
      z1: -TOWN_EXTENT,
      z2: TOWN_EXTENT,
    }
    const bad = LOTS.filter((l) => hits(rectOf(l), water)).map((l) => l.label)
    expect(bad, bad.join(' | ')).toEqual([])
  })

  it('never overlaps two lots', () => {
    const bad: string[] = []
    for (let i = 0; i < LOTS.length; i++) {
      for (let j = i + 1; j < LOTS.length; j++) {
        if (hits(rectOf(LOTS[i]!), rectOf(LOTS[j]!))) {
          bad.push(`${LOTS[i]!.label} + ${LOTS[j]!.label}`)
        }
      }
    }
    expect(bad, bad.join(' | ')).toEqual([])
  })

  it('leaves the player their own ground', () => {
    const bad = LOTS.filter((l) => hits(rectOf(l), PLAYER_GROUND)).map((l) => l.label)
    expect(bad, bad.join(' | ')).toEqual([])
  })

  it('faces every door at the street that addresses it', () => {
    const bad: string[] = []
    for (const lot of LOTS) {
      if (!lot.kerb) continue
      const toKerb = Math.hypot(lot.door.x - lot.kerb.x, lot.door.z - lot.kerb.z)
      // the point diametrically opposite the door, same distance from centre
      const back = { x: lot.x - (lot.door.x - lot.x), z: lot.z - (lot.door.z - lot.z) }
      const backToKerb = Math.hypot(back.x - lot.kerb.x, back.z - lot.kerb.z)
      if (toKerb >= backToKerb) bad.push(`${lot.label} tiene la puerta al fondo`)
    }
    expect(bad, bad.join(' | ')).toEqual([])
  })

  it('keeps every kerb clear of the buildings', () => {
    // the bug that put a neighbour's car inside the diner
    const bad: string[] = []
    for (const lot of LOTS) {
      if (!lot.kerb) continue
      const car = { x: lot.kerb.x, z: lot.kerb.z, w: 4.4, d: 2.2 }
      for (const other of LOTS) {
        if (hits(rectOf(car), rectOf(other))) bad.push(`el auto de ${lot.label} está en ${other.label}`)
      }
    }
    expect(bad, bad.join(' | ')).toEqual([])
  })

  it('keeps every lot inside the world', () => {
    const bad = LOTS.filter((l) => {
      const r = rectOf(l)
      return (
        Math.abs(r.x1) > TOWN_EXTENT ||
        Math.abs(r.x2) > TOWN_EXTENT ||
        Math.abs(r.z1) > TOWN_EXTENT ||
        Math.abs(r.z2) > TOWN_EXTENT
      )
    }).map((l) => l.label)
    expect(bad, bad.join(' | ')).toEqual([])
  })

  it('runs the route right across the map', () => {
    const route = STREETS.find((s) => s.route)
    expect(route, 'no hay ruta').toBeDefined()
    expect(route!.from).toBeLessThanOrEqual(-TOWN_EXTENT)
    expect(route!.to).toBeGreaterThanOrEqual(TOWN_EXTENT)
    expect(route!.w, 'la ruta tiene que ser más ancha que una calle').toBeGreaterThan(10)
  })

  it('hangs the village off the route by one avenue', () => {
    const avenue = STREETS.find((s) => s.name === 'Avenida San Martín')!
    const route = STREETS.find((s) => s.route)!
    // the avenue starts at the route and runs south into the village
    expect(avenue.from).toBe(route.z)
  })

  it('builds a connected road graph that reaches every kerb', () => {
    const { nodes, edges } = ROAD_GRAPH
    expect(nodes.length).toBeGreaterThan(20)
    expect(edges.length).toBeGreaterThan(20)

    // flood fill from node 0: a car has to be able to get anywhere
    const near = new Map<number, number[]>()
    for (const [a, b] of edges) {
      near.set(a, [...(near.get(a) ?? []), b])
      near.set(b, [...(near.get(b) ?? []), a])
    }
    const seen = new Set<number>([0])
    const queue = [0]
    while (queue.length > 0) {
      for (const n of near.get(queue.pop()!) ?? []) {
        if (!seen.has(n)) {
          seen.add(n)
          queue.push(n)
        }
      }
    }
    expect(seen.size, `${nodes.length - seen.size} nodos sueltos`).toBe(nodes.length)

    // Every kerb needs a node alongside it. Cars route down the centre line,
    // so the node sits half a carriageway away — what matters is that it is
    // level with the kerb, not on top of it.
    const orphans = LOTS.filter((l) => l.kerb).filter(
      (l) => !nodes.some((n) => Math.hypot(n.x - l.kerb!.x, n.z - l.kerb!.z) < 9),
    )
    expect(orphans.map((l) => l.label), 'sin nodo de calle').toEqual([])
  })
})
