import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import type { ComponentRef, RefObject } from 'react'
import * as THREE from 'three'
import '@react-three/fiber'

export type CameraMode = 'perspective' | 'orthographic'

/**
 * Zoom stops. `t` runs 0 (furthest out) → 1 (closest in) and is what the UI
 * slider speaks; perspective maps it to orbit distance, orthographic to the
 * camera zoom factor. Both ends are hard stops — the player can never dolly
 * inside the ground or out past the horizon haze.
 */
export const CAMERA_LIMITS = {
  minDistance: 6,
  maxDistance: 190,
  minZoom: 4.5,
  maxZoom: 95,
} as const

/** How far the camera target may stray from the town centre, in metres. */
export const CAMERA_BOUND = 150

export const distanceForT = (t: number): number =>
  CAMERA_LIMITS.maxDistance + (CAMERA_LIMITS.minDistance - CAMERA_LIMITS.maxDistance) * t
export const tForDistance = (d: number): number =>
  (CAMERA_LIMITS.maxDistance - d) / (CAMERA_LIMITS.maxDistance - CAMERA_LIMITS.minDistance)
export const zoomForT = (t: number): number =>
  CAMERA_LIMITS.minZoom + (CAMERA_LIMITS.maxZoom - CAMERA_LIMITS.minZoom) * t
export const tForZoom = (z: number): number =>
  (z - CAMERA_LIMITS.minZoom) / (CAMERA_LIMITS.maxZoom - CAMERA_LIMITS.minZoom)

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/**
 * The direction the camera looks from, and the point it looks at, when nothing
 * else is known. Everything else about the default view is *derived*: the
 * distance comes from the zoom fraction the store holds, so there is no camera
 * position written down anywhere as a literal. There used to be one — `[16, 13,
 * 16]` on `<PerspectiveCamera>` — and it was the authority, which is how a
 * player who zoomed out to look at his village got dropped back on his own
 * doorstep a second and a half later (see `lastView` below).
 */
const HOME_TARGET = new THREE.Vector3(0, 0.5, 0)
const HOME_OFFSET = new THREE.Vector3(16, 12.5, 16)
/** The distance the old literal happened to sit at — the default zoom stop. */
export const HOME_DISTANCE = HOME_OFFSET.length()
const HOME_DIR = HOME_OFFSET.clone().normalize()

/**
 * The view the camera was last left in, deliberately outside React.
 *
 * Changing the graphics preset remounts the whole `<Canvas>` (`key={graphics}`
 * in App.tsx — R3F will not re-apply `shadows` live), which throws away the
 * camera, the OrbitControls and every ref in this file. `adaptQuality` steps
 * the preset down after five sustained seconds under the frame-rate floor, and
 * the town-wide view is exactly the view that triggers it — so *zooming out
 * caused the remount that undid the zoom*. Measured before the fix: the camera
 * reached (117.6, 92.4, 117.6), the preset went high → medium at t+1.5 s, and
 * at t+1.8 s the camera was back at the old JSX literal with the store still
 * reporting `cameraZoom: 0`.
 *
 * The queued zoom command did not save it: `appliedSeq` is a ref, so a remount
 * forgets it and the *stale* command would replay — on whichever camera the
 * first frame happens to hold. A one-shot order cannot be the memory of where
 * the camera is. This snapshot is: written every frame, read back over the
 * first frames of the next mount, and it carries the pan target and the orbit
 * angles too, so a preset change no longer moves the view at all.
 */
interface ViewSnapshot {
  mode: CameraMode
  position: THREE.Vector3
  target: THREE.Vector3
  /** Orthographic only; perspective distance lives in `position`. */
  zoom: number
}
let lastView: ViewSnapshot | null = null

