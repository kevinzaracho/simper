import '@react-three/fiber'
import { PALETTE } from './palette'
import { VENUE_SIGNS } from './VenueSigns'

export interface ObjectMeshProps {
  /** Mesh key (def.meshId — variants share the base mesh). */
  defId: string
  /** Accent color override for palette-swap variants. */
  tint?: string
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

function Sofa({ accent }: { accent?: string | undefined }) {
  const body = accent ?? PALETTE.salmon
  const arms = accent ?? PALETTE.coral
  return (
    <group>
      <mesh position={[0, 0.3, 0.08]} castShadow receiveShadow>
        <boxGeometry args={[1.9, 0.32, 0.72]} />
        <M color={body} />
      </mesh>
      <mesh position={[0, 0.62, -0.3]} castShadow>
        <boxGeometry args={[1.9, 0.65, 0.26]} />
        <M color={body} />
      </mesh>
      {[-0.95, 0.95].map((x) => (
        <mesh key={x} position={[x, 0.42, 0.05]} castShadow>
          <boxGeometry args={[0.22, 0.55, 0.85]} />
          <M color={arms} />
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
  const bookColors = [
    PALETTE.coral,
    PALETTE.softBlue,
    PALETTE.sunshine,
    PALETTE.lavender,
    '#7cbb76',
  ]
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

function Car({ accent }: { accent: string }) {
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[1.8, 0.7, 4]} />
        <M color={accent} />
      </mesh>
      <mesh position={[0, 1.05, -0.3]} castShadow>
        <boxGeometry args={[1.6, 0.6, 2.1]} />
        <meshStandardMaterial color="#bcdcec" roughness={0.3} />
      </mesh>
      {[-0.8, 0.8].map((x) =>
        [-1.3, 1.3].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.32, z]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.32, 0.32, 0.25, 10]} />
            <M color="#2b3140" />
          </mesh>
        )),
      )}
    </group>
  )
}

/** Small signpost marking a venue's door interaction spot. */
function VenueAnchor() {
  return (
    <group>
      <mesh position={[0, 0.6, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 1.2, 6]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0, 1.2, 0]} castShadow>
        <boxGeometry args={[0.7, 0.4, 0.06]} />
        <M color={PALETTE.sunshine} />
      </mesh>
    </group>
  )
}

function Mailbox() {
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[0.07, 1, 0.07]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0, 1.05, 0]} castShadow>
        <boxGeometry args={[0.3, 0.22, 0.24]} />
        <M color={PALETTE.softBlue} />
      </mesh>
      <mesh position={[0.17, 1.12, 0]} castShadow>
        <boxGeometry args={[0.03, 0.14, 0.03]} />
        <M color={PALETTE.coral} />
      </mesh>
    </group>
  )
}

function Gravestone() {
  return (
    <group>
      <mesh position={[0, 0.05, 0.1]} receiveShadow>
        <boxGeometry args={[0.66, 0.1, 0.46]} />
        <M color="#8d9481" />
      </mesh>
      <mesh position={[0, 0.42, -0.08]} castShadow>
        <boxGeometry args={[0.5, 0.68, 0.12]} />
        <M color="#aab0a4" />
      </mesh>
      <mesh position={[0, 0.76, -0.08]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.25, 0.25, 0.12, 16]} />
        <M color="#aab0a4" />
      </mesh>
      <mesh position={[0, 0.5, -0.01]}>
        <boxGeometry args={[0.34, 0.3, 0.015]} />
        <M color="#8d9481" />
      </mesh>
      <mesh position={[0.16, 0.14, 0.2]} castShadow>
        <sphereGeometry args={[0.055, 8, 8]} />
        <M color="#d46a8e" />
      </mesh>
      <mesh position={[-0.14, 0.13, 0.18]} castShadow>
        <sphereGeometry args={[0.045, 8, 8]} />
        <M color="#e0c161" />
      </mesh>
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

function BedDouble({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
        <boxGeometry args={[2, 0.36, 2.1]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0, 0.42, 0]} castShadow>
        <boxGeometry args={[1.9, 0.14, 2]} />
        <M color="#f4efe4" />
      </mesh>
      {[-0.45, 0.45].map((x) => (
        <mesh key={x} position={[x, 0.52, -0.78]} castShadow>
          <boxGeometry args={[0.55, 0.1, 0.35]} />
          <M color="#ffffff" />
        </mesh>
      ))}
      {inUse && (
        <mesh position={[0, 0.62, 0.3]} castShadow>
          <boxGeometry args={[1.94, 0.18, 1.3]} />
          <M color={PALETTE.lavender} />
        </mesh>
      )}
    </group>
  )
}

