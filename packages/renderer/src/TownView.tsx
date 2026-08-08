import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { WALL_THICKNESS, buildingShell, doorwayOf } from '@simper/core'
import { ART } from './artDirection'
import { lerpHex } from './color'
import { MeshBuilder, shade } from './geometry'
import { groundVaried, nightWash, patchTint, patchedPlane } from './ground'
import { lampStrength } from './InteriorLights'
import { PALETTE } from './palette'
import { lawnColor, useWorldSurface } from './season'
import { sharedMaterial, surfaceMaterial } from './surface'
import type { WorldSurface } from './season'

/** A mesh that is scenery and nothing else never answers the raycaster. */
const NO_RAYCAST = () => {}

/** Structural mirrors of content's town types (renderer stays decoupled). */
export interface TownRoad {
  x1: number
  z1: number
  x2: number
  z2: number
  width: number
}

export interface TownVenue {
  id: string
  kind: string
  label: string
  x: number
  z: number
  w: number
  d: number
  door: { x: number; z: number }
  color: string
  tall?: boolean
}

/** An internal wall, in world coordinates, tagged with the building it divides. */
export interface TownPartition {
  x: number
  z: number
  w: number
  d: number
  h: number
  building: string
}

export interface TownLike {
  roads: TownRoad[]
  venues: TownVenue[]
  /**
   * Optional so older callers — `tools/screenshots/capture.mjs`, the tests —
   * still typecheck. A village with no partitions draws exactly as it did.
   */
  partitions?: TownPartition[]
  river: { x: number; width: number; z1: number; z2: number }
  lake: { x: number; z: number; radius: number }
  bridges: Array<{ x: number; z: number; w: number; d: number }>
  streetlights: Array<{ x: number; z: number }>
  /**
   * Property boundaries, with a gap where each gate is. Optional for the same
   * reason `partitions` is: a village with no boundaries draws as it always did.
   *
   * `kind` and `tint` are appearance only — the navmesh blocks all three the
   * same — and they exist because eighteen identical hedges read as one hedge
   * drawn eighteen times.
   */
  fences?: Array<{
    x: number
    z: number
    w: number
    d: number
    h: number
    kind?: string
    tint?: number
  }>
  /** Front paths: the dirt from a doorstep out through a gate to the kerb. */
  paths?: Array<{ x: number; z: number; w: number; d: number }>
  /** Lawns, gate posts, bushes, beds — everything inside a boundary. */
  gardens?: Array<{
    kind: string
    x: number
    z: number
    w: number
    d: number
    h: number
    tint: number
  }>
  npcHomes: Array<{
    /** Household id — what `occupancy` names when it says a light is on. */
    id?: string
    x: number
    z: number
    color: string
    w?: number
    d?: number
    door?: { x: number; z: number }
  }>
}

/**
 * The village's surface: matte, flat-shaded, and deliberately not PBR.
 *
 * Measured on software GL, town-wide: swapping the big matte surfaces —
 * terrain, roads, shells, lawns — from `meshStandardMaterial` to Lambert took
 * the frame from 436 ms to 373 ms, and swapping *every* material in the scene
 * bought exactly the same 63 ms, i.e. all of the win is in the few surfaces
 * that cover most of the screen. Nothing here is glossy or metallic and there
 * is no environment map, so the GGX lobe standard shading computes per pixel
 * had nothing to reflect. Lambert in three r150+ is per-fragment and honours
 * `flatShading`, so the faceted look is unchanged.
 */
const Mat = ({
  color,
  opacity = 1,
  vertexColors = false,
}: {
  color: string
  opacity?: number
  /** For a patched ground plane, whose grey ramp multiplies this colour. */
  vertexColors?: boolean
}) => <primitive object={villageMaterial(color, opacity, vertexColors)} attach="material" />

/**
 * One material per colour in the village, built once and shared.
 *
 * Two things this buys beyond the treatment. Every surface in the town used to
 * declare its own inline `<meshLambertMaterial>` — which is a *new material
 * object per mesh*, and therefore a shader program lookup and a uniform upload
 * three's renderer cannot batch away — and the village has about thirty
 * distinct colours across several hundred meshes. And it means a look can
 * change what a surface *is* (Lambert or standard, faceted or smooth) in one
 * place rather than in seventeen inline literals that were never chosen against
 * each other.
 */
const villageMaterials = new Map<string, THREE.Material>()

function villageMaterial(color: string, opacity: number, vertexColors = false): THREE.Material {
  // the treatment is a variant of the material like any other: it decides the
  // graded colour, Lambert-or-standard, the roughness and `flatShading`
  const key = `${ART.name}|${color}|${opacity}|${vertexColors}`
  let found = villageMaterials.get(key)
  if (!found) {
    found = surfaceMaterial({ color, opacity, vertexColors })
    villageMaterials.set(key, found)
  }
  return found
}

/**
 * The one material every merged geometry in the village shares.
 *
 * The shells, the roads, the fences, the gardens and the props all carry their
 * colour in their vertices (`MeshBuilder`), so they need nothing from the
 * material but a lighting model — which makes them the cheapest thing in the
 * scene and the easiest thing for a treatment to restyle.
 */
const merged = () => sharedMaterial('town-merged', () => surfaceMaterial({ vertexColors: true }))

/**
 * How much of a building's walls to draw.
 *
 * The same three settings the player's own house has had all along; the build
 * bar drives them town-wide now, so "walls: cutaway" means every building, not
 * just the one on the starter lot.
 */
export type ShellMode = 'full' | 'cutaway' | 'down'

/**
 * Wall height per mode, in metres — not as a fraction of the building.
 *
 * It used to be a fraction, and a fraction cannot mean the same thing to a
 * 2.8 m cottage and a 7 m school: `cutaway` was ×1, so cutting the walls left
 * every building in the village standing at its full height with its roof
 * taken off, while the player's own house dropped to 1.05 m. That is exactly
 * what the owner reported — *his own house looks right and the others look
 * like a different, taller storey* — and it is why the default view reads as a
 * village of roofless boxes.
 *
 * A cut wall is a cut wall at 1.2 m whatever it is cut from, and `BuildView`
 * uses the same two numbers for the player's lot. Change them together or the
 * complaint comes straight back.
 */
export const CUT_WALL_HEIGHT = 1.2
export const DOWN_WALL_HEIGHT = 0.25
/** The player's own walls, and therefore where their roof starts. */
export const FULL_WALL_HEIGHT = 2.85

/**
 * A building the player is standing in opens up whatever the mode says — and
 * it opens up to the *cutaway* height, so walking through a door looks like
 * the setting the player already understands rather than a fourth state.
 */
const wallHeightFor = (mode: ShellMode, height: number, occupied: boolean): number => {
  if (occupied || mode === 'cutaway') return Math.min(CUT_WALL_HEIGHT, height)
  if (mode === 'down') return Math.min(DOWN_WALL_HEIGHT, height)
  return height
}

/** A roof needs walls under it; there is no roof over a cutaway. */
const roofedIn = (mode: ShellMode, occupied: boolean): boolean => mode === 'full' && !occupied

/**
 * A partition is the same plaster as the shell, one shade back.
 *
 * Carried as a colour rather than a second material: an internal wall painted
 * the same as the outer one reads as a single blob from above, and a wall in a
 * contrasting colour reads as furniture. A tint of the building's own colour
 * says "this is the same building, further in", which is what it is.
 */
const PARTITION_TINT = 0.72

// ── the parts a building is made of ────────────────────────────────────────

/** Floor slab: an interior reads as a room and not as a hole. */
const FLOOR_TOP = 0.12
const FLOOR_COLOR = '#cbbfa8'

/**
 * Door: head height, leaves, jambs and the mullion between them.
 *
 * The opening `buildingShell` leaves is 2.6 m so two sims never jam in it, and
 * a 2.6 m single slab of wood reads as a barn. The jambs take 0.3 m off each
 * side — which is exactly the band recast erodes around the wall, so nothing a
 * sim can walk on is drawn over — and a mullion splits what is left into two
 * leaves, which is what makes it read as a door rather than a panel.
 */
const DOOR_HEIGHT = 2.1
const DOOR_JAMB = 0.3
const DOOR_MULLION = 0.12
const DOOR_COLOR = '#8f5c37'
const DOOR_FRAME_COLOR = '#5c3a26'

/**
 * Windows.
 *
 * The glass is a third of the wall's thickness and centred in it, so it is
 * recessed 30 cm behind the plaster on both sides. That is not decoration: a
 * pane the same thickness as its wall has its two big faces exactly coplanar
 * with the wall's, which is the vertical flicker the owner reported at every
 * window in his house.
 */
