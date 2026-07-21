// Side-effect import: loads R3F's JSX augmentation so <mesh> etc. typecheck.
import '@react-three/fiber'
import { PALETTE } from './palette'

export function SceneLights() {
  return (
    <>
      <ambientLight intensity={0.55} color="#fff6e8" />
      <hemisphereLight intensity={0.35} color={PALETTE.sky} groundColor={PALETTE.grass} />
      <directionalLight
        position={[12, 16, 8]}
        intensity={1.6}
        color="#fff2dd"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-25}
        shadow-camera-right={25}
        shadow-camera-top={25}
        shadow-camera-bottom={-25}
        shadow-camera-far={60}
        shadow-bias={-0.0004}
      />
    </>
  )
}

export function GroundPlane({ size = 60 }: { size?: number }) {
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[size, size]} />
      <meshStandardMaterial color={PALETTE.grass} roughness={1} />
    </mesh>
  )
}

function PastelBlock({
  position,
  size,
  color,
}: {
  position: [number, number, number]
  size: [number, number, number]
  color: string
}) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.9} flatShading />
    </mesh>
  )
}

/**
 * M0 proof-of-life scene: a lit pastel ground plane with a few shadow-casting
 * blocks. Replaced by the real lot in M1.
 */
export function BootstrapScene() {
  return (
    <>
      <SceneLights />
      <GroundPlane />
      <PastelBlock position={[0, 0.75, 0]} size={[1.5, 1.5, 1.5]} color={PALETTE.coral} />
      <PastelBlock position={[3, 0.5, -2]} size={[1, 1, 1]} color={PALETTE.softBlue} />
      <PastelBlock position={[-2.5, 1, 1.5]} size={[1, 2, 1]} color={PALETTE.sunshine} />
      <PastelBlock position={[1.5, 0.4, 3]} size={[0.8, 0.8, 0.8]} color={PALETTE.lavender} />
    </>
  )
}
