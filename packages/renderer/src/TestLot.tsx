import { useFrame, useStore } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { ReactNode } from 'react'
import { ART, TONE_MAPPING } from './artDirection'
import { lerp, lerpHex } from './color'
import { groundVaried, nightWash, patchedPlane } from './ground'
import { PALETTE } from './palette'
import { WorldSurfaceProvider, useWorldSurface } from './season'
import { paint, sharedMaterial, surfaceMaterial } from './surface'
import { computeSunState, nightAmount } from './sun'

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
  // The hour reaches the ground through the surface context, not as a prop:
  // `Terrain` is drawn inside `LotScene`'s provider, and so are the village's
  // own lawns, which is what makes the two agree about how dark it is.
  const { night } = useWorldSurface()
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
  grass = ART.color(nightWash(grass, night))
  horizon = ART.color(nightWash(horizon, night))
  const varied = groundVaried()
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
      {/*
        Twenty times the town rather than seven. At seven the plane stops
        315 m out, which is well inside the camera's 2,600 m far plane and
        *inside the haze* only while the haze is thick — so a treatment that
        thins the fog (a model kit has no haze in it) puts a visible cut edge
        across the top of the town-wide shot. It is one quad either way and it
        covers the same pixels, so the size costs nothing.
      */}
      <mesh
        name="terrain-horizon"
        // 30 m fields rather than 4 m patches: this plane runs 900 m out and is
        // most of the town-wide frame, so its variation has to be at the scale
        // of *country* — hedged fields, not lawn
        geometry={patchedPlane(size * 20, size * 20, 30)}
        position={[0, -0.05, 0]}
        rotation-x={-Math.PI / 2}
      >
        <meshLambertMaterial color={horizon} vertexColors={varied} />
      </mesh>
      {/* 4 m patches: big enough to read as ground rather than as noise at
          street level, small enough that a garden is not one square */}
      <mesh
        name="terrain-ground"
        geometry={patchedPlane(size, size, 4)}
        rotation-x={-Math.PI / 2}
        receiveShadow
      >
        <meshLambertMaterial color={grass} vertexColors={varied} />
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
        The front path used to be drawn here, seven metres of dirt from the
        doorstep that stopped in the middle of the lawn — *"el caminito, que
        llega CASI hasta la calle"*. It is town data now (`TOWN.paths`, drawn by
        `MergedRoads`), for one reason: the path, the gate in the garden hedge
        and the front door all have to stand on the same centre line, and three
        mesh literals in three files cannot be made to agree about that.
      */}
    </group>
  )
}

/**
 * The two planes above used to build their own patches from a private LCG, and
 * `patchedPlane` in `ground.ts` is that loop moved out and made to answer for a
 * *point* rather than for a vertex index — which is what let the village's own
 * lawns, which are not planes, be varied by the same mechanism instead of by a
 * second one invented beside it. See the header of that file.
 */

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

/** One trunk material per treatment: it carries both a graded colour and a
 *  shading model, and both change with the look. */
const trunk = () => sharedMaterial('trunk', () => surfaceMaterial({ color: PALETTE.woodWarm }))
/**
 * White, and **not** `vertexColors`.
 *
 * An `InstancedMesh` colours itself through `instanceColor`, which three wires
 * up on its own; `vertexColors` asks for a per-*vertex* `color` attribute the
 * icosahedron does not have, and WebGL supplies (0, 0, 0) for a missing
 * attribute — so every tree in the village came out pure black the first time
 * this material was routed through the treatment. Raw for the same reason it is
 * white: the instance colours are already graded, and grading the base as well
 * would apply the palette twice.
 *
 * Per treatment even so: `raw` spares the *colour*, and `flatShading`, `lit`
 * and `roughness` still come off the live tokens.
 */
