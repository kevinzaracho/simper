import { Billboard } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { SimActivity, SimPosture } from '@simper/core'
import { Vector3 } from 'three'
import type * as THREE from 'three'
import { ACTIVITIES, POSTURES, simVariation } from './clips'
import { PALETTE } from './palette'

/**
 * How small a sim may get on screen before it is drawn as three boxes.
 *
 * Fifty-two neighbours at fifteen shadow-casting meshes each is eight hundred
 * draw calls and eight hundred shadow-map draws. At the far zoom stop an elbow
 * is well under a pixel: the joints would be computed, submitted and shadowed
 * so that nobody can see them.
 *
 * This used to be a flat 44 m from the camera, and before that 32 m, and both
 * were wrong in the same way: **a metre is not a size.** The same sim at the
 * same distance fills twice as many pixels in a maximised window as in a
 * quarter one, and the whole question this threshold answers is "can the
 * player see an elbow". Forty-two pixels of sim is the honest form of the
 * number that was there: at the 1440 × 900 the E2E suite runs, 42 px works out
 * at exactly the 44 m it replaces, so software GL draws precisely what it drew
 * before — which matters, because at 70 m the headless suite went from 147
 * visible sim meshes to 519 and two dozen specs started timing out.
 */
const MIN_PIXELS = 42

/** A sim, head to heel. The rig stands about this tall. */
const SIM_HEIGHT_M = 1.7

/**
 * …and a ceiling on it anyway.
 *
 * A very tall window would otherwise articulate half the village. Measured
 * town-wide the camera is 180 m out, so this never bites on the far view; it
 * is here so that the cost of a big monitor is bounded rather than linear.
 */
const FAR_CAP_METRES = 70

/** Reused across every sim and every frame; allocating here would be 52/frame. */
const scratch = new Vector3()

/**
 * The distance, squared, at which a sim shrinks past `MIN_PIXELS`.
 *
 * Memoised on viewport height and field of view, because it is the same answer
 * for all fifty-two sims on any given frame and it costs a tangent.
 */
let cachedKey = ''
let cachedLimitSq = FAR_CAP_METRES * FAR_CAP_METRES
function farLimitSq(height: number, fov: number): number {
  const key = `${height}|${fov}`
  if (key !== cachedKey) {
    const pixelsPerMetreAtOneMetre = height / (2 * Math.tan((fov * Math.PI) / 360))
    const metres = Math.min(FAR_CAP_METRES, (SIM_HEIGHT_M * pixelsPerMetreAtOneMetre) / MIN_PIXELS)
    cachedLimitSq = metres * metres
    cachedKey = key
  }
  return cachedLimitSq
}

export type CharacterPose =
  'idle' | 'walking' | 'standing-use' | 'sitting' | 'lying' | 'eating' | 'talking'

/** The old single-word poses, read as a posture and a pair of hands. */
const LEGACY: Record<CharacterPose, { posture: SimPosture; activity: SimActivity }> = {
  idle: { posture: 'standing', activity: 'none' },
  walking: { posture: 'walking', activity: 'none' },
  'standing-use': { posture: 'standing', activity: 'using' },
  sitting: { posture: 'sitting', activity: 'none' },
  lying: { posture: 'lying', activity: 'sleeping' },
  eating: { posture: 'standing', activity: 'eating' },
  talking: { posture: 'standing', activity: 'talking' },
}

export interface CharacterColors {
  skin: string
  shirt: string
  pants: string
  hair: string
}

const DEFAULT_COLORS: CharacterColors = {
  skin: '#e8b48f',
  shirt: PALETTE.coral,
  pants: '#5a7ea6',
  hair: '#5b4632',
}

export interface CharacterProps {
  /** Legs and hips. Ignored when `pose` is given. */
  posture?: SimPosture
  /** Hands and head. Ignored when `pose` is given. */
  activity?: SimActivity
  /** The old one-word form; still accepted so nothing had to change at once. */
  pose?: CharacterPose
  /** What they are holding — `Carrying.kind`. */
  carrying?: string
  /** Entity id, so two neighbours do not breathe in lockstep. */
  seed?: number
  colors?: CharacterColors
}

const damp = (current: number, target: number, dt: number, speed = 10) =>
  current + (target - current) * (1 - Math.exp(-speed * dt))

/**
 * Procedural low-poly humanoid.
 *
 * The rig has elbows, knees and a neck now. It used to be shoulders and hips
 * only, which is why every action that was not walking looked like the same
 * shrug: with no elbow there is no way to bring a hand to a mouth, and with no
 * knee a seated sim's legs go through the table.
 *
 * The clip is two halves — a posture for the legs and an activity for the
 * hands — blended independently, so sitting *and* eating is one thing the rig
 * can express rather than a choice between two words. See `clips.ts`.
 */