/**
 * How many frames a fresh mount keeps re-asserting the snapshot.
 *
 * One is very nearly enough, but drei's `<PerspectiveCamera makeDefault>` and
 * `<OrbitControls makeDefault>` agree about which camera is the camera an
 * effect apart, and a write to the loser is a write to an object about to be
 * thrown away. Three frames is under fifty milliseconds and nothing else can
 * touch the camera in that window.
 */
const RESTORE_FRAMES = 3

/**
 * One-shot camera order from the UI. `seq` is monotonic: the rig applies a
 * command once and remembers the sequence number, so re-renders never replay
 * it. `kind: 'zoom'` carries `t`; `kind: 'center'` carries `x`/`z`.
 */
export interface CameraCommand {
  seq: number
  kind: 'zoom' | 'center'
  t?: number
  x?: number
  z?: number
}

export interface CameraRigProps {
  mode: CameraMode
  /** Disabled while build tools own the left-drag gesture. */
  rotateEnabled?: boolean
  /** Ground point the camera glides to keep centred, or null to stay put. */
  follow?: { x: number; z: number } | null
  /** Latest UI order (zoom slider / centre button). */
  command?: CameraCommand | null
  /** Reports the zoom fraction back so the slider tracks wheel input. */
  onZoomChange?: (t: number) => void
  /**
   * The store's zoom fraction, read **once, at mount**, to place the camera.
   *
   * Deliberately not tracked afterwards: R3F re-applies a changed `position`
   * prop, so a live binding would teleport the camera along the default
   * diagonal on every wheel tick and throw away the player's orbit angle.
   */
  initialZoom?: number
  /** Suspends WASD panning (e.g. while a text field has focus). */
  keyboardEnabled?: boolean
}

type Controls = ComponentRef<typeof OrbitControls>

/**
 * WASD/arrows. Held keys are tracked so diagonals work and repeat is smooth.
 * Returns the ref itself, not the Set: reading `.current` during render is
 * both a lint error and a real hazard. Callers read it inside `useFrame`.
 */
function useHeldKeys(enabled: boolean): RefObject<Set<string>> {
  const held = useRef<Set<string>>(new Set())
  useEffect(() => {
    const keys = held.current
    if (!enabled) {
      keys.clear()
      return
    }
    /**
     * Only text entry may swallow WASD. Checking `tagName === 'INPUT'` alone
     * was wrong: after touching the zoom slider the range input keeps focus,
     * and the camera would silently stop responding to the keyboard.
     */
    const TEXT_ENTRY = new Set([
      'text',
      'search',
      'email',
      'password',
      'url',
      'tel',
      'number',
      'date',
    ])
    const typing = () => {
      const el = document.activeElement as HTMLElement | null
      if (!el) return false
      if (el.isContentEditable) return true
      const tag = el.tagName
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true
      if (tag !== 'INPUT') return false
      return TEXT_ENTRY.has((el as HTMLInputElement).type)
    }
    const down = (e: KeyboardEvent) => {
      if (typing() || e.ctrlKey || e.metaKey || e.altKey) return
      keys.add(e.key.toLowerCase())
    }
    const up = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase())
    // a blurred window never delivers keyup — clear or the camera drifts forever
    const clear = () => keys.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      keys.clear()
    }
  }, [enabled])
  return held
}

/**
 * Sims-style free camera: ground-anchored pan, WASD drive, clamped zoom with
 * UI-driven stops, and an optional follow lock on the player's sim.
 */
