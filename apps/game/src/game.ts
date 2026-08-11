import {
  BALANCE,
  CALENDAR,
  CAREERS,
  MOODLETS,
  NPCS,
  OBJECTS,
  PARKING_SLOTS,
  SOCIALS,
  STARTER_LOT,
  TOWN,
  VENUE_DEFS,
  createStarterBuild,
  crimeSpots,
  fireSpots,
  funeralSpots,
  npcParkingSpots,
  policeDutyScript,
  schoolDay,
  routines,
  workplaces,
  TOWN_FURNITURE,
  appearanceColors,
  appearanceFrom,
  townNavObstacles,
} from '@simper/content'
import type { LotDefinition, LotObjectPlacement } from '@simper/content'
import {
  ActionQueue,
  Carrying,
  FixedLoop,
  Identity,
  Movement,
  Position,
  SimWorld,
} from '@simper/core'
import type {
  AppearanceData,
  BuildState,
  Entity,
  GameSpeed,
  NeedId,
  Needs,
  Sex,
  SimAnimation,
  SimPose,
} from '@simper/core'
import { CompositeNav, LotNavMesh, RoadGraph } from '@simper/nav'
import { applySave, captureSave, needsRefurnish } from '@simper/save'
import type { SlotRecord } from '@simper/save'
import { scatterPoints } from '@simper/procgen'
import type { ScatterPoint } from '@simper/procgen'
import { Vector3 } from 'three'
import { currentTreatment } from '@simper/renderer'
import type { CharacterColors } from '@simper/renderer'
import { audio } from '@simper/audio'
import * as cameraHolderModule from './cameraHolder'

const WORLD_SEED = 20260721

export interface PlacedObject {
  entity: Entity
  placement: LotObjectPlacement
}

export interface AppRuntime {
  simWorld: SimWorld
  loop: FixedLoop
  nav: CompositeNav
  lot: LotDefinition
  build: BuildState
  objects: PlacedObject[]
  treePoints: ScatterPoint[]
  /** Venue anchor entities by venue id. */
  venueEntities: Map<string, Entity>
  player: Entity | null
  startSim(firstName: string, lastName: string, look?: SimLook): Entity
  captureSlot(slotId: string, label?: string): SlotRecord
  applySlot(record: SlotRecord): void
  /** Debounced live navmesh rebuild after build-mode edits. */
  scheduleNavRebuild(): void
}

export const MOODLET_LABELS = new Map(MOODLETS.map((m) => [m.id, m.label]))

/**
 * What the player chose about themselves on the creation screen.
 *
 * **Swatch ids**, not hexes — `SKIN_TONES` / `HAIR_COLORS` in
 * `@simper/content` own the pigment, and the sim stores the id. Every field is
 * optional and omitting the lot is exactly the game as it shipped: the
 * historical player colours (`DEFAULT_APPEARANCE`), and no sex recorded,
 * because nobody stated one.
 */
export interface SimLook {
  sex?: Sex
  /** A `SKIN_TONES` id, e.g. `'sand'`. */
  skin?: string
  /** A `HAIR_COLORS` id, e.g. `'chestnut'`. */
  hair?: string
}

/**
 * A sim's four hexes, resolved from the four swatch ids the sim carries.
 *
 * This replaces `NPC_COLORS`, a module-level Map that joined a person to their
 * own face **by first name** — which is why the player's sim, who is not in
 * the padrón, passed nothing at all and every player-created sim in this
 * game's history looked identical.
 *
 * **The cache is not an optimisation; it is what makes `memo` work.**
 * `SimView` is memoised on its props and a resolved object built per render is
 * a new reference per render, so without this the clock ticking would
 * re-render fifty-two skeletons 6.7 times a second (GOTCHAS: "an object
 * written inline is a new object every render"). It is keyed on the ids, so a
 * load — which rebuilds every entity — heals itself on the next frame rather
 * than handing out a dead sim's face.
 */
const resolvedLooks = new Map<Entity, { ids: string; colors: CharacterColors }>()

export function simColors(entity: Entity): CharacterColors | undefined {
  const appearance = rt().simWorld.getAppearance(entity)
  // Undefined is a real answer: a sim from a save written before appearance
  // existed. `Character` then draws its own defaults, which is exactly what
  // that sim always looked like.
  if (!appearance) return undefined
  const ids = `${appearance.skin}|${appearance.hair}|${appearance.shirt}|${appearance.pants}`
  const hit = resolvedLooks.get(entity)
  if (hit && hit.ids === ids) return hit.colors
  const colors = appearanceColors(appearance)
  resolvedLooks.set(entity, { ids, colors })
  return colors
}

/** How this sim's hair is cut — the one visible consequence of their sex. */
export function simHairStyle(entity: Entity): 'short' | 'long' {
  return rt().simWorld.getSex(entity) === 'female' ? 'long' : 'short'
}

export const NEED_LABELS: Record<NeedId, string> = {
  hunger: 'Hunger',
  energy: 'Energy',
  hygiene: 'Hygiene',
  bladder: 'Bladder',
  fun: 'Fun',
  social: 'Social',
}

/**
 * Time one phase of the world build, under a name a probe can read back.
 *
 * Boot has been "about twenty seconds" for this project's whole life and every
 * account of where those seconds go has been a guess. `performance.measure`
 * costs nothing, survives into production, and turns "it is slow to start" into
 * a table — `tools/perf/startup.mjs` reads these entries by name. Not
 * `console.time`, because a number in a log nobody captured is not a
 * measurement.
 */