function Microwave() {
  return (
    <group>
      <mesh position={[0, 0.16, 0]} castShadow>
        <boxGeometry args={[0.5, 0.32, 0.38]} />
        <M color="#c8ccd4" />
      </mesh>
      <mesh position={[0.13, 0.16, 0.195]}>
        <boxGeometry args={[0.2, 0.24, 0.01]} />
        <M color="#22262e" />
      </mesh>
    </group>
  )
}

function Counter() {
  return (
    <group>
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[1, 0.9, 0.62]} />
        <M color={PALETTE.wallSage} />
      </mesh>
      <mesh position={[0, 0.93, 0]} castShadow>
        <boxGeometry args={[1.04, 0.06, 0.66]} />
        <M color="#e8e2d4" />
      </mesh>
    </group>
  )
}

function Bathtub() {
  return (
    <group>
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 0.6, 0.8]} />
        <M color="#f4f1ea" />
      </mesh>
      <mesh position={[0, 0.62, 0]}>
        <boxGeometry args={[1.4, 0.04, 0.6]} />
        <M color={PALETTE.water} />
      </mesh>
      <mesh position={[-0.7, 0.72, 0]} castShadow>
        <boxGeometry args={[0.08, 0.25, 0.08]} />
        <M color={PALETTE.roofSlate} />
      </mesh>
    </group>
  )
}

function Armchair({ accent }: { accent: string }) {
  return (
    <group>
      <mesh position={[0, 0.3, 0.06]} castShadow receiveShadow>
        <boxGeometry args={[0.9, 0.32, 0.7]} />
        <M color={accent} />
      </mesh>
      <mesh position={[0, 0.6, -0.28]} castShadow>
        <boxGeometry args={[0.9, 0.6, 0.24]} />
        <M color={accent} />
      </mesh>
      {[-0.42, 0.42].map((x) => (
        <mesh key={x} position={[x, 0.42, 0.05]} castShadow>
          <boxGeometry args={[0.18, 0.5, 0.8]} />
          <M color={accent} />
        </mesh>
      ))}
    </group>
  )
}

function ChairDining({ accent }: { accent: string }) {
  return (
    <group>
      <mesh position={[0, 0.44, 0]} castShadow>
        <boxGeometry args={[0.44, 0.06, 0.44]} />
        <M color={accent} />
      </mesh>
      <mesh position={[0, 0.72, -0.19]} castShadow>
        <boxGeometry args={[0.44, 0.55, 0.06]} />
        <M color={accent} />
      </mesh>
      {[-0.17, 0.17].map((x) =>
        [-0.17, 0.17].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.21, z]}>
            <boxGeometry args={[0.05, 0.42, 0.05]} />
            <M color={PALETTE.woodWarm} />
          </mesh>
        )),
      )}
    </group>
  )
}

function TableDining() {
  return (
    <group>
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.4, 0.07, 0.9]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      {[-0.6, 0.6].map((x) =>
        [-0.35, 0.35].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.36, z]}>
            <boxGeometry args={[0.08, 0.72, 0.08]} />
            <M color="#a8794f" />
          </mesh>
        )),
      )}
    </group>
  )
}

function CoffeeTable() {
  return (
    <group>
      <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
        <boxGeometry args={[1, 0.06, 0.6]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      {[-0.42, 0.42].map((x) =>
        [-0.22, 0.22].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.18, z]}>
            <boxGeometry args={[0.06, 0.36, 0.06]} />
            <M color="#a8794f" />
          </mesh>
        )),
      )}
    </group>
  )
}

function Desk() {
  return (
    <group>
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.2, 0.06, 0.65]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      {[-0.52, 0.52].map((x) => (
        <mesh key={x} position={[x, 0.36, 0]} castShadow>
          <boxGeometry args={[0.08, 0.72, 0.55]} />
          <M color="#a8794f" />
        </mesh>
      ))}
    </group>
  )
}

