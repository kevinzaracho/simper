import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ReactNode } from 'react'
import { lerp, lerpHex } from './color'
import { PALETTE } from './palette'
import { WorldSurfaceProvider } from './season'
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
    <group name="terrain">
      {/*
        Lambert, not standard, and the reason is measured rather than stylistic.
        These two planes are the most expensive objects in the game: hiding both
        takes the town-wide frame from 436 ms to 218 ms on software GL, because
        between them they cover the entire screen at every zoom. Physically-based
        shading buys a GGX specular lobe and an environment term, and there is no
        environment map and no gloss on grass — so every one of those pixels was
        paying for a highlight that cannot appear. Swapping the big matte
        surfaces to Lambert is worth 14% of the whole frame and looks identical.
      */}
      <mesh name="terrain-horizon" position={[0, -0.05, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[size * 7, size * 7]} />
        <meshLambertMaterial color={horizon} />
      </mesh>
      <mesh name="terrain-ground" rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[size, size]} />
        <meshLambertMaterial color={grass} />
      </mesh>
      {weather && weather.snowCover > 0.02 && (
        <mesh name="terrain-snow" position={[0, 0.008, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[size, size]} />
          <meshLambertMaterial
            color="#f4f7fa"
            transparent
            opacity={Math.min(0.95, weather.snowCover)}
          />
        </mesh>
      )}
      {/*
        Dirt path from the lot edge to the front door. Centred on x = 0.5, not
        0: the door occupies the grid cell spanning x 0→1, so a path centred on
        the origin ran half a metre off to one side of its own doorway — which
        is what made the entrance look shifted. The spawn point agrees at 0.5.
      */}
      <mesh name="terrain-path" position={[0.5, 0.03, 6.2]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[1.4, 7]} />
        <meshLambertMaterial color={PALETTE.dirt} />
      </mesh>
    </group>
  )
}

/** Half-extent the particles are generated in; the group scales from here. */
const PARTICLE_SPREAD = 35

/** Deterministic drop scatter — render must stay pure, so no Math.random. */
function seedDrops(count: number): Float32Array {
  let state = 1337
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0xffffffff
  }
  const arr = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    arr[i * 3] = (rand() - 0.5) * PARTICLE_SPREAD * 2
    arr[i * 3 + 1] = rand() * 18
    arr[i * 3 + 2] = (rand() - 0.5) * PARTICLE_SPREAD * 2
  }
  return arr
}

/**
 * Falling rain/snow, kept centred on whatever the camera is looking at.
 *
 * This used to be a fixed box at the world origin — i.e. only ever over the
 * player's own lot. Anywhere else in the ~±130 m town it rained audibly but
 * invisibly, and the only way to "fix" it was to reload, because loading resets
 * the camera to its default spot staring at the origin. Frustum culling is off
 * for the same reason: the bounding sphere is computed once and then the
 * positions are mutated every frame, so a stale sphere could cull the cloud.
 */
