import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { WALL_THICKNESS, buildingShell } from '@simper/core'
import { PALETTE } from './palette'
import { lawnColor, useWorldSurface } from './season'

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
  npcHomes: Array<{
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
const Mat = ({ color, opacity = 1 }: { color: string; opacity?: number }) => (
  <meshLambertMaterial
    color={color}
    flatShading
    transparent={opacity < 1}
    opacity={opacity}
    // ghosted walls must not occlude the sim behind them
    depthWrite={opacity >= 1}
  />
)

/**
 * How much of a building's walls to draw.
 *
 * The same three settings the player's own house has had all along; the build
 * bar drives them town-wide now, so "walls: cutaway" means every building, not
 * just the one on the starter lot.
 */
export type ShellMode = 'full' | 'cutaway' | 'down'

/**
 * Wall height per mode, as a fraction of the building's real height.
 *
 * `cutaway` keeps the walls standing and takes the roof off — you look down
 * into a building from above, and the town still has a skyline. Cutting every
 * wall in town by default turned the place into a floor plan. `down` is the
 * setting that flattens everything, which is the town-wide view the owner
 * asked for; it is a deliberate choice, not the state you boot into.
 */
const SHELL_HEIGHT: Record<ShellMode, number> = { full: 1, cutaway: 1, down: 0.28 }

/** A building the player is standing in always opens up, whatever the mode. */
const OCCUPIED_HEIGHT = 0.34

/**
 * A partition is the same plaster as the shell, one shade back.
 *
 * Carried as a colour rather than a second material: an internal wall painted
 * the same as the outer one reads as a single blob from above, and a wall in a
 * contrasting colour reads as furniture. A tint of the building's own colour
 * says "this is the same building, further in", which is what it is.
 */
const PARTITION_TINT = 0.72
const scratchColour = new THREE.Color()
const shade = (color: string, factor: number): string =>
  `#${scratchColour.set(color).multiplyScalar(factor).getHexString()}`

/**
 * A building drawn as four walls with its doorway open.
 *
 * The wall slabs come from `buildingShell` in core — the very same call the
 * navmesh uses. Computing them twice is how you get a doorway that is drawn
 * open and blocked on the mesh, or a wall you can see and walk through.
 */
function Shell({
  w,
  d,
  door,
  height,
  color,
  mode,
  occupied,
  partitions = [],
}: {
  w: number
  d: number
  door: { x: number; z: number }
  height: number
  color: string
  mode: ShellMode
  /** Someone is inside: open it up regardless of the global setting. */
  occupied: boolean
  /** Internal walls, in the building's own frame. */
  partitions?: Array<{ x: number; z: number; w: number; d: number }>
}) {
  const walls = useMemo(
    () => buildingShell(0, 0, w, d, { x: door.x, z: door.z }, height),
    [w, d, door.x, door.z, height],
  )
  const wallHeight = height * (occupied ? OCCUPIED_HEIGHT : SHELL_HEIGHT[mode])
  const solid = mode === 'full' && !occupied
  return (
    <>
      {/* the floor, so an interior reads as a room and not as a hole */}
      <mesh position={[0, 0.04, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[w - WALL_THICKNESS, d - WALL_THICKNESS]} />
        <Mat color="#cbbfa8" />
      </mesh>
      {walls.map((wall, i) => (
        <mesh
          key={i}
          position={[wall.x, wallHeight / 2, wall.z]}
          castShadow={solid}
          receiveShadow
        >
          <boxGeometry args={[wall.w, wallHeight, wall.d]} />
          <Mat color={color} />
        </mesh>
      ))}
      {/* The internal walls of the one building the player is standing in.
          A handful of meshes, in the cheapest camera position in the game —
          and the only view in which knowing where the lavatory door is
          actually matters. */}
      {partitions.map((wall, i) => (
        <mesh key={`p${i}`} position={[wall.x, wallHeight / 2, wall.z]} receiveShadow>
          <boxGeometry args={[wall.w, wallHeight, wall.d]} />
          <Mat color={shade(color, PARTITION_TINT)} />
        </mesh>
      ))}
    </>
  )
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
// village merges into one geometry for walls and floors and one for roofs,
// with the colour carried per vertex instead of per material.
//
// Two things are deliberately kept out of the merge:
//  - the building the player is standing in, which ghosts its walls and drops
//    its roof, and is therefore the one building that *does* change; and
//  - the signs, because a sign is how you tell the sawmill from the dairy.

interface Slab {
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  color: string
  /** Roof panes are tilted; everything else is square to the world. */
  tiltX?: number
}

/**
 * One geometry from many boxes, each keeping its colour.
 *
 * `THREE.Color.set` converts to the renderer's working colour space, so these
 * vertex colours match what `<meshStandardMaterial color=...>` would have
 * produced for the same hex — merging must not quietly change the palette.
 */
function mergeSlabs(slabs: Slab[]): THREE.BufferGeometry | null {
  if (slabs.length === 0) return null
  const parts: THREE.BufferGeometry[] = []
  const colour = new THREE.Color()
  const matrix = new THREE.Matrix4()
  for (const slab of slabs) {
    const box = new THREE.BoxGeometry(slab.w, slab.h, slab.d)
    matrix.makeRotationX(slab.tiltX ?? 0)
    matrix.setPosition(slab.x, slab.y, slab.z)
    box.applyMatrix4(matrix)
    colour.set(slab.color)
    const count = box.attributes.position!.count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      colors[i * 3] = colour.r
      colors[i * 3 + 1] = colour.g
      colors[i * 3 + 2] = colour.b
    }
    box.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(box)
  }
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

/** A building reduced to the boxes it is made of. */
function shellSlabs(
  b: { x: number; z: number; w: number; d: number; door: { x: number; z: number }; color: string },
  height: number,
  wallHeight: number,
): Slab[] {
  const walls = buildingShell(0, 0, b.w, b.d, { x: b.door.x - b.x, z: b.door.z - b.z }, height)
  const slabs: Slab[] = walls.map((wall) => ({
    x: b.x + wall.x,
    y: wallHeight / 2,
    z: b.z + wall.z,
    w: wall.w,
    h: wallHeight,
    d: wall.d,
    color: b.color,
  }))
  // the floor, so an interior reads as a room and not as a hole. A flat box
  // rather than a plane: one geometry cannot mix box and plane attributes.
  slabs.push({
    x: b.x,
    y: 0.04,
    z: b.z,
    w: b.w - WALL_THICKNESS,
    h: 0.08,
    d: b.d - WALL_THICKNESS,
    color: '#cbbfa8',
  })
  return slabs
}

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
  const roofed = mode === 'full'
  const { shell, roofs } = useMemo(() => {
    const shellSlabsAll: Slab[] = []
    const roofSlabs: Slab[] = []
    for (const venue of town.venues) {
      if (venue.id === occupiedId) continue
      if (venue.kind === 'park' || venue.kind === 'cemetery') continue
      const height = venue.tall ? 7 : 4
      shellSlabsAll.push(...shellSlabs(venue, height, height * SHELL_HEIGHT[mode]))
      // The internal walls join the merge rather than becoming their own
      // meshes: fifty-eight partitions is +0 draw calls this way and +58 the
      // obvious way, on a town view that was 980 calls before stage F.
      for (const wall of town.partitions ?? []) {
        if (wall.building !== venue.id) continue
        const wallHeight = wall.h * SHELL_HEIGHT[mode]
        shellSlabsAll.push({
          x: wall.x,
          y: wallHeight / 2,
          z: wall.z,
          w: wall.w,
          h: wallHeight,
          d: wall.d,
          color: shade(venue.color, PARTITION_TINT),
        })
      }
      if (roofed) {
        roofSlabs.push({
          x: venue.x,
          y: height + 0.25,
          z: venue.z,
          w: venue.w + 0.8,
          h: 0.5,
          d: venue.d + 0.8,
          color: PALETTE.roofSlate,
        })
      }
    }
    for (const [i, home] of town.npcHomes.entries()) {
      if (`home:${i}` === occupiedId) continue
      const w = home.w ?? 7
      const d = home.d ?? 6
      const door = home.door ?? { x: home.x, z: home.z + d / 2 + 1.5 }
      shellSlabsAll.push(
        ...shellSlabs({ ...home, w, d, door }, 2.8, 2.8 * SHELL_HEIGHT[mode]),
      )
      if (roofed) {
        const rise = 1.4
        const eave = 0.3
        for (const side of [1, -1]) {
          roofSlabs.push({
            x: home.x,
            y: 2.8 + rise / 2,
            z: home.z + (side * d) / 4,
            w: w + 2 * eave,
            h: 0.12,
            d: Math.hypot(d / 2, rise) + eave,
            tiltX: side * Math.atan2(rise, d / 2),
            color: PALETTE.roofCoral,
          })
        }
      }
    }
    return { shell: mergeSlabs(shellSlabsAll), roofs: mergeSlabs(roofSlabs) }
  }, [town, mode, occupiedId, roofed])

  // The merged geometries are rebuilt whenever the player crosses a threshold
  // or the wall mode changes; the old ones have to go back to the GPU or the
  // walk from the shop to the dairy leaks a village a time.
  useEffect(() => {
    return () => {
      shell?.dispose()
      roofs?.dispose()
    }
  }, [shell, roofs])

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

  const solid = mode === 'full'
  return (
    <group name="shells">
      {shell && (
        <mesh
          geometry={shell}
          castShadow={solid}
          receiveShadow
          onClick={handleClick}
          onPointerOver={onVenuePointerOver}
        >
          <meshLambertMaterial vertexColors flatShading />
        </mesh>
      )}
      {roofs && (
        <mesh geometry={roofs} castShadow receiveShadow>
          <meshLambertMaterial vertexColors flatShading />
        </mesh>
      )}
    </group>
  )
}

/**
 * Every road, kerb and centre-line dash in one geometry.
 *
 * Measured at 284 visible meshes for the town group, most of them the dashed
 * centre lines: a road emits one dash every six metres, and the village has
 * some long streets. Tarmac does not move either.
 */
function MergedRoads({ roads }: { roads: TownRoad[] }) {
  const geometry = useMemo(() => {
    const slabs: Slab[] = []
    for (const road of roads) {
      const len = Math.hypot(road.x2 - road.x1, road.z2 - road.z1)
      const cx = (road.x1 + road.x2) / 2
      const cz = (road.z1 + road.z2) / 2
      const horizontal = Math.abs(road.x2 - road.x1) > Math.abs(road.z2 - road.z1)
      /** Local (along, across) → world, for whichever way this street runs. */
      const at = (along: number, across: number) =>
        horizontal
          ? { x: cx + along, z: cz + across }
          : { x: cx - across, z: cz + along }
      const span = (along: number, across: number, l: number, a: number, y: number, color: string) => {
        const p = at(along, across)
        slabs.push({
          x: p.x,
          y,
          z: p.z,
          w: horizontal ? l : a,
          h: 0.02,
          d: horizontal ? a : l,
          color,
        })
      }
      span(0, 0, len, road.width, 0.015, PALETTE.road)
      for (const side of [-1, 1]) {
        span(0, (side * (road.width + 1.6)) / 2, len, 1.6, 0.017, '#b8bcc2')
      }
      for (let i = 0; i < Math.floor(len / 6); i++) {
        span(-len / 2 + 3 + i * 6, 0, 2.2, 0.25, 0.025, '#e8e4d8')
      }
    }
    return mergeSlabs(slabs)
  }, [roads])

  useEffect(() => () => geometry?.dispose(), [geometry])

  if (!geometry) return null
  return (
    <mesh name="roads" geometry={geometry} receiveShadow>
      <meshLambertMaterial vertexColors flatShading />
    </mesh>
  )
}

function VenueBuilding({
  venue,
  onClick,
  onPointerOver,
  occupant,
  mode,
  partitions = [],
}: {
  venue: TownVenue
  onClick?: ((venue: TownVenue, e: ThreeEvent<MouseEvent>) => void) | undefined
  onPointerOver?: (() => void) | undefined
  /** Player position; the shell opens up while they're inside. */
  occupant?: { x: number; z: number } | null
  mode: ShellMode
  /** This building's own internal walls, in world coordinates. */
  partitions?: TownPartition[]
}) {
  const height = venue.tall ? 7 : 4
  const open = isInside(occupant, venue.x, venue.z, venue.w, venue.d)
  // The plaza and the cemetery are lawns, and a lawn has a season. These two
  // were hard-coded green, which is why the winter shot had a bright summer
  // square lying in the middle of a snowfield.
  const surface = useWorldSurface()
  if (venue.kind === 'park') {
    return (
      <group
        name="grounds"
        position={[venue.x, 0, venue.z]}
        onClick={onClick ? (e) => onClick(venue, e) : undefined}
        onPointerOver={onPointerOver}
      >
        <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[venue.w, venue.d]} />
          <Mat color={lawnColor(surface, '#7cc47a')} />
        </mesh>
        {/* benches + a little fountain */}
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
      </group>
    )
  }
  if (venue.kind === 'cemetery') {
    return (
      <group
        name="grounds"
        position={[venue.x, 0, venue.z]}
        onClick={onClick ? (e) => onClick(venue, e) : undefined}
        onPointerOver={onPointerOver}
      >
        <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[venue.w, venue.d]} />
          <Mat color={lawnColor(surface, '#8fae86')} />
        </mesh>
        {[-4, -1, 2, 5].map((x, i) => (
          <group key={x} position={[x, 0, i % 2 === 0 ? -2 : 2]}>
            <mesh position={[0, 0.05, 0.15]} receiveShadow>
              <boxGeometry args={[0.8, 0.1, 0.55]} />
              <Mat color="#95a08f" />
            </mesh>
            <mesh position={[0, 0.45, 0]} castShadow>
              <boxGeometry args={[0.6, 0.8, 0.15]} />
              <Mat color="#aeb6ba" />
            </mesh>
            <mesh position={[0, 0.85, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.3, 0.3, 0.15, 12]} />
              <Mat color="#aeb6ba" />
            </mesh>
          </group>
        ))}
      </group>
    )
  }
  return (
    <group
      name="venue-open"
      position={[venue.x, 0, venue.z]}
      onClick={onClick ? (e) => onClick(venue, e) : undefined}
      onPointerOver={onPointerOver}
    >
      <Shell
        w={venue.w}
        d={venue.d}
        door={{ x: venue.door.x - venue.x, z: venue.door.z - venue.z }}
        height={height}
        color={venue.color}
        mode={mode}
        occupied={open}
        partitions={partitions.map((wall) => ({
          x: wall.x - venue.x,
          z: wall.z - venue.z,
          w: wall.w,
          d: wall.d,
        }))}
      />
      {/* the roof lifts away entirely once the walls come down, Sims-style */}
      {mode === 'full' && !open && (
        <mesh position={[0, height + 0.25, 0]} castShadow>
          <boxGeometry args={[venue.w + 0.8, 0.5, venue.d + 0.8]} />
          <Mat color={PALETTE.roofSlate} />
        </mesh>
      )}
      {/* The door leaf, only while the walls are up: with them cut down it
          has nothing to hang in and reads as a slab floating in mid-air. */}
      {mode === 'full' && !open && (
        <mesh
          position={[
            venue.door.x - venue.x !== 0
              ? Math.sign(venue.door.x - venue.x) * (venue.w / 2 + 0.02)
              : 0,
            1.1,
            venue.door.z - venue.z !== 0
              ? Math.sign(venue.door.z - venue.z) * (venue.d / 2 + 0.02)
              : 0,
          ]}
          rotation-y={venue.door.x - venue.x !== 0 ? Math.PI / 2 : 0}
        >
          <planeGeometry args={[1.6, 2.2]} />
          <meshStandardMaterial color="#4a3f36" side={THREE.DoubleSide} />
        </mesh>
      )}
      {/* sign board */}
      <mesh
        position={[
          venue.door.x - venue.x !== 0
            ? Math.sign(venue.door.x - venue.x) * (venue.w / 2 + 0.05)
            : 0,
          height - 0.8,
          venue.door.z - venue.z !== 0
            ? Math.sign(venue.door.z - venue.z) * (venue.d / 2 + 0.05)
            : 0,
        ]}
        rotation-y={venue.door.x - venue.x !== 0 ? Math.PI / 2 : 0}
      >
        <planeGeometry args={[Math.min(venue.w * 0.7, 8), 1.1]} />
        <meshStandardMaterial
          color="#2b3140"
          emissive={venue.color}
          emissiveIntensity={0.35}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  )
}