const canopy = () => sharedMaterial('canopy', () => surfaceMaterial({ color: '#ffffff', raw: true }))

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
  /**
   * A canopy is grass with a trunk under it, so it takes the same wash — a
   * village of dark blue-grey lawns under bright green trees is worse than
   * either. `night` is quantised to four steps, so this loop re-runs about ten
   * times a day rather than with the clock.
   */
  const { night } = useWorldSurface()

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
      canopyColor.set(paint(nightWash(p.jitter > 0.5 ? snowyA : snowyB, night)))
      canopies.setColorAt(i, canopyColor)
    })
    trunks.instanceMatrix.needsUpdate = true
    canopies.instanceMatrix.needsUpdate = true
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true
  }, [points, season, snowCover, night])

  return (
    <group name="trees">
      <instancedMesh
        ref={trunkRef}
        args={[undefined, undefined, points.length]}
        castShadow
        receiveShadow
      >
        <cylinderGeometry args={[0.11, 0.16, 0.9, 6]} />
        <primitive object={trunk()} attach="material" />
      </instancedMesh>
      <instancedMesh
        ref={canopyRef}
        args={[undefined, undefined, points.length]}
        castShadow
        receiveShadow
      >
        <icosahedronGeometry args={[0.85, 0]} />
        {/* white base: per-instance colors multiply the material color, so this
            one stays raw — grading white is grading every canopy twice */}
        <primitive object={canopy()} attach="material" />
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
      // quantised inside `nightAmount`, so this prop — and therefore the two
      // merged geometries that are memoised on it — changes about ten times a
      // day rather than with every sim-minute the clock delivers
      night={nightAmount(hourOfDay)}
    >
      <FilmCurve />
      <Atmosphere hourOfDay={hourOfDay} weather={weather} />
      {ART.atmosphere.skyDome && <SkyDome />}
      <Terrain size={terrainSize} season={season} weather={weather} />
      <Trees points={treePoints} season={season} snowCover={weather?.snowCover ?? 0} />
      {weather && <WeatherParticles weather={weather} />}
      {children}
    </WorldSurfaceProvider>
  )
}

/**
 * The film curve, on the renderer itself, for the presets that have no chain.
 *
 * `low` and software GL mount no `EffectComposer`, so `LightingEffects`' own
 * `<ToneMapping>` pass never runs for them and whatever the renderer is set to
 * is what grades the picture — R3F's ACES default, which nobody chose. This
 * lives in `LotScene` and not in `Effects.tsx` for exactly that reason: it is
 * the arm *without* the effects that needs it.
 *
 * A layout effect, so it lands before `EffectComposer`'s own `useEffect`, which
 * captures whatever it finds, sets `NoToneMapping` while mounted and restores it
 * on unmount. Order matters or the composer would put ACES back.
 *
 * `toneMappingExposure` is read by the renderer *and* by `ToneMappingEffect`,
 * so one write covers both paths and the two arms agree.
 */
function FilmCurve() {
  // Through the store rather than `useThree(s => s.gl)`: the renderer is a
  // *setting* here, not a rendered value, and the lint rule that forbids
  // modifying what a hook returned is right about that — a component that
  // re-renders when the renderer identity changes and then writes to it is two
  // different ideas wearing one hook.
  const store = useStore()
  useLayoutEffect(() => {
    const { gl } = store.getState()
    // three types this as its own `ToneMapping` union of literals; the token is
    // a number because it has to name a value in postprocessing's numbering too
    gl.toneMapping = TONE_MAPPING[ART.post.toneMapping].three as THREE.ToneMapping
    gl.toneMappingExposure = ART.post.exposure
  }, [store])
  return null
}

/** Scenery that must never answer the raycaster. */
const NEVER = () => {}

