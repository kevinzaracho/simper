import {
  BALANCE,
  CALENDAR,
  CAREERS,
  MOODLETS,
  NPCS,
  OBJECTS,
  SOCIALS,
  STARTER_LOT,
  TOWN,
  VENUE_DEFS,
  collectNavObstacles,
  createStarterBuild,
  crimeSpots,
  fireSpots,
  funeralSpots,
  npcParkingSpots,
  PARKING_SLOTS,
  policeDutyScript,
  schoolDay,
  routines,
  workplaces,
  TOWN_FURNITURE,
  townNavObstacles,
} from '@simper/content'
import { SimWorld } from '@simper/core'
import type { BuildState, Entity } from '@simper/core'
import { CompositeNav, LotNavMesh, RoadGraph } from '@simper/nav'

/**
 * The whole town, headless.
 *
 * `createStarterScenario` is the player's lot and nothing else, which is the
 * right harness for needs and interactions but cannot see anything about the
 * town: whether the clinic has a nurse in it, whether a neighbour walks home
 * when they get hungry, whether a car reaches a kerb. This boots what the app
 * boots — the same venues, the same residents, the same navmesh — so the
 * things the owner actually complains about are testable without a browser.
 *
 * It costs a few seconds to build two recast meshes, so reach for the starter
 * lot unless the town itself is what is under test.
 */

export interface TownScenario {
  simWorld: SimWorld
  player: Entity
  /** Residents in `NPCS` order. */
  npcs: Entity[]
  nav: CompositeNav
  build: BuildState
  /** Venue entity by definition id. */
  venues: Map<string, Entity>
  dispose(): void
}

export interface TownScenarioOptions {
  seed?: number
  /** Give residents the jobs their spec names (default true). */
  withCareers?: boolean
  deathEnabled?: boolean
  /**
   * Let the dice start fires and injuries of their own (default true).
   *
   * Switch it off when the test is about what happens at *one* scene. A stray
   * second incident is not a bug — the responders correctly stay out for it —
   * but it makes "after three hours they are home again" a coin toss.
   */
  randomIncidents?: boolean
  /**
   * Put the village's furniture on the town navmesh, as the app does.
   *
   * GOTCHAS: `createTownScenario` builds its mesh from `townNavObstacles(TOWN)`
   * alone, while `buildRuntime` adds `liveNavObstacles(simWorld)` — so an
   * interior that is unwalkable in the real game is perfectly green here, and
   * anything about *reaching* something has been proving less than it claimed.
   * It costs another recast build, so it is off unless a test needs it.
   *
   * Off by default, deliberately: every existing test in this file's suite was
   * tuned against the bare mesh and changing all of them at once would hide
   * whatever it broke.
   */
  furnishedNav?: boolean
}