async function phase<T>(name: string, run: () => Promise<T> | T): Promise<T> {
  if (typeof performance === 'undefined') return run()
  const start = `simper:${name}:start`
  performance.mark(start)
  const out = await run()
  try {
    performance.measure(`simper:${name}`, start)
  } catch {
    /* a browser that lost the mark is not worth failing a boot over */
  }
  return out
}

let loaded: AppRuntime | null = null
let loading: Promise<AppRuntime> | null = null

export function loadRuntime(): Promise<AppRuntime> {
  loading ??= phase('runtime', buildRuntime).then((rt) => {
    loaded = rt
    return rt
  })
  return loading
}

/** Synchronous access once loaded — store actions and views use this. */
export function rt(): AppRuntime {
  if (!loaded) throw new Error('runtime not loaded yet')
  return loaded
}

export function isRuntimeLoaded(): boolean {
  return loaded !== null
}

/** Live nav blockers: floor-slot, non-walkable placed objects (vehicles park
 * on roads and must stay reachable, so they don't block). */
export function liveNavObstacles(simWorld: SimWorld) {
  return simWorld
    .listObjects()
    .filter(
      ({ def }) =>
        (def.slot ?? 'floor') === 'floor' && !def.walkable && def.category !== 'vehicles',
    )
    .map(({ def, data }) => {
      const rotated = data.rotation % 2 === 1
      return {
        x: data.position.x,
        z: data.position.z,
        w: rotated ? def.footprint.d : def.footprint.w,
        d: rotated ? def.footprint.w : def.footprint.d,
        h: 1.2,
      }
    })
}

/** A placed thing, by what it is and where it stands. */
const placementKey = (defId: string, at: { x: number; z: number }): string =>
  `${defId}@${at.x.toFixed(2)},${at.z.toFixed(2)}`

/**
 * Put the village's fittings back after loading a save from before the walls.
 *
 * The v2 → v3 migration throws away the town's public furniture, because a saw
 * bench restored at its old coordinates now stands inside a partition. It
 * cannot put anything back itself — `@simper/save` has no idea what a village
 * is, and the testkit's scenarios load saves into worlds that have no village
 * in them. So `needsRefurnish` is a message to this file, and this is the reply:
 * without it a pre-v3 save loads into a town whose venues are empty shells with
 * nowhere to work, nowhere to sit and no lavatory.
 *
 * Anything already standing where the plan wants it is left alone rather than
 * doubled — a v2 save keeps every household's own things, and an older one
 * (`wasReplanned`) keeps none of them.
 */
function refurnishTown(simWorld: SimWorld): void {
  const present = new Set(
    simWorld.listObjects().map(({ data }) => placementKey(data.defId, data.position)),
  )
  for (const venue of TOWN.venues) {
    if (!simWorld.getDefinition(venue.id)) continue
    if (present.has(placementKey(venue.id, venue.door))) continue
    simWorld.placeObject(venue.id, { ...venue.door }, 0, null)
  }
  for (const item of TOWN_FURNITURE) {
    if (present.has(placementKey(item.defId, item))) continue
    simWorld.placeObject(item.defId, { x: item.x, z: item.z }, item.rotation, item.owner)
  }
}