const SILL_HEIGHT = 0.95
const HEAD_HEIGHT = 2.15
const WINDOW_WIDTH = 1.3
/** Window pitch, and the clearance kept from a corner or a doorway. */
const WINDOW_PITCH = 3.1
const WINDOW_MARGIN = 1.0
const GLASS_COLOR = '#a9cddf'

/** Eaves overhang, and how steep a roof gets. */
const EAVE = 0.5
const ROOF_THICKNESS = 0.18

// ── After dark ─────────────────────────────────────────────────────────────
//
// The owner, having played a night: *"de noche, veo solamente que hay luz en mi
// casa… las luces de la calle, no tienen/emiten luces!"* He was right twice.
// The street lamps were an emissive bead on a pole and threw nothing, and the
// only building in the village with any light in it was his own, because
// `InteriorLights` is mounted for the player's house alone — forty people lived
// in the dark ones.
//
// **None of this is a light.** A real point light per lamp is fifty lights in a
// scene three.js compiles a shader for; a real light per house is fifty more.
// Everything below is geometry: a pool of light is a disc with a black rim
// drawn additively, a lit window is a box a shade bigger than its own glass,
// and a room with the lamp on is a warm sheet just above its floorboards.
// **All of it merges into one geometry and one draw call**, the same trick the
// village's walls have used since F4, and the only per-frame cost is the
// material's colour — which is where the dusk ramp lives, so nothing is rebuilt
// as the sun goes down.
//
// The three real lights this file does mount are in `LampLights`, and they
// follow the camera. See its comment for why three.

/** The colour of the pool a street lamp throws, and how far it reaches. */
const LAMP_POOL = '#ffd08a'
const POOL_RADIUS = 7.5
/** A lit window seen from the street, and a lit room seen from above. */
const WINDOW_GLOW = '#ffcf8a'
const ROOM_GLOW = '#ffbe72'

/**
 * How much of the village still has a light on at this hour.
 *
 * This is the **fallback**, used until the app can tell the renderer who is
 * actually at home (`TownViewProps.occupancy`). It is deliberately not "every
 * window in the village is lit all night": a village where nothing ever goes
 * dark reads as a texture, and the thing that makes a night look inhabited is
 * that the pattern changes — the place is nearly all lit at nine, half lit at
 * midnight, and down to a couple of windows before dawn.
 */
function awakeFraction(hour: number): number {
  const h = ((hour % 24) + 24) % 24
  if (h >= 18) return h < 22.5 ? 0.85 : 0.5
  if (h < 1.5) return 0.5
  if (h < 5) return 0.15
  if (h < 7.5) return 0.45
  return 0
}

/** A stable 0..1 from a string — the same building answers the same way. */
function hash01(id: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 0x01000193)
  }
  return ((h >>> 0) % 100000) / 100000
}

/** A grey, so a material's `color` can scale a whole merged geometry. */
function greyOf(value: number): string {
  const v = Math.round(Math.max(0, Math.min(1, value)) * 255)
    .toString(16)
    .padStart(2, '0')
  return `#${v}${v}${v}`
}

interface BuildingSpec {
  x: number
  z: number
  w: number
  d: number
  door: { x: number; z: number }
  color: string
  /** Wall height with the walls up. */
  height: number
  roofColor: string
}

/**
 * One wall of a building, with windows punched through it.
 *
 * The slab arrives from `buildingShell` in core — the very same call the
 * navmesh makes — and is cut into a sill band, a head band and the piers
 * between the openings. Doing it here rather than in core is deliberate: the
 * navmesh wants a solid box and a player wants to see a window, and a window
 * that blocked a sim would be a wall.
 */
function addWall(
  /** Null when only the lit panes are wanted: the walls are already drawn. */
  out: MeshBuilder | null,
  slab: { x: number; z: number; w: number; d: number },
  top: number,
  color: string,
  windows: boolean,
  /** Where a lit pane goes, when somebody is home. Never the same box twice. */
  glow?: MeshBuilder,
): void {
  const alongX = slab.w >= slab.d
  const length = alongX ? slab.w : slab.d
  const thickness = alongX ? slab.d : slab.w
  const put = (offset: number, span: number, y: number, h: number, c: string, t = thickness) => {
    if (!out || span <= 0.02 || h <= 0.02) return
    out.box(
      { x: slab.x + (alongX ? offset : 0), y, z: slab.z + (alongX ? 0 : offset) },
      alongX ? span : t,
      h,
      alongX ? t : span,
      c,
    )
  }

  const usable = length - 2 * WINDOW_MARGIN
  const count = windows && top >= HEAD_HEIGHT + 0.35 ? Math.min(5, Math.floor(usable / WINDOW_PITCH)) : 0
  if (count < 1) {
    put(0, length, top / 2, top, color)
    return
  }

  // sill band and head band run the whole length; the piers fill what is left
  put(0, length, SILL_HEIGHT / 2, SILL_HEIGHT, color)
  put(0, length, (HEAD_HEIGHT + top) / 2, top - HEAD_HEIGHT, color)

  const centres: number[] = []
  for (let i = 0; i < count; i++) {
    centres.push(-usable / 2 + (usable * (i + 0.5)) / count)
  }
  const bandY = (SILL_HEIGHT + HEAD_HEIGHT) / 2
  const bandH = HEAD_HEIGHT - SILL_HEIGHT
  let cursor = -length / 2
  for (const centre of centres) {
    const from = centre - WINDOW_WIDTH / 2
    const to = centre + WINDOW_WIDTH / 2
    put((cursor + from) / 2, from - cursor, bandY, bandH, color)
    put(centre, WINDOW_WIDTH, bandY, bandH, GLASS_COLOR, thickness / 3)
    if (glow) {
      // A shade bigger than the pane on every axis, so it contains the glass
      // rather than sharing a face with it — two coplanar faces is the flicker
      // this file has already been fixed for four times. It pokes out of both
      // reveals, which is what makes a lit window read from inside as well.
      const target = { x: slab.x, z: slab.z, w: slab.w, d: slab.d }
      glow.box(
        {
          x: target.x + (alongX ? centre : 0),
          y: bandY,
          z: target.z + (alongX ? 0 : centre),
        },
        alongX ? WINDOW_WIDTH + 0.06 : thickness / 3 + 0.12,
        bandH + 0.06,
        alongX ? thickness / 3 + 0.12 : WINDOW_WIDTH + 0.06,
        WINDOW_GLOW,
      )
    }
    // a sill, sticking out both sides: the ledge is what tells you at a glance
    // that the pale rectangle is a window and not a painted panel
    put(centre, WINDOW_WIDTH + 0.34, SILL_HEIGHT, 0.1, shade(color, 0.88), thickness + 0.22)
    cursor = to
  }
  put((cursor + length / 2) / 2, length / 2 - cursor, bandY, bandH, color)
}

/**
 * The door: a lintel over it, a jamb each side and two leaves inside it.
 *
 * `buildingShell` leaves a 2.6 m hole so two sims never jam in a doorway, and
 * for two releases that hole was the whole of a village door — nothing in it,
 * and above it the wall simply stopped. The leaves sit in the middle of the
 * wall's own 0.9 m thickness, which both reads as a reveal and puts 30 cm of
 * daylight between the door and the plaster, so neither can fight the other.
 */
function addDoor(
  out: MeshBuilder,
  gap: { x: number; z: number; width: number; alongX: boolean; nx: number; nz: number },
  top: number,
  color: string,
): void {
  if (gap.width <= 0.4 || top < DOOR_HEIGHT * 0.75) return
  const t = WALL_THICKNESS
  const head = Math.min(DOOR_HEIGHT, top)
  const put = (offset: number, span: number, y: number, h: number, c: string, depth: number, push = 0) => {
    if (span <= 0.02 || h <= 0.02) return
    out.box(
      {
        x: gap.x + (gap.alongX ? offset : push * gap.nx),
        y,
        z: gap.z + (gap.alongX ? push * gap.nz : offset),
      },
      gap.alongX ? span : depth,
      h,
      gap.alongX ? depth : span,
      c,
    )
  }

  // the wall above the door. Only drawn, never blocked: a lintel among the
  // navmesh's slabs is a building nobody can get into.
  put(0, gap.width, (head + top) / 2, top - head, color, t)

  const half = gap.width / 2
  for (const side of [-1, 1]) {
    put(side * (half - DOOR_JAMB / 2), DOOR_JAMB, head / 2, head, DOOR_FRAME_COLOR, t)
  }
  // the leaves sit in the middle of the wall's own thickness, which is both a
  // reveal to look at and 30 cm of daylight between the door and the plaster,
  // so neither can fight the other for a pixel
  const inset = t / 2 - 0.22
  const leaf = (gap.width - 2 * DOOR_JAMB - DOOR_MULLION) / 2
  for (const side of [-1, 1]) {
    put(side * ((leaf + DOOR_MULLION) / 2), leaf, head / 2, head - 0.04, DOOR_COLOR, 0.14, inset)
  }
  put(0, DOOR_MULLION, head / 2, head, DOOR_FRAME_COLOR, 0.16, inset)
  // a step, so the door has a threshold rather than floating over the grass
  put(0, gap.width + 0.3, FLOOR_TOP / 2, FLOOR_TOP, shade(color, 0.82), t + 0.4, t / 2 + 0.15)
}