export function WeatherParticles({ weather }: { weather: WeatherView }) {
  const ref = useRef<THREE.Points>(null)
  const streaks = useRef<THREE.LineSegments>(null)
  const group = useRef<THREE.Group>(null)
  const count = 900
  const positions = useMemo(() => seedDrops(count), [count])
  /** Two vertices per drop: rain is drawn as falling streaks, not dots. */
  const streakPositions = useMemo(() => new Float32Array(count * 6), [count])
  /** Live drop state, owned by the frame loop — both geometries read from it. */
  const dropsRef = useRef<Float32Array | null>(null)

  const forward = useRef(new THREE.Vector3())

  useFrame((state, dt) => {
    const g = group.current
    const rain = weather.kind === 'rain'
    const target = rain ? streaks.current : ref.current
    if (!target || !g) return
    let drops = dropsRef.current
    if (!drops) {
      drops = seedDrops(count)
      dropsRef.current = drops
    }

    // Where the camera's view ray meets the ground: the centre of what the
    // player is actually looking at, which is where weather has to happen.
    const camera = state.camera
    camera.getWorldDirection(forward.current)
    const dy = forward.current.y
    let cx = camera.position.x
    let cz = camera.position.z
    let reach = 40
    if (dy < -1e-3) {
      const t = -camera.position.y / dy
      cx = camera.position.x + forward.current.x * t
      cz = camera.position.z + forward.current.z * t
      reach = Math.abs(t)
    }
    g.position.set(cx, 0, cz)
    // widen the volume as the view pulls back so the shower still fills frame
    g.scale.setScalar(THREE.MathUtils.clamp(reach * 0.022, 1, 2.8))

    const speed = rain ? 16 : 2.2
    // streak length grows with the group scale, so zoomed-out rain still reads
    const streak = 0.9
    const attr = target.geometry.getAttribute('position') as THREE.BufferAttribute
    const arr = attr.array as Float32Array
    for (let i = 0; i < count; i++) {
      let y = (drops[i * 3 + 1] ?? 0) - speed * dt
      if (y < 0) y += 18
      drops[i * 3 + 1] = y
      const x = drops[i * 3] ?? 0
      const z = drops[i * 3 + 2] ?? 0
      if (rain) {
        arr[i * 6] = x
        arr[i * 6 + 1] = y + streak
        arr[i * 6 + 2] = z
        arr[i * 6 + 3] = x
        arr[i * 6 + 4] = y
        arr[i * 6 + 5] = z
      } else {
        arr[i * 3] = x
        arr[i * 3 + 1] = y
        arr[i * 3 + 2] = z
      }
    }
    attr.needsUpdate = true
  })

  if (weather.kind !== 'rain' && weather.kind !== 'snow') return null
  // always show a real shower once it's raining at all; intensity scales it
  const visible = Math.max(60, Math.floor(count * weather.intensity))
  return (
    <group ref={group} name="weather">
      {weather.kind === 'rain' ? (
        // Streaks, not dots. A 0.07 m point is roughly two pixels at normal
        // camera distance — present in the buffer, invisible on screen.
        <lineSegments ref={streaks} frustumCulled={false}>
          <bufferGeometry>
            <bufferAttribute
              attach="attributes-position"
              args={[streakPositions, 3]}
              count={visible * 2}
            />
          </bufferGeometry>
          <lineBasicMaterial color="#cfe2f5" transparent opacity={0.55} />
        </lineSegments>
      ) : (
        <points ref={ref} frustumCulled={false}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[positions, 3]} count={visible} />
          </bufferGeometry>
          <pointsMaterial color="#ffffff" size={0.16} transparent opacity={0.95} sizeAttenuation />
        </points>
      )}
    </group>
  )
}

export interface TreePoint {
  x: number
  z: number
  jitter: number
}

/**
 * Foliage, per season.
 *
 * Winter used to be `#8a9584`/`#9aa694` — a sage green — which on screen is a
 * summer tree in poor light, and the montage's winter shot was a stand of
 * green trees with snow lying between them. A deciduous tree in winter has no
 * leaves: the canopy is the brown-grey of bare twigs, and once snow is lying
 * it carries some of it.
 */
const SEASON_CANOPY: Record<string, [string, string]> = {
  spring: ['#6fae6a', '#82c17c'],
  summer: ['#4f9e57', '#66b06a'],
  autumn: ['#c98a4f', '#d9a45f'],
  winter: ['#8d7d6b', '#9b8c78'],
}

/** How much smaller a canopy reads once the leaves are off it. */
const SEASON_CANOPY_SCALE: Record<string, number> = {
  spring: 1,
  summer: 1.05,
  autumn: 0.97,
  winter: 0.82,
}

/** Snow lying on branches; the canopy blends this far toward it at most. */
const CANOPY_SNOW = '#eef3f6'

