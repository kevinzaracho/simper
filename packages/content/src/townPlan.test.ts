import { describe, expect, it } from 'vitest'
import { PARKING } from './balance'
import { HOME_SHELL } from './interiors'
import {
  ARROYO,
  FENCE_THICKNESS,
  HOUSE_FOOTPRINT,
  HOUSE_LOTS,
  LOTS,
  PARKING_SLOTS,
  PLAYER_FENCE,
  PLAYER_GATE,
  PLAYER_GROUND,
  PLAYER_LOT,
  PLAYER_PATH_X,
  PLOTS,
  ROAD_GRAPH,
  STREETS,
  TOWN_EXTENT,
  VENUE_LOTS,
  lotById,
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

describe('every boundary in the village', () => {
  /**
   * Sample a whole property line and ask, at each quarter metre, whether a
   * boundary stands there. Exactly one stretch may be open, and it has to be
   * the gate.
   *
   * This used to test the player's hedge and nothing else, because the player
   * had the only garden in the village: every other lot in the plan *was* its
   * building. It runs over `PLOTS` now, which is nineteen of them.
   */
  const solidAt = (
    fence: readonly { x: number; z: number; w: number; d: number }[],
    x: number,
    z: number,
  ): boolean =>
    fence.some((f) => Math.abs(x - f.x) <= f.w / 2 + 0.01 && Math.abs(z - f.z) <= f.d / 2 + 0.01)

  it('gives every house a plot, and the player is one of them', () => {
    expect(PLOTS.length).toBe(HOUSE_LOTS.length + 1)
    expect(PLOTS.some((p) => p.id === 'player')).toBe(true)
    for (const lot of HOUSE_LOTS) {
      expect(PLOTS.some((p) => p.id === lot.id), `${lot.label} has no plot`).toBe(true)
    }
  })

  it('closes each one except at its own gate', () => {
    const open: string[] = []
    for (const plot of PLOTS) {
      const { x1, x2, z1, z2 } = plot.rect
      const onGate = (x: number, z: number): boolean =>
        Math.abs(x - plot.gate.x) < plot.gate.width / 2 - 0.01 &&
        Math.abs(z - plot.gate.z) < plot.gate.width / 2 - 0.01 &&
        (Math.abs(x - plot.gate.x) < 0.01 || Math.abs(z - plot.gate.z) < 0.01)
      const check = (x: number, z: number) => {
        const wanted = !onGate(x, z)
        if (solidAt(plot.fence, x, z) !== wanted) {
          open.push(`${plot.id} (${x.toFixed(2)}, ${z.toFixed(2)}) ${wanted ? 'is open' : 'is walled across its gate'}`)
        }
      }
      for (let x = x1; x <= x2; x += 0.25) {
        check(x, z1)
        check(x, z2)
      }
      for (let z = z1; z <= z2; z += 0.25) {
        check(x1, z)
        check(x2, z)
      }
    }
    expect(open, open.slice(0, 8).join(' | ')).toEqual([])
  })

  it('puts every gate on its own front door and front path', () => {
    const bad: string[] = []
    for (const plot of PLOTS) {
      // the gate is a gap in the front run, so it sits on the plot's frontage
      const onFront =
        Math.abs(plot.gate.z - plot.rect.z1) < 0.01 ||
        Math.abs(plot.gate.z - plot.rect.z2) < 0.01 ||
        Math.abs(plot.gate.x - plot.rect.x1) < 0.01 ||
        Math.abs(plot.gate.x - plot.rect.x2) < 0.01
      if (!onFront) bad.push(`${plot.id}'s gate is not on its frontage`)
      // …and the path runs through it: one centre line, three things on it
      const acrossPath =
        plot.path.w < plot.path.d
          ? Math.abs(plot.path.x - plot.gate.x)
          : Math.abs(plot.path.z - plot.gate.z)
      if (acrossPath > 0.01) bad.push(`${plot.id}'s path misses its own gate by ${acrossPath}`)
      const lot = lotById(plot.id)
      if (lot) {
        const door = plot.path.w < plot.path.d ? lot.door.x : lot.door.z
        const line = plot.path.w < plot.path.d ? plot.path.x : plot.path.z
        if (Math.abs(door - line) > 0.01) bad.push(`${plot.id}'s door is off its own path`)
      }
      // wide enough that two sims pass through it once recast has eroded a cell
      // off each jamb — the same reason a doorway is 2.6 m
      expect(plot.gate.width - 2 * 0.35).toBeGreaterThan(2)
    }
    expect(bad, bad.join(' | ')).toEqual([])
    expect(PLAYER_GATE.x).toBe(PLAYER_PATH_X)
    expect(PLAYER_GATE.z).toBe(PLAYER_LOT.z2)
  })

  it('leaves a garden between every front wall and its own boundary', () => {
    const bad: string[] = []
    for (const plot of PLOTS) {
      const lot = lotById(plot.id)
      if (!lot) continue
      const alongZ = Math.abs(plot.gate.z - plot.rect.z1) < 0.01 || Math.abs(plot.gate.z - plot.rect.z2) < 0.01
      const front = alongZ ? plot.gate.z : plot.gate.x
      const face = alongZ
        ? front > lot.z
          ? lot.z + lot.d / 2
          : lot.z - lot.d / 2
        : front > lot.x
          ? lot.x + lot.w / 2
          : lot.x - lot.w / 2
      // both the wall and the boundary straddle their own line by half a
      // thickness, so the open ground is the gap less two halves
      const open = Math.abs(front - face) - FENCE_THICKNESS / 2 - 0.9 / 2
      if (open < 1.5) bad.push(`${lot.label} has ${open.toFixed(2)} m of front garden`)
      // …and it has to be walkable after recast erodes a cell off each side
      expect(open - 2 * 0.35, `${lot.label}`).toBeGreaterThan(0.7)
    }
    expect(bad, bad.join(' | ')).toEqual([])
    expect(PLAYER_LOT.z2).toBeGreaterThan(PLAYER_GROUND.z2)
  })

  it('never parks a car in anybody\'s hedge', () => {
    const bad: string[] = []
    for (const slot of PARKING_SLOTS) {
      const car = {
        x1: slot.x - (slot.rotation === 0 ? PARKING.carWidth : PARKING.carLength) / 2,
        x2: slot.x + (slot.rotation === 0 ? PARKING.carWidth : PARKING.carLength) / 2,
        z1: slot.z - (slot.rotation === 0 ? PARKING.carLength : PARKING.carWidth) / 2,
        z2: slot.z + (slot.rotation === 0 ? PARKING.carLength : PARKING.carWidth) / 2,
      }
      for (const plot of PLOTS) {
        const g = {
          x1: plot.rect.x1 - FENCE_THICKNESS / 2,
          x2: plot.rect.x2 + FENCE_THICKNESS / 2,
          z1: plot.rect.z1 - FENCE_THICKNESS / 2,
          z2: plot.rect.z2 + FENCE_THICKNESS / 2,
        }
        if (
          Math.min(car.x2, g.x2) - Math.max(car.x1, g.x1) > 0 &&
          Math.min(car.z2, g.z2) - Math.max(car.z1, g.z1) > 0
        ) {
          bad.push(`un auto en ${slot.street} (${slot.x}, ${slot.z}) está en el cerco de ${plot.id}`)
        }
      }
    }
    expect(bad, bad.slice(0, 6).join(' | ')).toEqual([])
  })

  it('is thick enough for the navmesh to believe in', () => {
    // the town mesh voxelises at cs 0.35 and then erodes a cell: a boundary
    // thinner than a wall exists in the data and not on the mesh
    for (const plot of PLOTS) {
      for (const run of plot.fence) {
        expect(Math.min(run.w, run.d), `${plot.id}`).toBeGreaterThanOrEqual(0.9)
        expect(run.h, `${plot.id}`).toBeGreaterThan(0.5)
      }
    }
    expect(PLAYER_FENCE.length).toBeGreaterThan(0)
  })

  it('lays no lawn over a floorboard', () => {
    for (const plot of PLOTS) {
      const lot = lotById(plot.id)
      if (!lot) continue
      for (const lawn of plot.lawns) {
        const overX = Math.min(lawn.x + lawn.w / 2, lot.x + lot.w / 2) - Math.max(lawn.x - lawn.w / 2, lot.x - lot.w / 2)
        const overZ = Math.min(lawn.z + lawn.d / 2, lot.z + lot.d / 2) - Math.max(lawn.z - lawn.d / 2, lot.z - lot.d / 2)
        expect(overX > 0.01 && overZ > 0.01, `${plot.id} has grass growing indoors`).toBe(false)
      }
    }
  })
})

describe('the house the plan reserves', () => {
  it('is the same rectangle the interior generator furnishes', () => {
    // `place` writes `w` along the street and `d` away from it, and the shell
    // never turns — so on a north–south frontage those two numbers have to be
    // swapped. When they were not, six of the thirteen frontages stood their
    // house a metre outside its own lot with its front door in the plaster.
    expect(HOUSE_FOOTPRINT).toEqual(HOME_SHELL)
    for (const lot of HOUSE_LOTS) {
      expect({ w: lot.w, d: lot.d }, `${lot.label} is not shell-shaped`).toEqual(HOME_SHELL)
    }
  })

  it('stands its front door a metre and a half off its own wall', () => {
    for (const lot of HOUSE_LOTS) {
      const gap = Math.max(
        Math.abs(lot.door.x - lot.x) - lot.w / 2,
        Math.abs(lot.door.z - lot.z) - lot.d / 2,
      )
      expect(gap, `${lot.label}'s door`).toBeGreaterThan(1.2)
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
