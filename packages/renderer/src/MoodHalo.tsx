import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type * as THREE from 'three'
import { lerpHex } from './color'
import '@react-three/fiber'

/**
 * SIMPER's own "who am I steering" marker — deliberately not a diamond.
 *
 * A broken crescent ring orbits above the sim's head with a bright core inside
 * it. Mood drives three things at once so the state reads at a glance even for
 * a colour-blind player: hue (red → amber → green), how far the crescent has
 * closed into a full ring (misery leaves it a thin sliver), and its motion
 * (a sad halo wobbles and drags; a happy one spins level and bobs).
 */
const MOOD_LOW = '#e2574c'
const MOOD_MID = '#e8b04b'
const MOOD_HIGH = '#6fd08c'

export function moodColor(mood: number): string {
  const t = Math.max(0, Math.min(100, mood)) / 100
  return t < 0.5 ? lerpHex(MOOD_LOW, MOOD_MID, t * 2) : lerpHex(MOOD_MID, MOOD_HIGH, (t - 0.5) * 2)
}

export interface MoodHaloProps {
  /** 0–100, straight from the sim's mood. */
  mood: number
  /** Height above the sim's origin; the head tops out at ~1.41 m. */
  height?: number
}

export function MoodHalo({ mood, height = 1.72 }: MoodHaloProps) {
  const bob = useRef<THREE.Group>(null)
  const billboard = useRef<THREE.Group>(null)
  const ring = useRef<THREE.Mesh>(null)
  const core = useRef<THREE.Mesh>(null)

  const t = Math.max(0, Math.min(100, mood)) / 100
  const color = moodColor(mood)
  // 55% of a circle when miserable, a near-closed ring when thriving
  const arc = Math.PI * 2 * (0.55 + t * 0.4)

  useFrame((state) => {
    const time = state.clock.elapsedTime
    // Bob in WORLD space, on the outer group, so height never depends on where
    // the camera happens to be standing.
    const b = bob.current
    if (b) {
      b.position.y = height + Math.sin(time * (1 + t)) * (0.03 + (1 - t) * 0.05) - (1 - t) * 0.06
    }
    // Face the camera dead-on. A ring lying flat in world space collapses into
    // a flat arc from a low angle — and read as a mouth drawn over the sim's
    // head. Billboarding keeps the silhouette identical from every angle.
    const bb = billboard.current
    if (bb) bb.quaternion.copy(state.camera.quaternion)
    const r = ring.current
    // spin in the view plane, so the crescent's gap never parks anywhere
    // suggestive; misery drags the rotation almost to a halt
    if (r) r.rotation.z = time * (0.35 + t * 1.5)
    const c = core.current
    if (c) c.scale.setScalar(1 + Math.sin(time * (2 + t * 2)) * 0.12)
  })

  return (
    <group ref={bob} position={[0, height, 0]}>
      <group ref={billboard}>
        {/* soft backing glow: keeps the marker readable against a night sky */}
        <mesh position={[0, 0, -0.02]}>
          <circleGeometry args={[0.3, 20]} />
          <meshBasicMaterial color={color} transparent opacity={0.14} depthWrite={false} />
        </mesh>
        <mesh ref={ring}>
          <torusGeometry args={[0.2, 0.035, 8, 30, arc]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
        <mesh ref={core}>
          <octahedronGeometry args={[0.07, 0]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
}
