import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ReactNode } from 'react'
import { lerpHex } from './color'
import { PALETTE } from './palette'
import { computeSunState } from './sun'

export interface WeatherView {
  kind: 'clear' | 'rain' | 'snow' | 'heatwave' | 'fog'
  intensity: number
  snowCover: number
  wetness: number
}

const SEASON_GRASS: Record<string, string> = {
  spring: PALETTE.grass,
  summer: '#9ccc7f',
  autumn: '#b5a86a',
  winter: '#a8b5a0',
}

export function Terrain({
  size = 90,
  season = 'spring',
  weather,
}: {
  size?: number
  season?: string
  weather?: WeatherView
}) {
  let grass = SEASON_GRASS[season] ?? PALETTE.grass
  if (weather && weather.wetness > 0.05) {
    grass = lerpHex(grass, '#5a7a58', weather.wetness * 0.6)
  }
  // Countryside that runs past the playable town so the world never shows an
  // edge. It sits a hair below the lot so it can never z-fight, and the scene
  // fog dissolves it into the sky long before it actually stops.
  let horizon = lerpHex(grass, '#93b48a', 0.35)
  if (weather && weather.snowCover > 0.02) {
    horizon = lerpHex(horizon, '#f4f7fa', Math.min(0.95, weather.snowCover))
  }
  return (
    <group>
      <mesh position={[0, -0.05, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[size * 7, size * 7]} />
        <meshStandardMaterial color={horizon} roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial color={grass} roughness={1} />
      </mesh>
      {weather && weather.snowCover > 0.02 && (
        <mesh position={[0, 0.008, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[size, size]} />
          <meshStandardMaterial
            color="#f4f7fa"
            roughness={0.9}
            transparent
            opacity={Math.min(0.95, weather.snowCover)}
          />
        </mesh>
      )}
      {/* Dirt path from the lot edge to the front door */}
      <mesh position={[0, 0.03, 6.2]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[1.4, 7]} />
        <meshStandardMaterial color={PALETTE.dirt} roughness={1} />
      </mesh>
    </group>
  )
}

/** Falling rain/snow around the lot center; cheap animated Points. */
export function WeatherParticles({ weather }: { weather: WeatherView }) {
  const ref = useRef<THREE.Points>(null)
  const count = 500
  const positions = useMemo(() => {
    // deterministic scatter (render must stay pure — no Math.random here)
    let state = 1337
    const rand = () => {
      state = (state * 1664525 + 1013904223) >>> 0
      return state / 0xffffffff
    }
    const arr = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (rand() - 0.5) * 70
      arr[i * 3 + 1] = rand() * 18
      arr[i * 3 + 2] = (rand() - 0.5) * 70
    }
    return arr
  }, [])

  useFrame((_, dt) => {
    const points = ref.current
    if (!points) return
    const speed = weather.kind === 'snow' ? 2.2 : 16
    const attr = points.geometry.getAttribute('position') as THREE.BufferAttribute
    const arr = attr.array as Float32Array
    for (let i = 0; i < count; i++) {
      let y = (arr[i * 3 + 1] ?? 0) - speed * dt
      if (y < 0) y += 18
      arr[i * 3 + 1] = y
    }
    attr.needsUpdate = true
  })

  if (weather.kind !== 'rain' && weather.kind !== 'snow') return null
  const visible = Math.floor(count * weather.intensity)
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} count={visible} />
      </bufferGeometry>
      <pointsMaterial
        color={weather.kind === 'snow' ? '#ffffff' : '#9fc4e8'}
        size={weather.kind === 'snow' ? 0.14 : 0.07}
        transparent
        opacity={weather.kind === 'snow' ? 0.95 : 0.7}
        sizeAttenuation
      />
    </points>
  )
}

export interface TreePoint {
  x: number
  z: number
  jitter: number
}

const SEASON_CANOPY: Record<string, [string, string]> = {
  spring: ['#6fae6a', '#82c17c'],
  summer: ['#4f9e57', '#66b06a'],
  autumn: ['#c98a4f', '#d9a45f'],
  winter: ['#8a9584', '#9aa694'],
}

