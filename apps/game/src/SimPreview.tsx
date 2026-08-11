import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { appearanceColors } from '@simper/content'
import { Character } from '@simper/renderer'
import type { AppearanceData } from '@simper/core'
import type { CharacterColors } from '@simper/renderer'
import { Box3, Vector3 } from 'three'
import type * as THREE from 'three'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'

/**
 * The sim on the front door, and nothing else in the world.
 *
 * The owner's complaint was that the creation screen already had the village
 * rendering behind it — *"ya empieza el renderizado en la pantalla de creación…
 * da la sensación de que está mal"* — and that what he wanted there was **a
 * character, in a rectangle, on the right**. So this is that rectangle, and the
 * village does not exist while it is up: the runtime is not built until the
 * player presses a button, and `App` mounts either this or the game, never
 * both.
 *
 * It lives in the composition root rather than in `packages/ui` because it
 * needs `@simper/renderer` and `@simper/content`, and that package is
 * lint-banned from importing either. `MainMenu` and `CreationScreen` take it as
 * a `preview` slot, the way `HudFrame` takes its nine boxes.
 *
 * Four things it must not do, each of which is a bug somebody already paid for:
 *
 * - **No `CameraRig`.** The rig keeps a *module-level* snapshot of the last
 *   view and re-asserts it over the first frames of its next mount — which is
 *   what stops a graphics or art-style change from moving the player's camera
 *   (stage H). A portrait framing written into that snapshot would surface much
 *   later as "changing the look moved the camera". A plain `camera` prop on the
 *   Canvas is three numbers and cannot reach it.
 * - **No `SimDriver`.** It writes the global `cameraHolder` every frame and
 *   advances the loop through `rt()`, which throws before the runtime exists.
 * - **No shadows, no post chain, no `LotScene`.** Fifteen meshes, one material
 *   program and two lights. `Character` is the one renderer component that
 *   touches none of the art treatment's module-level caches — it imports only
 *   its own clips and palette — so mounting it cannot half-repaint a village
 *   that has not been built.
 * - **At most one live WebGL context, ever.** `e2e/helpers.ts` waits on
 *   `page.locator('canvas')` and so does `m11-settings`; a second one alive for
 *   a single frame is a Playwright strict-mode violation that fails most of the
 *   suite at once and reads as a reloaded page.
 */

/**
 * The three-quarter turn, in radians — chosen from pictures, not from algebra.
 *
 * The owner: *"mirando de frente tipo levemente a un costado… tipo a 45 deg
 * osea hacia la derecha"*. Every piece in this game faces its own local **+z**
 * and the camera sits on +z, so 0 is dead-on; a **positive** `rotation-y`
 * carries the sim's front from +z towards +x, which on screen is towards the
 * viewer's right. That sign was a coin toss on paper and is settled by
 * `docs/shots/perfil-*.png` — seven angles from −0.55 to +0.79, same rig, same
 * light, one variable.
 *
 * 0.55 rad is 31°, and it is the pick over the two obvious alternatives:
 *
 * - **0.42 (24°) is too little.** It reads as very nearly head-on, which is
 *   what was reported as wrong about the first cut of this screen.
 * - **0.79 is a literal 45° and is too much for *this* rig.** The body is
 *   boxes: at 45° the head's front and side faces are the same width, so it
 *   goes corner-on and the face stops being a face, and the far arm disappears
 *   behind the torso. "Levemente a un costado" and "45 deg" pull against each
 *   other in the same sentence; 31° is where both are true of a box.
 */
const FACING = 0.55

/**
 * A tool affordance, never a setting: `?facing=0.5` for the contact sheet.
 *
 * Read once at module load and never written anywhere, the same shape as the
 * renderer's own `?art=` and `?tone=`. It exists because five renders of one
 * body are the only honest way to choose an angle, and editing a constant
 * between shots cannot be done against a frozen dev server.
 */
function facingOverride(): number | null {
  if (typeof window === 'undefined') return null
  const raw = new URLSearchParams(window.location.search).get('facing')
  if (raw === null) return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}
const FACING_Y = facingOverride() ?? FACING

/**
 * The framing, as arithmetic rather than as three numbers somebody liked.
 *
 * The first cut put the camera at a hand-picked position and the sim's **feet
 * were cut off by the bottom of the panel** — a portrait taken a metre too
 * close, where the owner asked for a whole person standing in a rectangle. So
 * the distance is derived instead: a body of `SIM_HEIGHT` may occupy `FILL` of
 * the frame's height, and `d = (h / FILL) / (2·tan(fov/2))` is the distance at
 * which it does. The panel is a fixed 3:4 at both window sizes (480×640 and
 * 300×400), so the vertical field of view is the binding one and this holds at
 * both without a second case.
 *
 * `SIM_HEIGHT` is **measured, not assumed** — `window.__simperPreview` publishes
 * the rig's own projected box and `tools/screenshots/perfil.mjs` prints it. If
 * the rig ever grows, that number is what moves, and `m14-frontdoor` fails
 * before anybody has to notice a cropped shoe.
 */
const FOV = 30
/**
 * The rig's own height and the height of its middle above its own origin —
 * both **measured**, not assumed: 1.511 m and 0.675 m, read off
 * `window.__simperPreview` (`tools/screenshots/puerta.mjs` prints them). The
 * first cut guessed 1.72 and 0.86, which is why the shoes were cut off and the
 * body sat low: a rig whose feet are at its origin is *not* centred by shifting
 * it half its own height, because the head is not the only thing above the
 * waist.
 */