/**
 * The parts of a venue that cannot be merged: its sign and its door leaf.
 *
 * The walls come from `MergedTown`, but a sign is how you tell the sawmill
 * from the dairy at a glance — merging fifteen of those into one grey mass
 * would save fifteen draw calls and cost the town its identity, which was the
 * whole point of stage E2.
 */
function VenueTrim({ venue, mode }: { venue: TownVenue; mode: ShellMode }) {
  const height = venue.tall ? 7 : 4
  const offX = venue.door.x - venue.x
  const offZ = venue.door.z - venue.z
  const faceX = offX !== 0 ? Math.sign(offX) * (venue.w / 2 + 0.05) : 0
  const faceZ = offZ !== 0 ? Math.sign(offZ) * (venue.d / 2 + 0.05) : 0
  const turn = offX !== 0 ? Math.PI / 2 : 0
  return (
    <group name="venue-trim" position={[venue.x, 0, venue.z]}>
      {mode === 'full' && (
        <mesh
          position={[
            offX !== 0 ? Math.sign(offX) * (venue.w / 2 + 0.02) : 0,
            1.1,
            offZ !== 0 ? Math.sign(offZ) * (venue.d / 2 + 0.02) : 0,
          ]}
          rotation-y={turn}
        >
          <planeGeometry args={[1.6, 2.2]} />
          <meshStandardMaterial color="#4a3f36" side={THREE.DoubleSide} />
        </mesh>
      )}
      <mesh position={[faceX, height - 0.8, faceZ]} rotation-y={turn}>
        <planeGeometry args={[Math.min(venue.w * 0.7, 8), 1.1]} />
        <meshStandardMaterial
          color="#2b3140"
          emissive={venue.color}
          emissiveIntensity={0.35}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  )
}