export async function createTownScenario(
  options: TownScenarioOptions = {},
): Promise<TownScenario> {
  const {
    seed = 20260804,
    withCareers = true,
    deathEnabled = false,
    randomIncidents = true,
    furnishedNav = false,
  } = options
  const build = createStarterBuild()

  const balance = randomIncidents
    ? BALANCE
    : {
        ...BALANCE,
        emergencies: {
          ...BALANCE.emergencies,
          rollIntervalMinutes: 1e9,
          fireChance: 0,
          injuryChance: 0,
        },
      }

  const simWorld = new SimWorld({
    calendar: CALENDAR,
    balance,
    catalog: [...OBJECTS, ...VENUE_DEFS],
    moodlets: MOODLETS,
    socials: SOCIALS,
    careers: CAREERS,
    carpoolSpot: { x: 0.5, z: 12 },
    // the same workplaces and the same school day the app runs, from the same
    // expression — a scenario asserting on either is asserting on the game
    workplaces: workplaces(TOWN),
    school: schoolDay(TOWN),
    // the same programme the app gives the people the payroll does not account
    // for, from the same expression — a scenario that asked whether the club
    // has anybody in it has to be asking about the game
    routines: routines(TOWN),
    roadRouter: new RoadGraph(TOWN.roadNodes, TOWN.roadEdges),
    // the same kerbside spaces the app parks in, or the scenario proves nothing
    parkingSlots: PARKING_SLOTS,
    dutyScripts: { 'law-enforcement': policeDutyScript(TOWN) },
    crimeSpots: crimeSpots(TOWN),
    fireSpots: fireSpots(TOWN),
    funeralSpots: funeralSpots(TOWN),
    seed,
    deathEnabled,
    build,
    halfExtent: TOWN.halfExtent,
  })

  const venues = new Map<string, Entity>()
  for (const venue of TOWN.venues) {
    if (simWorld.getDefinition(venue.id)) {
      venues.set(venue.id, simWorld.placeObject(venue.id, { ...venue.door }, 0, null))
    }
  }
  for (const placement of STARTER_LOT.objects) {
    simWorld.placeObject(placement.defId, { x: placement.x, z: placement.z }, placement.rotation)
  }
  for (const item of TOWN_FURNITURE) {
    simWorld.placeObject(item.defId, { x: item.x, z: item.z }, item.rotation, item.owner)
  }
  // a car per household, in its own kerbside space and pointing along its own
  // street, exactly as the app does
  const parking = npcParkingSpots(TOWN)
  for (const [i, house] of TOWN.npcHomes.entries()) {
    const spot = parking[i]
    if (spot) {
      simWorld.placeObject('car-hatchback', { x: spot.x, z: spot.z }, spot.rotation, house.id)
    }
  }

  const homeNav = await LotNavMesh.create({
    halfExtent: STARTER_LOT.halfExtent,
    obstacles: collectNavObstacles(STARTER_LOT, OBJECTS),
    build: build.snapshot(),
  })
  // The same rule `liveNavObstacles` applies in the app: floor-standing,
  // non-walkable, and never a vehicle (a car parked as an obstacle blocks the
  // path to itself and nobody can ever board).
  const defs = new Map(OBJECTS.map((o) => [o.id, o]))
  const furniture = !furnishedNav
    ? []
    : TOWN_FURNITURE.flatMap((item) => {
        const def = defs.get(item.defId)
        if (!def) return []
        if ((def.slot ?? 'floor') !== 'floor' || def.walkable) return []
        if (def.category === 'vehicles') return []
        const turned = Math.abs(Math.round(item.rotation)) % 2 === 1
        return [
          {
            x: item.x,
            z: item.z,
            w: turned ? def.footprint.d : def.footprint.w,
            d: turned ? def.footprint.w : def.footprint.d,
            h: 1.2,
          },
        ]
      })
  const townMesh = await LotNavMesh.create(
    {
      halfExtent: TOWN.halfExtent,
      obstacles: [...townNavObstacles(TOWN), ...furniture],
      build: build.snapshot(),
    },
    { cs: 0.35 },
  )
  const nav = new CompositeNav(homeNav, townMesh, 28, { x: 0.5, z: 12 })
  simWorld.pathFinder = nav

  const player = simWorld.spawnSim(
    { firstName: 'Bella', lastName: 'Prueba', isPlayer: true },
    STARTER_LOT.spawn,
  )
  const npcs = NPCS.map((spec) => {
    const house = TOWN.npcHomes[spec.homeIndex]
    const home = house?.door ?? spec.homeSpot
    const sim = simWorld.spawnNpc(
      {
        firstName: spec.firstName,
        lastName: spec.lastName,
        household: TOWN.npcHomes[spec.homeIndex]?.id ?? `home-${spec.homeIndex}`,
        // who they are and what they look like, exactly as the app spawns them
        sex: spec.sex,
        appearance: { ...spec.appearance },
      },
      { ...home },
      {
        homeSpot: home,
        sleepHour: spec.sleepHour,
        wakeHour: spec.wakeHour,
        // the same shell the app passes — a scenario asserting on "they are
        // home" is asserting on the house the game draws
        ...(house ? { homeArea: { x: house.x, z: house.z, w: house.w, d: house.d } } : {}),
      },
      {
        age: spec.age,
        role: spec.role,
        household: TOWN.npcHomes[spec.homeIndex]?.id ?? `home-${spec.homeIndex}`,
        ...(spec.routine ? { routine: spec.routine } : {}),
      },
    )
    if (withCareers && spec.careerId) simWorld.assignCareer(sim, spec.careerId)
    // the brigade list, exactly as the app enrols it
    if (spec.volunteer) simWorld.enlistVolunteer(sim, spec.volunteer)
    return sim
  })

  return {
    simWorld,
    player,
    npcs,
    nav,
    build,
    venues,
    dispose: () => {
      nav.dispose()
    },
  }
}