export function Character({
  posture,
  activity,
  pose,
  carrying,
  seed = 0,
  colors = DEFAULT_COLORS,
}: CharacterProps) {
  const root = useRef<THREE.Group>(null)
  const hips = useRef<THREE.Group>(null)
  const torso = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const shoulderL = useRef<THREE.Group>(null)
  const shoulderR = useRef<THREE.Group>(null)
  const elbowL = useRef<THREE.Group>(null)
  const elbowR = useRef<THREE.Group>(null)
  const hipL = useRef<THREE.Group>(null)
  const hipR = useRef<THREE.Group>(null)
  const kneeL = useRef<THREE.Group>(null)
  const kneeR = useRef<THREE.Group>(null)
  const detailed = useRef<THREE.Group>(null)
  const stub = useRef<THREE.Group>(null)

  const legacy = pose ? LEGACY[pose] : undefined
  const activePosture = legacy?.posture ?? posture ?? 'standing'
  const wanted = legacy?.activity ?? activity ?? 'none'
  // Holding something is what the hands do only when they are not already
  // doing something better. Overriding unconditionally drew a sim eating
  // dinner as a sim ferrying a plate — arms out level, no hand to the mouth.
  const activeActivity = carrying !== undefined && wanted === 'none' ? 'carrying' : wanted

  useFrame((state, dt) => {
    const g = root.current
    if (
      !g ||
      !hips.current ||
      !torso.current ||
      !head.current ||
      !shoulderL.current ||
      !shoulderR.current ||
      !elbowL.current ||
      !elbowR.current ||
      !hipL.current ||
      !hipR.current ||
      !kneeL.current ||
      !kneeR.current
    ) {
      return
    }

    // Swap in the stand-in before doing any joint work, and then do none.
    // Visibility rather than unmounting: a React re-render per sim per frame
    // would cost more than the meshes it saved.
    if (detailed.current && stub.current) {
      g.getWorldPosition(scratch)
      const camera = state.camera as THREE.PerspectiveCamera
      const limitSq = farLimitSq(state.size.height, camera.isPerspectiveCamera ? camera.fov : 45)
      const far = scratch.distanceToSquared(camera.position) > limitSq
      if (detailed.current.visible === far) {
        detailed.current.visible = !far
        stub.current.visible = far
      }
      if (far) {
        // the body still has to stand up, sit down and lie on a bed
        g.rotation.x = damp(g.rotation.x, POSTURES[activePosture].rootPitch, dt)
        g.position.y = damp(g.position.y, POSTURES[activePosture].rootY, dt)
        g.position.z = damp(g.position.z, POSTURES[activePosture].rootZ, dt)
        return
      }
    }

    const { phase, scale } = simVariation(seed)
    const t = state.clock.elapsedTime + phase
    const legs = POSTURES[activePosture]
    const hands = ACTIVITIES[activeActivity]

    g.rotation.x = damp(g.rotation.x, legs.rootPitch, dt)
    g.position.y = damp(g.position.y, legs.rootY, dt)
    // Along the sim's own facing, which is the bed's own axis once core has
    // turned them onto it — see `rootZ`.
    g.position.z = damp(g.position.z, legs.rootZ, dt)

    // ── legs ──────────────────────────────────────────────────────────────
    const stride = Math.sin(t * 9) * legs.stride * scale
    // The knee only bends on the leg swinging back, which is what stops the
    // walk reading as a pair of scissors.
    const bendL = legs.stride > 0 ? Math.max(0, -stride) * 1.1 : 0
    const bendR = legs.stride > 0 ? Math.max(0, stride) * 1.1 : 0
    hipL.current.rotation.x = damp(hipL.current.rotation.x, legs.hip + stride, dt)
    hipR.current.rotation.x = damp(hipR.current.rotation.x, legs.hip - stride, dt)
    kneeL.current.rotation.x = damp(kneeL.current.rotation.x, legs.knee + bendL, dt)
    kneeR.current.rotation.x = damp(kneeR.current.rotation.x, legs.knee + bendR, dt)

    // ── torso ─────────────────────────────────────────────────────────────
    const breath = Math.sin(t * 1.7) * 0.01
    const bobbing = legs.stride > 0 ? Math.abs(Math.sin(t * 9)) * legs.bob : breath
    torso.current.position.y = damp(torso.current.position.y, bobbing, dt, 6)
    torso.current.rotation.x = damp(torso.current.rotation.x, legs.lean, dt, 6)

    // ── arms ──────────────────────────────────────────────────────────────
    // Walking swings the arms; an activity that wants the hands overrides it.
    const walkArm = activeActivity === 'none' ? -stride * 0.8 : 0
    let cycleL = 0
    let cycleR = 0
    const wave = Math.sin(t * hands.rate) * hands.amount * scale
    if (hands.motion === 'swing') {
      cycleL = wave
      cycleR = -wave
    } else if (hands.motion === 'pump') {
      cycleL = wave
      cycleR = wave
    } else if (hands.motion === 'twitch') {
      cycleL = Math.abs(wave)
      cycleR = Math.abs(Math.sin(t * hands.rate + 1.1)) * hands.amount * scale
    } else if (hands.motion === 'reach') {
      // hand to mouth and back down, which needs the elbow, not the shoulder
      cycleR = (Math.sin(t * hands.rate) * 0.5 + 0.5) * hands.amount
    }

    const elbowCycleL = hands.motion === 'pump' || hands.motion === 'twitch' ? cycleL : 0
    const elbowCycleR =
      hands.motion === 'reach'
        ? -cycleR
        : hands.motion === 'pump' || hands.motion === 'twitch'
          ? cycleR
          : 0
    const shoulderCycleL = hands.motion === 'swing' ? cycleL : 0
    const shoulderCycleR = hands.motion === 'swing' ? cycleR : 0

    shoulderL.current.rotation.x = damp(
      shoulderL.current.rotation.x,
      hands.shoulderL + walkArm + shoulderCycleL,
      dt,
    )
    shoulderR.current.rotation.x = damp(
      shoulderR.current.rotation.x,
      hands.shoulderR - walkArm + shoulderCycleR,
      dt,
    )
    elbowL.current.rotation.x = damp(elbowL.current.rotation.x, hands.elbowL + elbowCycleL, dt)
    elbowR.current.rotation.x = damp(elbowR.current.rotation.x, hands.elbowR + elbowCycleR, dt)

    // ── head ──────────────────────────────────────────────────────────────
    // Idle micro-gestures: a slow look around, only when they are not busy.
    const idle = activeActivity === 'none' && legs.stride === 0
    const glance = idle ? Math.sin(t * 0.31) * 0.42 : 0
    const nod = hands.motion === 'twitch' ? Math.sin(t * 1.3) * 0.03 : 0
    head.current.rotation.x = damp(head.current.rotation.x, hands.headPitch + nod, dt, 5)
    head.current.rotation.y = damp(head.current.rotation.y, glance, dt, 2.5)
  })

  const arm = (
    shoulder: React.RefObject<THREE.Group | null>,
    elbow: React.RefObject<THREE.Group | null>,
    side: number,
  ) => (
    <group ref={shoulder} position={[side * 0.24, 1.02, 0]}>
      {/* upper arm */}
      <mesh position={[0, -0.13, 0]} castShadow>
        <boxGeometry args={[0.1, 0.26, 0.12]} />
        <meshStandardMaterial color={colors.shirt} roughness={0.9} flatShading />
      </mesh>
      <group ref={elbow} position={[0, -0.26, 0]}>
        {/* forearm */}
        <mesh position={[0, -0.11, 0]} castShadow>
          <boxGeometry args={[0.09, 0.22, 0.11]} />
          <meshStandardMaterial color={colors.shirt} roughness={0.9} flatShading />
        </mesh>
        {/* hand — also the grip point anything held hangs from */}
        <mesh position={[0, -0.26, 0]} castShadow>
          <boxGeometry args={[0.085, 0.1, 0.105]} />
          <meshStandardMaterial color={colors.skin} roughness={0.9} flatShading />
        </mesh>
      </group>
    </group>
  )

  const leg = (
    hip: React.RefObject<THREE.Group | null>,
    knee: React.RefObject<THREE.Group | null>,
    side: number,
  ) => (
    <group ref={hip} position={[side * 0.1, 0.56, 0]}>
      {/* thigh */}
      <mesh position={[0, -0.15, 0]} castShadow>
        <boxGeometry args={[0.13, 0.3, 0.15]} />
        <meshStandardMaterial color={colors.pants} roughness={0.9} flatShading />
      </mesh>
      <group ref={knee} position={[0, -0.3, 0]}>
        {/* shin */}
        <mesh position={[0, -0.14, 0]} castShadow>
          <boxGeometry args={[0.12, 0.28, 0.14]} />
          <meshStandardMaterial color={colors.pants} roughness={0.9} flatShading />
        </mesh>
        {/* shoe */}
        <mesh position={[0, -0.29, 0.03]} castShadow>
          <boxGeometry args={[0.13, 0.07, 0.2]} />
          <meshStandardMaterial color="#33383f" roughness={1} flatShading />
        </mesh>
      </group>
    </group>
  )

  return (
    <group ref={root}>
      {activeActivity === 'talking' && (
        <Billboard position={[0.32, 1.72, 0]}>
          <mesh>
            <planeGeometry args={[0.42, 0.28]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.92} />
          </mesh>
          {[-0.1, 0, 0.1].map((x) => (
            <mesh key={x} position={[x, 0, 0.01]}>
              <circleGeometry args={[0.035, 10]} />
              <meshBasicMaterial color="#2b3140" />
            </mesh>
          ))}
        </Billboard>
      )}
      {/*
        The stand-in for anyone smaller than `MIN_PIXELS` on screen: three boxes, one
        shadow, no joints. It reads as a person from across the town square,
        which is the only place it is ever shown.
      */}
      <group ref={stub} visible={false}>
        <mesh position={[0, 0.28, 0]} castShadow>
          <boxGeometry args={[0.3, 0.56, 0.2]} />
          <meshStandardMaterial color={colors.pants} roughness={0.9} flatShading />
        </mesh>
        <mesh position={[0, 0.82, 0]}>
          <boxGeometry args={[0.36, 0.52, 0.2]} />
          <meshStandardMaterial color={colors.shirt} roughness={0.9} flatShading />
        </mesh>
        <mesh position={[0, 1.26, 0]}>
          <boxGeometry args={[0.24, 0.34, 0.22]} />
          <meshStandardMaterial color={colors.skin} roughness={0.9} flatShading />
        </mesh>
      </group>
      <group ref={detailed}>
      <group ref={hips}>
        <group ref={torso}>
          {/* torso */}
          <mesh position={[0, 0.82, 0]} castShadow>
            <boxGeometry args={[0.36, 0.52, 0.2]} />
            <meshStandardMaterial color={colors.shirt} roughness={0.9} flatShading />
          </mesh>
          {/* head, on its own pivot at the neck so it can nod and look about */}
          <group ref={head} position={[0, 1.11, 0]}>
            <mesh position={[0, 0.13, 0]} castShadow>
              <boxGeometry args={[0.24, 0.26, 0.22]} />
              <meshStandardMaterial color={colors.skin} roughness={0.9} flatShading />
            </mesh>
            <mesh position={[0, 0.25, -0.02]} castShadow>
              <boxGeometry args={[0.26, 0.1, 0.24]} />
              <meshStandardMaterial color={colors.hair} roughness={1} flatShading />
            </mesh>
          </group>
          {arm(shoulderL, elbowL, -1)}
          {arm(shoulderR, elbowR, 1)}
          {/* What they are carrying, held between the hands. */}
          {carrying !== undefined && <HeldProp kind={carrying} seated={activePosture === 'sitting'} />}
        </group>
      </group>
      {leg(hipL, kneeL, -1)}
      {leg(hipR, kneeR, 1)}
      </group>
    </group>
  )
}