/**
 * A pitched roof, and the two gable walls that close it.
 *
 * The gables are the fix for the owner's first complaint. A pane sloping from
 * a ridge down to an eave leaves a triangle of open air at each end of the
 * ridge, and nothing was ever drawn in it — so every house in the village had
 * a 1.4 m hole above its walls, the player's own had 2.2 m, and you could look
 * straight through the roof into the bedroom. The pane's centre plane passes
 * exactly through the top outer corner of the wall it lands on, so the roof
 * beds into the wall instead of hovering over it.
 */
function addRoof(out: MeshBuilder, b: BuildingSpec, wallColor: string): void {
  const ridgeAlongX = b.w >= b.d
  const major = ridgeAlongX ? b.w : b.d
  const minor = ridgeAlongX ? b.d : b.w
  const rise = Math.min(2.6, Math.max(0.9, minor * 0.28))
  const run = minor / 2
  const slope = Math.hypot(run, rise)
  const length = slope + EAVE
  const angle = Math.atan2(rise, run)
  const cos = run / slope
  const sin = rise / slope

  for (const side of [1, -1]) {
    const across = side * (length / 2) * cos
    const y = b.height + rise - (length / 2) * sin
    if (ridgeAlongX) {
      out.box(
        { x: b.x, y, z: b.z + across, tiltX: side * angle },
        major + 2 * EAVE,
        ROOF_THICKNESS,
        length,
        b.roofColor,
      )
    } else {
      out.box(
        { x: b.x + across, y, z: b.z, tiltZ: -side * angle },
        length,
        ROOF_THICKNESS,
        major + 2 * EAVE,
        b.roofColor,
      )
    }
  }

  // the triangle at each end of the ridge, sitting on the end wall — which is
  // *centred* on the footprint line, not tucked inside it
  const t = WALL_THICKNESS
  for (const end of [1, -1]) {
    const at = (end * major) / 2
    out.gable(
      ridgeAlongX
        ? { x: b.x + at, y: b.height, z: b.z, turnY: Math.PI / 2 }
        : { x: b.x, y: b.height, z: b.z + at },
      minor,
      rise,
      t,
      wallColor,
    )
  }
}

/**
 * Every box a building is made of, for both the merged village and the one
 * building the player happens to be standing in.
 *
 * There used to be two implementations of this — React meshes for the occupied
 * building, slabs for the merged one — and they disagreed about wall height,
 * about roofs and about doors. One generator is the only way they cannot.
 */
function addBuilding(
  out: MeshBuilder | null,
  b: BuildingSpec,
  mode: ShellMode,
  occupied: boolean,
  partitions: Array<{ x: number; z: number; w: number; d: number; h: number }>,
  /** Set when somebody is home: the lit panes and the glow off the floor. */
  glow?: MeshBuilder,
): void {
  const top = wallHeightFor(mode, b.height, occupied)
  const roofed = roofedIn(mode, occupied)
  const doorLocal = { x: b.door.x - b.x, z: b.door.z - b.z }

  if (glow) {
    // The room seen from above, which is what *cutaway* — the mode the game
    // boots into — actually shows you. Windows are no use there: cut to 1.2 m
    // a wall has no window in it, so the only way to say "the lamp is on in
    // here" is the light lying on the floorboards.
    glow.box(
      { x: b.x, y: FLOOR_TOP + 0.03, z: b.z },
      b.w - WALL_THICKNESS - 0.5,
      0.02,
      b.d - WALL_THICKNESS - 0.5,
      ROOM_GLOW,
    )
  }
  if (out) {
    out.box(
      { x: b.x, y: FLOOR_TOP / 2, z: b.z },
      b.w - WALL_THICKNESS,
      FLOOR_TOP,
      b.d - WALL_THICKNESS,
      FLOOR_COLOR,
    )
  }
  for (const slab of buildingShell(0, 0, b.w, b.d, doorLocal, top)) {
    addWall(
      out,
      { x: b.x + slab.x, z: b.z + slab.z, w: slab.w, d: slab.d },
      top,
      b.color,
      mode === 'full',
      glow,
    )
  }
  if (!out) return
  const gap = doorwayOf(b.x, b.z, b.w, b.d, b.door)
  addDoor(out, gap, top, b.color)
  for (const wall of partitions) {
    const h = Math.min(top, wall.h)
    out.box({ x: wall.x, y: h / 2, z: wall.z }, wall.w, h, wall.d, shade(b.color, PARTITION_TINT))
  }
  if (roofed) addRoof(out, b, b.color)
}

/** Is `point` standing inside this footprint (with a small doorway margin)? */
function isInside(
  point: { x: number; z: number } | null | undefined,
  cx: number,
  cz: number,
  w: number,
  d: number,
): boolean {
  if (!point) return false
  return Math.abs(point.x - cx) <= w / 2 + 0.6 && Math.abs(point.z - cz) <= d / 2 + 0.6
}

// ── The village, in two draw calls ─────────────────────────────────────────
//
// Measured: the town view cost ~1000 draw calls to draw 29,000 triangles.
// That is not a triangle problem, it is a *number of objects* problem — the
// CPU spends the frame telling the GPU about boxes instead of drawing them.
// Roughly 420 of those calls were building shells: fifteen venues and
// thirty-six houses, each a little group of five walls, a floor and a roof,
// and each of them drawn a second time into the shadow map.
//
// None of it moves. So none of it needs to be its own object: the whole
// village merges into one geometry, with the colour carried per vertex instead
// of per material. Doors, windows, sills and gables cost triangles inside that
// one geometry and not a single extra call.
//
// Two things are deliberately kept out of the merge:
//  - the building the player is standing in, which cuts its walls down and
//    drops its roof, and is therefore the one building that *does* change; and
//  - the signs, because a sign is how you tell the sawmill from the dairy.

const VENUE_HEIGHT = 4
const TALL_VENUE_HEIGHT = 7
/** Matches `HOME_HEIGHT` in content, which is what the navmesh blocks. */
const HOME_HEIGHT = 3

const venueHeight = (venue: TownVenue): number =>
  venue.tall ? TALL_VENUE_HEIGHT : VENUE_HEIGHT

const homeOf = (home: TownLike['npcHomes'][number]) => {
  const w = home.w ?? 7
  const d = home.d ?? 6
  return {
    x: home.x,
    z: home.z,
    w,
    d,
    // older callers passed homes without a door; the front is the sensible guess
    door: home.door ?? { x: home.x, z: home.z + d / 2 + 1.5 },
    color: home.color,
    height: HOME_HEIGHT,
    roofColor: PALETTE.roofCoral,
  }
}

const venueSpec = (venue: TownVenue): BuildingSpec => ({
  x: venue.x,
  z: venue.z,
  w: venue.w,
  d: venue.d,
  door: venue.door,
  color: venue.color,
  height: venueHeight(venue),
  roofColor: PALETTE.roofSlate,
})

/** Is this venue a building at all, or a piece of ground? */
const isGround = (venue: TownVenue): boolean =>
  venue.kind === 'park' || venue.kind === 'cemetery'

