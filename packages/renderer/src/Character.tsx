import { Billboard } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type * as THREE from 'three'
import { PALETTE } from './palette'

export type CharacterPose =
  'idle' | 'walking' | 'standing-use' | 'sitting' | 'lying' | 'eating' | 'talking'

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
  pose: CharacterPose
  colors?: CharacterColors
}

const damp = (current: number, target: number, dt: number, speed = 10) =>
  current + (target - current) * (1 - Math.exp(-speed * dt))

interface PoseTargets {
  rootRotX: number
  rootY: number
  legSwing: number // walking amplitude
  legLift: number // static leg rotation (sitting)
  armSwing: number
  armRaise: number // static arm raise (using objects)
  eatCycle: boolean
}

const POSES: Record<CharacterPose, PoseTargets> = {
  idle: {
    rootRotX: 0,
    rootY: 0,
    legSwing: 0,
    legLift: 0,
    armSwing: 0,
    armRaise: 0.08,
    eatCycle: false,
  },
  walking: {
    rootRotX: 0,
    rootY: 0,
    legSwing: 0.65,
    legLift: 0,
    armSwing: 0.5,
    armRaise: 0.08,
    eatCycle: false,
  },
  'standing-use': {
    rootRotX: 0,
    rootY: 0,
    legSwing: 0,
    legLift: 0,
    armSwing: 0,
    armRaise: 1.05,
    eatCycle: false,
  },
  sitting: {
    rootRotX: 0,
    rootY: -0.18,
    legSwing: 0,
    legLift: 1.45,
    armSwing: 0,
    armRaise: 0.35,
    eatCycle: false,
  },
  lying: {
    rootRotX: -Math.PI / 2,
    rootY: 0.62,
    legSwing: 0,
    legLift: 0,
    armSwing: 0,
    armRaise: 0.05,
    eatCycle: false,
  },
  eating: {
    rootRotX: 0,
    rootY: 0,
    legSwing: 0,
    legLift: 0,
    armSwing: 0,
    armRaise: 0.15,
    eatCycle: true,
  },
  talking: {
    rootRotX: 0,
    rootY: 0,
    legSwing: 0,
    legLift: 0,
    armSwing: 0,
    armRaise: 0.3,
    eatCycle: false,
  },
}

/**
 * Procedural low-poly humanoid with an articulated joint rig (shoulders, hips)
 * animated per-pose in useFrame. Pose changes blend smoothly, which doubles as
 * the "abandon" transition when actions are cancelled.
 */
export function Character({ pose, colors = DEFAULT_COLORS }: CharacterProps) {
  const root = useRef<THREE.Group>(null)
  const armL = useRef<THREE.Group>(null)
  const armR = useRef<THREE.Group>(null)
  const legL = useRef<THREE.Group>(null)
  const legR = useRef<THREE.Group>(null)
  const torso = useRef<THREE.Group>(null)

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime
    const target = POSES[pose]
    const g = root.current
    if (!g || !armL.current || !armR.current || !legL.current || !legR.current || !torso.current)
      return

    g.rotation.x = damp(g.rotation.x, target.rootRotX, dt)
    g.position.y = damp(g.position.y, target.rootY, dt)

    const walkPhase = Math.sin(t * 9)
    const legTarget = target.legSwing * walkPhase - target.legLift
    const legTargetB = -target.legSwing * walkPhase - target.legLift
    legL.current.rotation.x = damp(legL.current.rotation.x, legTarget, dt)
    legR.current.rotation.x = damp(legR.current.rotation.x, legTargetB, dt)

    const eat = target.eatCycle ? -1.9 + Math.abs(Math.sin(t * 4)) * 0.55 : 0
    const talk = pose === 'talking' ? Math.sin(t * 5) * 0.25 : 0
    const armTargetL = target.eatCycle
      ? eat
      : -target.armRaise + target.armSwing * -walkPhase + talk
    const armTargetR = -target.armRaise + target.armSwing * walkPhase - talk
    armL.current.rotation.x = damp(armL.current.rotation.x, armTargetL, dt)
    armR.current.rotation.x = damp(armR.current.rotation.x, armTargetR, dt)

    // subtle breathing / walk bob
    const bob = pose === 'walking' ? Math.abs(Math.sin(t * 9)) * 0.04 : Math.sin(t * 2) * 0.01
    torso.current.position.y = damp(torso.current.position.y, bob, dt, 6)
  })

  return (
    <group ref={root}>
      {pose === 'talking' && (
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
      <group ref={torso}>
        {/* torso */}
        <mesh position={[0, 0.82, 0]} castShadow>
          <boxGeometry args={[0.36, 0.52, 0.2]} />
          <meshStandardMaterial color={colors.shirt} roughness={0.9} flatShading />
        </mesh>
        {/* head */}
        <mesh position={[0, 1.24, 0]} castShadow>
          <boxGeometry args={[0.24, 0.26, 0.22]} />
          <meshStandardMaterial color={colors.skin} roughness={0.9} flatShading />
        </mesh>
        {/* hair cap */}
        <mesh position={[0, 1.36, -0.02]} castShadow>
          <boxGeometry args={[0.26, 0.1, 0.24]} />
          <meshStandardMaterial color={colors.hair} roughness={1} flatShading />
        </mesh>
        {/* arms (pivot at shoulder) */}
        <group ref={armL} position={[-0.24, 1.02, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow>
            <boxGeometry args={[0.1, 0.46, 0.12]} />
            <meshStandardMaterial color={colors.shirt} roughness={0.9} flatShading />
          </mesh>
          <mesh position={[0, -0.48, 0]} castShadow>
            <boxGeometry args={[0.09, 0.1, 0.11]} />
            <meshStandardMaterial color={colors.skin} roughness={0.9} flatShading />
          </mesh>
        </group>
        <group ref={armR} position={[0.24, 1.02, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow>
            <boxGeometry args={[0.1, 0.46, 0.12]} />
            <meshStandardMaterial color={colors.shirt} roughness={0.9} flatShading />
          </mesh>
          <mesh position={[0, -0.48, 0]} castShadow>
            <boxGeometry args={[0.09, 0.1, 0.11]} />
            <meshStandardMaterial color={colors.skin} roughness={0.9} flatShading />
          </mesh>
        </group>
      </group>
      {/* legs (pivot at hip) */}
      <group ref={legL} position={[-0.1, 0.56, 0]}>
        <mesh position={[0, -0.28, 0]} castShadow>
          <boxGeometry args={[0.13, 0.56, 0.15]} />
          <meshStandardMaterial color={colors.pants} roughness={0.9} flatShading />
        </mesh>
      </group>
      <group ref={legR} position={[0.1, 0.56, 0]}>
        <mesh position={[0, -0.28, 0]} castShadow>
          <boxGeometry args={[0.13, 0.56, 0.15]} />
          <meshStandardMaterial color={colors.pants} roughness={0.9} flatShading />
        </mesh>
      </group>
    </group>
  )
}