function Stereo({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.35, 0]} castShadow>
        <boxGeometry args={[0.55, 0.7, 0.35]} />
        <M color="#2b3140" />
      </mesh>
      {[0.18, 0.5].map((y) => (
        <mesh key={y} position={[0, y, 0.18]}>
          <cylinderGeometry args={[0.1, 0.1, 0.02, 12]} />
          <M color={inUse ? '#7fd4f5' : '#4a5264'} />
        </mesh>
      ))}
    </group>
  )
}

function Computer({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.22, -0.1]} castShadow>
        <boxGeometry args={[0.5, 0.35, 0.05]} />
        <M color="#22262e" />
      </mesh>
      <mesh position={[0, 0.22, -0.07]}>
        <planeGeometry args={[0.44, 0.28]} />
        <meshStandardMaterial
          color={inUse ? '#9fe8ff' : '#111319'}
          emissive={inUse ? '#7fd4f5' : '#000000'}
          emissiveIntensity={inUse ? 1.2 : 0}
        />
      </mesh>
      <mesh position={[0, 0.03, 0.1]} castShadow>
        <boxGeometry args={[0.35, 0.03, 0.15]} />
        <M color="#c8ccd4" />
      </mesh>
    </group>
  )
}

function GameConsole({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.05, 0]} castShadow>
        <boxGeometry args={[0.35, 0.08, 0.25]} />
        <M color="#f2efe8" />
      </mesh>
      <mesh position={[0.1, 0.1, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 0.02, 8]} />
        <M color={inUse ? '#8fd18c' : '#4a5264'} />
      </mesh>
    </group>
  )
}

function WallPhone() {
  return (
    <group position={[0, 1.35, 0]}>
      <mesh castShadow>
        <boxGeometry args={[0.22, 0.32, 0.08]} />
        <M color={PALETTE.coral} />
      </mesh>
      <mesh position={[0, 0, 0.05]}>
        <boxGeometry args={[0.08, 0.22, 0.04]} />
        <M color="#2b3140" />
      </mesh>
    </group>
  )
}

function Aquarium({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[1, 1, 0.45]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0, 1.2, 0]}>
        <boxGeometry args={[0.96, 0.4, 0.4]} />
        <meshStandardMaterial color={PALETTE.water} transparent opacity={0.55} roughness={0.2} />
      </mesh>
      <mesh position={[inUse ? 0.2 : -0.2, 1.2, 0]}>
        <boxGeometry args={[0.12, 0.06, 0.04]} />
        <M color={PALETTE.sunshine} />
      </mesh>
    </group>
  )
}

function Dresser() {
  return (
    <group>
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.1, 0.9, 0.5]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      {[0.25, 0.55].map((y) => (
        <mesh key={y} position={[0, y, 0.26]}>
          <boxGeometry args={[0.9, 0.18, 0.02]} />
          <M color="#a8794f" />
        </mesh>
      ))}
    </group>
  )
}

function Wardrobe() {
  return (
    <group>
      <mesh position={[0, 1, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.2, 2, 0.6]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0, 1, 0.31]}>
        <boxGeometry args={[0.02, 1.8, 0.02]} />
        <M color="#5b4632" />
      </mesh>
    </group>
  )
}

function FloorLamp({ inUse }: { inUse: boolean }) {
  void inUse
  return (
    <group>
      <mesh position={[0, 0.03, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.18, 0.06, 10]} />
        <M color={PALETTE.roofSlate} />
      </mesh>
      <mesh position={[0, 0.75, 0]}>
        <cylinderGeometry args={[0.03, 0.03, 1.5, 8]} />
        <M color={PALETTE.roofSlate} />
      </mesh>
      <mesh position={[0, 1.6, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.22, 0.3, 10, 1, true]} />
        <meshStandardMaterial color={PALETTE.sunshine} emissive="#f5d98f" emissiveIntensity={0.5} />
      </mesh>
    </group>
  )
}

function WallLamp() {
  return (
    <group position={[0, 1.9, 0]}>
      <mesh castShadow>
        <boxGeometry args={[0.16, 0.08, 0.12]} />
        <M color={PALETTE.roofSlate} />
      </mesh>
      <mesh position={[0, 0.12, 0.02]}>
        <cylinderGeometry args={[0.08, 0.12, 0.16, 8, 1, true]} />
        <meshStandardMaterial color={PALETTE.sunshine} emissive="#f5d98f" emissiveIntensity={0.6} />
      </mesh>
    </group>
  )
}