function MergedTown({
  town,
  mode,
  occupiedId,
  onVenueClick,
  onVenuePointerOver,
}: {
  town: TownLike
  mode: ShellMode
  /** The one building left out of the merge, by id. */
  occupiedId: string | null
  onVenueClick?: ((venue: TownVenue, e: ThreeEvent<MouseEvent>) => void) | undefined
  onVenuePointerOver?: (() => void) | undefined
}) {
  const geometry = useMemo(() => {
    const out = new MeshBuilder()
    for (const venue of town.venues) {
      if (venue.id === occupiedId || isGround(venue)) continue
      addBuilding(
        out,
        venueSpec(venue),
        mode,
        false,
        (town.partitions ?? []).filter((w) => w.building === venue.id),
      )
    }
    for (const [i, home] of town.npcHomes.entries()) {
      if (`home:${i}` === occupiedId) continue
      addBuilding(out, homeOf(home), mode, false, [])
    }
    return out.build()
  }, [town, mode, occupiedId])

  // The merged geometry is rebuilt whenever the player crosses a threshold or
  // the wall mode changes; the old one has to go back to the GPU or the walk
  // from the shop to the dairy leaks a village a time.
  useEffect(() => () => geometry?.dispose(), [geometry])

  /**
   * One mesh means one raycast hit for the whole village, so the venue is
   * found from where the ray landed rather than from which object owns it.
   */
  const handleClick = useMemo(() => {
    if (!onVenueClick) return undefined
    return (e: ThreeEvent<MouseEvent>) => {
      const hit = town.venues.find(
        (v) =>
          v.id !== occupiedId &&
          Math.abs(e.point.x - v.x) <= v.w / 2 + 0.6 &&
          Math.abs(e.point.z - v.z) <= v.d / 2 + 0.6,
      )
      if (hit) onVenueClick(hit, e)
    }
  }, [onVenueClick, town.venues, occupiedId])

  if (!geometry) return null
  return (
    <group name="shells">
      <mesh
        geometry={geometry}
        castShadow={mode === 'full'}
        receiveShadow
        onClick={handleClick}
        onPointerOver={onVenuePointerOver}
      >
        <primitive object={merged()} attach="material" />
      </mesh>
    </group>
  )
}

/** The one building the player is standing in, drawn by the same generator. */
function OpenBuilding({
  spec,
  mode,
  partitions,
  onClick,
  onPointerOver,
}: {
  spec: BuildingSpec
  mode: ShellMode
  partitions: Array<{ x: number; z: number; w: number; d: number; h: number }>
  onClick?: ((e: ThreeEvent<MouseEvent>) => void) | undefined
  onPointerOver?: (() => void) | undefined
}) {
  const geometry = useMemo(() => {
    const out = new MeshBuilder()
    addBuilding(out, spec, mode, true, partitions)
    return out.build()
  }, [spec, mode, partitions])
  useEffect(() => () => geometry?.dispose(), [geometry])
  if (!geometry) return null
  return (
    <group name="venue-open">
      <mesh geometry={geometry} receiveShadow onClick={onClick} onPointerOver={onPointerOver}>
        <primitive object={merged()} attach="material" />
      </mesh>
    </group>
  )
}

/** The id a building answers to in `occupancy`. */
const homeId = (home: TownLike['npcHomes'][number], i: number): string => home.id ?? `home:${i}`

/**
 * Every glowing thing in the village, in one geometry and one draw call.
 *
 * Pools under the lamps, lit panes in the windows, light lying on the floor of
 * every room somebody is in. Additive, so the black rim of a pool adds nothing
 * and there is no edge to see; unfogged, because fog *adds* its own colour
 * through an additive blend and distant lamps would brighten the haze rather
 * than the ground.
 *
 * The dusk ramp is the material's `color`, not the geometry: a merge rebuilt
 * once a sim-minute is a merge rebuilt four hundred times a night. This one is
 * rebuilt when the set of lit buildings changes, which the fallback does about
 * four times between dusk and dawn.
 */
function MergedGlow({
  town,
  mode,
  occupiedId,
  lit,
  strength,
}: {
  town: TownLike
  mode: ShellMode
  occupiedId: string | null
  /** Which buildings have a light on, by id. */
  lit: ReadonlySet<string>
  strength: number
}) {
  const geometry = useMemo(() => {
    // raw: these are light sources, not painted surfaces, so they do not go
    // through the treatment's palette — a grade built to knock the village's
    // colours back would knock the lamps back with them and put the night out
    const out = new MeshBuilder(true)
    for (const light of town.streetlights) {
      // clear of the kerb stone (0.14) so a kerb never slices a pool in half
      out.disc({ x: light.x, y: 0.18, z: light.z }, POOL_RADIUS, LAMP_POOL)
    }
    for (const venue of town.venues) {
      if (isGround(venue) || !lit.has(venue.id)) continue
      addBuilding(null, venueSpec(venue), mode, venue.id === occupiedId, [], out)
    }
    for (const [i, home] of town.npcHomes.entries()) {
      const id = homeId(home, i)
      if (!lit.has(id)) continue
      addBuilding(null, homeOf(home), mode, `home:${i}` === occupiedId, [], out)
    }
    return out.build()
  }, [town, mode, occupiedId, lit])

  useEffect(() => () => geometry?.dispose(), [geometry])

  if (!geometry || strength <= 0.01) return null
  return (
    <mesh name="glow" geometry={geometry}>
      <meshBasicMaterial
        vertexColors
        color={greyOf(strength)}
        blending={THREE.AdditiveBlending}
        transparent
        depthWrite={false}
        fog={false}
        toneMapped={false}
      />
    </mesh>
  )
}

// ── Boundaries, and what grows inside them ─────────────────────────────────
//
// Every house in the village used to *be* its lot: the building rectangle and
// the plot rectangle were the same, so there was nothing round a house to fence
// and nothing between a front door and the tarmac. The plan gives each of them
// a plot now, and this draws it — a boundary with one gap in it, the dirt path
// through that gap, the lawn either side and whatever is planted in it.
//
// Two rules, and both are the ones this file has been fixed for before:
//
//  - **It is two meshes for nineteen gardens, not two per garden.** The village
//    is fill-bound with a 50 fps floor and the whole of it draws in about six
//    hundred calls; a fence per plot would have been a fifth of that.
//  - **Nothing here raycasts.** The ground click-catcher sits at y 0.03 and a
//    lawn has to be drawn above it, so a garden that answered the raycaster
//    would eat every "walk here" in the village. `raycast` is a no-op on the
//    gardens mesh; the boundary keeps its own, because a hedge is a thing you
//    can point at.

/** Three ways to fence a garden. Anything unknown is a hedge. */
const HEDGE_GREENS = ['#4f7a4a', '#527f4b', '#4a7346', '#587f4a'] as const
const PICKET_PAINTS = ['#e8e2d2', '#e2d6b8', '#c9d7dd', '#cfd8c4', '#d8c9bd'] as const
const WALL_RENDERS = ['#d7cdb9', '#cec2ab', '#c8b8a1', '#d2c6ad'] as const

/** A stable index into a palette from a 0..1 tint. */
const pick = <T,>(palette: readonly T[], tint: number): T =>
  palette[Math.min(palette.length - 1, Math.floor(tint * palette.length))]!

/**
 * A green, in the season it is standing in.
 *
 * Not `lawnColor`: that answers with the season's *grass*, and a hedge painted
 * the colour of the lawn it stands on stops being a boundary. This keeps the
 * plant's own colour and moves it the way the year moves it — and the way the
 * hour moves it, because a hedge that stays vivid beside a lawn the night has
 * washed out is the mistake this file already made once with the season.
 */
function seasonalGreen(color: string, surface: WorldSurface): string {
  let out = color
  if (surface.season === 'autumn') out = lerpHex(out, '#a8873f', 0.42)
  else if (surface.season === 'winter') out = lerpHex(out, '#7b8878', 0.5)
  else if (surface.season === 'summer') out = lerpHex(out, '#4f9445', 0.22)
  if (surface.wetness > 0.05) out = lerpHex(out, '#3d5742', surface.wetness * 0.35)
  if (surface.snowCover > 0.02) out = lerpHex(out, '#f4f7fa', Math.min(0.75, surface.snowCover))
  return nightWash(out, surface.night)
}

/** …and the same for anything built rather than grown. */
function weathered(color: string, surface: WorldSurface): string {
  let out = color
  if (surface.wetness > 0.05) out = lerpHex(out, '#8d8a82', surface.wetness * 0.3)
  if (surface.snowCover > 0.02) out = lerpHex(out, '#f4f7fa', Math.min(0.6, surface.snowCover))
  return out
}

type FenceRunLike = NonNullable<TownLike['fences']>[number]

