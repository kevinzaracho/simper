import '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { PALETTE } from './palette'
import { computeSunState } from './sun'

export function Terrain({ size = 90 }: { size?: number }) {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial color={PALETTE.grass} roughness={1} />
      </mesh>
      {/* Dirt path from the lot edge to the front door */}
      <mesh position={[0, 0.012, 6.2]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[1.4, 7]} />
        <meshStandardMaterial color={PALETTE.dirt} roughness={1} />
      </mesh>
    </group>
  )
}

interface HouseDims {
  width: number
  depth: number
  height: number
  roofHeight: number
}

const HOUSE: HouseDims = { width: 8, depth: 5.6, height: 2.7, roofHeight: 2 }
const WALL_T = 0.18
const DOOR = { width: 1.1, height: 2.1 }

function Wall({
  position,
  size,
  color = PALETTE.wallCream,
}: {
  position: [number, number, number]
  size: [number, number, number]
  color?: string
}) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.95} />
    </mesh>
  )
}

/**
 * The roof ridge runs along the X axis (slopes face ±z), so the triangular
 * gable ends close the space under the slopes at x = ±width/2, in the ZY plane.
 */
function GableEnds() {
  const shape = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-HOUSE.depth / 2, 0)
    s.lineTo(HOUSE.depth / 2, 0)
    s.lineTo(0, HOUSE.roofHeight)
    s.closePath()
    return s
  }, [])
  return (
    <>
      {[HOUSE.width / 2 - 0.01, -(HOUSE.width / 2 - 0.01)].map((x, i) => (
        <mesh
          key={i}
          position={[x, HOUSE.height, 0]}
          rotation-y={(i === 0 ? 1 : -1) * (Math.PI / 2)}
          castShadow
        >
          <shapeGeometry args={[shape]} />
          <meshStandardMaterial color={PALETTE.wallSage} roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  )
}

function Roof() {
  const { width, depth, height, roofHeight } = HOUSE
  const overhang = 0.35
  const slopeLen = Math.hypot(depth / 2 + overhang, roofHeight)
  const angle = Math.atan2(roofHeight, depth / 2 + overhang)
  return (
    <>
      {[1, -1].map((side) => (
        <mesh
          key={side}
          position={[0, height + roofHeight / 2 + 0.06, (side * (depth / 2 + overhang)) / 2]}
          rotation-x={side * angle}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[width + overhang * 2, 0.14, slopeLen]} />
          <meshStandardMaterial color={PALETTE.roofCoral} roughness={0.9} flatShading />
        </mesh>
      ))}
    </>
  )
}

/**
 * Procedural low-poly house shell for the M1 test lot: slab, four walls with a
 * real door opening, faux windows, gabled coral roof and a chimney.
 */
export function HouseShell() {
  const { width, depth, height } = HOUSE
  const sideDoor = (width - DOOR.width) / 2
  return (
    <group>
      {/* Slab */}
      <mesh position={[0, 0.05, 0]} receiveShadow>
        <boxGeometry args={[width + 0.4, 0.12, depth + 0.4]} />
        <meshStandardMaterial color="#d8d2c4" roughness={1} />
      </mesh>
      {/* Back wall */}
      <Wall position={[0, height / 2, -depth / 2]} size={[width, height, WALL_T]} />
      {/* Side walls */}
      <Wall position={[-width / 2, height / 2, 0]} size={[WALL_T, height, depth]} color={PALETTE.wallSage} />
      <Wall position={[width / 2, height / 2, 0]} size={[WALL_T, height, depth]} color={PALETTE.wallSage} />
      {/* Front wall: two segments + lintel above the door opening */}
      <Wall position={[-(DOOR.width / 2 + sideDoor / 2), height / 2, depth / 2]} size={[sideDoor, height, WALL_T]} />
      <Wall position={[DOOR.width / 2 + sideDoor / 2, height / 2, depth / 2]} size={[sideDoor, height, WALL_T]} />
      <Wall
        position={[0, DOOR.height + (height - DOOR.height) / 2, depth / 2]}
        size={[DOOR.width, height - DOOR.height, WALL_T]}
      />
      {/* Faux windows */}
      {[-2.4, 2.4].map((x) => (
        <mesh key={x} position={[x, 1.5, depth / 2 + WALL_T / 2 + 0.01]} castShadow>
          <boxGeometry args={[1.1, 1, 0.06]} />
          <meshStandardMaterial color="#9fc9de" roughness={0.35} metalness={0.1} />
        </mesh>
      ))}
      <GableEnds />
      <Roof />
      {/* Chimney */}
      <mesh position={[width / 4, height + HOUSE.roofHeight - 0.2, -0.6]} castShadow>
        <boxGeometry args={[0.55, 1.4, 0.55]} />
        <meshStandardMaterial color={PALETTE.roofSlate} roughness={1} />
      </mesh>
    </group>
  )
}

export interface TreePoint {
  x: number
  z: number
  jitter: number
}

/** Instanced low-poly trees: one draw call for trunks, one for canopies. */
export function Trees({ points }: { points: TreePoint[] }) {
  const trunkRef = useRef<THREE.InstancedMesh>(null)
  const canopyRef = useRef<THREE.InstancedMesh>(null)

  useLayoutEffect(() => {
    const trunks = trunkRef.current
    const canopies = canopyRef.current
    if (!trunks || !canopies) return
    const dummy = new THREE.Object3D()
    const canopyColor = new THREE.Color()
    points.forEach((p, i) => {
      const scale = 0.8 + p.jitter * 0.7
      dummy.position.set(p.x, 0.45 * scale, p.z)
      dummy.scale.setScalar(scale)
      dummy.rotation.set(0, p.jitter * Math.PI * 2, 0)
      dummy.updateMatrix()
      trunks.setMatrixAt(i, dummy.matrix)
      dummy.position.set(p.x, (0.9 + 0.75) * scale, p.z)
      dummy.updateMatrix()
      canopies.setMatrixAt(i, dummy.matrix)
      canopyColor.set(p.jitter > 0.5 ? '#6fae6a' : '#82c17c')
      canopies.setColorAt(i, canopyColor)
    })
    trunks.instanceMatrix.needsUpdate = true
    canopies.instanceMatrix.needsUpdate = true
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true
  }, [points])

  return (
    <group>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, points.length]} castShadow receiveShadow>
        <cylinderGeometry args={[0.11, 0.16, 0.9, 6]} />
        <meshStandardMaterial color={PALETTE.woodWarm} roughness={1} flatShading />
      </instancedMesh>
      <instancedMesh ref={canopyRef} args={[undefined, undefined, points.length]} castShadow receiveShadow>
        <icosahedronGeometry args={[0.85, 0]} />
        {/* white base: per-instance colors multiply the material color */}
        <meshStandardMaterial color="#ffffff" roughness={1} flatShading />
      </instancedMesh>
    </group>
  )
}

export interface TestLotSceneProps {
  hourOfDay: number
  treePoints: TreePoint[]
}

/** The M1 test lot: terrain, house shell, instanced trees, day/night lighting + fog. */
export function TestLotScene({ hourOfDay, treePoints }: TestLotSceneProps) {
  const sun = computeSunState(hourOfDay)
  return (
    <>
      <color attach="background" args={[sun.skyColor]} />
      <fog attach="fog" args={[sun.fogColor, 45, 150]} />
      <ambientLight intensity={sun.ambientIntensity} color="#fff6e8" />
      <hemisphereLight
        intensity={sun.ambientIntensity * 0.6}
        color={sun.skyColor}
        groundColor={PALETTE.grass}
      />
      <directionalLight
        position={sun.sunPosition}
        intensity={sun.sunIntensity}
        color={sun.sunColor}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-45}
        shadow-camera-right={45}
        shadow-camera-top={45}
        shadow-camera-bottom={-45}
        shadow-camera-far={120}
        shadow-bias={-0.0004}
      />
      <Terrain />
      <HouseShell />
      <Trees points={treePoints} />
    </>
  )
}
