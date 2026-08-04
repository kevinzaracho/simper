import {
  BALANCE,
  CALENDAR,
  CAREERS,
  MOODLETS,
  NPCS,
  OBJECTS,
  SOCIALS,
  STARTER_LOT,
  collectNavObstacles,
  createStarterBuild,
} from '@simper/content'
import { SimWorld } from '@simper/core'
import type { BuildState, Entity } from '@simper/core'
import { LotNavMesh } from '@simper/nav'

export interface StarterScenario {
  simWorld: SimWorld
  player: Entity
  npcs: Entity[]
  nav: LotNavMesh
  build: BuildState
}

export interface ScenarioOptions {
  seed?: number
  firstName?: string
  lastName?: string
  /** Spawn the starter neighborhood (default true). */
  withNpcs?: boolean
  /** Sims can die (default true); billing-style harnesses turn it off. */
  deathEnabled?: boolean
}

/**
 * The canonical M2 scenario: starter lot, all ten objects, one player sim at
 * the front door, real recast navmesh — exactly what the app boots with.
 */
export async function createStarterScenario(
  options: ScenarioOptions = {},
): Promise<StarterScenario> {
  const {
    seed = 20260721,
    firstName = 'Bella',
    lastName = 'Prueba',
    withNpcs = true,
    deathEnabled = true,
  } = options
  const build = createStarterBuild()
  const nav = await LotNavMesh.create({
    halfExtent: STARTER_LOT.halfExtent,
    obstacles: collectNavObstacles(STARTER_LOT, OBJECTS),
    build: build.snapshot(),
  })
  const simWorld = new SimWorld({
    calendar: CALENDAR,
    balance: BALANCE,
    catalog: OBJECTS,
    moodlets: MOODLETS,
    socials: SOCIALS,
    careers: CAREERS,
    carpoolSpot: { x: 0.5, z: 12 },
    // a synthetic chapel corner on the lawn keeps funerals testable lot-side
    funeralSpots: {
      church: { x: 6, z: 8 },
      plots: [
        { x: 10, z: 8 },
        { x: 11.5, z: 8 },
        { x: 13, z: 8 },
      ],
    },
    seed,
    deathEnabled,
    pathFinder: nav,
    build,
    halfExtent: STARTER_LOT.halfExtent,
  })
  for (const placement of STARTER_LOT.objects) {
    simWorld.placeObject(placement.defId, { x: placement.x, z: placement.z }, placement.rotation)
  }
  const player = simWorld.spawnSim({ firstName, lastName, isPlayer: true }, STARTER_LOT.spawn)
  // Neighbours stand on the lot, not at their village addresses.
  //
  // This scenario is the player's lot and nothing else: its navmesh reaches
  // about thirty metres. Once the roll moved to real houses, spawning at
  // `homeSpot` put fifty-one sims outside the mesh, where they could not take
  // a step — a sim-week produced no conversations at all, and the cause was
  // not the social system. The town scenario is where addresses mean anything.
  const edge = STARTER_LOT.halfExtent - 4
  const npcs = withNpcs
    ? NPCS.map((spec, i) => {
        const angle = (i / NPCS.length) * Math.PI * 2
        const spot = { x: Math.cos(angle) * edge * 0.7, z: Math.sin(angle) * edge * 0.7 }
        return simWorld.spawnNpc(
          { firstName: spec.firstName, lastName: spec.lastName },
          { ...spot },
          { homeSpot: spot, sleepHour: spec.sleepHour, wakeHour: spec.wakeHour },
          { age: spec.age, role: spec.role, household: spec.household },
        )
      })
    : []
  return { simWorld, player, npcs, nav, build }
}

export function runSimMinutes(simWorld: SimWorld, minutes: number): void {
  const dt = CALENDAR.simMinutesPerTick
  const ticks = Math.round(minutes / dt)
  for (let i = 0; i < ticks; i++) simWorld.world.tick(dt)
}
