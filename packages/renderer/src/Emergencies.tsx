import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type * as THREE from 'three'
import '@react-three/fiber'

/**
 * Fires and accident scenes, drawn where the simulation says they are.
 *
 * A fire the player cannot see is a number in a log. These are deliberately
 * loud: several flames licking at different rates, a light that flickers on
 * the buildings around them, and a smoke column tall enough to spot from
 * across town — which is the point, since the player is usually looking
 * somewhere else when one starts.
 */

export interface EmergencyView {
  entity: number
  kind: 'fire' | 'injury'
  x: number
  z: number
  /** 0 = untouched, 1 = about to be resolved. Drives the burn-down. */
  progress: number
}

export interface EmergenciesProps {
  scenes: EmergencyView[]
}

/** Deterministic per-flame jitter; a renderer-local LCG, never the sim's Rng. */
function flameSeeds(count: number): Array<{ phase: number; speed: number; lean: number }> {
  let state = 0x2f6e2b1
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0xffffffff
  }
  return Array.from({ length: count }, () => ({
    phase: next() * Math.PI * 2,
    speed: 5 + next() * 4,
    lean: (next() - 0.5) * 0.5,
  }))
}

const FLAMES = 5

const PUFFS = 6

function Fire({ progress }: { progress: number }) {
  const light = useRef<THREE.PointLight>(null)
  const seeds = useMemo(() => flameSeeds(FLAMES), [])
  const puffSeeds = useMemo(() => flameSeeds(PUFFS), [])
  const flames = useRef<Array<THREE.Mesh | null>>([])
  const puffs = useRef<Array<THREE.Mesh | null>>([])
  // dying down as the crew works, but never to nothing before it is out
  const strength = 0.35 + (1 - progress) * 0.65

  useFrame((state) => {
    const t = state.clock.elapsedTime
    for (const [i, seed] of seeds.entries()) {
      const flame = flames.current[i]
      if (!flame) continue
      const flicker = 0.72 + Math.sin(t * seed.speed + seed.phase) * 0.28
      flame.scale.set(strength, strength * flicker * 1.6, strength)
      flame.rotation.z = Math.sin(t * seed.speed * 0.5 + seed.phase) * 0.18 + seed.lean
    }
    // smoke: separate puffs climbing and fading, not one solid cone. A cone
    // reads as a dark triangle stuck to the roof, which is what it looked like.
    for (const [i, seed] of puffSeeds.entries()) {
      const puff = puffs.current[i]
      if (!puff) continue
      const cycle = (t * 0.22 + i / PUFFS) % 1
      puff.position.y = 2 + cycle * 9
      puff.position.x = Math.sin(seed.phase + cycle * 2.4) * (0.6 + cycle * 2.4)
      puff.position.z = Math.cos(seed.phase + cycle * 1.9) * (0.6 + cycle * 2.4)
      const grow = 0.7 + cycle * 2.2
      puff.scale.setScalar(grow * strength)
      const material = puff.material as THREE.MeshBasicMaterial
      material.opacity = (1 - cycle) * 0.34 * strength
    }
    if (light.current) {
      light.current.intensity = (9 + Math.sin(t * 11) * 3 + Math.sin(t * 6.3) * 2) * strength
    }
  })

  return (
    <group>
      {seeds.map((seed, i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            flames.current[i] = mesh
          }}
          position={[
            Math.cos((i / FLAMES) * Math.PI * 2) * 0.75,
            0.8,
            Math.sin((i / FLAMES) * Math.PI * 2) * 0.75,
          ]}
        >
          <coneGeometry args={[0.5, 1.9, 7]} />
          <meshBasicMaterial
            color={i % 2 === 0 ? '#ff7a2d' : '#ffd24a'}
            transparent
            opacity={0.9}
            depthWrite={false}
          />
        </mesh>
      ))}
      {/* a bright core, so the fire still reads from across the map */}
      <mesh position={[0, 0.9, 0]}>
        <sphereGeometry args={[0.55, 10, 8]} />
        <meshBasicMaterial color="#ffe9a8" transparent opacity={0.75} depthWrite={false} />
      </mesh>
      {puffSeeds.map((_, i) => (
        <mesh
          key={`puff-${i}`}
          ref={(mesh) => {
            puffs.current[i] = mesh
          }}
        >
          <sphereGeometry args={[0.9, 8, 6]} />
          <meshBasicMaterial color="#6b6058" transparent opacity={0.3} depthWrite={false} />
        </mesh>
      ))}
      <pointLight ref={light} color="#ff8330" distance={30} decay={2} position={[0, 1.6, 0]} />
    </group>
  )
}

function Injury({ progress }: { progress: number }) {
  const ring = useRef<THREE.Mesh>(null)
  useFrame((state) => {
    if (!ring.current) return
    // a medical pulse: urgent, and unmistakably not a fire
    const pulse = 1 + Math.sin(state.clock.elapsedTime * 4) * 0.14
    ring.current.scale.set(pulse, pulse, 1)
  })
  return (
    <group>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <ringGeometry args={[0.9, 1.25, 28]} />
        <meshBasicMaterial color="#e2574c" transparent opacity={0.55 + progress * 0.2} />
      </mesh>
      {/* the cross, so it reads as "someone needs help" and not "danger" */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]}>
        <planeGeometry args={[0.9, 0.26]} />
        <meshBasicMaterial color="#f4f2ec" transparent opacity={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]}>
        <planeGeometry args={[0.26, 0.9]} />
        <meshBasicMaterial color="#f4f2ec" transparent opacity={0.9} />
      </mesh>
    </group>
  )
}

export function Emergencies({ scenes }: EmergenciesProps) {
  return (
    <>
      {scenes.map((scene) => (
        <group key={scene.entity} name="emergencies" position={[scene.x, 0, scene.z]}>
          {scene.kind === 'fire' ? (
            <Fire progress={scene.progress} />
          ) : (
            <Injury progress={scene.progress} />
          )}
        </group>
      ))}
    </>
  )
}
