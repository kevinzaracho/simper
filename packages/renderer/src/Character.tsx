import { Billboard } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type { SimActivity, SimPosture } from '@simper/core'
import { BoxGeometry, Vector3 } from 'three'
import type * as THREE from 'three'
import {
  ACTIVITIES,
  POSTURES,
  STEP_LENGTH,
  STUB_LEG_LENGTH,
  gaitBob,
  postureBlend,
  simVariation,
  stubHipDrop,
  stubStride,
} from './clips'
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
 * The stand-in's three shapes, shared by every sim in the village.
 *
 * A `<boxGeometry>` element is a buffer of its own per sim: fifty-two
 * neighbours were carrying a hundred and fifty-six copies of three boxes. The
 * leg is translated so the mesh's own origin is the **hip**, which is what lets
 * a leg swing without a `<group>` wrapped round it — and a group is a matrix
 * composed per sim per frame, which is precisely the cost this file exists to
 * avoid. Materials stay per-sim: the colours are the whole point of them.
 */
const STUB_LEG_GEOM = new BoxGeometry(0.14, STUB_LEG_LENGTH, 0.2).translate(
  0,
  -STUB_LEG_LENGTH / 2,
  0,
)
const STUB_TORSO_GEOM = new BoxGeometry(0.36, 0.52, 0.2)
const STUB_HEAD_GEOM = new BoxGeometry(0.24, 0.34, 0.22)

const TAU = Math.PI * 2
const clamp1 = (n: number): number => (n > 1 ? 1 : n < -1 ? -1 : n)

/**
 * The exponential blend factors, computed once a frame for the whole village.
 *
 * `1 - exp(-speed * dt)` depends on nothing but the speed and the frame's own
 * delta, and both are identical for every sim on screen — so the old code paid
 * for twelve `Math.exp` calls per sim per frame to compute four distinct
 * numbers. Two hundred sim meshes is 2,400 exponentials a frame for four
 * answers. The bottleneck here is main-thread JavaScript, and this is the
 * cheapest thing in the file to stop doing.
 */
let blendDt = -1
const BLEND = { mid: 0, slow: 0, gaze: 0 }
function blends(dt: number): typeof BLEND {
  if (dt !== blendDt) {
    blendDt = dt
    BLEND.mid = 1 - Math.exp(-10 * dt)
    BLEND.slow = 1 - Math.exp(-6 * dt)
    BLEND.gaze = 1 - Math.exp(-2.5 * dt)
  }
  return BLEND
}

/**
 * Speed at which the walk clip runs at full stride — `balance.walkSpeed`.
 *
 * Not imported: `renderer` may not depend on `content`, and this is a display
 * number (how fast is "flat out" for the purposes of amplitude) rather than the
 * simulation's own. If walking ever gets much faster, sims here simply run out
 * of amplitude, which is the safe direction to be wrong in.
 */
const FULL_SPEED = 2.4

/** Anything faster than this is a teleport — a debug `moveSim`, or a load. */
const TELEPORT_SPEED = 8

/** An under-damped spring: ~12.6 rad/s at ζ 0.63, so one visible dip. */
const SETTLE_STIFFNESS = 160
const SETTLE_DAMPING = 16

/** What a posture blend carries. Mutated in place — one object per sim, ever. */
interface PoseSnapshot {
  rootY: number
  rootZ: number
  rootPitch: number
  hip: number
  knee: number
  lean: number
}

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
  /**
   * How the hair is cut. `'short'` is the rig as it has always been.
   *
   * This exists so that the creation screen's third control has a visible
   * consequence — a control that does nothing beside two that do reads as
   * broken, and this repo's rule is that nothing that does nothing is drawn.
   * It is one extra box: no joint, no clip, no change to the far stand-in,
   * which has no head to cut hair on.
   */
  hairStyle?: 'short' | 'long'
}