async function buildRuntime(): Promise<AppRuntime> {
  if (typeof performance !== 'undefined') performance.mark('simper:population:start')
  const build = createStarterBuild()
  const simWorld = new SimWorld({
    calendar: CALENDAR,
    balance: BALANCE,
    catalog: [...OBJECTS, ...VENUE_DEFS],
    moodlets: MOODLETS,
    socials: SOCIALS,
    careers: CAREERS,
    carpoolSpot: { x: 0.5, z: 12 },
    // each career reports to its own building instead of one shared kerb, and
    // carries that building's floor so a shift can find its own tools on it
    workplaces: workplaces(TOWN),
    // the children's day, so the school is a place with a class in it
    school: schoolDay(TOWN),
    // …and everybody else's, so the chapel, the club and the canteen are
    // places with people in them
    routines: routines(TOWN),
    roadRouter: new RoadGraph(TOWN.roadNodes, TOWN.roadEdges),
    // the village's kerbside spaces: where a car is allowed to stand still
    parkingSlots: PARKING_SLOTS,
    dutyScripts: { 'law-enforcement': policeDutyScript(TOWN) },
    crimeSpots: crimeSpots(TOWN),
    fireSpots: fireSpots(TOWN),
    funeralSpots: funeralSpots(TOWN),
    seed: WORLD_SEED,
    build,
    halfExtent: TOWN.halfExtent,
  })
  const venueEntities = new Map<string, Entity>()
  for (const venue of TOWN.venues) {
    if (simWorld.getDefinition(venue.id)) {
      // venues are public: any sim may walk up and use them
      venueEntities.set(venue.id, simWorld.placeObject(venue.id, { ...venue.door }, 0, null))
    }
  }
  // one car per household, parked outside its own front door. Ten neighbours
  // sharing a single hatchback is what the old world-wide `findCar` meant.
  // The household id travels with the house now. It used to be built from the
  // array index in three places, and the lots are numbered from one, so a
  // family's furniture and their car answered to different owners.
  const parking = npcParkingSpots(TOWN)
  for (const [i, home] of TOWN.npcHomes.entries()) {
    const spot = parking[i]
    // the space carries its street's axis: a car placed at rotation 0 on an
    // east–west street is a car parked broadside across it
    if (spot) simWorld.placeObject('car-hatchback', { x: spot.x, z: spot.z }, spot.rotation, home.id)
  }
  for (const spec of NPCS) {
    const house = TOWN.npcHomes[spec.homeIndex]
    const home = house?.door ?? spec.homeSpot
    const sim = simWorld.spawnNpc(
      {
        firstName: spec.firstName,
        lastName: spec.lastName,
        // housemates share a household, so their things are theirs and not
        // the whole town's — the same rule that keeps them out of your kitchen
        household: house?.id ?? `home-${spec.homeIndex}`,
        sex: spec.sex,
        // Their face travels with them. It is copied because the roll deals
        // seven sets round-robin, so seven or eight neighbours would otherwise
        // share one object — harmless while nobody writes to it, and a
        // village-wide repaint the day somebody does.
        appearance: { ...spec.appearance },
      },
      { ...home },
      {
        homeSpot: home,
        sleepHour: spec.sleepHour,
        wakeHour: spec.wakeHour,
        // the shell they sleep in: what "this sim is home" means now that
        // home is a room to walk into rather than a flag to set on the step
        ...(house ? { homeArea: { x: house.x, z: house.z, w: house.w, d: house.d } } : {}),
      },
      // age and role travel with the sim, so the school can ask for the
      // children and the shifts can ask for the workers
      {
        age: spec.age,
        role: spec.role,
        household: house?.id ?? spec.household,
        // and the programme they keep when neither claims them
        ...(spec.routine ? { routine: spec.routine } : {}),
      },
    )
    if (spec.careerId) simWorld.assignCareer(sim, spec.careerId)
    // the second role goes on over the first: the sawyer keeps sawing until
    // the bell goes, and `tickOnCall` puts them back at the sawmill after
    if (spec.volunteer) simWorld.enlistVolunteer(sim, spec.volunteer)
  }

  if (typeof performance !== 'undefined') {
    try {
      performance.measure('simper:population', 'simper:population:start')
    } catch {
      /* the mark is a nicety, not a dependency */
    }
  }
  const homeNav = await phase('nav-home', () =>
    LotNavMesh.create({
      halfExtent: STARTER_LOT.halfExtent,
      obstacles: liveNavObstacles(simWorld).filter(
        (o) => Math.abs(o.x) < STARTER_LOT.halfExtent && Math.abs(o.z) < STARTER_LOT.halfExtent,
      ),
      build: build.snapshot(),
    }),
  )
  // Furnish the town's buildings *after* the home mesh is built. The home mesh
  // takes live obstacles within ±30 m of the origin, which reaches far enough
  // to swallow the diner's stove — furniture from a building 30 m away has no
  // business blocking the player's lawn. The town mesh below does want it:
  // that is what makes an interior furnished as well as walkable.
  //
  // A home's contents belong to that household, so the neighbours keep to
  // their own beds; a venue's belong to nobody, so anyone may walk in and use
  // them.
  for (const item of TOWN_FURNITURE) {
    simWorld.placeObject(item.defId, { x: item.x, z: item.z }, item.rotation, item.owner)
  }
  const townMesh = await phase('nav-town', () =>
    LotNavMesh.create(
      {
        halfExtent: TOWN.halfExtent,
        obstacles: [...townNavObstacles(TOWN), ...liveNavObstacles(simWorld)],
        build: build.snapshot(),
      },
      { cs: 0.35 },
    ),
  )
  const nav = new CompositeNav(homeNav, townMesh, 28, { x: 0.5, z: 12 })
  simWorld.pathFinder = nav
  const loop = new FixedLoop(simWorld.world)
  const objects = STARTER_LOT.objects.map((placement) => ({
    entity: simWorld.placeObject(
      placement.defId,
      { x: placement.x, z: placement.z },
      placement.rotation,
    ),
    placement,
  }))
  /**
   * The player's own property, taken from the hedge rather than typed out.
   *
   * The exclusion used to be `{ x: -1.5, z: 2.5, w: 3, d: 9 }` — the front path
   * as it ran when somebody measured it — and the path has since been extended
   * to the kerb and the lot hedged with a gate, so **fifteen trees ended up
   * standing inside the player's garden**. It read as a wooded plot rather than
   * as a mistake, which is the worst kind: nobody chose it and nothing was
   * going to notice. Same rule as everything else about a building in this game
   * (GOTCHAS — *nothing about a building is written by hand any more*): the
   * fence knows where the property is, so ask the fence.
   */
  const fenceRuns = TOWN.fences
  const property = {
    x1: Math.min(...fenceRuns.map((f) => f.x - f.w / 2)),
    x2: Math.max(...fenceRuns.map((f) => f.x + f.w / 2)),
    z1: Math.min(...fenceRuns.map((f) => f.z - f.d / 2)),
    z2: Math.max(...fenceRuns.map((f) => f.z + f.d / 2)),
  }
  const townExclusions = [
    { x: -5.5, z: -4.5, w: 11, d: 9 }, // house pad
    // the whole hedged garden, plus a metre so nothing leans over the hedge
    {
      x: property.x1 - 1,
      z: property.z1 - 1,
      w: property.x2 - property.x1 + 2,
      d: property.z2 - property.z1 + 2,
    },
    // …and every front path in the village, gate included
    ...TOWN.paths.map((p) => ({
      x: p.x - p.w / 2 - 1,
      z: p.z - p.d / 2 - 1,
      w: p.w + 2,
      d: p.d + 2,
    })),
    ...TOWN.venues.map((v) => ({
      x: v.x - v.w / 2 - 2,
      z: v.z - v.d / 2 - 2,
      w: v.w + 4,
      d: v.d + 4,
    })),
    ...TOWN.npcHomes.map((h) => ({ x: h.x - 5, z: h.z - 4.5, w: 10, d: 9 })),
    ...TOWN.roads.map((r) => ({
      x: Math.min(r.x1, r.x2) - r.width,
      z: Math.min(r.z1, r.z2) - r.width,
      w: Math.abs(r.x2 - r.x1) + r.width * 2,
      d: Math.abs(r.z2 - r.z1) + r.width * 2,
    })),
    {
      x: TOWN.river.x - TOWN.river.width,
      z: TOWN.river.z1,
      w: TOWN.river.width * 2,
      d: TOWN.river.z2 - TOWN.river.z1,
    },
    {
      x: TOWN.lake.x - TOWN.lake.radius - 2,
      z: TOWN.lake.z - TOWN.lake.radius - 2,
      w: TOWN.lake.radius * 2 + 4,
      d: TOWN.lake.radius * 2 + 4,
    },
  ]
  const treePoints = await phase('trees', () => [
    ...scatterPoints({
      seed: WORLD_SEED,
      count: 42,
      halfExtent: 40,
      minDistance: 2.4,
      exclusions: townExclusions,
    }),
    ...scatterPoints({
      seed: WORLD_SEED + 1,
      count: 110,
      halfExtent: 125,
      minDistance: 7,
      exclusions: [...townExclusions, { x: -45, z: -45, w: 90, d: 90 }],
    }),
  ])

  let rebuildTimer: ReturnType<typeof setTimeout> | null = null
  let rebuilding = false
  let rebuildQueued = false
  const doRebuild = async () => {
    if (rebuilding) {
      rebuildQueued = true
      return
    }
    rebuilding = true
    try {
      await homeNav.rebuild({
        halfExtent: STARTER_LOT.halfExtent,
        obstacles: liveNavObstacles(simWorld).filter(
          (o) => Math.abs(o.x) < STARTER_LOT.halfExtent && Math.abs(o.z) < STARTER_LOT.halfExtent,
        ),
        build: build.snapshot(),
      })
      await townMesh.rebuild({
        halfExtent: TOWN.halfExtent,
        obstacles: [...townNavObstacles(TOWN), ...liveNavObstacles(simWorld)],
        build: build.snapshot(),
      })
    } finally {
      rebuilding = false
      if (rebuildQueued) {
        rebuildQueued = false
        void doRebuild()
      }
    }
  }

  const runtime: AppRuntime = {
    simWorld,
    loop,
    nav,
    lot: STARTER_LOT,
    build,
    objects,
    treePoints,
    venueEntities,
    player: null,
    startSim(firstName, lastName, look = {}) {
      const player = simWorld.spawnSim(
        // `sex` is spread conditionally rather than written as `undefined`:
        // a save should say "nobody stated one" by not carrying the key.
        { firstName, lastName, isPlayer: true, ...(look.sex ? { sex: look.sex } : {}) },
        { ...STARTER_LOT.spawn },
        appearanceFrom(look),
      )
      runtime.player = player
      return player
    },
    scheduleNavRebuild() {
      if (rebuildTimer) clearTimeout(rebuildTimer)
      rebuildTimer = setTimeout(() => void doRebuild(), 250)
    },
    captureSlot(slotId, label) {
      const playerSim =
        runtime.player !== null
          ? simWorld.listSims().find((s) => s.entity === runtime.player)
          : undefined
      return {
        meta: {
          slotId,
          label: label ?? slotId,
          savedAtWallClock: Date.now(),
          day: simWorld.clock.day,
          timeLabel: simWorld.clock.timeLabel,
          funds: simWorld.funds,
          simName: playerSim
            ? `${playerSim.identity.firstName} ${playerSim.identity.lastName}`
            : null,
          // So a load menu can draw the sim in this save without
          // deserialising a world, which is what `SlotMeta` is for. Both are
          // omitted rather than written as `undefined` when the sim predates
          // appearance — the menu draws the default head and says nothing.
          ...(playerSim?.identity.appearance
            ? { appearance: { ...playerSim.identity.appearance } }
            : {}),
          ...(playerSim?.identity.sex ? { sex: playerSim.identity.sex } : {}),
        },
        save: captureSave(simWorld, runtime.player),
      }
    },
    applySlot(record) {
      const refurnish = needsRefurnish(record.save)
      runtime.player = applySave(simWorld, record.save)
      // Every entity in the world was just replaced, so any face cached
      // against an entity id belongs to somebody who no longer exists. The
      // cache heals itself on the ids anyway; clearing it means the first
      // frame after a load is right rather than right-on-the-second-frame.
      resolvedLooks.clear()
      if (refurnish) refurnishTown(simWorld)
      // The anchors are entities of the *restored* world, so the ids the venue
      // menu holds are the old world's until this runs. Refreshed on every
      // load, not just a refurnished one: a stale id is a shop you can see and
      // cannot walk into, and it costs one pass over the object list.
      venueEntities.clear()
      for (const { entity, data } of simWorld.listObjects()) {
        if (data.defId.startsWith('venue-')) venueEntities.set(data.defId, entity)
      }
      // walls may have moved between save and now — both navmeshes must follow
      runtime.scheduleNavRebuild()
    },
  }
  installDebugApi(runtime)
  return runtime
}

