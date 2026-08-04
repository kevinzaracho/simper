import type { ReactElement } from 'react'
import { PALETTE } from './palette'
import '@react-three/fiber'

/**
 * The sign outside each venue.
 *
 * Every place in the village used to share one blank yellow board, and the
 * seven with no mesh at all drew the fallback box — the flat grey rectangle
 * outside every door. In a hamlet where the police post and somebody's kitchen
 * are the same size, the sign is how you tell them apart, so each trade gets
 * its own: a badge for the post, a cross for the first-aid room, a plate and
 * fork for the canteen, a bell for the school.
 */

const M = ({ color, emissive }: { color: string; emissive?: string }) => (
  <meshStandardMaterial
    color={color}
    roughness={0.9}
    flatShading
    {...(emissive ? { emissive, emissiveIntensity: 0.5 } : {})}
  />
)

/** The post every sign hangs on, so they all sit at the same height. */
function Post({ height = 1.5 }: { height?: number }) {
  return (
    <mesh position={[0, height / 2, 0]} castShadow>
      <cylinderGeometry args={[0.055, 0.07, height, 6]} />
      <M color={PALETTE.woodWarm} />
    </mesh>
  )
}

function Board({
  color,
  w = 0.9,
  h = 0.5,
  y = 1.62,
}: {
  color: string
  w?: number
  h?: number
  y?: number
}) {
  return (
    <mesh position={[0, y, 0]} castShadow>
      <boxGeometry args={[w, h, 0.07]} />
      <M color={color} />
    </mesh>
  )
}

/** A cross, used flat against a board. */
function Cross({ color, y = 1.62, size = 0.34 }: { color: string; y?: number; size?: number }) {
  return (
    <group position={[0, y, 0.05]}>
      <mesh>
        <boxGeometry args={[size, size / 3, 0.04]} />
        <M color={color} />
      </mesh>
      <mesh>
        <boxGeometry args={[size / 3, size, 0.04]} />
        <M color={color} />
      </mesh>
    </group>
  )
}

function PoliceSign() {
  return (
    <group>
      <Post />
      {/* The shield, stood on edge. A cylinder's axis is Y, so without this it
          lies flat like a dinner plate nailed to the post. */}
      <mesh position={[0, 1.66, 0]} rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.34, 0.34, 0.07, 6]} />
        <M color="#3f5c96" />
      </mesh>
      <mesh position={[0, 1.66, 0.06]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.2, 0.2, 0.03, 6]} />
        <M color="#e8e4d8" />
      </mesh>
      {/* the beacon on top */}
      <mesh position={[0, 2.06, 0]}>
        <boxGeometry args={[0.2, 0.12, 0.14]} />
        <M color="#d94a4a" emissive="#8a1f1f" />
      </mesh>
    </group>
  )
}

function FireSign() {
  return (
    <group>
      <Post />
      <Board color="#c8563f" w={1} h={0.54} />
      {/* the bell */}
      <mesh position={[0, 1.62, 0.07]} castShadow>
        <cylinderGeometry args={[0.16, 0.22, 0.26, 8]} />
        <M color="#d8b45c" />
      </mesh>
      <mesh position={[0, 2.06, 0]}>
        <sphereGeometry args={[0.1, 8, 6]} />
        <M color="#e8d16a" emissive="#7a5f16" />
      </mesh>
    </group>
  )
}

function ClinicSign() {
  return (
    <group>
      <Post />
      <Board color="#f2f0ea" w={0.86} h={0.62} />
      <Cross color="#3f8f6a" />
    </group>
  )
}

function SchoolSign() {
  return (
    <group>
      <Post height={2.6} />
      {/* the flag on the mast, and the bell under it */}
      <mesh position={[0.34, 2.32, 0]} castShadow>
        <boxGeometry args={[0.62, 0.38, 0.03]} />
        <M color="#8fbfe0" />
      </mesh>
      <mesh position={[0.34, 2.32, 0.02]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.09, 0.09, 0.02, 10]} />
        <M color="#e8c14a" />
      </mesh>
      <mesh position={[0, 1.5, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.17, 0.2, 8]} />
        <M color="#c9a24a" />
      </mesh>
    </group>
  )
}

