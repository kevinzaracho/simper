import '@react-three/fiber'
import { PALETTE } from './palette'

export interface ObjectMeshProps {
  defId: string
  /** Drives state animation: open fridge door, TV screen on, blanket, water. */
  inUse?: boolean
}

const M = ({ color }: { color: string }) => (
  <meshStandardMaterial color={color} roughness={0.9} flatShading />
)

function Bed({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.5, 0.36, 2]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0, 0.42, 0]} castShadow>
        <boxGeometry args={[1.4, 0.14, 1.9]} />
        <M color="#f4efe4" />
      </mesh>
      <mesh position={[0, 0.52, -0.72]} castShadow>
        <boxGeometry args={[0.55, 0.1, 0.35]} />
        <M color="#ffffff" />
      </mesh>
      {inUse && (
        // covers over the sleeper
        <mesh position={[0, 0.62, 0.28]} castShadow>
          <boxGeometry args={[1.44, 0.18, 1.25]} />
          <M color={PALETTE.softBlue} />
        </mesh>
      )}
    </group>
  )
}

function Fridge({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.9, -0.08]} castShadow>
        <boxGeometry args={[0.75, 1.8, 0.55]} />
        <M color="#dde6ea" />
      </mesh>
      {/* door hinged on the left edge */}
      <group position={[-0.37, 0.9, 0.2]} rotation-y={inUse ? -1.25 : 0}>
        <mesh position={[0.37, 0, 0.05]} castShadow>
          <boxGeometry args={[0.74, 1.78, 0.1]} />
          <M color="#eef4f6" />
        </mesh>
        <mesh position={[0.66, 0.2, 0.12]}>
          <boxGeometry args={[0.05, 0.5, 0.05]} />
          <M color={PALETTE.roofSlate} />
        </mesh>
      </group>
    </group>
  )
}

function Stove({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.45, 0]} castShadow>
        <boxGeometry args={[0.78, 0.9, 0.7]} />
        <M color="#c8ccd4" />
      </mesh>
      <mesh position={[0, 0.92, 0]} castShadow>
        <boxGeometry args={[0.78, 0.06, 0.7]} />
        <M color="#3a3f4a" />
      </mesh>
      {[-0.18, 0.18].map((x) =>
        [-0.16, 0.16].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.965, z]}>
            <cylinderGeometry args={[0.09, 0.09, 0.02, 12]} />
            <M color={inUse ? '#e86a3a' : '#22262e'} />
          </mesh>
        )),
      )}
    </group>
  )
}

function Sink() {
  return (
    <group>
      <mesh position={[0, 0.4, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.12, 0.8, 8]} />
        <M color="#e8e4da" />
      </mesh>
      <mesh position={[0, 0.85, 0]} castShadow>
        <boxGeometry args={[0.55, 0.18, 0.5]} />
        <M color="#f4f1ea" />
      </mesh>
      <mesh position={[0, 1.02, -0.18]} castShadow>
        <boxGeometry args={[0.06, 0.22, 0.06]} />
        <M color={PALETTE.roofSlate} />
      </mesh>
    </group>
  )
}

function Toilet() {
  return (
    <group>
      <mesh position={[0, 0.55, -0.28]} castShadow>
        <boxGeometry args={[0.42, 0.75, 0.2]} />
        <M color="#f4f1ea" />
      </mesh>
      <mesh position={[0, 0.32, 0.05]} castShadow>
        <boxGeometry args={[0.38, 0.35, 0.45]} />
        <M color="#f4f1ea" />
      </mesh>
      <mesh position={[0, 0.52, 0.05]} castShadow>
        <cylinderGeometry args={[0.22, 0.22, 0.06, 12]} />
        <M color="#ffffff" />
      </mesh>
    </group>
  )
}

function Shower({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.05, 0]} receiveShadow>
        <boxGeometry args={[0.9, 0.1, 0.9]} />
        <M color="#dfe8ea" />
      </mesh>
      <mesh position={[0, 1.1, -0.42]} castShadow>
        <boxGeometry args={[0.9, 2.1, 0.06]} />
        <meshStandardMaterial color="#bcd8e2" transparent opacity={0.45} roughness={0.3} />
      </mesh>
      <mesh position={[-0.42, 1.1, 0]} castShadow>
        <boxGeometry args={[0.06, 2.1, 0.9]} />
        <meshStandardMaterial color="#bcd8e2" transparent opacity={0.45} roughness={0.3} />
      </mesh>
      <mesh position={[0, 2.05, -0.3]}>
        <boxGeometry args={[0.08, 0.3, 0.08]} />
        <M color={PALETTE.roofSlate} />
      </mesh>
      {inUse && (
        <mesh position={[0, 1.05, -0.05]}>
          <cylinderGeometry args={[0.16, 0.28, 1.9, 8, 1, true]} />
          <meshStandardMaterial color={PALETTE.water} transparent opacity={0.35} />
        </mesh>
      )}
    </group>
  )
}