function NpcHome({
  home,
  occupant,
  mode,
}: {
  home: { x: number; z: number; color: string; w?: number; d?: number; door?: { x: number; z: number } }
  occupant?: { x: number; z: number } | null
  mode: ShellMode
}) {
  // The size comes with the house now. It used to be typed here as 7×6 while
  // the furniture was fitted to a different rectangle, so anything the plan
  // grew ended up with a bed through the wall.
  const w = home.w ?? 7
  const d = home.d ?? 6
  const open = isInside(occupant, home.x, home.z, w, d)
  // older callers passed homes without a door; the front is the sensible guess
  const door = home.door ?? { x: home.x, z: home.z + d / 2 + 1.5 }
  const roofed = mode === 'full' && !open
  const rise = 1.4
  const eave = 0.3
  return (
    <group name="venue-open" position={[home.x, 0, home.z]}>
      <Shell
        w={w}
        d={d}
        door={{ x: door.x - home.x, z: door.z - home.z }}
        height={2.8}
        color={home.color}
        mode={mode}
        occupied={open}
      />
      {roofed &&
        [1, -1].map((side) => (
          <mesh
            key={side}
            position={[0, 2.8 + rise / 2, (side * d) / 4]}
            rotation-x={side * Math.atan2(rise, d / 2)}
            castShadow
          >
            <boxGeometry args={[w + 2 * eave, 0.12, Math.hypot(d / 2, rise) + eave]} />
            <Mat color={PALETTE.roofCoral} />
          </mesh>
        ))}
    </group>
  )
}