/** Blend towards a target by a factor already computed for this frame. */
const mix = (current: number, target: number, k: number) => current + (target - current) * k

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
  hairStyle = 'short',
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
  const stubLegL = useRef<THREE.Mesh>(null)
  const stubLegR = useRef<THREE.Mesh>(null)

  // ── the bits of motion that have to remember something ──────────────────
  /** Where the body was last frame, in world space, so it can have a speed. */
  const tracked = useRef({ x: 0, z: 0, known: false })
  /** Ground speed, smoothed. Drives the gait, the bob, the lean and the roll. */
  const speed = useRef(0)
  /** The gait cycle, advanced by ground covered rather than by the clock. */
  const gait = useRef(0)
  /** Seconds since the posture last changed, and where the body was then. */
  const poseAge = useRef(1e3)
  const poseFrom = useRef<PoseSnapshot>({
    rootY: 0,
    rootZ: 0,
    rootPitch: 0,
    hip: 0,
    knee: 0,
    lean: 0,
  })
  const held = useRef<SimPosture>('standing')
  /** The settle spring: a body that stops moving keeps a little momentum. */
  const settle = useRef(0)
  const settleVel = useRef(0)

  const legacy = pose ? LEGACY[pose] : undefined
  const activePosture = legacy?.posture ?? posture ?? 'standing'
  const wanted = legacy?.activity ?? activity ?? 'none'
  // Holding something is what the hands do only when they are not already
  // doing something better. Overriding unconditionally drew a sim eating
  // dinner as a sim ferrying a plate — arms out level, no hand to the mouth.
  const activeActivity = carrying !== undefined && wanted === 'none' ? 'carrying' : wanted

  // Once per sim, not once per frame: it is three hashes and it never changes.
  const vary = useMemo(() => simVariation(seed), [seed])
  /** The stand-in's straight-leg swing. One `asin` per sim, ever. */
  const stubSwing = useMemo(() => stubStride(vary.stride), [vary])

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

    const k = blends(dt)
    const legs = POSTURES[activePosture]
    const hands = ACTIVITIES[activeActivity]

    // ── how fast is this body actually moving over the ground? ────────────
    // The one thing the rig never knew about itself. Core owns positions and
    // the parent group glides towards them, so the honest answer is the world
    // position's own derivative — which is also the only reading that stays
    // true when a sim is being shoved sideways by `tickPersonalSpace` or
    // carried along in a car. Rendering reads; it does not ask the store.
    g.getWorldPosition(scratch)
    const seen = tracked.current
    let ground = 0
    if (seen.known && dt > 0) {
      const dx = scratch.x - seen.x
      const dz = scratch.z - seen.z
      ground = Math.sqrt(dx * dx + dz * dz) / dt
      // a debug `moveSim`, a save load or a tab coming back is not a sprint
      if (ground > TELEPORT_SPEED) ground = 0
    }
    seen.x = scratch.x
    seen.z = scratch.z
    seen.known = true
    const wasMoving = speed.current
    speed.current = mix(speed.current, ground, k.slow)
    const pace = speed.current > FULL_SPEED ? 1 : speed.current / FULL_SPEED

    // ── the posture transition ────────────────────────────────────────────
    // A pose change is a movement with a beginning, a middle and an end, not a
    // new target for a damp. Snapshot where the body *is* — so an interrupted
    // change carries on from the interruption rather than snapping — then wind
    // up, swing through, and overshoot a little on the way in.
    if (held.current !== activePosture) {
      const snap = poseFrom.current
      snap.rootY = g.position.y - settle.current
      snap.rootZ = g.position.z
      snap.rootPitch = g.rotation.x
      snap.hip = hipL.current.rotation.x
      snap.knee = kneeL.current.rotation.x
      snap.lean = torso.current.rotation.x
      held.current = activePosture
      poseAge.current = 0
    }
    poseAge.current += dt
    const { blend, antic } = postureBlend(poseAge.current, legs)
    const from = poseFrom.current
    const baseHip = from.hip + (legs.hip - from.hip) * blend
    const baseKnee = from.knee + (legs.knee - from.knee) * blend
    const baseLean = from.lean + (legs.lean - from.lean) * blend

    // ── the settle spring ─────────────────────────────────────────────────
    // Weight. A body that stops walking does not stop moving: it drops onto
    // the leading foot and comes back up. Kicked by deceleration and by
    // committing to a new posture, and worth about four centimetres.
    const sdt = dt > 0.05 ? 0.05 : dt
    const brake = wasMoving - speed.current
    if (brake > 0.35) settleVel.current -= brake * 0.06
    if (antic > 0) settleVel.current -= antic * dt * 1.4
    settleVel.current +=
      (-SETTLE_STIFFNESS * settle.current - SETTLE_DAMPING * settleVel.current) * sdt
    settle.current += settleVel.current * sdt
    if (settle.current > 0.05) settle.current = 0.05
    else if (settle.current < -0.05) settle.current = -0.05

    g.rotation.x = from.rootPitch + (legs.rootPitch - from.rootPitch) * blend
    g.position.y = from.rootY + (legs.rootY - from.rootY) * blend + settle.current
    // Along the sim's own facing, which is the bed's own axis once core has
    // turned them onto it — see `rootZ`.
    g.position.z = from.rootZ + (legs.rootZ - from.rootZ) * blend

    const t = state.clock.elapsedTime + vary.phase

    // ── the gait, in metres rather than in seconds ────────────────────────
    // `sin(t * 9)` was a cadence with no relationship to the ground, so a sim
    // walking slowly skated and a sim being shoved stood still and pedalled.
    // The phase advances π per step *of ground covered*, and the swing that
    // reaches that far is `STEP_LENGTH`'s other half.
    const onFoot = activePosture === 'standing' || activePosture === 'walking'
    if (onFoot && speed.current > 0.05) {
      gait.current += ((Math.PI * speed.current) / (STEP_LENGTH * vary.stride)) * dt
      if (gait.current > TAU) gait.current -= TAU
    }
    const gp = onFoot ? gait.current : 0
    const gs = Math.sin(gp)
    const gc = Math.cos(gp)
    // Amplitude comes off the speed and not off the posture, which is what
    // makes stopping a deceleration rather than a cut: core says `standing`
    // the instant the last waypoint lands, and the body is still gliding.
    const swing = onFoot ? POSTURES.walking.stride * vary.stride * pace * gs : 0

    // ── idle life ─────────────────────────────────────────────────────────
    // Clamping a slow sine to ±1 gives long holds with a quick change between
    // them, which is what shifting your weight looks like; the bare sine is a
    // metronome and reads as a screensaver. The rate was measured off a contact
    // sheet — at 0.17 rad/s the wave holds for thirteen seconds a side, and a
    // sim who shifts their weight twice a minute is a sim standing still.
    //
    // Seated counts, and it is not a detail: a chapel of twelve on their pews
    // and a classroom of fifteen at their desks are the two biggest crowds in
    // the village, and both of them are sitting down.
    const still = hands.motion === 'none' && (onFoot || activePosture === 'sitting') ? 1 - pace : 0
    const shift = still > 0 ? clamp1(Math.sin(t * 0.45 * vary.fidget) * 2.6) * still : 0
    // …but only somebody on their feet can take the weight off one of them.
    const load = onFoot ? shift : 0

    // ── the activity cycle ────────────────────────────────────────────────
    // Hoisted above the level-of-detail gate on purpose: the stand-in uses it
    // too, and a near sim pays exactly what it paid before — the same two sines
    // in a different place. Bursts: `sin` gated at zero, so the sim gestures,
    // listens, gestures.
    const env =
      hands.burst === undefined ? 1 : 0.25 + 0.75 * Math.max(0, Math.sin(t * hands.burst * TAU))
    const cyc = hands.motion === 'none' ? 0 : Math.sin(t * hands.rate) * env

    // ── the stand-in, for anybody smaller than `MIN_PIXELS` ───────────────
    // Visibility rather than unmounting: a React re-render per sim per frame
    // would cost more than the meshes it saves.
    //
    // It used to be three boxes sliding along the ground with nothing moving at
    // all, on the grounds that at thirty pixels nobody could tell. Photographed
    // at the hand-over — 46 m out, 35 px of sim — they could: a rigid stack of
    // blocks skating past a hedge is the model-railway failure stage Y took out
    // of the near rig, and 46 m is an ordinary street zoom rather than the
    // postcard. What survives at that size is the **outline**, so what it gets
    // is a compass gait (legs, and the hip drop that keeps the feet planted), a
    // lean into the walk, the roll, the idle weight shift and the body turn
    // that carries a trade. What it does not get is anything the near rig
    // needs a forearm for.
    if (detailed.current && stub.current && stubLegL.current && stubLegR.current) {
      const camera = state.camera as THREE.PerspectiveCamera
      const limitSq = farLimitSq(state.size.height, camera.isPerspectiveCamera ? camera.fov : 45)
      const far = scratch.distanceToSquared(camera.position) > limitSq
      if (detailed.current.visible === far) {
        detailed.current.visible = !far
        stub.current.visible = far
      }
      if (far) {
        const legAngle = onFoot ? stubSwing * pace * gs : 0
        stubLegL.current.rotation.x = legAngle
        stubLegR.current.rotation.x = -legAngle
        const s = stub.current
        s.position.y = stubHipDrop(legAngle)
        s.rotation.x = pace * 0.07
        s.rotation.y = (hands.twist ?? 0) * cyc * 3
        s.rotation.z = gc * 0.035 * pace + shift * 0.05
        return
      }
    }

    // ── legs ──────────────────────────────────────────────────────────────
    // The knee only bends on the leg swinging back, which is what stops the
    // walk reading as a pair of scissors; standing still, the *unloaded* leg
    // is the one that softens.
    const bendL = swing < 0 ? -swing * 1.1 : 0
    const bendR = swing > 0 ? swing * 1.1 : 0
    hipL.current.rotation.x = baseHip + swing
    hipR.current.rotation.x = baseHip - swing
    kneeL.current.rotation.x = baseKnee + bendL + (load < 0 ? -load * 0.17 : 0)
    kneeR.current.rotation.x = baseKnee + bendR + (load > 0 ? load * 0.17 : 0)

    // ── torso ─────────────────────────────────────────────────────────────
    const breath = Math.sin(t * 1.7) * 0.012
    torso.current.position.y = POSTURES.walking.bob * pace * gaitBob(gs) + breath * (1 - pace)
    torso.current.rotation.x = baseLean + pace * 0.05 + vary.lean + antic * 0.1

    // ── arms and the trade in the hands ───────────────────────────────────
    // Walking swings the arms; an activity that wants the hands overrides it.
    const walkArm = activeActivity === 'none' ? -swing * 0.8 * vary.swing : 0
    const armBend = walkArm < 0 ? walkArm * 0.3 : -walkArm * 0.3
    const wave = cyc * hands.amount * vary.scale
    let cycleL = 0
    let cycleR = 0
    if (hands.motion === 'swing') {
      cycleL = wave
      cycleR = -wave
    } else if (hands.motion === 'pump') {
      cycleL = wave
      cycleR = wave
    } else if (hands.motion === 'twitch') {
      cycleL = wave < 0 ? -wave : wave
      cycleR = Math.abs(Math.sin(t * hands.rate + 1.1)) * hands.amount * vary.scale * env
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

    shoulderL.current.rotation.x = mix(
      shoulderL.current.rotation.x,
      hands.shoulderL + walkArm + shoulderCycleL,
      k.mid,
    )
    shoulderR.current.rotation.x = mix(
      shoulderR.current.rotation.x,
      hands.shoulderR - walkArm + shoulderCycleR,
      k.mid,
    )
    elbowL.current.rotation.x = mix(
      elbowL.current.rotation.x,
      hands.elbowL + elbowCycleL + armBend,
      k.mid,
    )
    elbowR.current.rotation.x = mix(
      elbowR.current.rotation.x,
      hands.elbowR + elbowCycleR + armBend,
      k.mid,
    )

    // ── the whole body's weight ───────────────────────────────────────────
    // Roll on the outer group so the legs come with it, and turn the shoulders
    // against the pelvis on the inner one. Between them these are most of what
    // reads as a trade from across the street: a saw bench is a torso turning,
    // and a torso is a hundred times the silhouette of a forearm.
    if (detailed.current) detailed.current.rotation.z = gc * 0.03 * pace + shift * 0.045
    hips.current.rotation.y = -gs * 0.08 * pace + (hands.twist ?? 0) * cyc
    hips.current.position.x = shift * 0.03
    hips.current.position.z = (hands.push ?? 0) * cyc

    // ── head ──────────────────────────────────────────────────────────────
    // Look around while there is nothing to do, and nod along with whatever
    // the hands are at. Held gaze rather than a sweep, for the same reason the
    // weight shift is clamped: a head panning back and forth for ever is an
    // oscillating fan, not a person waiting for a bus.
    const glance = still > 0 ? clamp1(Math.sin(t * 0.29) * 2.4) * 0.55 * still : 0
    head.current.rotation.x = mix(
      head.current.rotation.x,
      hands.headPitch + (hands.nod ?? 0) * Math.sin(t * hands.rate * 0.5) * env - pace * 0.06,
      k.slow,
    )
    head.current.rotation.y = mix(head.current.rotation.y, glance, k.gaze)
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
        The stand-in for anyone smaller than `MIN_PIXELS` on screen: four boxes,
        no knees, no elbows, no neck. The one box that became two is the legs —
        a single block is a person who cannot walk, and walking is nearly
        everything a sim does at this distance.

        Both legs cast; the torso and the head deliberately do not. A shadow at
        the feet is what puts a body on the ground, and a second one thrown from
        the chest lands a metre away from it and reads as a smudge.
      */}
      <group ref={stub} visible={false}>
        <mesh
          ref={stubLegL}
          geometry={STUB_LEG_GEOM}
          position={[-0.078, STUB_LEG_LENGTH, 0]}
          castShadow
        >
          <meshStandardMaterial color={colors.pants} roughness={0.9} flatShading />
        </mesh>
        <mesh
          ref={stubLegR}
          geometry={STUB_LEG_GEOM}
          position={[0.078, STUB_LEG_LENGTH, 0]}
          castShadow
        >
          <meshStandardMaterial color={colors.pants} roughness={0.9} flatShading />
        </mesh>
        <mesh geometry={STUB_TORSO_GEOM} position={[0, 0.82, 0]}>
          <meshStandardMaterial color={colors.shirt} roughness={0.9} flatShading />
        </mesh>
        <mesh geometry={STUB_HEAD_GEOM} position={[0, 1.26, 0]}>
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
              {/* One box down the back of the head and neck. It is the whole
                  of what `hairStyle` means, and deliberately so: a body shape
                  is a parameter threaded through the rig's fixed geometry
                  *and* through `clips.ts`' stride and hip constants, which are
                  tuned numbers with a stage of HANDOFF behind them. */}
              {hairStyle === 'long' && (
                <mesh position={[0, 0.11, -0.13]} castShadow>
                  <boxGeometry args={[0.24, 0.3, 0.06]} />
                  <meshStandardMaterial color={colors.hair} roughness={1} flatShading />
                </mesh>
              )}
            </group>
            {arm(shoulderL, elbowL, -1)}
            {arm(shoulderR, elbowR, 1)}
            {/* What they are carrying, held between the hands. */}
            {carrying !== undefined && (
              <HeldProp kind={carrying} seated={activePosture === 'sitting'} />
            )}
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