function addFence(out: MeshBuilder, run: FenceRunLike, surface: WorldSurface): void {
  const alongX = run.w >= run.d
  const length = alongX ? run.w : run.d
  const thickness = alongX ? run.d : run.w
  const tint = run.tint ?? 0.5
  const h = run.h
  /** A box `span` long and `deep` thick, `at` metres along the run. */
  const put = (at: number, span: number, y: number, tall: number, deep: number, color: string) => {
    if (span <= 0.02 || tall <= 0.02) return
    out.box(
      { x: run.x + (alongX ? at : 0), y, z: run.z + (alongX ? 0 : at) },
      alongX ? span : deep,
      tall,
      alongX ? deep : span,
      color,
    )
  }
  /** Evenly spaced along the run, never fewer than the two ends. */
  const spaced = (pitch: number, body: (at: number) => void) => {
    const count = Math.max(2, Math.round(length / pitch))
    for (let i = 0; i <= count; i++) body(-length / 2 + (length * i) / count)
  }

  if (run.kind === 'picket') {
    const paint = weathered(pick(PICKET_PAINTS, tint), surface)
    const post = shade(paint, 0.84)
    // palings first, then the two rails over them, then a post per bay: a
    // fence reads as a fence because of the gaps in it, so the palings are
    // deliberately narrower than their pitch
    spaced(0.42, (at) => put(at, 0.13, h * 0.48, h * 0.94, thickness * 0.32, paint))
    for (const y of [h * 0.34, h * 0.74]) {
      put(0, length, y, 0.09, thickness * 0.5, shade(paint, 0.9))
    }
    spaced(2.1, (at) => put(at, 0.17, (h + 0.14) / 2, h + 0.14, thickness * 0.6, post))
    return
  }

  if (run.kind === 'wall') {
    const render = weathered(pick(WALL_RENDERS, tint), surface)
    put(0, length, (h * 0.88) / 2, h * 0.88, thickness * 0.72, render)
    // a cap course, proud on both faces — the line that tells you at a glance
    // it is masonry and not a painted board
    put(0, length + 0.06, h * 0.88 + h * 0.07, h * 0.14, thickness * 0.92, shade(render, 0.8))
    spaced(3.2, (at) => put(at, 0.36, (h * 0.94) / 2, h * 0.94, thickness * 0.86, shade(render, 0.92)))
    return
  }

  // a trimmed hedge: a dark base and a lighter crown, so it reads as a planted
  // boundary from above rather than as a low wall
  const leaf = seasonalGreen(pick(HEDGE_GREENS, tint), surface)
  put(0, length, h * 0.35, h * 0.7, thickness, shade(leaf, 0.88))
  put(0, length + 0.12, h * 0.82, h * 0.34, thickness + 0.12, leaf)
}

/**
 * Boundaries: nineteen properties, one geometry, one draw call.
 *
 * Its own mesh rather than part of the shells, because a boundary never
 * changes — the shells are rebuilt every time the player walks through a
 * doorway, and there is no reason to re-upload the village's garden fences
 * when they do.
 */
function MergedFences({ fences }: { fences: NonNullable<TownLike['fences']> }) {
  const surface = useWorldSurface()
  const geometry = useMemo(() => {
    const out = new MeshBuilder()
    for (const run of fences) addFence(out, run, surface)
    return out.build()
  }, [fences, surface])
  useEffect(() => () => geometry?.dispose(), [geometry])
  if (!geometry) return null
  return (
    <mesh name="fences" geometry={geometry} castShadow receiveShadow>
      <primitive object={merged()} attach="material" />
    </mesh>
  )
}

/** Top of a garden lawn, and of the dirt path laid over it. */
const LAWN_TOP = 0.05
const GARDEN_PATH_TOP = 0.09

/**
 * How coarsely a garden's grass is broken up.
 *
 * Deliberately the same 4 m the lot's terrain uses: a plot's lawn and the field
 * beyond its hedge are the same ground, and two patch sizes meeting at a
 * boundary is a visible change of material.
 */
const GARDEN_PATCH = 4

/** Everything inside a boundary: grass, dirt, posts, planting. */
function addGardenProp(
  out: MeshBuilder,
  prop: NonNullable<TownLike['gardens']>[number],
  surface: WorldSurface,
): void {
  const { x, z, w, d, h, tint } = prop
  switch (prop.kind) {
    case 'lawn': {
      // a shade off the village's grass per plot, so a street of gardens is a
      // street of gardens and not one lawn with hedges ruled across it
      const base = shade(lawnColor(surface, '#7cc47a'), 0.92 + tint * 0.14)
      /**
       * …and then the same patches the countryside has, cut into the strip.
       *
       * A strip is a slab and not a plane, so it cannot carry a subdivided
       * vertex ramp — it is tiled into whole boxes instead, each taking the
       * roll of the ground it stands on. That is the point of `patchTint`
       * answering for a *point*: eighteen gardens, four paddocks and 900 m of
       * countryside are varied by one function, and a plot's grass agrees with
       * the field on the other side of its hedge.
       *
       * It costs triangles and no draw calls — the whole village's planting is
       * still this one merged geometry — so the patch is as coarse as it can be
       * and still break a strip up: a front garden is 3.5 m deep, and at 4 m
       * most strips are two or three pieces rather than one.
       */
      const across = Math.max(1, Math.round(w / GARDEN_PATCH))
      const along = Math.max(1, Math.round(d / GARDEN_PATCH))
      const pw = w / across
      const pd = d / along
      for (let i = 0; i < across; i++) {
        for (let j = 0; j < along; j++) {
          const px = x - w / 2 + pw * (i + 0.5)
          const pz = z - d / 2 + pd * (j + 0.5)
          out.box(
            { x: px, y: LAWN_TOP / 2, z: pz },
            pw,
            LAWN_TOP,
            pd,
            shade(base, patchTint(px, pz, GARDEN_PATCH)),
          )
        }
      }
      return
    }
    case 'post': {
      const stone = weathered(pick(WALL_RENDERS, tint), surface)
      out.box({ x, y: h / 2, z }, w, h, d, stone)
      out.box({ x, y: h + 0.06, z }, w + 0.12, 0.12, d + 0.12, shade(stone, 0.78))
      return
    }
    case 'bed': {
      const soil = weathered('#8a6a4c', surface)
      out.box({ x, y: LAWN_TOP + h / 2, z }, w, h, d, soil)
      // four blooms, laid out rather than scattered: a bed is a planted thing
      const bloom = pick(['#d9748a', '#e0b054', '#c98ecb', '#e07a5a'] as const, tint)
      for (let i = 0; i < 4; i++) {
        out.box(
          { x: x - w / 2 + (w * (i + 0.5)) / 4, y: LAWN_TOP + h + 0.12, z, turnY: tint * 2 },
          0.22,
          0.24,
          0.22,
          surface.snowCover > 0.3 ? weathered('#e8eef2', surface) : bloom,
        )
      }
      return
    }
    case 'stone': {
      out.box({ x, y: LAWN_TOP + h / 2, z, turnY: tint * 1.6 }, w, h, d, weathered('#b9b3a6', surface))
      return
    }
    case 'tree': {
      const bark = weathered('#7a5a3c', surface)
      const leaf = seasonalGreen('#4f8a49', surface)
      out.box({ x, y: h * 0.3, z }, w * 0.2, h * 0.6, d * 0.2, bark)
      out.box({ x, y: h * 0.68, z, turnY: tint * 1.5 }, w, h * 0.42, d, leaf)
      out.box({ x, y: h * 0.92, z, turnY: tint * 1.5 + 0.7 }, w * 0.66, h * 0.3, d * 0.66, shade(leaf, 1.08))
      return
    }
    default: {
      // a bush: two boxes, turned off each other, so it is not a cube
      const leaf = seasonalGreen(pick(HEDGE_GREENS, tint), surface)
      out.box({ x, y: h * 0.45, z, turnY: tint * 1.5 }, w, h * 0.9, d, leaf)
      out.box(
        { x, y: h * 0.82, z, turnY: tint * 1.5 + 0.8 },
        w * 0.72,
        h * 0.4,
        d * 0.72,
        shade(leaf, 1.1),
      )
    }
  }
}

/**
 * Every garden in the village in one call: lawn, path, posts and planting.
 *
 * The path is drawn here rather than with the roads because it has to lie over
 * its own lawn, and 4 cm is enough separation to beat the depth buffer at the
 * town-wide camera where 1.3 cm is not.
 */
function MergedGardens({
  gardens,
  paths,
}: {
  gardens: NonNullable<TownLike['gardens']>
  paths: NonNullable<TownLike['paths']>
}) {
  const surface = useWorldSurface()
  const geometry = useMemo(() => {
    const out = new MeshBuilder()
    for (const prop of gardens) addGardenProp(out, prop, surface)
    for (const path of paths) {
      out.box(
        { x: path.x, y: GARDEN_PATH_TOP / 2, z: path.z },
        path.w,
        GARDEN_PATH_TOP,
        path.d,
        weathered(PALETTE.dirt, surface),
      )
    }
    return out.build()
  }, [gardens, paths, surface])
  useEffect(() => () => geometry?.dispose(), [geometry])
  if (!geometry) return null
  return (
    <mesh
      name="gardens"
      geometry={geometry}
      castShadow
      receiveShadow
      // The ground click-catcher is a plane at y 0.03 and a lawn has to be
      // drawn above it. A garden that answered the raycaster would swallow
      // every "walk here" click inside a property in the village.
      raycast={NO_RAYCAST}
    >
      <primitive object={merged()} attach="material" />
    </mesh>
  )
}

