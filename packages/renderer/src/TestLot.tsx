import '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'
import type { ReactNode } from 'react'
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

export interface LotSceneProps {
  hourOfDay: number
  treePoints: TreePoint[]
  children?: ReactNode
}

/**
 * The lot stage: terrain, trees, day/night lighting + fog. House, objects and
 * characters are composed in as children by the app.
 */
export function LotScene({ hourOfDay, treePoints, children }: LotSceneProps) {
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
      <Trees points={treePoints} />
      {children}
    </>
  )
}