/**
 * The thing in their hands.
 *
 * Parented to the torso rather than to a hand, because `carrying` puts both
 * forearms out level in front and a plate riding one wrist reads as a plate
 * stuck to a wrist. Position matches where the two hands meet in that clip.
 */
function HeldProp({ kind, seated }: { kind: string; seated: boolean }) {
  // Sitting drops the whole root by 0.2, which put the plate nine centimetres
  // under a 0.755 tabletop — the dinner was inside the table. Sat at a table,
  // it wants to be just above the surface.
  const y = seated ? 1.04 : 0.86
  const z = seated ? 0.3 : 0.36
  if (kind === 'meal') {
    return (
      <group position={[0, y, z]}>
        {/* plate */}
        <mesh castShadow>
          <cylinderGeometry args={[0.13, 0.11, 0.025, 12]} />
          <meshStandardMaterial color="#f2efe6" roughness={0.55} flatShading />
        </mesh>
        {/* what is on it */}
        <mesh position={[0, 0.03, 0]} castShadow>
          <cylinderGeometry args={[0.075, 0.085, 0.04, 10]} />
          <meshStandardMaterial color="#c98a4b" roughness={0.85} flatShading />
        </mesh>
      </group>
    )
  }
  // anything else a sim ever picks up: a plain box, better than nothing at all
  return (
    <mesh position={[0, y, z - 0.02]} castShadow>
      <boxGeometry args={[0.16, 0.12, 0.12]} />
      <meshStandardMaterial color="#b7a68c" roughness={0.9} flatShading />
    </mesh>
  )
}