// ── The streets ────────────────────────────────────────────────────────────
//
// Every road, kerb and centre-line dash used to be one geometry with every
// piece at the same height, which is fine until two roads cross: the village
// has eight streets and every one of the junctions between them had two slabs
// of tarmac with **identical** top faces, plus a kerb 2 mm above a
// carriageway. At the town-wide camera the depth buffer resolves about 1.3 cm,
// so all of it fought — which is the shimmer the owner reported at every
// corner in the village.
//
// The fix is not to separate them further, it is to stop drawing them twice.
// A street is clipped where another street crosses it, the junction itself is
// one pad, the kerbs stop short of it the way a real dropped kerb does, and
// the centre line has no dashes inside it. What is left is layered by real
// heights: 6 cm of paint and an 11 cm kerb, both of which a kerb and a painted
// line genuinely are.

/** Top of the tarmac, of the paint, and of the kerb. */
const ROAD_TOP = 0.03
const DASH_TOP = 0.09
const KERB_TOP = 0.14
const KERB_WIDTH = 1.6
const KERB_COLOR = '#b8bcc2'
const DASH_COLOR = '#e8e4d8'

interface Lane {
  horizontal: boolean
  /** The fixed coordinate: z for an east–west street, x for a north–south one. */
  centre: number
  from: number
  to: number
  width: number
}

const laneOf = (road: TownRoad): Lane => {
  const horizontal = Math.abs(road.x2 - road.x1) >= Math.abs(road.z2 - road.z1)
  return horizontal
    ? { horizontal, centre: (road.z1 + road.z2) / 2, from: Math.min(road.x1, road.x2), to: Math.max(road.x1, road.x2), width: road.width }
    : { horizontal, centre: (road.x1 + road.x2) / 2, from: Math.min(road.z1, road.z2), to: Math.max(road.z1, road.z2), width: road.width }
}

/** `[from, to]` with every `cut` interval taken out of it. */
function subtract(from: number, to: number, cuts: Array<[number, number]>): Array<[number, number]> {
  let spans: Array<[number, number]> = [[from, to]]
  for (const [a, b] of cuts) {
    const next: Array<[number, number]> = []
    for (const [s, e] of spans) {
      if (b <= s || a >= e) {
        next.push([s, e])
        continue
      }
      if (a > s) next.push([s, a])
      if (b < e) next.push([b, e])
    }
    spans = next
  }
  return spans.filter(([a, b]) => b - a > 0.2)
}

function MergedRoads({ roads }: { roads: TownRoad[] }) {
  const geometry = useMemo(() => {
    const out = new MeshBuilder()
    // The front paths used to be drawn here. They belong with the gardens now:
    // a path has to lie over its own lawn, and a lawn has to lie over the
    // terrain, so all three are layered together or none of them are.
    const lanes = roads.map(laneOf)
    const put = (lane: Lane, along: number, across: number, l: number, a: number, y: number, h: number, color: string) => {
      const x = lane.horizontal ? along : lane.centre - across
      const z = lane.horizontal ? lane.centre + across : along
      out.box({ x, y: y - h / 2, z }, lane.horizontal ? l : a, h, lane.horizontal ? a : l, color)
    }

    for (const [i, lane] of lanes.entries()) {
      const crossings = lanes
        .map((other, j) => ({ other, j }))
        .filter(
          ({ other }) =>
            other.horizontal !== lane.horizontal &&
            other.centre >= lane.from &&
            other.centre <= lane.to &&
            lane.centre >= other.from &&
            lane.centre <= other.to,
        )

      // the carriageway, minus every junction it runs through
      const roadCuts = crossings.map(
        ({ other }) => [other.centre - other.width / 2, other.centre + other.width / 2] as [number, number],
      )
      for (const [a, b] of subtract(lane.from, lane.to, roadCuts)) {
        put(lane, (a + b) / 2, 0, b - a, lane.width, ROAD_TOP, 0.05, PALETTE.road)
        // the centre line, dashed, and never inside a junction. Its box runs
        // from the ground up, so nothing floats over the tarmac at a low angle
        for (let at = a + 3; at <= b - 1.1; at += 6) {
          put(lane, at, 0, 2.2, 0.25, DASH_TOP, DASH_TOP, DASH_COLOR)
        }
      }

      // the kerbs, which stop short of a junction the way a real one does
      const kerbCuts = crossings.map(
        ({ other }) =>
          [
            other.centre - other.width / 2 - KERB_WIDTH,
            other.centre + other.width / 2 + KERB_WIDTH,
          ] as [number, number],
      )
      for (const [a, b] of subtract(lane.from, lane.to, kerbCuts)) {
        for (const side of [-1, 1]) {
          put(lane, (a + b) / 2, (side * (lane.width + KERB_WIDTH)) / 2, b - a, KERB_WIDTH, KERB_TOP, KERB_TOP, KERB_COLOR)
        }
      }

      // and the junction itself, once per pair rather than once per street:
      // its tarmac, and the four corner kerbs neither street may draw, because
      // two kerbs meeting at a corner would overlap in exactly the square they
      // share and fight there instead
      for (const { other, j } of crossings) {
        if (j < i) continue
        const x = lane.horizontal ? other.centre : lane.centre
        const z = lane.horizontal ? lane.centre : other.centre
        const spanX = lane.horizontal ? other.width : lane.width
        const spanZ = lane.horizontal ? lane.width : other.width
        out.box({ x, y: ROAD_TOP - 0.025, z }, spanX, 0.05, spanZ, PALETTE.road)
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            out.box(
              {
                x: x + (sx * (spanX + KERB_WIDTH)) / 2,
                y: KERB_TOP / 2,
                z: z + (sz * (spanZ + KERB_WIDTH)) / 2,
              },
              KERB_WIDTH,
              KERB_TOP,
              KERB_WIDTH,
              KERB_COLOR,
            )
          }
        }
      }
    }
    return out.build()
  }, [roads])

  useEffect(() => () => geometry?.dispose(), [geometry])

  if (!geometry) return null
  return (
    <mesh name="roads" geometry={geometry} receiveShadow>
      <primitive object={merged()} attach="material" />
    </mesh>
  )
}

/**
 * A lawn rather than a building: the plaza, the cemetery, the paddocks.
 *
 * The plaza is the only one that gets benches and a fountain. They used to be
 * drawn on every `park`, and three of the four parks are open country — which
 * is where the "six red-brown slabs lying flat in the outlying fields, next to
 * small pale-blue discs" in the play-test came from. They were park benches,
 * in a paddock, half a kilometre from anybody.
 */
function Grounds({
  venue,
  onClick,
  onPointerOver,
}: {
  venue: TownVenue
  onClick?: ((venue: TownVenue, e: ThreeEvent<MouseEvent>) => void) | undefined
  onPointerOver?: (() => void) | undefined
}) {
  const surface = useWorldSurface()
  const cemetery = venue.kind === 'cemetery'
  return (
    <group
      name="grounds"
      position={[venue.x, 0, venue.z]}
      onClick={onClick ? (e) => onClick(venue, e) : undefined}
      onPointerOver={onPointerOver}
    >
      {/* clear of the terrain by more than the depth buffer can resolve at the
          town-wide camera; at 2 cm the plaza used to shimmer against the lawn.
          Patched from the *world* position, so the plaza and the countryside it
          is cut out of vary together rather than each carrying its own noise —
          which is what a mesh-local roll gives, and it reads as a rectangle. */}
      <mesh
        position={[0, 0.06, 0]}
        rotation-x={-Math.PI / 2}
        geometry={patchedPlane(venue.w, venue.d, 4, venue)}
        receiveShadow
      >
        <Mat
          color={lawnColor(surface, cemetery ? '#8fae86' : '#7cc47a')}
          vertexColors={groundVaried()}
        />
      </mesh>
      {venue.id === 'plaza' && (
        <>
          {[-6, 6].map((x) => (
            <mesh key={x} position={[x, 0.35, 4]} castShadow>
              <boxGeometry args={[1.8, 0.4, 0.6]} />
              <Mat color={PALETTE.woodWarm} />
            </mesh>
          ))}
          <mesh position={[0, 0.4, -2]} castShadow>
            <cylinderGeometry args={[1.6, 1.8, 0.8, 10]} />
            <Mat color="#cfd8dc" />
          </mesh>
          <mesh position={[0, 0.85, -2]}>
            <cylinderGeometry args={[1.2, 1.3, 0.15, 10]} />
            <meshStandardMaterial color={PALETTE.water} transparent opacity={0.8} />
          </mesh>
        </>
      )}
      {cemetery &&
        [-4, -1, 2, 5].map((x, i) => (
          <group key={x} position={[x, 0, i % 2 === 0 ? -2 : 2]}>
            <mesh position={[0, 0.1, 0.15]} receiveShadow>
              <boxGeometry args={[0.8, 0.1, 0.55]} />
              <Mat color="#95a08f" />
            </mesh>
            <mesh position={[0, 0.5, 0]} castShadow>
              <boxGeometry args={[0.6, 0.8, 0.15]} />
              <Mat color="#aeb6ba" />
            </mesh>
            <mesh position={[0, 0.9, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.3, 0.3, 0.15, 12]} />
              <Mat color="#aeb6ba" />
            </mesh>
          </group>
        ))}
    </group>
  )
}