const SIM_HEIGHT = 1.511
const SIM_CENTER_Y = 0.675
/** How much of the panel's height the body takes. The rest is air, 14% a side. */
const FILL = 0.72
const DISTANCE = SIM_HEIGHT / FILL / (2 * Math.tan((FOV * Math.PI) / 360))

declare global {
  interface Window {
    /**
     * Where the sim's own bounding box lands in the preview panel, as fractions
     * of it: 0 is the top/left edge, 1 the bottom/right.
     *
     * Dev-only, and it exists so "the character is framed properly" can be an
     * assertion instead of a look. A still shows a cropped foot to whoever
     * happens to open it; this fails a spec.
     */
    __simperPreview?: {
      top: number
      bottom: number
      left: number
      right: number
      /** The rig's own height in metres, which is where `SIM_HEIGHT` comes from. */
      worldHeight: number
      /** …and where its middle sits relative to the camera's axis. 0 is centred. */
      worldOffsetY: number
      /**
       * Which way the sim is actually facing, in world space — the rig's own
       * local +z after every rotation above it.
       *
       * This exists because the sign of the turn is **not** something anybody
       * can read off a picture of this rig: the head is a plain box with no
       * face on it, so front and back are the same two planes in a different
       * order, and two people looking at the same PNG disagreed. The camera
       * sits on +z looking towards −z, so `z > 0` means the face is towards the
       * viewer and `x > 0` means it is angled to the viewer's right.
       */
      forwardX: number
      forwardZ: number
    }
  }
}

/**
 * Project the rig's box into the panel and publish it, once, in dev.
 *
 * Inside the Canvas because it needs the live camera and the drawn scene, and
 * on a frame because the rig's limbs are written by `Character`'s own
 * `useFrame` — a box taken during the React commit is a box around a T-pose
 * that never appears.
 *
 * Published **once**, on the first frame it can measure: this is a guard against
 * a cropped body and a wrong-way-round sim, not a live readout, and a per-frame
 * write would be a per-frame allocation for a question nobody asks twice. A
 * later change of hair length is therefore not re-measured — it is 6 cm on the
 * back of the head and cannot crop anything.
 */
function FramingProbe({ subject }: { subject: RefObject<THREE.Group | null> }) {
  const { camera } = useThree()
  const done = useRef(false)
  useFrame(() => {
    if (done.current || !subject.current) return
    const box = new Box3().setFromObject(subject.current)
    if (box.isEmpty()) return
    let top = 1
    let bottom = 0
    let left = 1
    let right = 0
    const corner = new Vector3()
    for (let i = 0; i < 8; i++) {
      corner
        .set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
        .project(camera)
      // NDC is +y up and −1…1; the panel is +y down and 0…1
      const y = (1 - corner.y) / 2
      const x = (corner.x + 1) / 2
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      left = Math.min(left, x)
      right = Math.max(right, x)
    }
    const forward = subject.current.getWorldDirection(new Vector3())
    done.current = true
    window.__simperPreview = {
      top,
      bottom,
      left,
      right,
      worldHeight: box.max.y - box.min.y,
      worldOffsetY: (box.max.y + box.min.y) / 2,
      forwardX: forward.x,
      forwardZ: forward.z,
    }
  })
  return null
}

export interface SimPreviewProps {
  /**
   * The four swatch ids, or nothing.
   *
   * Nothing is a real answer and not a miss: a slot saved before appearance
   * existed carries none, and `Character`'s own defaults are exactly what that
   * sim has always looked like.
   */
  appearance?: AppearanceData
  /** `'long'` adds one box behind the head — the visible half of the sex control. */
  hairStyle?: 'short' | 'long'
}

export function SimPreview({ appearance, hairStyle }: SimPreviewProps) {
  /**
   * Mounted one frame after the front door has painted.
   *
   * The owner's other request was that the first render be as fast as possible,
   * and compiling a shader is not free. The menu is readable and clickable
   * immediately; the character arrives on the next frame. Two `rAF`s, because
   * one only guarantees that the *next* frame is scheduled, not that it has
   * been presented.
   */
  const subject = useRef<THREE.Group>(null)
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    let alive = true
    let handle = requestAnimationFrame(() => {
      handle = requestAnimationFrame(() => {
        if (alive) setArmed(true)
      })
    })
    return () => {
      alive = false
      cancelAnimationFrame(handle)
    }
  }, [])

  // Reference-stable, so `Character` is not handed a new object every render
  // while the player drags through the swatches.
  const colors: CharacterColors | undefined = useMemo(
    () => (appearance ? appearanceColors(appearance) : undefined),
    [appearance],
  )

  if (!armed) return null

  return (
    <Canvas
      dpr={1}
      shadows={false}
      gl={{ antialias: true, alpha: true }}
      camera={{ position: [0, 0, DISTANCE], fov: FOV }}
      style={{ width: '100%', height: '100%' }}
    >
      <ambientLight intensity={1.15} />
      <directionalLight position={[2.2, 3.6, 3]} intensity={1.5} />
      {/* a fill from behind-left, so the shoulder turned away from the camera
          has an edge on it rather than dissolving into the panel */}
      <directionalLight position={[-3, 1.6, -2]} intensity={0.55} />
      {/* The rig stands with its feet at its own origin; dropping it by the
          height of its own middle puts that middle on the camera's axis, which
          is what lets the camera keep R3F's default target and stay three
          numbers rather than a `lookAt`. */}
      <group ref={subject} position={[0, -SIM_CENTER_Y, 0]} rotation-y={FACING_Y}>
        <Character
          posture="standing"
          activity="none"
          seed={0}
          {...(colors ? { colors } : {})}
          {...(hairStyle ? { hairStyle } : {})}
        />
      </group>
      {import.meta.env.DEV && <FramingProbe subject={subject} />}
    </Canvas>
  )
}
