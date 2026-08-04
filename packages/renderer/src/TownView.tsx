import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { WALL_THICKNESS, buildingShell } from '@simper/core'
import { PALETTE } from './palette'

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

export interface TownLike {
  roads: TownRoad[]
  venues: TownVenue[]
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

const Mat = ({ color, opacity = 1 }: { color: string; opacity?: number }) => (
  <meshStandardMaterial
    color={color}
    roughness={0.95}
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
}: {
  w: number
  d: number
  door: { x: number; z: number }
  height: number
  color: string
  mode: ShellMode
  /** Someone is inside: open it up regardless of the global setting. */
  occupied: boolean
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

function Road({ road }: { road: TownRoad }) {
  const len = Math.hypot(road.x2 - road.x1, road.z2 - road.z1)
  const cx = (road.x1 + road.x2) / 2
  const cz = (road.z1 + road.z2) / 2
  const horizontal = Math.abs(road.x2 - road.x1) > Math.abs(road.z2 - road.z1)
  return (
    <group position={[cx, 0.015, cz]} rotation-y={horizontal ? 0 : Math.PI / 2}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[len, road.width]} />
        <meshStandardMaterial color={PALETTE.road} roughness={1} />
      </mesh>
      {/* sidewalks */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[0, 0.002, (side * (road.width + 1.6)) / 2]}
          rotation-x={-Math.PI / 2}
          receiveShadow
        >
          <planeGeometry args={[len, 1.6]} />
          <meshStandardMaterial color="#b8bcc2" roughness={1} />
        </mesh>
      ))}
      {/* dashed center line */}
      {Array.from({ length: Math.floor(len / 6) }, (_, i) => (
        <mesh key={i} position={[-len / 2 + 3 + i * 6, 0.003, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[2.2, 0.25]} />
          <meshBasicMaterial color="#e8e4d8" />
        </mesh>
      ))}
    </group>
  )
}

function VenueBuilding({
  venue,
  onClick,
  onPointerOver,
  occupant,
  mode,
}: {
  venue: TownVenue
  onClick?: ((venue: TownVenue, e: ThreeEvent<MouseEvent>) => void) | undefined
  onPointerOver?: (() => void) | undefined
  /** Player position; the shell opens up while they're inside. */
  occupant?: { x: number; z: number } | null
  mode: ShellMode
}) {
  const height = venue.tall ? 7 : 4
  const open = isInside(occupant, venue.x, venue.z, venue.w, venue.d)
  if (venue.kind === 'park') {
    return (
      <group
        position={[venue.x, 0, venue.z]}
        onClick={onClick ? (e) => onClick(venue, e) : undefined}
        onPointerOver={onPointerOver}
      >
        <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[venue.w, venue.d]} />
          <Mat color="#7cc47a" />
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
        position={[venue.x, 0, venue.z]}
        onClick={onClick ? (e) => onClick(venue, e) : undefined}
        onPointerOver={onPointerOver}
      >
        <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[venue.w, venue.d]} />
          <Mat color="#8fae86" />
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
    <group position={[home.x, 0, home.z]}>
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
    <group>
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
  return (
    <group>
      {town.roads.map((road, i) => (
        <Road key={i} road={road} />
      ))}
      {/* river */}
      <mesh
        position={[town.river.x, 0.01, (town.river.z1 + town.river.z2) / 2]}
        rotation-x={-Math.PI / 2}
      >
        <planeGeometry args={[town.river.width, town.river.z2 - town.river.z1]} />
        <meshStandardMaterial color={PALETTE.water} transparent opacity={0.85} roughness={0.25} />
      </mesh>
      {/* lake + rowboat */}
      <mesh position={[town.lake.x, 0.01, town.lake.z]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[town.lake.radius, 28]} />
        <meshStandardMaterial color={PALETTE.water} transparent opacity={0.85} roughness={0.25} />
      </mesh>
      <group position={[town.lake.x + 4, 0.2, town.lake.z - 3]} rotation-y={0.6}>
        <mesh castShadow>
          <boxGeometry args={[1, 0.35, 2.4]} />
          <Mat color={PALETTE.woodWarm} />
        </mesh>
      </group>
      {town.bridges.map((bridge, i) => (
        <group key={i} position={[bridge.x, 0, bridge.z]}>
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
      {town.venues.map((venue) => (
        <VenueBuilding
          key={venue.id}
          venue={venue}
          onClick={onVenueClick}
          onPointerOver={onVenuePointerOver}
          occupant={occupant}
          mode={mode}
        />
      ))}
      {town.npcHomes.map((home, i) => (
        <NpcHome key={i} home={home} occupant={occupant} mode={mode} />
      ))}
      <Streetlights lights={town.streetlights} lit={lit} />
    </group>
  )
}