/**
 * The one part of a venue that cannot be merged: its sign.
 *
 * The walls come from `MergedTown`, but a sign is how you tell the sawmill
 * from the dairy at a glance — merging fifteen of those into one grey mass
 * would save fifteen draw calls and cost the town its identity, which was the
 * whole point of stage E2.
 */
function VenueTrim({
  venue,
  mode,
  strength,
}: {
  venue: TownVenue
  mode: ShellMode
  /** After dark the board is lit, and a lit board is worth showing. */
  strength: number
}) {
  // A sign belongs over the door, not under the gutter. It used to hang at
  // `height - 0.8`, which on a 7 m chapel is 6.25 m — and now that the roof
  // overhangs half a metre it sat in the eaves' own shadow and could not be
  // read from any camera in the game.
  const height = Math.min(venueHeight(venue) - 0.8, 3.3)
  const offX = venue.door.x - venue.x
  const offZ = venue.door.z - venue.z
  /**
   * A sign hangs *on* the wall, and this one has been inside it since it was
   * written. `buildingShell` centres a wall slab on the footprint line, so a
   * 0.9 m wall's outer face is `WALL_THICKNESS / 2` beyond `w / 2` — and the
   * old offset was 0.05, i.e. 40 cm of plaster in front of the board. Every
   * venue sign in the village was buried, and so was the door leaf that used
   * the same arithmetic, which is the whole of "there are no doors".
   */
  const proud = WALL_THICKNESS / 2 + 0.1
  const faceX = offX !== 0 ? Math.sign(offX) * (venue.w / 2 + proud) : 0
  const faceZ = offZ !== 0 ? Math.sign(offZ) * (venue.d / 2 + proud) : 0
  const turn = offX !== 0 ? Math.PI / 2 : 0
  // the board spans the face it hangs on, which is the *other* axis on a side
  // wall — measured off `w` either way, a sign on a deep narrow shed was cut
  // to the width of its gable
  const across = offX !== 0 ? venue.d : venue.w
  /**
   * A sign stays a `full`-walls thing, and that was worth measuring rather than
   * assuming. Shown in *cutaway* — the mode the game boots into — the board
   * hangs at 3.2 m over a wall cut to 1.2, i.e. a white slab floating in the
   * air above a roofless building; photographed, thirteen of them across the
   * village and every one of them read as a bug. What tells the chapel from the
   * dairy after dark is the light in its own windows.
   */
  if (mode !== 'full') return null
  return (
    <group name="venue-trim" position={[venue.x, 0, venue.z]}>
      <mesh position={[faceX, height, faceZ]} rotation-y={turn}>
        <planeGeometry args={[Math.min(across * 0.7, 8), 1.1]} />
        {/* lit board after dark, but a *board*: at 1.75 the pale venues went
            pure white and stopped reading as a sign at all */}
        <meshStandardMaterial
          color="#2b3140"
          emissive={venue.color}
          emissiveIntensity={0.35 + strength * 0.45}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  )
}

function Streetlights({
  lights,
  strength,
}: {
  lights: Array<{ x: number; z: number }>
  strength: number
}) {
  const poleRef = useRef<THREE.InstancedMesh>(null)
  const lampRef = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const poles = poleRef.current
    const lamps = lampRef.current
    if (!poles || !lamps) return
    const dummy = new THREE.Object3D()
    lights.forEach((l, i) => {
      dummy.position.set(l.x, 2.1, l.z)
      dummy.updateMatrix()
      poles.setMatrixAt(i, dummy.matrix)
      dummy.position.set(l.x, 4.28, l.z)
      dummy.updateMatrix()
      lamps.setMatrixAt(i, dummy.matrix)
    })
    poles.instanceMatrix.needsUpdate = true
    lamps.instanceMatrix.needsUpdate = true
  }, [lights])
  return (
    <group name="streetlights">
      <instancedMesh ref={poleRef} args={[undefined, undefined, lights.length]} castShadow>
        <cylinderGeometry args={[0.07, 0.09, 4.2, 6]} />
        <Mat color={PALETTE.roofSlate} />
      </instancedMesh>
      <instancedMesh ref={lampRef} args={[undefined, undefined, lights.length]}>
        <sphereGeometry args={[0.34, 8, 8]} />
        {/*
          `toneMapped={false}` is what turns a pale yellow ball into a lamp: the
          renderer's tone mapping pulls anything at or near white back down
          towards the rest of the picture, which is right for a wall and wrong
          for the one thing in frame that is supposed to be a light source.
        */}
        <meshStandardMaterial
          color="#fff2c8"
          emissive="#ffe8a0"
          emissiveIntensity={0.05 + strength * 3.2}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  )
}

/**
 * Three real lights, on the three lamps nearest to what the camera is looking
 * at.
 *
 * Everything else about the night in this file is geometry, and geometry does
 * not light a person: a sim walking home under a lamp was a flat silhouette
 * standing in a bright patch. These are the exception, and there are three of
 * them for a measured reason — every light in the scene is a term in every
 * material's fragment shader, and the two ground planes cover the whole screen
 * at every zoom, so the cost is paid per pixel whether or not anything is near
 * them. Three is enough that the lamp you are looking at is a lamp.
 *
 * They follow the camera's *ground focus* rather than its position, the same
 * point `WeatherParticles` rains on, and they are mounted only while the lamps
 * are on — a light with `intensity: 0` still costs its shader term.
 */
const LAMP_LIGHT_COUNT = 3
/** Past this the pool of light is smaller than the lamp, so don't pay for it. */
const LAMP_LIGHT_RANGE = 55

function LampLights({
  lights,
  strength,
}: {
  lights: Array<{ x: number; z: number }>
  strength: number
}) {
  const refs = useRef<Array<THREE.PointLight | null>>([])
  const forward = useRef(new THREE.Vector3())
  const nearest = useRef<Array<{ x: number; z: number; d: number }>>([])

  useFrame((state) => {
    const camera = state.camera
    camera.getWorldDirection(forward.current)
    const dy = forward.current.y
    let cx = camera.position.x
    let cz = camera.position.z
    if (dy < -1e-3) {
      const t = -camera.position.y / dy
      cx += forward.current.x * t
      cz += forward.current.z * t
    }
    const best = nearest.current
    best.length = 0
    for (const light of lights) {
      const d = Math.hypot(light.x - cx, light.z - cz)
      if (d > LAMP_LIGHT_RANGE) continue
      if (best.length < LAMP_LIGHT_COUNT) {
        best.push({ x: light.x, z: light.z, d })
        best.sort((a, b) => a.d - b.d)
      } else if (d < best[best.length - 1]!.d) {
        best[best.length - 1] = { x: light.x, z: light.z, d }
        best.sort((a, b) => a.d - b.d)
      }
    }
    for (let i = 0; i < LAMP_LIGHT_COUNT; i++) {
      const light = refs.current[i]
      if (!light) continue
      const pick = best[i]
      if (!pick) {
        light.intensity = 0
        continue
      }
      light.position.set(pick.x, 4.1, pick.z)
      // fade the last few metres of the range out rather than popping a lamp on
      light.intensity = strength * 26 * Math.min(1, (LAMP_LIGHT_RANGE - pick.d) / 12)
    }
  })

  if (strength <= 0.02) return null
  return (
    <>
      {Array.from({ length: LAMP_LIGHT_COUNT }, (_, i) => (
        <pointLight
          key={i}
          ref={(node) => {
            refs.current[i] = node
          }}
          color={LAMP_POOL}
          intensity={0}
          distance={22}
          decay={1.6}
        />
      ))}
    </>
  )
}