function Streetlights({ lights, lit }: { lights: Array<{ x: number; z: number }>; lit: boolean }) {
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
        <sphereGeometry args={[0.28, 8, 8]} />
        <meshStandardMaterial
          color="#fff2c8"
          emissive="#ffe8a0"
          emissiveIntensity={lit ? 1.6 : 0.05}
        />
      </instancedMesh>
    </group>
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
}

/** Simperton: roads, water, venues, homes, lights and ambient traffic. */
export function TownView({
  town,
  hourOfDay,
  onVenueClick,
  onVenuePointerOver,
  occupant = null,
  mode = 'full',
}: TownViewProps) {
  const lit = hourOfDay < 6.5 || hourOfDay > 18.5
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
  const occupiedId = useMemo(() => {
    const venue = town.venues.find((v) => isInside(occupant, v.x, v.z, v.w, v.d))
    if (venue) return venue.id
    return occupiedHomeIndex === null ? null : `home:${occupiedHomeIndex}`
  }, [town.venues, occupant, occupiedHomeIndex])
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
      {/* Fifty-one buildings' worth of walls, floors and roofs, in two calls */}
      <MergedTown
        town={town}
        mode={mode}
        occupiedId={occupiedId}
        onVenueClick={onVenueClick}
        onVenuePointerOver={onVenuePointerOver}
      />
      {/* Signs, doors and the two places that are grounds rather than
          buildings — a park is a lawn with a fountain on it, and merging it
          into the walls would draw a chapel over the cemetery. */}
      {town.venues.map((venue) =>
        venue.kind === 'park' || venue.kind === 'cemetery' || venue.id === occupiedId ? (
          <VenueBuilding
            key={venue.id}
            venue={venue}
            onClick={onVenueClick}
            onPointerOver={onVenuePointerOver}
            occupant={occupant}
            mode={mode}
            partitions={(town.partitions ?? []).filter((w) => w.building === venue.id)}
          />
        ) : (
          <VenueTrim key={venue.id} venue={venue} mode={mode} />
        ),
      )}
      {occupiedHomeIndex !== null && town.npcHomes[occupiedHomeIndex] && (
        <NpcHome home={town.npcHomes[occupiedHomeIndex]} occupant={occupant} mode={mode} />
      )}
      <Streetlights lights={town.streetlights} lit={lit} />
    </group>
  )
}