declare global {
  interface Window {
    __simper?: {
      setTimeOfDay: (hour: number) => void
      setSpeed: (speed: GameSpeed) => void
      getTicks: () => number
      isCreated: () => boolean
      getNeeds: () => Needs | null
      getPose: () => SimPose | null
      /** Legs and hands separately — what the rig is actually told to draw. */
      getAnimation: () => SimAnimation | null
      /** What the player is holding — `meal` while carrying dinner to a table. */
      getCarrying: () => string | null
      /**
       * The player's queue, **including the ambient companion**.
       *
       * An action in this game is a pair: `queue.current` is the posture that
       * frees the sim's hands and `queue.companion` is what those hands are
       * doing. This call reported `current` only, so every reading of it — a
       * spec, a screenshot tool, a session spent watching a sim — said
       * `sit/performing` about somebody watching television.
       */
      getQueue: () => Array<{
        id: number
        interactionId: string
        phase: string
        /** They are staying with it past the point the bar filled. */
        lingering: boolean
      }>
      /** One taste and one temper, the ids the needs panel draws as chips. */
      getTraits: () => string[]
      /**
       * What the player's sim looks like — the swatch ids they were created
       * with, the hexes those resolve to, and their sex.
       *
       * "The store changed" is not "the sim changed", and "the sim changed" is
       * not "the picture changed": this reads the *component*, which is what
       * survives a save, and the hexes are what `views.tsx` hands the rig.
       * Null before a sim exists.
       */
      getAppearance: () => {
        sex: Sex | null
        ids: AppearanceData
        colors: CharacterColors
        hairStyle: 'short' | 'long'
      } | null
      /**
       * Repaint the player's sim, for tools and for the E2E suite.
       *
       * The creation screen is what a player uses; this is how a screenshot
       * of a *chosen* face gets taken without one, and how a spec asserts
       * that a choice reaches the picture. It writes the same component
       * `startSim` writes, so a save taken afterwards carries it.
       */
      setAppearance: (look: { sex?: Sex; skin?: string; hair?: string }) => boolean
      getPosition: () => { x: number; y: number; z: number } | null
      getBuildCounts: () => { walls: number; tiles: number; stairs: number }
      getBuildStyles: () => {
        coverings: Record<string, number>
        finishes: Record<string, number>
      }
      pathTo: (
        x: number,
        y: number,
        z: number,
      ) => {
        snapped: { x: number; y?: number; z: number } | null
        points: number
        maxY: number
      } | null
      screenPos: (defId: string) => { x: number; y: number } | null
      screenPosAt: (x: number, y: number, z: number) => { x: number; y: number } | null
      /** Draw calls, triangles and object count for the last rendered frame. */
      getRenderStats: () => {
        calls: number
        triangles: number
        objects: number
        /** Visible meshes per named group — where the draw calls really are. */
        drawn: Record<string, number>
        camera: { x: number; y: number; z: number } | null
        /**
         * Milliseconds spent since boot on the sim tick and on the store sync,
         * with the frame count to divide them by. Two samples, a subtraction,
         * and the CPU half of the frame stops being a matter of opinion.
         */
        cost: { frames: number; simMs: number; syncMs: number; deltaMs: number }
      } | null
      /**
       * What the picture is actually wearing, read off the live scene rather
       * than off the setting.
       *
       * The setting changing and the *caches* turning over are two different
       * facts, and the second is the one that can break: half a treatment lives
       * in module-level geometry and materials that outlive a React remount, so
       * a store that says `voxel` over a village still made of `base` sofas is
       * exactly the failure mode. `shellMaterial` and `furnitureMaterial` are
       * the two ends of that — the merged village and the 677 pieces of
       * furniture — and they are read off the meshes themselves.
       *
       * Both are `null` if the group holds nothing shared yet (the scene is
       * still mounting); poll rather than sample.
       */
      getArt: () => {
        /** `ART.name`: what the renderer thinks it is wearing. */
        style: string
        /** The `shells` group's material class and shading, from the scene. */
        shellMaterial: string | null
        shellFlatShading: boolean | null
        /** The same for the `objects` group. */
        furnitureMaterial: string | null
      } | null
      queueByDefId: (defId: string, interactionId: string) => boolean
      setNeed: (need: NeedId, value: number) => void
      setAutonomy: (enabled: boolean) => void
      getSims: () => Array<{
        name: string
        x: number
        z: number
        dormant: boolean
        atWork: boolean
        job: string | null
        /**
         * Whether this sim is trying to walk somewhere, and what they are up
         * to (`use-toilet/moving`). Two sims standing 0.62 m apart is personal
         * space at rest and perfectly normal; two sims standing 0.62 m apart
         * who are both *walking* is the deadlock this pair of fields exists to
         * tell apart, and no other debug call could see the difference.
         */
        walking: boolean
        /**
         * Both halves of the pair, joined by ` + ` — `sit/performing +
         * watch-tv/performing`. The posture alone was all this ever said, so a
         * village of people reading, watching and listening logged as a village
         * of people sitting down.
         */
        doing: string | null
      }>
      moveSim: (firstName: string, x: number, z: number) => boolean
      getFriendship: (firstName: string) => number
      queueSocialByName: (firstName: string, socialId: string) => boolean
      forceBill: (amount: number) => void
      setSeason: (season: string) => void
      setWeatherKind: (kind: 'clear' | 'rain' | 'snow' | 'heatwave' | 'fog') => void
      getBodyTemp: () => number
      setOutfitKind: (kind: 'everyday' | 'cold' | 'hot') => void
      getGroceries: () => number
      getCarFuel: () => number | null
      getObjects: () => Array<{
        defId: string
        x: number
        z: number
        household: string | null
        parked: boolean
      }>
      assignCareerNow: (careerId: string) => boolean
      getDutyInfo: () => {
        taskId: string
        taskIndex: number
        score: number
        target: { x: number; z: number } | null
      } | null
      forceCrime: () => boolean
      forceEmergency: (kind: 'fire' | 'injury', x?: number, z?: number) => boolean
      getEmergencies: () => Array<{
        kind: 'fire' | 'injury'
        x: number
        z: number
        workLeft: number
      }>
      walkTo: (x: number, z: number) => boolean
      killSimByName: (
        firstName: string,
        cause: 'starvation' | 'freezing' | 'overheating',
      ) => boolean
      getGraves: () => Array<{ x: number; z: number; inscription: string | null }>
      getGameOver: () => { name: string; cause: string; day: number } | null
      getFuneralStages: () => string[]
      runMinutes: (minutes: number) => void
      focusCamera: (x: number, z: number, distance?: number) => boolean
      getAudioState: () => {
        unlocked: boolean
        ambienceKind: string
        activityKind: string | null
        lastCue: string | null
        volumes: { master: number; sfx: number; ambience: number }
      }
    }
  }
}