/** Pulsing objective marker (duty targets, dispatch scenes). */
export function Beacon({
  x,
  z,
  color = '#f08a75',
  onClick,
  onPointerOver,
  onPointerOut,
}: {
  x: number
  z: number
  color?: string
  /** Clicking the marker walks there — the objective is always reachable. */
  onClick?: (e: ThreeEvent<MouseEvent>) => void
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void
}) {
  const ring = useRef<THREE.Mesh>(null)
  useFrame((state) => {
    const m = ring.current
    if (!m) return
    const pulse = 1 + Math.sin(state.clock.elapsedTime * 4) * 0.25
    m.scale.setScalar(pulse)
  })
  return (
    <group
      name="beacon"
      position={[x, 0.05, z]}
      onClick={onClick}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
    >
      <mesh ref={ring} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.4, 2, 28]} />
        <meshBasicMaterial color={color} transparent opacity={0.85} />
      </mesh>
      {/* filled disc: gives the marker a real click target, not just a hoop */}
      <mesh position={[0, 0.01, 0]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[2, 28]} />
        <meshBasicMaterial color={color} transparent opacity={0.14} depthWrite={false} />
      </mesh>
      <mesh position={[0, 4, 0]}>
        <coneGeometry args={[0.55, 1.4, 4]} />
        <meshBasicMaterial color={color} />
      </mesh>
    </group>
  )
}

export interface TownViewProps {
  town: TownLike
  /** Streetlights come on at dusk. */
  hourOfDay: number
  onVenueClick?: (venue: TownVenue, e: ThreeEvent<MouseEvent>) => void
  /** Hovering a venue: lets the app show the "this does something" cursor. */
  onVenuePointerOver?: () => void
  /**
   * Player's ground position. Any building they walk into ghosts its walls and
   * drops its roof, so the sim stays visible indoors instead of vanishing.
   */
  occupant?: { x: number; z: number } | null
  /**
   * Wall cutaway for the whole town, not just the player's lot. The owner
   * asked for the toggle to mean what it says: with walls down you can see
   * inside the shop as well as inside your kitchen.
   */
  mode?: ShellMode
  /**
   * Which buildings have somebody in them, by id — `venue-*` for a venue,
   * the household id (or `home:<index>`) for a house. Their windows are lit
   * after dark and the rest of the village's are not.
   *
   * Optional, and until the app can answer it the renderer falls back to a
   * stable per-building habit that thins out through the small hours
   * (`awakeFraction`). It is a **prop and not a filter**: nothing here is drawn
   * or not drawn because of a game-state flag — a building nobody is in is
   * still a building, it just has its lights off.
   */
  occupancy?: readonly string[]
}

/** Simperton: roads, water, venues, homes, lights and ambient traffic. */
export function TownView({
  town,
  hourOfDay,
  onVenueClick,
  onVenuePointerOver,
  occupant = null,
  mode = 'full',
  occupancy,
}: TownViewProps) {
  /**
   * How far into the night we are, 0..1 — the same ramp the player's own house
   * lights use, so the village and the lot never disagree about dusk.
   *
   * `hourOfDay` is quantised to the sim-minute by the bridge, so this changes
   * about four hundred times a night. It drives *materials*; the geometry is
   * keyed on `litKey` below, which changes four times.
   */
  const strength = lampStrength(hourOfDay)
  /**
   * Which single building the player is standing in, if any.
   *
   * Derived as an *id* rather than passed around as a position on purpose:
   * the merged geometry is rebuilt whenever this changes, and the player's
   * coordinates change every frame. Keyed on the id, it rebuilds twice per
   * doorway instead of sixty times a second.
   */
  const occupiedHomeIndex = useMemo(() => {
    const i = town.npcHomes.findIndex((h) =>
      isInside(occupant, h.x, h.z, h.w ?? 7, h.d ?? 6),
    )
    return i === -1 ? null : i
  }, [town.npcHomes, occupant])
  const occupiedVenue = useMemo(
    () => town.venues.find((v) => !isGround(v) && isInside(occupant, v.x, v.z, v.w, v.d)) ?? null,
    [town.venues, occupant],
  )
  const occupiedId = occupiedVenue
    ? occupiedVenue.id
    : occupiedHomeIndex === null
      ? null
      : `home:${occupiedHomeIndex}`
  const occupiedPartitions = useMemo(
    () => (town.partitions ?? []).filter((w) => w.building === occupiedVenue?.id),
    [town.partitions, occupiedVenue],
  )
  const occupiedSpec = useMemo(() => {
    if (occupiedVenue) return venueSpec(occupiedVenue)
    const home = occupiedHomeIndex === null ? null : town.npcHomes[occupiedHomeIndex]
    return home ? homeOf(home) : null
  }, [occupiedVenue, occupiedHomeIndex, town.npcHomes])

  /**
   * The set of buildings with a light on, and a key that only moves when the
   * *answer* does — the merged glow geometry is memoised on it, and a set
   * rebuilt every sim-minute would rebuild the geometry every sim-minute.
   */
  const litKey = occupancy ? occupancy.join('|') : awakeFraction(hourOfDay).toFixed(2)
  const lit = useMemo(() => {
    if (occupancy) return new Set(occupancy)
    const fraction = awakeFraction(hourOfDay)
    const out = new Set<string>()
    if (fraction <= 0) return out
    for (const venue of town.venues) {
      if (!isGround(venue) && hash01(venue.id) < fraction) out.add(venue.id)
    }
    for (const [i, home] of town.npcHomes.entries()) {
      const id = homeId(home, i)
      if (hash01(id) < fraction) out.add(id)
    }
    return out
    // `litKey` is the whole of the answer; `hourOfDay` moves under it every
    // sim-minute and must not be a dependency or nothing is ever memoised.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [town.venues, town.npcHomes, litKey])

  return (
    <group name="town">
      <MergedRoads roads={town.roads} />
      {/* river */}
      <mesh
        name="water"
        position={[town.river.x, 0.01, (town.river.z1 + town.river.z2) / 2]}
        rotation-x={-Math.PI / 2}
      >
        <planeGeometry args={[town.river.width, town.river.z2 - town.river.z1]} />
        <meshStandardMaterial color={PALETTE.water} transparent opacity={0.85} roughness={0.25} />
      </mesh>
      {/* lake + rowboat */}
      <mesh name="water" position={[town.lake.x, 0.01, town.lake.z]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[town.lake.radius, 28]} />
        <meshStandardMaterial color={PALETTE.water} transparent opacity={0.85} roughness={0.25} />
      </mesh>
      <group name="props" position={[town.lake.x + 4, 0.2, town.lake.z - 3]} rotation-y={0.6}>
        <mesh castShadow>
          <boxGeometry args={[1, 0.35, 2.4]} />
          <Mat color={PALETTE.woodWarm} />
        </mesh>
      </group>
      {town.bridges.map((bridge, i) => (
        <group key={i} name="bridges" position={[bridge.x, 0, bridge.z]}>
          <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
            <boxGeometry args={[bridge.w, 0.25, bridge.d]} />
            <Mat color="#c9c2b4" />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[0, 0.6, (side * bridge.d) / 2]} castShadow>
              <boxGeometry args={[bridge.w, 0.5, 0.2]} />
              <Mat color={PALETTE.woodWarm} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Every wall, floor, door, window, gable and roof in the village, in
          one call — bar the building the player is standing in. */}
      <MergedTown
        town={town}
        mode={mode}
        occupiedId={occupiedId}
        onVenueClick={onVenueClick}
        onVenuePointerOver={onVenuePointerOver}
      />
      {occupiedSpec && (
        <OpenBuilding
          spec={occupiedSpec}
          mode={mode}
          partitions={occupiedPartitions}
          onClick={
            occupiedVenue && onVenueClick ? (e) => onVenueClick(occupiedVenue, e) : undefined
          }
          onPointerOver={occupiedVenue ? onVenuePointerOver : undefined}
        />
      )}
      {/* Signs, and the places that are grounds rather than buildings — a park
          is a lawn with a fountain on it, and merging it into the walls would
          draw a chapel over the cemetery. */}
      {town.venues.map((venue) =>
        isGround(venue) ? (
          <Grounds
            key={venue.id}
            venue={venue}
            onClick={onVenueClick}
            onPointerOver={onVenuePointerOver}
          />
        ) : (
          <VenueTrim key={venue.id} venue={venue} mode={mode} strength={strength} />
        ),
      )}
      {/* The gardens go down before the boundaries that enclose them. */}
      {((town.gardens && town.gardens.length > 0) || (town.paths && town.paths.length > 0)) && (
        <MergedGardens gardens={town.gardens ?? []} paths={town.paths ?? []} />
      )}
      {town.fences && town.fences.length > 0 && <MergedFences fences={town.fences} />}
      <Streetlights lights={town.streetlights} strength={strength} />
      <MergedGlow
        town={town}
        mode={mode}
        occupiedId={occupiedId}
        lit={lit}
        strength={strength}
      />
      <LampLights lights={town.streetlights} strength={strength} />
    </group>
  )
}
