import {
  BALANCE,
  CALENDAR,
  MOODLETS,
  OBJECTS,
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
  nav: LotNavMesh
  build: BuildState
}

export interface ScenarioOptions {
  seed?: number
  firstName?: string
  lastName?: string
}

/**
 * The canonical M2 scenario: starter lot, all ten objects, one player sim at
 * the front door, real recast navmesh — exactly what the app boots with.
 */
export async function createStarterScenario(options: ScenarioOptions = {}): Promise<StarterScenario> {
  const { seed = 20260721, firstName = 'Bella', lastName = 'Prueba' } = options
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
    seed,
    pathFinder: nav,
  })
  for (const placement of STARTER_LOT.objects) {
    simWorld.placeObject(placement.defId, { x: placement.x, z: placement.z }, placement.rotation)
  }
  const player = simWorld.spawnSim({ firstName, lastName, isPlayer: true }, STARTER_LOT.spawn)
  return { simWorld, player, nav, build }
}

export function runSimMinutes(simWorld: SimWorld, minutes: number): void {
  const dt = CALENDAR.simMinutesPerTick
  const ticks = Math.round(minutes / dt)
  for (let i = 0; i < ticks; i++) simWorld.world.tick(dt)
}