/** Instanced low-poly trees: one draw call for trunks, one for canopies. */
export function Trees({ points, season = 'spring' }: { points: TreePoint[]; season?: string }) {
  const trunkRef = useRef<THREE.InstancedMesh>(null)
  const canopyRef = useRef<THREE.InstancedMesh>(null)

  useLayoutEffect(() => {
    const trunks = trunkRef.current
    const canopies = canopyRef.current
    if (!trunks || !canopies) return
    const dummy = new THREE.Object3D()
    const canopyColor = new THREE.Color()
    const [colorA, colorB] = SEASON_CANOPY[season] ?? SEASON_CANOPY['spring']!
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
      canopyColor.set(p.jitter > 0.5 ? colorA : colorB)
      canopies.setColorAt(i, canopyColor)
    })
    trunks.instanceMatrix.needsUpdate = true
    canopies.instanceMatrix.needsUpdate = true
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true
  }, [points, season])

  return (
    <group>
      <instancedMesh
        ref={trunkRef}
        args={[undefined, undefined, points.length]}
        castShadow
        receiveShadow
      >
        <cylinderGeometry args={[0.11, 0.16, 0.9, 6]} />
        <meshStandardMaterial color={PALETTE.woodWarm} roughness={1} flatShading />
      </instancedMesh>
      <instancedMesh
        ref={canopyRef}
        args={[undefined, undefined, points.length]}
        castShadow
        receiveShadow
      >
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
  season?: string
  weather?: WeatherView
  terrainSize?: number
  children?: ReactNode
}

/**
 * The lot stage: terrain, trees, seasonal weather, day/night lighting + fog.
 * House, objects and characters are composed in as children by the app.
 */
export function LotScene({
  hourOfDay,
  treePoints,
  season = 'spring',
  weather,
  terrainSize = 90,
  children,
}: LotSceneProps) {
  const sun = computeSunState(hourOfDay)
  let sky = sun.skyColor
  // Clear-weather haze is the SKY colour, not the old separate fog tint: the
  // ground has to melt into the horizon, otherwise distant terrain reads as a
  // mismatched slab of "sky on the floor".
  let fogColor = lerpHex(sun.fogColor, sky, 0.75)
  // The town spans ~±130 m, so haze must start well beyond it or the player is
  // permanently inside the fog.
  let fogNear = 110
  let fogFar = 560
  let sunIntensity = sun.sunIntensity
  if (weather) {
    if (weather.kind === 'fog') {
      sky = lerpHex(sky, '#aab4bc', 0.75)
      fogColor = lerpHex(fogColor, '#aab4bc', 0.85)
      // moody, but you can still see across your own neighbourhood
      fogNear = 34
      fogFar = 190
      sunIntensity *= 0.5
    } else if (weather.kind === 'rain') {
      sky = lerpHex(sky, '#8795a3', 0.6)
      fogColor = lerpHex(fogColor, '#8795a3', 0.5)
      fogNear = 70
      fogFar = 360
      sunIntensity *= 0.55
    } else if (weather.kind === 'snow') {
      sky = lerpHex(sky, '#c3ccd6', 0.55)
      fogColor = lerpHex(fogColor, '#c3ccd6', 0.55)
      fogNear = 60
      fogFar = 320
      sunIntensity *= 0.65
    } else if (weather.kind === 'heatwave') {
      sky = lerpHex(sky, '#f5d8a8', 0.35)
      fogColor = lerpHex(fogColor, '#f5d8a8', 0.35)
    }
  }
  return (
    <>
      <color attach="background" args={[sky]} />
      <fog attach="fog" args={[fogColor, fogNear, fogFar]} />
      <ambientLight intensity={sun.ambientIntensity} color="#fff6e8" />
      <hemisphereLight
        intensity={sun.ambientIntensity * 0.6}
        color={sky}
        groundColor={PALETTE.grass}
      />
      <directionalLight
        position={sun.sunPosition}
        intensity={sunIntensity}
        color={sun.sunColor}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-80}
        shadow-camera-right={80}
        shadow-camera-top={80}
        shadow-camera-bottom={-80}
        shadow-camera-far={160}
        shadow-bias={-0.0004}
      />
      <Terrain size={terrainSize} season={season} weather={weather} />
      <Trees points={treePoints} season={season} />
      {weather && <WeatherParticles weather={weather} />}
      {children}
    </>
  )
}