/** Instanced low-poly trees: one draw call for trunks, one for canopies. */
export function Trees({
  points,
  season = 'spring',
  snowCover = 0,
}: {
  points: TreePoint[]
  season?: string
  /** 0..1 of lying snow: what is on the ground is also on the branches. */
  snowCover?: number
}) {
  const trunkRef = useRef<THREE.InstancedMesh>(null)
  const canopyRef = useRef<THREE.InstancedMesh>(null)

  useLayoutEffect(() => {
    const trunks = trunkRef.current
    const canopies = canopyRef.current
    if (!trunks || !canopies) return
    const dummy = new THREE.Object3D()
    const canopyColor = new THREE.Color()
    const [colorA, colorB] = SEASON_CANOPY[season] ?? SEASON_CANOPY['spring']!
    const leaf = SEASON_CANOPY_SCALE[season] ?? 1
    // Snow settles on the branches, never completely: a solid white ball reads
    // as a snowball on a stick rather than as a tree.
    const settled = Math.min(0.7, snowCover)
    const snowyA = lerpHex(colorA, CANOPY_SNOW, settled)
    const snowyB = lerpHex(colorB, CANOPY_SNOW, settled)
    points.forEach((p, i) => {
      const scale = 0.8 + p.jitter * 0.7
      dummy.position.set(p.x, 0.45 * scale, p.z)
      dummy.scale.setScalar(scale)
      dummy.rotation.set(0, p.jitter * Math.PI * 2, 0)
      dummy.updateMatrix()
      trunks.setMatrixAt(i, dummy.matrix)
      dummy.position.set(p.x, (0.9 + 0.75 * leaf) * scale, p.z)
      dummy.scale.setScalar(scale * leaf)
      dummy.updateMatrix()
      canopies.setMatrixAt(i, dummy.matrix)
      canopyColor.set(p.jitter > 0.5 ? snowyA : snowyB)
      canopies.setColorAt(i, canopyColor)
    })
    trunks.instanceMatrix.needsUpdate = true
    canopies.instanceMatrix.needsUpdate = true
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true
  }, [points, season, snowCover])

  return (
    <group name="trees">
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
  return (
    <WorldSurfaceProvider
      season={season}
      snowCover={weather?.snowCover ?? 0}
      wetness={weather?.wetness ?? 0}
    >
      <Atmosphere hourOfDay={hourOfDay} weather={weather} />
      <Terrain size={terrainSize} season={season} weather={weather} />
      <Trees points={treePoints} season={season} snowCover={weather?.snowCover ?? 0} />
      {weather && <WeatherParticles weather={weather} />}
      {children}
    </WorldSurfaceProvider>
  )
}

/** The sky/fog/light target for a given hour and weather, before easing. */
function atmosphereTarget(hourOfDay: number, weather?: WeatherView) {
  const sun = computeSunState(hourOfDay)
  let sky = sun.skyColor
  // Clear-weather haze is the SKY colour, not a separate fog tint: the ground
  // has to melt into the horizon, otherwise distant terrain reads as a
  // mismatched slab of "sky on the floor".
  let fogColor = lerpHex(sun.fogColor, sky, 0.75)
  // The town spans ~±130 m, so haze must start well beyond it or the player is
  // permanently inside the fog.
  let fogNear = 110
  let fogFar = 560
  let sunIntensity = sun.sunIntensity
  // Weather eases in with its own intensity, so a shower that is just starting
  // does not darken the sky as hard as one in full swing.
  const w = weather ? Math.max(0.35, Math.min(1, weather.intensity)) : 0
  if (weather) {
    if (weather.kind === 'fog') {
      sky = lerpHex(sky, '#aab4bc', 0.75 * w)
      fogColor = lerpHex(fogColor, '#aab4bc', 0.85 * w)
      // moody, but you can still see across your own neighbourhood
      fogNear = lerp(fogNear, 34, w)
      fogFar = lerp(fogFar, 190, w)
      sunIntensity *= 1 - 0.5 * w
    } else if (weather.kind === 'rain') {
      sky = lerpHex(sky, '#8795a3', 0.6 * w)
      fogColor = lerpHex(fogColor, '#8795a3', 0.5 * w)
      fogNear = lerp(fogNear, 70, w)
      fogFar = lerp(fogFar, 360, w)
      sunIntensity *= 1 - 0.45 * w
    } else if (weather.kind === 'snow') {
      sky = lerpHex(sky, '#c3ccd6', 0.55 * w)
      fogColor = lerpHex(fogColor, '#c3ccd6', 0.55 * w)
      fogNear = lerp(fogNear, 60, w)
      fogFar = lerp(fogFar, 320, w)
      sunIntensity *= 1 - 0.35 * w
    } else if (weather.kind === 'heatwave') {
      sky = lerpHex(sky, '#f5d8a8', 0.35 * w)
      fogColor = lerpHex(fogColor, '#f5d8a8', 0.35 * w)
    }
  }
  return { sun, sky, fogColor, fogNear, fogFar, sunIntensity }
}

/**
 * A clock move bigger than this is a jump, not a tick.
 *
 * At x3 — the game's fastest speed — a sim-minute is a third of a real second,
 * so even a three-frames-per-second machine advances about a hundredth of an
 * hour per frame. Twenty-one sim-minutes in one frame therefore never happens
 * by playing; it means `setTimeOfDay`, `runMinutes`, or a save being loaded.
 */
const CLOCK_JUMP_HOURS = 0.35

/**
 * Sky, fog and lights, eased toward their target every frame.
 *
 * These used to be plain declarative props recomputed from `hourOfDay`, which
 * arrives in 0.15 s steps and jumps outright whenever the weather changes or a
 * debug hook moves the clock — so dawn, dusk and every weather change landed as
 * a visible snap. Easing imperatively also keeps React out of the per-frame
 * path: nothing here re-renders.
 */
function Atmosphere({ hourOfDay, weather }: { hourOfDay: number; weather?: WeatherView }) {
  const background = useRef<THREE.Color>(null)
  const fog = useRef<THREE.Fog>(null)
  const sunLight = useRef<THREE.DirectionalLight>(null)
  const ambient = useRef<THREE.AmbientLight>(null)
  const hemisphere = useRef<THREE.HemisphereLight>(null)
  const settled = useRef(false)
  /** Last hour the ease was aimed at, so a jump can be told from a tick. */
  const lastHour = useRef(hourOfDay)
  const skyColor = useRef(new THREE.Color('#aee3f5'))
  const hazeColor = useRef(new THREE.Color('#cfe8f0'))
  const eased = useRef({ near: 110, far: 560, sunIntensity: 1.6, ambient: 0.55 })
  const sunPos = useRef(new THREE.Vector3(20, 30, 16))

  useFrame((_, dt) => {
    const target = atmosphereTarget(hourOfDay, weather)
    /**
     * How far the clock moved since the last frame, the short way round
     * midnight. A tick is minutes; a jump is hours.
     */
    let moved = Math.abs(hourOfDay - lastHour.current) % 24
    if (moved > 12) moved = 24 - moved
    lastHour.current = hourOfDay
    /**
     * The ease closes ~0.6 s of gap, snapping on the first frame and on any
     * jump.
     *
     * Two bugs lived in the line this replaces. `Math.min(dt, 0.1)` made the
     * ease *frame-rate dependent*: at 2 fps it advanced a tenth of a second of
     * easing per half-second of wall clock, so the picture took five times as
     * long to arrive on a slow machine as on a fast one — which is why the
     * montage's dusk shot, taken 600 ms after `setTimeOfDay(18.8)`, was still
     * full daylight. Exponential smoothing cannot overshoot, so the clamp was
     * never protecting anything. And the clock does not only tick: the debug
     * API, a load and a fast-forward all move it by hours at once, and easing
     * six hours of sunlight over half a second is not a transition, it is a
     * wrong picture that slowly becomes right. A jump snaps.
     */
    const jumped = moved > CLOCK_JUMP_HOURS
    const k = settled.current && !jumped ? 1 - Math.exp(-1.8 * dt) : 1
    settled.current = true
    const e = eased.current

    skyColor.current.lerp(TMP_COLOR.set(target.sky), k)
    hazeColor.current.lerp(TMP_COLOR.set(target.fogColor), k)
    e.near += (target.fogNear - e.near) * k
    e.far += (target.fogFar - e.far) * k
    e.sunIntensity += (target.sunIntensity - e.sunIntensity) * k
    e.ambient += (target.sun.ambientIntensity - e.ambient) * k
    sunPos.current.lerp(
      TMP_VEC.set(target.sun.sunPosition[0], target.sun.sunPosition[1], target.sun.sunPosition[2]),
      k,
    )

    if (background.current) background.current.copy(skyColor.current)
    if (fog.current) {
      fog.current.color.copy(hazeColor.current)
      fog.current.near = e.near
      fog.current.far = e.far
    }
    if (sunLight.current) {
      sunLight.current.position.copy(sunPos.current)
      sunLight.current.intensity = e.sunIntensity
      sunLight.current.color.lerp(TMP_COLOR.set(target.sun.sunColor), k)
    }
    if (ambient.current) ambient.current.intensity = e.ambient
    if (hemisphere.current) {
      hemisphere.current.intensity = e.ambient * 0.6
      hemisphere.current.color.copy(skyColor.current)
    }
  })

  return (
    <>
      {/* initial values only — the frame loop owns these from here on */}
      <color ref={background} attach="background" args={['#aee3f5']} />
      <fog ref={fog} attach="fog" args={['#cfe8f0', 110, 560]} />
      <ambientLight ref={ambient} intensity={0.55} color="#fff6e8" />
      <hemisphereLight ref={hemisphere} intensity={0.33} groundColor={PALETTE.grass} />
      <directionalLight
        ref={sunLight}
        position={[20, 30, 16]}
        intensity={1.6}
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
    </>
  )
}

/** Scratch objects so the frame loop never allocates. */
const TMP_COLOR = new THREE.Color()
const TMP_VEC = new THREE.Vector3()