/**
 * A sky with a top and a bottom.
 *
 * `scene.background` is one flat colour, which is the cheapest sky there is and
 * reads as exactly that: photograph the village and the top half of the frame
 * is an unbroken slab of cyan with a hard seam where the ground plane ends. A
 * real sky is darker overhead than at the horizon, and that one gradient is
 * what makes the seam stop reading as a cut edge.
 *
 * One draw call and no shader. The gradient is baked into vertex colours as a
 * **grey ramp**, so the material's single `color` is the horizon and the ramp
 * multiplies it down toward the zenith — which means the frame loop can drive
 * the whole sky, dawn through dusk, by writing one colour, and nothing is ever
 * rebuilt.
 *
 * `depthTest={false}` with a very negative `renderOrder`: it draws first, over
 * the background, and everything else draws over it. That is one full-screen
 * pass of an unlit material, which on the card this game is tuned for is the
 * cheapest thing in the scene — but it *is* a full screen of fill in a frame
 * that is fill-bound, so it belongs to the treatments that ask for it rather
 * than being on for everybody.
 */
function SkyDome() {
  const material = useRef<THREE.MeshBasicMaterial>(null)
  const geometry = useMemo(() => {
    const sphere = new THREE.SphereGeometry(400, 24, 16)
    const position = sphere.attributes.position as THREE.BufferAttribute
    const shade = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) {
      // 0 at the horizon, 1 straight up; below the horizon stays at the horizon
      // colour, because the ground covers it and a seam there is a seam
      const up = Math.max(0, position.getY(i) / 400)
      const value = 1 - ART.atmosphere.skyGradient * Math.pow(up, 0.75)
      shade[i * 3] = value
      shade[i * 3 + 1] = value
      shade[i * 3 + 2] = value
    }
    sphere.setAttribute('color', new THREE.BufferAttribute(shade, 3))
    return sphere
  }, [])

  useFrame((state) => {
    const mat = material.current
    if (!mat) return
    const background = state.scene.background
    if (background instanceof THREE.Color) mat.color.copy(background)
  })

  return (
    <mesh
      name="sky"
      geometry={geometry}
      renderOrder={-1000}
      frustumCulled={false}
      // Nothing in the sky is clickable, ever. A 400 m sphere wrapped round the
      // whole world is the largest raycast target that has ever existed in this
      // game, and every click that misses a wall would land on it — the same
      // family as the lake and the roofs, which this repo has already had to
      // make unclickable twice.
      raycast={NEVER}
    >
      <meshBasicMaterial
        ref={material}
        vertexColors
        side={THREE.BackSide}
        depthTest={false}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  )
}