export function CameraRig({
  mode,
  rotateEnabled = true,
  follow = null,
  command = null,
  onZoomChange,
  initialZoom,
  keyboardEnabled = true,
}: CameraRigProps) {
  const controls = useRef<Controls>(null)
  const held = useHeldKeys(keyboardEnabled)
  /**
   * Seeded with whatever order is already outstanding, so a remount never
   * *replays* it. The command is one-shot by contract; the snapshot below
   * already carries the view that command produced.
   */
  const appliedSeq = useRef(command?.seq ?? -1)
  const reportedT = useRef(-1)
  const restoreFrames = useRef(RESTORE_FRAMES)

  /**
   * Computed once — see `initialZoom`, and never re-derived from a prop.
   * `useState`'s lazy initialiser rather than a ref: a ref written during
   * render is a lint error and a real hazard, and this value must be stable
   * anyway or R3F re-applies it as a *changed* prop and teleports the camera.
   */
  const [homePosition] = useState<[number, number, number]>(() => {
    const d = distanceForT(clamp01(initialZoom ?? tForDistance(HOME_DISTANCE)))
    return [
      HOME_TARGET.x + HOME_DIR.x * d,
      HOME_TARGET.y + HOME_DIR.y * d,
      HOME_TARGET.z + HOME_DIR.z * d,
    ]
  })
  /** Pending smooth recentre target, consumed once the camera arrives. */
  const centerTo = useRef<THREE.Vector3 | null>(null)

  const forward = useRef(new THREE.Vector3())
  const right = useRef(new THREE.Vector3())
  const delta = useRef(new THREE.Vector3())

  useFrame((state, dt) => {
    const ctrl = controls.current
    if (!ctrl) return
    const camera = ctrl.object
    // On the first frames of a mount the controls and drei's `makeDefault`
    // camera can still disagree about which camera is the camera. Writing to
    // the loser is writing to an object that is about to be discarded — and
    // *consuming* the pending zoom command against it is how the town-wide
    // view was silently thrown away. Wait one frame instead.
    if (camera !== state.camera) return
    const step = Math.min(dt, 0.1)

    // ── the view survives a Canvas remount ──────────────────────────────────
    if (restoreFrames.current > 0) {
      restoreFrames.current -= 1
      if (lastView && lastView.mode === mode) {
        camera.position.copy(lastView.position)
        ctrl.target.copy(lastView.target)
        if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
          const cam = camera as THREE.OrthographicCamera
          cam.zoom = lastView.zoom
          cam.updateProjectionMatrix()
        }
      }
    }

    // ── one-shot UI orders ──────────────────────────────────────────────────
    if (command && command.seq !== appliedSeq.current) {
      appliedSeq.current = command.seq
      if (command.kind === 'zoom' && command.t !== undefined) {
        applyZoom(camera, ctrl, clamp01(command.t))
      } else if (command.kind === 'center' && command.x !== undefined && command.z !== undefined) {
        centerTo.current = new THREE.Vector3(command.x, 0.5, command.z)
      }
    }

    // ── WASD / arrow panning, parallel to the ground ────────────────────────
    let moveX = 0
    let moveZ = 0
    const keys = held.current
    if (keys.has('w') || keys.has('arrowup')) moveZ += 1
    if (keys.has('s') || keys.has('arrowdown')) moveZ -= 1
    if (keys.has('a') || keys.has('arrowleft')) moveX -= 1
    if (keys.has('d') || keys.has('arrowright')) moveX += 1

    if (moveX !== 0 || moveZ !== 0) {
      // driving cancels follow-lock intent for this frame; the store clears it
      centerTo.current = null
      camera.getWorldDirection(forward.current)
      forward.current.y = 0
      if (forward.current.lengthSq() < 1e-6) forward.current.set(0, 0, -1)
      forward.current.normalize()
      right.current.crossVectors(forward.current, camera.up).normalize()

      // pan faster when zoomed out so crossing town always feels the same
      const reach =
        mode === 'perspective'
          ? camera.position.distanceTo(ctrl.target)
          : (CAMERA_LIMITS.maxZoom / Math.max(1, (camera as THREE.OrthographicCamera).zoom)) * 12
      const speed = THREE.MathUtils.clamp(reach * 0.9, 12, 150)
      delta.current
        .copy(forward.current)
        .multiplyScalar(moveZ)
        .addScaledVector(right.current, moveX)
      if (delta.current.lengthSq() > 1e-6) {
        delta.current.normalize().multiplyScalar(speed * step)
        pan(ctrl, camera, delta.current)
      }
    }

    // ── follow lock / smooth recentre ───────────────────────────────────────
    const goal = centerTo.current ?? (follow ? new THREE.Vector3(follow.x, 0.5, follow.z) : null)
    if (goal) {
      // exponential smoothing: frame-rate independent, no overshoot
      const k = 1 - Math.exp(-(centerTo.current ? 6 : 3.5) * step)
      delta.current.set(
        (goal.x - ctrl.target.x) * k,
        (goal.y - ctrl.target.y) * k,
        (goal.z - ctrl.target.z) * k,
      )
      pan(ctrl, camera, delta.current)
      if (centerTo.current && ctrl.target.distanceToSquared(centerTo.current) < 0.04) {
        centerTo.current = null
      }
    }

    // keep the focus point inside the world even after a long drag
    const bx = THREE.MathUtils.clamp(ctrl.target.x, -CAMERA_BOUND, CAMERA_BOUND)
    const bz = THREE.MathUtils.clamp(ctrl.target.z, -CAMERA_BOUND, CAMERA_BOUND)
    if (bx !== ctrl.target.x || bz !== ctrl.target.z) {
      delta.current.set(bx - ctrl.target.x, 0, bz - ctrl.target.z)
      pan(ctrl, camera, delta.current)
    }

    // ── report zoom back to the slider ──────────────────────────────────────
    if (onZoomChange) {
      const t = clamp01(
        mode === 'perspective'
          ? tForDistance(camera.position.distanceTo(ctrl.target))
          : tForZoom((camera as THREE.OrthographicCamera).zoom),
      )
      if (Math.abs(t - reportedT.current) > 0.004) {
        reportedT.current = t
        onZoomChange(t)
      }
    }

    // ── remember where we are, for the next mount ───────────────────────────
    lastView ??= {
      mode,
      position: new THREE.Vector3(),
      target: new THREE.Vector3(),
      zoom: 1,
    }
    lastView.mode = mode
    lastView.position.copy(camera.position)
    lastView.target.copy(ctrl.target)
    lastView.zoom = (camera as THREE.OrthographicCamera).zoom ?? 1
  })

  return (
    <>
      {mode === 'perspective' ? (
        <PerspectiveCamera makeDefault position={homePosition} fov={45} far={2600} />
      ) : (
        <OrthographicCamera makeDefault position={[24, 24, 24]} zoom={28} far={2600} />
      )}
      <OrbitControls
        ref={controls}
        makeDefault
        enableRotate={rotateEnabled}
        enableDamping
        dampingFactor={0.08}
        // pan across the ground plane, not the screen plane: without this a
        // tilted camera slides toward the floor as you drag
        screenSpacePanning={false}
        target={[0, 0.5, 0]}
        maxPolarAngle={Math.PI / 2.15}
        minDistance={CAMERA_LIMITS.minDistance}
        maxDistance={CAMERA_LIMITS.maxDistance}
        minZoom={CAMERA_LIMITS.minZoom}
        maxZoom={CAMERA_LIMITS.maxZoom}
      />
    </>
  )
}

/** Slide target and camera together so the view translates without rotating. */
function pan(ctrl: Controls, camera: THREE.Camera, move: THREE.Vector3): void {
  ctrl.target.add(move)
  camera.position.add(move)
}

/** Move the camera along its own view ray to hit the requested zoom stop. */
function applyZoom(camera: THREE.Camera, ctrl: Controls, t: number): void {
  if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
    const cam = camera as THREE.OrthographicCamera
    cam.zoom = zoomForT(t)
    cam.updateProjectionMatrix()
    return
  }
  const offset = camera.position.clone().sub(ctrl.target)
  const length = offset.length()
  if (length < 1e-4) return
  camera.position.copy(ctrl.target).addScaledVector(offset.divideScalar(length), distanceForT(t))
}