function Painting({ accent }: { accent: string }) {
  return (
    <group position={[0, 1.6, 0]}>
      <mesh castShadow>
        <boxGeometry args={[0.9, 0.65, 0.05]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0, 0, 0.03]}>
        <planeGeometry args={[0.78, 0.53]} />
        <M color={accent} />
      </mesh>
    </group>
  )
}

function Mirror() {
  return (
    <group position={[0, 1.6, 0]}>
      <mesh castShadow>
        <boxGeometry args={[0.7, 0.9, 0.05]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0, 0, 0.03]}>
        <planeGeometry args={[0.58, 0.78]} />
        <meshStandardMaterial color="#cfe4ec" roughness={0.1} metalness={0.6} />
      </mesh>
    </group>
  )
}

function PottedPlant({ accent }: { accent: string }) {
  return (
    <group>
      <mesh position={[0, 0.18, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.18, 0.36, 8]} />
        <M color="#c9744f" />
      </mesh>
      <mesh position={[0, 0.55, 0]} castShadow>
        <icosahedronGeometry args={[0.28, 0]} />
        <M color={accent} />
      </mesh>
    </group>
  )
}

function Rug({ accent }: { accent: string }) {
  return (
    <mesh position={[0, 0.025, 0]} receiveShadow>
      <boxGeometry args={[2, 0.03, 1.4]} />
      <M color={accent} />
    </mesh>
  )
}

/** Renders the right procedural mesh for a catalog mesh id. */
export function ObjectMesh({ defId, tint, inUse = false }: ObjectMeshProps) {
  // Venue anchors are keyed `sign-<trade>` so each place is identified by its
  // own sign rather than by a blank board they all shared.
  const sign = VENUE_SIGNS[defId]
  if (sign) return sign()

  switch (defId) {
    case 'bed-basic':
      return <Bed inUse={inUse} />
    case 'bed-double':
      return <BedDouble inUse={inUse} />
    case 'fridge-basic':
      return <Fridge inUse={inUse} />
    case 'stove-basic':
      return <Stove inUse={inUse} />
    case 'microwave':
      return <Microwave />
    case 'counter':
      return <Counter />
    case 'sink-basic':
      return <Sink />
    case 'toilet-basic':
      return <Toilet />
    case 'shower-basic':
      return <Shower inUse={inUse} />
    case 'bathtub':
      return <Bathtub />
    case 'sofa-basic':
      return <Sofa accent={tint} />
    case 'armchair':
      return <Armchair accent={tint ?? PALETTE.salmon} />
    case 'chair-dining':
      return <ChairDining accent={tint ?? PALETTE.salmon} />
    case 'table-dining':
      return <TableDining />
    case 'coffee-table':
      return <CoffeeTable />
    case 'desk':
      return <Desk />
    case 'tv-basic':
      return <Tv inUse={inUse} />
    case 'stereo':
      return <Stereo inUse={inUse} />
    case 'computer':
      return <Computer inUse={inUse} />
    case 'game-console':
      return <GameConsole inUse={inUse} />
    case 'phone-wall':
      return <WallPhone />
    case 'bookcase-basic':
      return <Bookcase />
    case 'aquarium':
      return <Aquarium inUse={inUse} />
    case 'trash-can':
      return <TrashCan />
    case 'mailbox':
      return <Mailbox />
    case 'gravestone':
      return <Gravestone />
    case 'car-hatchback':
      return <Car accent={tint ?? PALETTE.softBlue} />
    case 'venue-supermarket':
    case 'venue-park':
      return <VenueAnchor />
    case 'dresser':
      return <Dresser />
    case 'wardrobe':
      return <Wardrobe />
    case 'lamp-floor':
      return <FloorLamp inUse={inUse} />
    case 'lamp-wall':
      return <WallLamp />
    case 'painting':
      return <Painting accent={tint ?? PALETTE.lavender} />
    case 'mirror':
      return <Mirror />
    case 'plant-potted':
      return <PottedPlant accent={tint ?? '#7cbb76'} />
    case 'rug':
      return <Rug accent={tint ?? PALETTE.salmon} />
    default:
      return (
        <mesh position={[0, 0.4, 0]} castShadow>
          <boxGeometry args={[0.6, 0.8, 0.6]} />
          <M color="#c06bd4" />
        </mesh>
      )
  }
}