function Sofa() {
  return (
    <group>
      <mesh position={[0, 0.3, 0.08]} castShadow receiveShadow>
        <boxGeometry args={[1.9, 0.32, 0.72]} />
        <M color={PALETTE.salmon} />
      </mesh>
      <mesh position={[0, 0.62, -0.3]} castShadow>
        <boxGeometry args={[1.9, 0.65, 0.26]} />
        <M color={PALETTE.salmon} />
      </mesh>
      {[-0.95, 0.95].map((x) => (
        <mesh key={x} position={[x, 0.42, 0.05]} castShadow>
          <boxGeometry args={[0.22, 0.55, 0.85]} />
          <M color={PALETTE.coral} />
        </mesh>
      ))}
      {/* short legs */}
      {[-0.8, 0.8].map((x) =>
        [-0.25, 0.32].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.08, z]}>
            <boxGeometry args={[0.08, 0.16, 0.08]} />
            <M color={PALETTE.woodWarm} />
          </mesh>
        )),
      )}
    </group>
  )
}

function Tv({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.25, 0]} castShadow>
        <boxGeometry args={[1.1, 0.5, 0.35]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0, 0.86, 0]} castShadow>
        <boxGeometry args={[1.15, 0.68, 0.08]} />
        <M color="#23262d" />
      </mesh>
      <mesh position={[0, 0.86, 0.045]}>
        <planeGeometry args={[1.02, 0.56]} />
        <meshStandardMaterial
          color={inUse ? '#9fe8ff' : '#111319'}
          emissive={inUse ? '#7fd4f5' : '#000000'}
          emissiveIntensity={inUse ? 1.4 : 0}
          roughness={0.4}
        />
      </mesh>
    </group>
  )
}

function Bookcase() {
  const bookColors = [PALETTE.coral, PALETTE.softBlue, PALETTE.sunshine, PALETTE.lavender, '#7cbb76']
  return (
    <group>
      <mesh position={[0, 0.9, 0]} castShadow>
        <boxGeometry args={[1, 1.8, 0.32]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      {[0.45, 0.95, 1.45].map((y, shelf) => (
        <group key={y}>
          {[-0.32, -0.12, 0.08, 0.28].map((x, i) => (
            <mesh key={x} position={[x, y, 0.05]} castShadow>
              <boxGeometry args={[0.14, 0.3, 0.18]} />
              <M color={bookColors[(shelf * 3 + i) % bookColors.length] as string} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}

function TrashCan() {
  return (
    <group>
      <mesh position={[0, 0.28, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.13, 0.55, 8]} />
        <M color={PALETTE.roofSlate} />
      </mesh>
      <mesh position={[0, 0.58, 0]} castShadow>
        <cylinderGeometry args={[0.18, 0.18, 0.06, 8]} />
        <M color="#6b7480" />
      </mesh>
    </group>
  )
}

/** Renders the right procedural mesh for a catalog object id. */
export function ObjectMesh({ defId, inUse = false }: ObjectMeshProps) {
  switch (defId) {
    case 'bed-basic':
      return <Bed inUse={inUse} />
    case 'fridge-basic':
      return <Fridge inUse={inUse} />
    case 'stove-basic':
      return <Stove inUse={inUse} />
    case 'sink-basic':
      return <Sink />
    case 'toilet-basic':
      return <Toilet />
    case 'shower-basic':
      return <Shower inUse={inUse} />
    case 'sofa-basic':
      return <Sofa />
    case 'tv-basic':
      return <Tv inUse={inUse} />
    case 'bookcase-basic':
      return <Bookcase />
    case 'trash-can':
      return <TrashCan />
    default:
      return (
        <mesh position={[0, 0.4, 0]} castShadow>
          <boxGeometry args={[0.6, 0.8, 0.6]} />
          <M color="#c06bd4" />
        </mesh>
      )
  }
}
