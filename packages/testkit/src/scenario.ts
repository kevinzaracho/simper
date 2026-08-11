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
import { BodyTemp, SimWorld } from '@simper/core'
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
          {
            firstName: spec.firstName,
            lastName: spec.lastName,
            // who they are and what they look like, as the app spawns them
            sex: spec.sex,
            appearance: { ...spec.appearance },
          },
          { ...spot },
          { homeSpot: spot, sleepHour: spec.sleepHour, wakeHour: spec.wakeHour },
          { age: spec.age, role: spec.role, household: spec.household },
        )
      })
    : []
  /**
   * Keep the set dressing alive, in the fixture, on purpose.
   *
   * This lot is not a village. These fifty-one neighbours stand on a lawn with
   * no kitchen, no lavatory and no bed: the only furnished building in this
   * world is the player's, and `mayUse` correctly keeps them out of it. They
   * survived on magic — reaching `homeSpot` set `Npc.dormant`, and a dormant
   * sim had every need regenerated at 0.6 a sim-minute — and the moment home
   * stopped being a rabbit hole, all fifty-one starved to death on day three
   * of every long-running test. Measured: 51 alive, 51 alive, 0.
   *
   * So the magic moves into the fixture, where it is visible, and it feeds
   * only the body. `fun` and `social` are left to decay, because those are the
   * needs the tests that use this scenario are actually about. Body
   * temperature is kept off the lethal ends for the same reason and with the
   * same history: a summer heatwave is 43 °C on this map and there is no roof
   * and no fan on that lawn, so the whole ring died of overheating on day ten
   * of the two-week career run — fifty-one funerals in one afternoon, in a
   * test about paying the electricity bill. It is a clamp and not a pin, so
   * the weather still moves them and a test that parks one under a roof still
   * measures the roof. The town scenario needs none of this: there, an NPC has
   * a house to shelter in.
   */
  if (npcs.length > 0) {
    const bodyNeeds = ['hunger', 'energy', 'hygiene', 'bladder'] as const
    /** Just inside `weather.severeThreshold` (68): cold and hot, never fatal. */
    const survivable = 60
    simWorld.world.addSystem({
      name: 'starter-lot-life-support',
      update: () => {
        for (const sim of npcs) {
          const needs = simWorld.getNeeds(sim)
          if (needs) for (const id of bodyNeeds) needs[id] = Math.max(needs[id], 40)
          const body = simWorld.world.getComponent(sim, BodyTemp)
          if (body) body.value = Math.max(-survivable, Math.min(survivable, body.value))
        }
      },
    })
  }
  return { simWorld, player, npcs, nav, build }
}

export function runSimMinutes(simWorld: SimWorld, minutes: number): void {
  const dt = CALENDAR.simMinutesPerTick
  const ticks = Math.round(minutes / dt)
  for (let i = 0; i < ticks; i++) simWorld.world.tick(dt)
}