function project(x: number, y: number, z: number): { x: number; y: number } | null {
  const { cameraHolder } = cameraHolderModule
  if (!cameraHolder.camera || !cameraHolder.size) return null
  const v = new Vector3(x, y, z)
  v.project(cameraHolder.camera)
  return {
    x: ((v.x + 1) / 2) * cameraHolder.size.width,
    y: ((1 - v.y) / 2) * cameraHolder.size.height,
  }
}

declare global {
  interface Window {
    __simperEvents?: string[]
  }
}

function installDebugApi(runtime: AppRuntime): void {
  if (!import.meta.env.DEV || typeof window === 'undefined') return
  const { simWorld } = runtime
  const events: string[] = []
  window.__simperEvents = events
  const log = (kind: string, detail: string) => {
    events.push(`${simWorld.world.tickCount}: ${kind} ${detail}`)
    if (events.length > 200) events.shift()
  }
  simWorld.bus.on('actionStarted', ({ action }) => log('started', action.interactionId))
  simWorld.bus.on('actionCompleted', ({ action }) => log('completed', action.interactionId))
  simWorld.bus.on('actionFailed', ({ action, reason }) =>
    log('FAILED', `${action.interactionId} (${reason})`),
  )
  simWorld.bus.on('actionCancelled', ({ action }) => log('cancelled', action.interactionId))
  window.__simper = {
    setTimeOfDay: (hour) => {
      const dayStart =
        Math.floor(simWorld.clock.totalMinutes / CALENDAR.minutesPerDay) * CALENDAR.minutesPerDay
      simWorld.clock.totalMinutes = dayStart + hour * 60
    },
    setSpeed: (speed) => {
      runtime.loop.speed = speed
    },
    getTicks: () => simWorld.world.tickCount,
    isCreated: () => runtime.player !== null,
    getNeeds: () => (runtime.player !== null ? { ...simWorld.getNeeds(runtime.player)! } : null),
    getPose: () => (runtime.player !== null ? simWorld.getPose(runtime.player) : null),
    getAnimation: () => (runtime.player !== null ? simWorld.getAnimation(runtime.player) : null),
    getCarrying: () =>
      runtime.player !== null
        ? (simWorld.world.getComponent(runtime.player, Carrying)?.kind ?? null)
        : null,
    getQueue: () => {
      if (runtime.player === null) return []
      const queue = simWorld.getQueue(runtime.player)
      if (!queue) return []
      const chips = []
      if (queue.current) {
        chips.push({
          id: queue.current.id,
          interactionId: queue.current.interactionId,
          phase: queue.current.phase,
          lingering: queue.current.linger === true,
        })
      }
      // Next to `current` rather than at the back, because it is not queued
      // behind anything: the two run at the same time.
      if (queue.companion) {
        chips.push({
          id: queue.companion.id,
          interactionId: queue.companion.interactionId,
          phase: queue.companion.phase,
          lingering: queue.companion.linger === true,
        })
      }
      for (const a of queue.queue) {
        chips.push({ id: a.id, interactionId: a.interactionId, phase: 'queued', lingering: false })
      }
      return chips
    },
    getTraits: () => (runtime.player === null ? [] : simWorld.getTraits(runtime.player)),
    getAppearance: () => {
      if (runtime.player === null) return null
      const ids = simWorld.getAppearance(runtime.player)
      const colors = simColors(runtime.player)
      if (!ids || !colors) return null
      return {
        sex: simWorld.getSex(runtime.player) ?? null,
        ids,
        colors,
        hairStyle: simHairStyle(runtime.player),
      }
    },
    setAppearance: (look) => {
      if (runtime.player === null) return false
      const identity = simWorld.world.getComponent(runtime.player, Identity)
      if (!identity) return false
      identity.appearance = appearanceFrom({
        skin: look.skin ?? identity.appearance?.skin,
        hair: look.hair ?? identity.appearance?.hair,
      })
      if (look.sex) identity.sex = look.sex
      return true
    },
    getPosition: () => {
      if (runtime.player === null) return null
      const pos = runtime.simWorld.world.getComponent(runtime.player, Position)
      return pos ? { x: pos.x, y: pos.y, z: pos.z } : null
    },
    getBuildCounts: () => {
      const snap = runtime.build.snapshot()
      return { walls: snap.walls.length, tiles: snap.tiles.length, stairs: snap.stairs.length }
    },
    getBuildStyles: () => {
      const snap = runtime.build.snapshot()
      const coverings: Record<string, number> = {}
      const finishes: Record<string, number> = {}
      for (const w of snap.walls) coverings[w.covering] = (coverings[w.covering] ?? 0) + 1
      for (const t of snap.tiles) finishes[t.finish] = (finishes[t.finish] ?? 0) + 1
      return { coverings, finishes }
    },
    pathTo: (x, y, z) => {
      if (runtime.player === null) return null
      const pos = runtime.simWorld.world.getComponent(runtime.player, Position)
      if (!pos) return null
      const snapped = runtime.nav.closestPoint({ x, y, z })
      const path = snapped ? runtime.nav.findPath(pos, snapped) : null
      return {
        snapped,
        points: path?.length ?? 0,
        maxY: path ? Math.max(...path.map((p) => p.y ?? 0)) : -1,
      }
    },
    screenPos: (defId) => {
      const placed = runtime.objects.find((o) => o.placement.defId === defId)
      if (!placed) return null
      return project(placed.placement.x, 0.6, placed.placement.z)
    },
    screenPosAt: (x, y, z) => project(x, y, z),
    getRenderStats: () => {
      const { calls, triangles } = cameraHolderModule.cameraHolder.render
      // Which groups are actually drawing. Twice now a plausible guess about
      // where the draw calls went has been wrong, and each wrong guess cost a
      // round of "optimising" something that was never the problem.
      const drawn: Record<string, number> = {}
      const scene = cameraHolderModule.cameraHolder.scene
      scene?.traverse((o) => {
        if (!(o as { isMesh?: boolean }).isMesh) return
        for (let n: typeof o | null = o; n; n = n.parent) if (!n.visible) return
        let label = 'unlabelled'
        for (let n: typeof o | null = o; n; n = n.parent) {
          if (n.name) { label = n.name; break }
        }
        drawn[label] = (drawn[label] ?? 0) + 1
      })
      const cam = cameraHolderModule.cameraHolder.camera
      const camera = cam ? { x: +cam.position.x.toFixed(1), y: +cam.position.y.toFixed(1), z: +cam.position.z.toFixed(1) } : null
      return {
        calls,
        triangles,
        objects: simWorld.listObjects().length,
        drawn,
        camera,
        cost: { ...cameraHolderModule.cameraHolder.cost },
      }
    },
    getArt: () => {
      const scene = cameraHolderModule.cameraHolder.scene
      /**
       * The shared, vertex-coloured material under a named group.
       *
       * `vertexColors` is what picks it out, and it is the right filter rather
       * than a convenient one: the merged village and the merged furniture are
       * precisely the surfaces that carry their colour in their vertices, so
       * they are the two `sharedMaterial` caches this call exists to watch.
       * Taking the *first* mesh instead answers with a venue sign, which builds
       * its own `meshStandardMaterial` and is ungraded in every treatment — a
       * true fact about the signs and no evidence at all about the palette.
       */
      const materialUnder = (group: string) => {
        let found: { type: string; flatShading: boolean } | null = null
        scene?.traverse((o) => {
          if (found || !(o as { isMesh?: boolean }).isMesh) return
          let named = false
          for (let n: typeof o | null = o; n; n = n.parent) if (n.name === group) named = true
          if (!named) return
          const material = (
            o as unknown as {
              material?: { type?: string; flatShading?: boolean; vertexColors?: boolean }
            }
          ).material
          if (material?.type && material.vertexColors) {
            found = { type: material.type, flatShading: !!material.flatShading }
          }
        })
        return found as { type: string; flatShading: boolean } | null
      }
      const shell = materialUnder('shells')
      const furniture = materialUnder('objects')
      return {
        style: currentTreatment(),
        shellMaterial: shell?.type ?? null,
        shellFlatShading: shell?.flatShading ?? null,
        furnitureMaterial: furniture?.type ?? null,
      }
    },
    queueByDefId: (defId, interactionId) => {
      if (runtime.player === null) return false
      const placed = runtime.objects.find((o) => o.placement.defId === defId)
      if (!placed) return false
      return simWorld.queueInteraction(runtime.player, placed.entity, interactionId)
    },
    setNeed: (need, value) => {
      if (runtime.player === null) return
      const needs = simWorld.getNeeds(runtime.player)
      if (needs) needs[need] = value
    },
    setAutonomy: (enabled) => {
      if (runtime.player !== null) simWorld.setAutonomyEnabled(runtime.player, enabled)
    },
    getSims: () =>
      simWorld.listSims().map(({ entity, identity, dormant, atWork }) => {
        const pos = simWorld.world.getComponent(entity, Position)
        const career = simWorld.getCareer(entity)
        const queue = simWorld.world.getComponent(entity, ActionQueue)
        // The posture and the pastime, in that order. `companion` is the half
        // that is actually doing something; `current` is the chair it is done
        // from, and reporting it alone is what made the inner life invisible.
        const doing = [queue?.current, queue?.companion]
          .filter((a): a is NonNullable<typeof a> => !!a)
          .map((a) => `${a.interactionId}/${a.phase}`)
          .join(' + ')
        return {
          name: `${identity.firstName} ${identity.lastName}`,
          x: pos?.x ?? 0,
          z: pos?.z ?? 0,
          dormant,
          atWork,
          job: career ? (career.def.levels[career.data.level]?.title ?? career.def.name) : null,
          walking: simWorld.world.hasComponent(entity, Movement),
          doing: doing || null,
        }
      }),
    moveSim: (firstName, x, z) => {
      const sim = simWorld.listSims().find((s) => s.identity.firstName === firstName)
      const pos = sim && simWorld.world.getComponent(sim.entity, Position)
      if (!sim || !pos) return false
      pos.x = x
      pos.z = z
      // Put them on the map, not just at these coordinates. Residents keep
      // their own hours now, so a sim who is asleep behind their own front
      // door or inside their workplace is not rendered — teleporting one and
      // leaving them invisible makes this a debug tool that lies.
      simWorld.wake(sim.entity)
      return true
    },
    getFriendship: (firstName) => {
      if (runtime.player === null) return 0
      const sim = simWorld.listSims().find((s) => s.identity.firstName === firstName)
      if (!sim) return 0
      return simWorld.getRelationship(runtime.player, sim.entity).friendship
    },
    queueSocialByName: (firstName, socialId) => {
      if (runtime.player === null) return false
      const sim = simWorld.listSims().find((s) => s.identity.firstName === firstName)
      if (!sim) return false
      return simWorld.queueSocial(runtime.player, sim.entity, socialId)
    },
    forceBill: (amount) => {
      simWorld.billing.pending = amount
      simWorld.billing.issuedDay = simWorld.clock.day
      simWorld.billing.lastIssueDay = simWorld.clock.day
    },
    setSeason: (season) => {
      const index = CALENDAR.seasons.indexOf(season)
      if (index < 0) return
      const hour = simWorld.clock.hourOfDay
      simWorld.clock.totalMinutes =
        index * CALENDAR.daysPerSeason * CALENDAR.minutesPerDay + hour * 60
    },
    setWeatherKind: (kind) => {
      simWorld.setWeather(kind, 0.85)
      // debug shortcut: show the matching ground state immediately
      simWorld.weather.snowCover = kind === 'snow' ? 0.75 : 0
      simWorld.weather.wetness = kind === 'rain' ? 0.7 : 0
    },
    getBodyTemp: () => (runtime.player !== null ? simWorld.getBodyTemp(runtime.player) : 0),
    setOutfitKind: (kind) => {
      if (runtime.player !== null) simWorld.setOutfit(runtime.player, kind)
    },
    getGroceries: () => simWorld.groceries,
    getCarFuel: () => simWorld.findCar()?.data.fuel ?? null,
    getObjects: () =>
      simWorld.listObjects().map(({ def, data }) => ({
        defId: def.id,
        x: data.position.x,
        z: data.position.z,
        household: data.household ?? null,
        parked: data.parkedAt !== undefined,
      })),
    assignCareerNow: (careerId) =>
      runtime.player !== null && simWorld.assignCareer(runtime.player, careerId) !== null,
    getDutyInfo: () => {
      if (runtime.player === null) return null
      const duty = simWorld.getDuty(runtime.player)
      if (!duty) return null
      const task = duty.tasks[duty.taskIndex]
      const target =
        task === undefined
          ? null
          : task.location === 'crime-scene'
            ? (duty.crimeScene ?? null)
            : task.location
      return {
        taskId: task?.id ?? 'done',
        taskIndex: duty.taskIndex,
        score: duty.score,
        target: target ? { x: target.x, z: target.z } : null,
      }
    },
    forceCrime: () => simWorld.triggerCrime() !== null,
    forceEmergency: (kind, x, z) =>
      simWorld.startEmergency(kind, x !== undefined && z !== undefined ? { x, z } : undefined) !==
      null,
    getEmergencies: () =>
      simWorld.listEmergencies().map(({ data }) => ({
        kind: data.kind,
        x: data.x,
        z: data.z,
        workLeft: data.workLeft,
      })),
    walkTo: (x, z) => {
      if (runtime.player === null) return false
      const snapped = runtime.nav.closestPoint({ x, z })
      return snapped ? simWorld.queueGoHere(runtime.player, snapped) : false
    },
    killSimByName: (firstName, cause) => {
      const target =
        firstName === '@player' && runtime.player !== null
          ? runtime.player
          : simWorld.listSims().find((s) => s.identity.firstName === firstName)?.entity
      if (target === undefined) return false
      simWorld.killSim(target, cause)
      return true
    },
    getGraves: () =>
      simWorld
        .listObjects()
        .filter(({ def }) => def.id === 'gravestone')
        .map(({ data }) => ({
          x: data.position.x,
          z: data.position.z,
          inscription: data.inscription ?? null,
        })),
    getGameOver: () => (simWorld.gameOver ? { ...simWorld.gameOver } : null),
    getFuneralStages: () => simWorld.funerals.map((f) => f.stage),
    runMinutes: (minutes) => {
      const dt = CALENDAR.simMinutesPerTick
      const ticks = Math.min(Math.round(minutes / dt), (3 * 24 * 60) / dt)
      for (let i = 0; i < ticks; i++) simWorld.world.tick(dt)
    },
    getAudioState: () => audio.state(),
    focusCamera: (x, z, distance = 10) => {
      const { camera, controls } = cameraHolderModule.cameraHolder
      if (!camera || !controls) return false
      controls.target.set(x, 0.5, z)
      camera.position.set(x + distance, distance * 0.85, z + distance)
      controls.update()
      return true
    },
  }
}