function CanteenSign() {
  return (
    <group>
      <Post />
      <Board color="#8c4a2f" w={1.05} h={0.5} />
      {/* plate and fork, stood on edge, lit at night */}
      <mesh position={[-0.16, 1.62, 0.06]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.16, 0.16, 0.03, 12]} />
        <M color="#f2ede0" emissive="#3a3428" />
      </mesh>
      <mesh position={[0.22, 1.62, 0.06]}>
        <boxGeometry args={[0.05, 0.3, 0.03]} />
        <M color="#f2ede0" emissive="#3a3428" />
      </mesh>
    </group>
  )
}

function StoreSign() {
  return (
    <group>
      <Post />
      <Board color="#e0c48a" w={1.05} h={0.44} />
      {/* the striped awning */}
      {[-0.36, -0.12, 0.12, 0.36].map((x, i) => (
        <mesh key={x} position={[x, 1.28, 0.16]} rotation-x={-0.5}>
          <boxGeometry args={[0.24, 0.02, 0.4]} />
          <M color={i % 2 === 0 ? '#c8503f' : '#f2ede0'} />
        </mesh>
      ))}
    </group>
  )
}

function GasSign() {
  return (
    <group>
      <Post height={2.2} />
      {/* the price board */}
      <mesh position={[0, 2.3, 0]} castShadow>
        <boxGeometry args={[0.8, 0.72, 0.08]} />
        <M color="#2f3646" />
      </mesh>
      {[0.14, -0.06, -0.26].map((y) => (
        <mesh key={y} position={[0, 2.3 + y, 0.06]}>
          <boxGeometry args={[0.5, 0.09, 0.03]} />
          <M color="#e8d16a" emissive="#5a4a12" />
        </mesh>
      ))}
      {/* a pump beside it */}
      <mesh position={[0.6, 0.55, 0]} castShadow>
        <boxGeometry args={[0.34, 1.1, 0.3]} />
        <M color="#c8563f" />
      </mesh>
    </group>
  )
}

function ChurchSign() {
  return (
    <group>
      <Post height={1.2} />
      <mesh position={[0, 1.5, 0]} castShadow>
        <boxGeometry args={[0.5, 0.6, 0.08]} />
        <M color="#f2efe8" />
      </mesh>
      <Cross color="#8a7a52" y={1.5} size={0.3} />
      <mesh position={[0, 1.95, 0]}>
        <coneGeometry args={[0.26, 0.34, 4]} />
        <M color="#8fa0b8" />
      </mesh>
    </group>
  )
}

function HallSign() {
  return (
    <group>
      <Post height={2.4} />
      {/* the mast and the pediment */}
      <mesh position={[0, 2.5, 0]}>
        <boxGeometry args={[0.4, 0.26, 0.03]} />
        <M color="#8fbfe0" />
      </mesh>
      <mesh position={[0, 1.3, 0]} castShadow>
        <boxGeometry args={[1, 0.34, 0.08]} />
        <M color="#dcd7c8" />
      </mesh>
      <mesh position={[0, 1.56, 0]} castShadow>
        <coneGeometry args={[0.6, 0.24, 4]} rotation-y={Math.PI / 4} />
        <M color="#c9c2b0" />
      </mesh>
    </group>
  )
}

function ClubSign() {
  return (
    <group>
      <Post />
      <Board color="#7f5f7c" w={0.94} h={0.56} />
      {/* the crest, stood on edge, and a ball at its foot */}
      <mesh position={[0, 1.64, 0.06]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.2, 0.24, 0.03, 5]} />
        <M color="#e8dfe6" />
      </mesh>
      <mesh position={[0.5, 0.16, 0]} castShadow>
        <sphereGeometry args={[0.16, 10, 8]} />
        <M color="#f2ede0" />
      </mesh>
    </group>
  )
}