/** The sky/fog/light target for a given hour and weather, before easing. */
function atmosphereTarget(hourOfDay: number, weather?: WeatherView) {
  const sun = computeSunState(hourOfDay)
  let sky = sun.skyColor
  // Clear-weather haze is the SKY colour, not a separate fog tint: the ground
  // has to melt into the horizon, otherwise distant terrain reads as a
  // mismatched slab of "sky on the floor".
  let fogColor = lerpHex(sun.fogColor, sky, ART.atmosphere.hazeTowardSky)
  /**
   * The town spans ~±130 m, so haze must start well beyond it or the player is
   * permanently inside the fog — and at 110 m they were. Measured off the
   * town-wide shot: the camera sits 117 m out, so *every* building in frame was
   * between 100 and 250 m away and the whole village drew through 0-35% of the
   * haze at once. That is not depth, it is a wash, and it is most of why the
   * town-wide picture reads as pastel mush.
   *
   * How much haze a look wants is a decision the look makes: a model kit has
   * none and a landscape has some.
   */
  let fogNear = 110 * ART.atmosphere.fogNearScale
  let fogFar = 560 * ART.atmosphere.fogFarScale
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
  const sunDir = useRef(new THREE.Vector3(20, 30, 16).normalize())
  /**
   * What the sun points at, and it must be **in the scene**.
   *
   * `DirectionalLight.target` defaults to a bare `Object3D` that belongs to
   * nothing, so nothing ever calls `updateMatrixWorld` on it and its world
   * position is the origin whatever you write into `.position`. Moving the
   * shadow volume means moving the target, so the target has to be a real child
   * of the scene — which is what the `<primitive>` below is for, and why the
   * previous attempt at this could move a light and see no effect.
   */
  const [sunTarget] = useState(() => new THREE.Object3D())
  /** Where the camera's view ray meets the ground; the shadow box is built here. */
  const focus = useRef(new THREE.Vector3())
  const forward = useRef(new THREE.Vector3())
  /** Last ortho half-extent written, so the projection is rebuilt only on change. */
  const shadowSpan = useRef(0)

  useFrame((state, dt) => {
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
    // the *direction* is eased, not the position: where the light stands is
    // decided below, by the shadow volume, and it is a long way further out
    TMP_VEC.set(
      target.sun.sunPosition[0],
      target.sun.sunPosition[1],
      target.sun.sunPosition[2],
    ).normalize()
    sunDir.current.lerp(TMP_VEC, k).normalize()

    if (background.current) background.current.copy(skyColor.current)
    if (fog.current) {
      fog.current.color.copy(hazeColor.current)
      fog.current.near = e.near
      fog.current.far = e.far
    }
    if (sunLight.current) {
      aimSun(sunLight.current, sunTarget, state.camera, sunDir.current, focus, forward, shadowSpan)
      sunLight.current.intensity = e.sunIntensity * ART.light.sunScale
      sunLight.current.color.lerp(TMP_COLOR.set(target.sun.sunColor), k)
    }
    if (ambient.current) ambient.current.intensity = e.ambient * ART.light.ambientScale
    if (hemisphere.current) {
      hemisphere.current.intensity = e.ambient * ART.light.hemiScale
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
      {/* the light's target, as a real child of the scene — see `sunTarget` */}
      <primitive object={sunTarget} />
      <directionalLight
        ref={sunLight}
        target={sunTarget}
        position={[20, 30, 16]}
        intensity={1.6}
        castShadow
        shadow-mapSize-width={SHADOW_MAP}
        shadow-mapSize-height={SHADOW_MAP}
        shadow-camera-near={1}
        /**
         * A *normal* bias, not a depth one.
         *
         * A constant depth bias has to be tuned against the texel size, and the
         * texel size is no longer constant — the volume below is fitted to the
         * camera, so it is 4 cm across on a doorstep and 15 cm across with the
         * whole village in frame, an almost fourfold range. `normalBias`
         * displaces the sample along the surface normal instead, so it scales
         * itself, which is exactly what a village made entirely of axis-aligned
         * boxes wants.
         */
        shadow-bias={-0.00008}
        shadow-normalBias={0.04}
        /**
         * The two constants of the shadow, declared rather than written every
         * frame.
         *
         * `radius` is the PCF kernel — three r185 spreads five Vogel-disk taps
         * over `shadowRadius × texelSize`, rotated per pixel by interleaved
         * gradient noise — and `intensity` is how dark the shadow is allowed to
         * go (`getShadow` ends `mix(1.0, shadow, shadowIntensity)`). Both come
         * from `ART` and neither depends on the camera, the clock or anything
         * else the frame loop knows, so `aimSun` was writing two unchanging
         * numbers sixty times a second.
         *
         * That is not a cost — it is that **nothing could be experimented
         * with**: a value poked from the console, or from a screenshot tool
         * between two shots, was overwritten on the next frame, so the light
         * was the one part of this renderer nobody could try a number on. A
         * treatment change remounts the Canvas (`key={graphics}` /
         * `applyTreatment`), so a declarative prop is re-read exactly when the
         * tokens change and never in between.
         */
        shadow-radius={ART.light.shadowSoftness}
        shadow-intensity={ART.light.shadowStrength}
      />
    </>
  )
}

/** Shadow map resolution. See `aimSun` for what a texel of it is worth. */
const SHADOW_MAP = 2048

/**
 * Fit the sun's shadow volume to what the camera can see.
 *
 * **This is the fix for the oldest visible bug in the renderer.** The volume was
 * 160 × 160 m centred on the world *origin*, the town runs to ±130, and every
 * screenshot in `docs/shots` and every camera in the E2E suite starts at the
 * origin — so for the game's whole life the far half of the village cast
 * nothing at all and nobody had a picture of it. Photograph the town-wide view
 * at nine in the morning, when the shadows are longest, and a quarter of
 * Simperton lies flat on the lawn.
 *
 * Three things had to be true at once, and the attempt that was reverted had
 * two of them:
 *
 * 1. **The target must be in the scene.** `DirectionalLight.target` is a
 *    homeless `Object3D`; writing to its `.position` changes nothing, because
 *    nothing updates its world matrix. See `sunTarget`.
 * 2. **`far` must reach.** This is what removed *every* shadow in the game last
 *    time, at the origin included, while every piece of introspection reported
 *    a correct shadow camera: push the light out to follow the camera and the
 *    distance from the light to the scene exceeds the 160 m far plane, so the
 *    whole village falls behind it. `far` is derived here, never written down.
 * 3. **The volume must cover what is on screen and no more.** A static box big
 *    enough for the whole town (±150) at 2048² is a 15 cm texel, which is a
 *    blurry, crawling shadow on a doorstep. Fitted to the camera it is 4.4 cm
 *    at street range and only reaches 15 cm with the whole village in frame,
 *    where nobody can see a shadow's edge anyway.
 *
 * The whole shadow pass was measured at 1-2 ms of a ~13 ms frame and the map
 * size at about one, so none of this is a cost question — it never was.
 */
function aimSun(
  light: THREE.DirectionalLight,
  target: THREE.Object3D,
  camera: THREE.Camera,
  direction: THREE.Vector3,
  focus: { current: THREE.Vector3 },
  forward: { current: THREE.Vector3 },
  span: { current: number },
): void {
  // where the camera is looking at the ground — the same point the weather
  // rains on and the lamp lights follow
  camera.getWorldDirection(forward.current)
  const dy = forward.current.y
  let cx = camera.position.x
  let cz = camera.position.z
  let reach = 30
  if (dy < -1e-3) {
    const t = -camera.position.y / dy
    cx += forward.current.x * t
    cz += forward.current.z * t
    reach = Math.abs(t)
  }
  focus.current.set(cx, 0, cz)

  /**
   * Half-extent of the volume, quantised.
   *
   * Quantised because the projection matrix is only rebuilt when this number
   * changes, and a value that follows the camera continuously would rebuild it
   * every frame while the player zooms — and, worse, would make every shadow in
   * the world crawl by a fraction of a texel per frame. Eight steps across the
   * whole zoom range is close enough that no step is visible.
   */
  const wanted = Math.min(150, Math.max(26, reach * 0.85))
  const quantised = Math.round(wanted / 8) * 8
  if (quantised !== span.current) {
    span.current = quantised
    const shadow = light.shadow.camera
    shadow.left = -quantised
    shadow.right = quantised
    shadow.top = quantised
    shadow.bottom = -quantised
    // the light stands outside the volume it lights, and `far` has to cross the
    // whole of it and come out the other side
    shadow.far = SUN_DISTANCE + quantised * 2.2
    shadow.updateProjectionMatrix()
  }

  target.position.copy(focus.current)
  target.updateMatrixWorld()
  light.position.copy(focus.current).addScaledVector(direction, SUN_DISTANCE)
  // `radius` and `intensity` used to be written here, every frame, from two
  // constants. They are declarative props on the `<directionalLight>` now — see
  // the comment there for why that is the difference between a light you can
  // experiment on and one you cannot.
}

/**
 * How far out the sun stands from what it is lighting.
 *
 * Only the *direction* of a directional light matters to the shading; the
 * position exists so the shadow camera has somewhere to stand. Far enough that
 * a 150 m volume still fits in front of it, near enough that `far` stays a
 * sane number — see the `far` derivation in `aimSun`.
 */
const SUN_DISTANCE = 180

/** Scratch objects so the frame loop never allocates. */
const TMP_COLOR = new THREE.Color()
const TMP_VEC = new THREE.Vector3()