function DairySign() {
  return (
    <group>
      <Post />
      <Board color="#c9cfc4" w={0.94} h={0.48} />
      {/* a milk churn */}
      <mesh position={[0.52, 0.32, 0]} castShadow>
        <cylinderGeometry args={[0.18, 0.22, 0.6, 10]} />
        <M color="#aab3ae" />
      </mesh>
      <mesh position={[0.52, 0.66, 0]}>
        <cylinderGeometry args={[0.12, 0.16, 0.12, 10]} />
        <M color="#8e9790" />
      </mesh>
    </group>
  )
}

function SawmillSign() {
  return (
    <group>
      <Post />
      <Board color="#8a6a42" w={0.94} h={0.46} />
      {/* the blade */}
      <mesh position={[0, 1.62, 0.06]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.2, 0.2, 0.03, 12]} />
        <M color="#cdd3d8" />
      </mesh>
      {/* stacked logs */}
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0.56, 0.14 + i * 0.17, 0]} rotation-z={Math.PI / 2} castShadow>
          <cylinderGeometry args={[0.09, 0.09, 0.5, 8]} />
          <M color={PALETTE.woodWarm} />
        </mesh>
      ))}
    </group>
  )
}

function BrickworksSign() {
  return (
    <group>
      <Post />
      <Board color="#b06a4e" w={0.94} h={0.46} />
      {/* a stack of bricks */}
      {[0, 1, 2, 3].map((i) => (
        <mesh
          key={i}
          position={[0.55 + (i % 2) * 0.06, 0.1 + Math.floor(i / 2) * 0.14, 0]}
          castShadow
        >
          <boxGeometry args={[0.32, 0.12, 0.18]} />
          <M color="#a3563c" />
        </mesh>
      ))}
    </group>
  )
}

function PlazaSign() {
  return (
    <group>
      <Post height={1.1} />
      <mesh position={[0, 1.3, 0]} castShadow>
        <boxGeometry args={[0.86, 0.3, 0.06]} />
        <M color="#5f8a48" />
      </mesh>
      {/* a little tree beside the sign */}
      <mesh position={[0.6, 0.4, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.08, 0.8, 6]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0.6, 0.95, 0]} castShadow>
        <icosahedronGeometry args={[0.32, 0]} />
        <M color="#6fae63" />
      </mesh>
    </group>
  )
}

function CemeterySign() {
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[0.14, 1, 0.14]} />
        <M color="#8e9790" />
      </mesh>
      <mesh position={[0, 1.16, 0]} castShadow>
        <boxGeometry args={[0.7, 0.34, 0.1]} />
        <M color="#aeb6ba" />
      </mesh>
    </group>
  )
}

function PitchSign() {
  return (
    <group>
      <Post height={1.9} />
      {/* a goal frame */}
      <mesh position={[0.5, 0.95, 0]}>
        <boxGeometry args={[1.1, 0.07, 0.07]} />
        <M color="#f2ede0" />
      </mesh>
      <mesh position={[1.02, 0.5, 0]}>
        <boxGeometry args={[0.07, 0.95, 0.07]} />
        <M color="#f2ede0" />
      </mesh>
    </group>
  )
}

/** Sign by lot kind; `sign-<kind>` is the meshId every venue anchor carries. */
export const VENUE_SIGNS: Record<string, () => ReactElement> = {
  'sign-police': PoliceSign,
  'sign-fire': FireSign,
  'sign-clinic': ClinicSign,
  'sign-school': SchoolSign,
  'sign-restaurant': CanteenSign,
  'sign-store': StoreSign,
  'sign-gas': GasSign,
  'sign-church': ChurchSign,
  'sign-hall': HallSign,
  'sign-club': ClubSign,
  'sign-dairy': DairySign,
  'sign-sawmill': SawmillSign,
  'sign-brickworks': BrickworksSign,
  'sign-plaza': PlazaSign,
  'sign-cemetery': CemeterySign,
  'sign-pitch': PitchSign,
  'sign-field': PlazaSign,
}
