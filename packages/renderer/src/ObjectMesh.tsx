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

// ── The trades ─────────────────────────────────────────────────────────────
//
// Workplaces used to be furnished from the house catalogue, so the sawmill was
// a kitchen counter and two bookcases. These are the tools each trade actually
// works at. `inUse` matters more here than it does indoors: a kiln that is not
// lit and a saw that is not turning are what tell you, from across the street,
// whether anybody is on shift.

const STEEL = '#9aa3ad'
const IRON = '#4a5058'

function SawBench({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.85, 0.12, 0.85]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      {[-0.8, 0.8].map((x) =>
        [-0.32, 0.32].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.18, z]} castShadow>
            <boxGeometry args={[0.1, 0.36, 0.1]} />
            <M color={IRON} />
          </mesh>
        )),
      )}
      {/* the blade, stood proud of the table and spun down to a disc in use */}
      <mesh position={[0.1, 0.63, 0]} rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.3, 0.3, inUse ? 0.05 : 0.02, inUse ? 24 : 12]} />
        <M color={inUse ? '#d9dde2' : STEEL} />
      </mesh>
      <mesh position={[-0.6, 0.52, 0]} castShadow>
        <boxGeometry args={[0.5, 0.08, 0.5]} />
        <M color="#d8b98c" />
      </mesh>
    </group>
  )
}

function LogStack() {
  return (
    <group>
      {[
        [-0.6, 0.22, 0],
        [0, 0.22, 0],
        [0.6, 0.22, 0],
        [-0.3, 0.62, 0],
        [0.3, 0.62, 0],
      ].map(([x, y, z]) => (
        <mesh key={`${x}${y}`} position={[x!, y!, z!]} rotation-z={Math.PI / 2} castShadow>
          <cylinderGeometry args={[0.2, 0.2, 1.9, 10]} />
          <M color={PALETTE.woodWarm} />
        </mesh>
      ))}
    </group>
  )
}

function LumberRack() {
  return (
    <group>
      {[-0.7, 0.7].map((x) => (
        <mesh key={x} position={[x, 0.6, 0]} castShadow>
          <boxGeometry args={[0.12, 1.2, 0.5]} />
          <M color={IRON} />
        </mesh>
      ))}
      {[0.35, 0.75, 1.15].map((y) => (
        <mesh key={y} position={[0, y, 0]} castShadow>
          <boxGeometry args={[1.5, 0.09, 0.45]} />
          <M color="#d8b98c" />
        </mesh>
      ))}
    </group>
  )
}

function BrickKiln({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.9, 1.7, 1.5]} />
        <M color="#a8563f" />
      </mesh>
      {/* chimney */}
      <mesh position={[0.6, 2, -0.4]} castShadow>
        <boxGeometry args={[0.4, 0.9, 0.4]} />
        <M color="#8f4634" />
      </mesh>
      {/* the mouth: dark when cold, glowing when it is being fired */}
      <mesh position={[0, 0.55, 0.76]}>
        <boxGeometry args={[0.75, 0.85, 0.04]} />
        <M color={inUse ? '#ff8534' : '#241a16'} />
      </mesh>
    </group>
  )
}

function ClayPress({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.3, 0.7, 0.85]} />
        <M color={IRON} />
      </mesh>
      <mesh position={[0, 0.75, 0]} castShadow>
        <boxGeometry args={[1.1, 0.12, 0.7]} />
        <M color="#8a6a52" />
      </mesh>
      {/* the ram, down while it is pressing */}
      <mesh position={[0, inUse ? 0.95 : 1.2, 0]} castShadow>
        <boxGeometry args={[0.5, 0.34, 0.5]} />
        <M color={STEEL} />
      </mesh>
      <mesh position={[0, 1.45, 0]} castShadow>
        <boxGeometry args={[0.9, 0.14, 0.6]} />
        <M color={IRON} />
      </mesh>
      {[-0.4, 0.4].map((x) => (
        <mesh key={x} position={[x, 1.15, 0]} castShadow>
          <boxGeometry args={[0.09, 0.6, 0.09]} />
          <M color={STEEL} />
        </mesh>
      ))}
    </group>
  )
}

function MilkingStall() {
  return (
    <group>
      {/* the pen rails */}
      {[-0.85, 0.85].map((x) => (
        <mesh key={x} position={[x, 0.6, 0]} castShadow>
          <boxGeometry args={[0.1, 1.2, 1.1]} />
          <M color={PALETTE.woodWarm} />
        </mesh>
      ))}
      {[0.5, 0.95].map((y) => (
        <mesh key={y} position={[0, y, -0.5]} castShadow>
          <boxGeometry args={[1.7, 0.09, 0.09]} />
          <M color={PALETTE.woodWarm} />
        </mesh>
      ))}
      <mesh position={[0, 0.06, 0]} receiveShadow>
        <boxGeometry args={[1.75, 0.12, 1.15]} />
        <M color="#b9bfc4" />
      </mesh>
      {/* the pail */}
      <mesh position={[0.35, 0.28, 0.3]} castShadow>
        <cylinderGeometry args={[0.19, 0.15, 0.32, 12]} />
        <M color={STEEL} />
      </mesh>
    </group>
  )
}

function MilkChurn() {
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.34, 0.4, 1, 14]} />
        <M color={STEEL} />
      </mesh>
      <mesh position={[0, 1.04, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.34, 0.12, 14]} />
        <M color={IRON} />
      </mesh>
      <mesh position={[0, 1.2, 0]} castShadow>
        <boxGeometry args={[0.07, 0.26, 0.07]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      {[0.35, 0.7].map((y) => (
        <mesh key={y} position={[0, y, 0]}>
          <cylinderGeometry args={[0.395, 0.395, 0.05, 14]} />
          <M color={IRON} />
        </mesh>
      ))}
    </group>
  )
}

function ShopShelf() {
  return (
    <group>
      <mesh position={[0, 0.9, -0.2]} castShadow receiveShadow>
        <boxGeometry args={[1.75, 1.8, 0.1]} />
        <M color="#d5d9dd" />
      </mesh>
      {[0.35, 0.8, 1.25, 1.65].map((y, row) => (
        <group key={y}>
          <mesh position={[0, y, 0]} castShadow>
            <boxGeometry args={[1.75, 0.07, 0.42]} />
            <M color="#e6eaee" />
          </mesh>
          {/* the goods: a different colour per shelf so it reads as stock */}
          {[-0.6, -0.2, 0.2, 0.6].map((x) => (
            <mesh key={x} position={[x, y + 0.16, 0]} castShadow>
              <boxGeometry args={[0.26, 0.25, 0.26]} />
              <M
                color={
                  [PALETTE.salmon, PALETTE.sunshine, PALETTE.softBlue, PALETTE.grass][row % 4]!
                }
              />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}

function ShopTill({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.2, 1, 0.68]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0, 1.02, 0]} castShadow>
        <boxGeometry args={[1.28, 0.06, 0.74]} />
        <M color="#e8e0d0" />
      </mesh>
      {/* the register, with its drawer out while somebody is being served */}
      <mesh position={[0.28, 1.17, -0.05]} castShadow>
        <boxGeometry args={[0.42, 0.24, 0.36]} />
        <M color={IRON} />
      </mesh>
      <mesh position={[0.28, 1.1, inUse ? 0.3 : 0.13]} castShadow>
        <boxGeometry args={[0.38, 0.1, 0.3]} />
        <M color={STEEL} />
      </mesh>
    </group>
  )
}

function RepairBay({ inUse }: { inUse: boolean }) {
  return (
    <group>
      {/* the pit ramps */}
      {[-0.62, 0.62].map((z) => (
        <mesh key={z} position={[0, 0.16, z]} receiveShadow castShadow>
          <boxGeometry args={[2.15, 0.32, 0.5]} />
          <M color={IRON} />
        </mesh>
      ))}
      <mesh position={[0, 0.04, 0]} receiveShadow>
        <boxGeometry args={[2.15, 0.08, 1.35]} />
        <M color="#3b3f45" />
      </mesh>
      {/* the engine hoist, lowered onto the job while it is being worked on */}
      <mesh position={[-0.8, 1.1, 0]} castShadow>
        <boxGeometry args={[0.14, 2.2, 0.14]} />
        <M color={PALETTE.coral} />
      </mesh>
      <mesh position={[-0.1, 2.1, 0]} castShadow>
        <boxGeometry args={[1.5, 0.14, 0.14]} />
        <M color={PALETTE.coral} />
      </mesh>
      <mesh position={[0.5, inUse ? 0.95 : 1.55, 0]} castShadow>
        <boxGeometry args={[0.42, 0.42, 0.42]} />
        <M color={STEEL} />
      </mesh>
    </group>
  )
}

function ToolBoard() {
  const tools: Array<[number, number, number]> = [
    [-0.5, 0.95, 0.34],
    [-0.15, 0.9, 0.5],
    [0.2, 0.98, 0.28],
    [0.52, 0.88, 0.44],
  ]
  return (
    <group>
      <mesh position={[0, 0.95, -0.1]} castShadow receiveShadow>
        <boxGeometry args={[1.4, 1.1, 0.08]} />
        <M color="#b98b5e" />
      </mesh>
      {tools.map(([x, y, h]) => (
        <mesh key={x} position={[x, y, 0]} castShadow>
          <boxGeometry args={[0.07, h, 0.07]} />
          <M color={STEEL} />
        </mesh>
      ))}
    </group>
  )
}

function Blackboard({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 1.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.2, 1.3, 0.09]} />
        <M color="#2f3a33" />
      </mesh>
      <mesh position={[0, 0.58, 0.02]} castShadow>
        <boxGeometry args={[2.24, 0.12, 0.16]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      {/* chalk marks appear when there is a lesson on */}
      {inUse &&
        [
          [-0.6, 1.55, 1.1],
          [-0.3, 1.25, 1.4],
          [0.4, 0.95, 0.8],
        ].map(([x, y, w]) => (
          <mesh key={`${x}${y}`} position={[x!, y!, 0.05]}>
            <boxGeometry args={[w!, 0.04, 0.01]} />
            <M color="#e8eae0" />
          </mesh>
        ))}
    </group>
  )
}

function ExamCouch() {
  return (
    <group>
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.85, 0.14, 0.75]} />
        <M color={IRON} />
      </mesh>
      <mesh position={[0, 0.48, 0]} castShadow>
        <boxGeometry args={[1.85, 0.22, 0.75]} />
        <M color="#8fb8de" />
      </mesh>
      {/* the raised head end */}
      <mesh position={[-0.62, 0.63, 0]} rotation-z={-0.32} castShadow>
        <boxGeometry args={[0.6, 0.2, 0.73]} />
        <M color="#8fb8de" />
      </mesh>
      {[-0.8, 0.8].map((x) =>
        [-0.28, 0.28].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.12, z]} castShadow>
            <boxGeometry args={[0.07, 0.24, 0.07]} />
            <M color={STEEL} />
          </mesh>
        )),
      )}
    </group>
  )
}

function MedicineCabinet({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 1.15, -0.1]} castShadow receiveShadow>
        <boxGeometry args={[0.95, 1, 0.35]} />
        <M color="#eef2f4" />
      </mesh>
      {[0.95, 1.35].map((y) => (
        <mesh key={y} position={[0, y, -0.02]}>
          <boxGeometry args={[0.8, 0.03, 0.28]} />
          <M color="#c8d2d8" />
        </mesh>
      ))}
      {/* the glass door, swung open while it is being restocked */}
      <group position={[-0.46, 1.15, 0.09]} rotation-y={inUse ? -1.1 : 0}>
        <mesh position={[0.46, 0, 0]}>
          <boxGeometry args={[0.92, 0.96, 0.04]} />
          <meshStandardMaterial color="#cfe6ef" transparent opacity={0.55} roughness={0.2} />
        </mesh>
      </group>
      {/* the cross, so it reads as a clinic and not a kitchen cupboard */}
      <mesh position={[0, 1.72, 0.02]}>
        <boxGeometry args={[0.28, 0.08, 0.02]} />
        <M color={PALETTE.coral} />
      </mesh>
      <mesh position={[0, 1.72, 0.02]}>
        <boxGeometry args={[0.08, 0.28, 0.02]} />
        <M color={PALETTE.coral} />
      </mesh>
    </group>
  )
}

function PrepStation({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.55, 0.92, 0.78]} />
        <M color={STEEL} />
      </mesh>
      <mesh position={[0, 0.95, 0]} castShadow>
        <boxGeometry args={[1.62, 0.07, 0.84]} />
        <M color="#dfe4e8" />
      </mesh>
      {/* board and knife: the work in progress */}
      <mesh position={[-0.3, 1.01, 0.05]} castShadow>
        <boxGeometry args={[0.5, 0.05, 0.36]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      {inUse &&
        [-0.42, -0.3, -0.18].map((x) => (
          <mesh key={x} position={[x, 1.06, 0.05]}>
            <boxGeometry args={[0.06, 0.06, 0.2]} />
            <M color={PALETTE.grass} />
          </mesh>
        ))}
      <mesh position={[0.45, 1.03, 0]} castShadow>
        <boxGeometry args={[0.32, 0.09, 0.32]} />
        <M color="#e8e0d0" />
      </mesh>
    </group>
  )
}

function ServicePass({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.55, 1, 0.55]} />
        <M color="#c8ccd4" />
      </mesh>
      <mesh position={[0, 1.04, 0]} castShadow>
        <boxGeometry args={[1.62, 0.08, 0.62]} />
        <M color={STEEL} />
      </mesh>
      {/* the heat lamp over the pass, on when there is food waiting */}
      <mesh position={[0, 1.62, 0]} castShadow>
        <boxGeometry args={[1.2, 0.1, 0.18]} />
        <M color={IRON} />
      </mesh>
      <mesh position={[0, 1.54, 0]}>
        <boxGeometry args={[1.1, 0.05, 0.12]} />
        <M color={inUse ? '#ffb066' : '#5a5148'} />
      </mesh>
      {inUse &&
        [-0.4, 0.1].map((x) => (
          <mesh key={x} position={[x, 1.12, 0]} castShadow>
            <cylinderGeometry args={[0.19, 0.19, 0.06, 14]} />
            <M color="#f4f1ea" />
          </mesh>
        ))}
    </group>
  )
}

function FilingCabinet({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.68, -0.05]} castShadow receiveShadow>
        <boxGeometry args={[0.85, 1.36, 0.5]} />
        <M color="#9fa8ae" />
      </mesh>
      {[0.28, 0.68, 1.08].map((y, i) => (
        <group key={y} position={[0, y, i === 1 && inUse ? 0.42 : 0.24]}>
          <mesh castShadow>
            <boxGeometry args={[0.78, 0.34, 0.06]} />
            <M color="#b6bec4" />
          </mesh>
          <mesh position={[0, 0, 0.05]}>
            <boxGeometry args={[0.24, 0.05, 0.05]} />
            <M color={IRON} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function CaseBoard() {
  const pins: Array<[number, number, string]> = [
    [-0.5, 1.35, PALETTE.sunshine],
    [-0.1, 1.15, '#f4f1ea'],
    [0.35, 1.4, PALETTE.softBlue],
    [0.55, 1.05, '#f4f1ea'],
    [-0.25, 0.85, PALETTE.salmon],
  ]
  return (
    <group>
      <mesh position={[0, 1.2, -0.05]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 1.1, 0.07]} />
        <M color="#c9a178" />
      </mesh>
      {pins.map(([x, y, color]) => (
        <mesh key={`${x}${y}`} position={[x, y, 0.01]}>
          <boxGeometry args={[0.22, 0.28, 0.01]} />
          <M color={color} />
        </mesh>
      ))}
    </group>
  )
}

function HoseRack() {
  return (
    <group>
      <mesh position={[0, 1, -0.15]} castShadow receiveShadow>
        <boxGeometry args={[1.35, 1.5, 0.1]} />
        <M color="#8a5b46" />
      </mesh>
      {/* coiled hose on two spools */}
      {[-0.32, 0.32].map((x) =>
        [0.65, 1.25].map((y) => (
          <mesh key={`${x}${y}`} position={[x, y, 0.05]} rotation-x={Math.PI / 2} castShadow>
            <torusGeometry args={[0.22, 0.07, 6, 16]} />
            <M color={PALETTE.coral} />
          </mesh>
        )),
      )}
    </group>
  )
}

function KitLocker({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.95, -0.12]} castShadow receiveShadow>
        <boxGeometry args={[1.15, 1.9, 0.5]} />
        <M color="#b8352c" />
      </mesh>
      {/* two doors, the left one open while the crew is kitting up */}
      {[-1, 1].map((side) => (
        <group
          key={side}
          position={[side * 0.56, 0.95, 0.14]}
          rotation-y={side < 0 && inUse ? 1.15 : 0}
        >
          <mesh position={[-side * 0.28, 0, 0]} castShadow>
            <boxGeometry args={[0.55, 1.86, 0.06]} />
            <M color="#c94a3c" />
          </mesh>
        </group>
      ))}
      {/* the helmet on the top shelf */}
      <mesh position={[-0.28, 1.55, -0.05]} castShadow>
        <sphereGeometry args={[0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <M color={PALETTE.sunshine} />
      </mesh>
    </group>
  )
}

/**
 * Desk and bench, with the bench *behind*.
 *
 * +z is the way a piece looks, and a pupil looks at the blackboard, so the
 * desktop goes in front of the child and the seat goes behind them. Drawn the
 * other way round the whole class had its back to the teacher and its knees
 * in the aisle.
 */
function PupilDesk() {
  return (
    <group>
      <mesh position={[0, 0.66, 0.28]} castShadow receiveShadow>
        <boxGeometry args={[0.95, 0.06, 0.5]} />
        <M color="#e3c793" />
      </mesh>
      {/* the lid's lip, so it reads as a school desk and not a side table */}
      <mesh position={[0, 0.62, 0.5]} castShadow>
        <boxGeometry args={[0.95, 0.09, 0.08]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      {[-0.4, 0.4].map((x) =>
        [0.1, 0.46].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.32, z]} castShadow>
            <boxGeometry args={[0.06, 0.62, 0.06]} />
            <M color={IRON} />
          </mesh>
        )),
      )}
      {/* the bench — a desk you cannot sit at is a table */}
      <mesh position={[0, 0.42, -0.32]} castShadow>
        <boxGeometry args={[0.9, 0.06, 0.3]} />
        <M color="#e3c793" />
      </mesh>
      {[-0.36, 0.36].map((x) => (
        <mesh key={x} position={[x, 0.2, -0.32]} castShadow>
          <boxGeometry args={[0.05, 0.4, 0.05]} />
          <M color={IRON} />
        </mesh>
      ))}
    </group>
  )
}

// ── the rest of a working day ─────────────────────────────────────────────
//
// A trade used to own two tools, so a shift was two things done over and over
// for nine hours. These are the other two, per trade, and the point of drawing
// each one differently is the owner's complaint that every workplace looked
// the same.

/** A public counter: hatch, worktop, and a little queue rail. */
function ServiceCounter({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.55, 1, 0.55]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[0, 1.03, 0.05]} castShadow receiveShadow>
        <boxGeometry args={[1.65, 0.07, 0.72]} />
        <M color="#e8ddc6" />
      </mesh>
      {/* the glass screen, with the gap you are served through */}
      {[-0.55, 0.55].map((x) => (
        <mesh key={x} position={[x, 1.35, 0.05]} castShadow>
          <boxGeometry args={[0.5, 0.55, 0.04]} />
          <M color={inUse ? '#dff0f7' : '#cfe4ee'} />
        </mesh>
      ))}
      <mesh position={[0, 1.6, 0.05]} castShadow>
        <boxGeometry args={[1.6, 0.06, 0.05]} />
        <M color={STEEL} />
      </mesh>
    </group>
  )
}

/** A standing desk with a ledger open on it. */
function LedgerDesk({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.25, 0.07, 0.65]} />
        <M color="#8a5b46" />
      </mesh>
      {[-0.53, 0.53].map((x) => (
        <mesh key={x} position={[x, 0.36, 0]} castShadow>
          <boxGeometry args={[0.12, 0.72, 0.55]} />
          <M color="#8a5b46" />
        </mesh>
      ))}
      {/* the ledger, open while somebody is writing in it */}
      <mesh position={[0, 0.79, 0.02]} rotation-x={inUse ? -0.12 : 0} castShadow>
        <boxGeometry args={[inUse ? 0.62 : 0.34, 0.05, 0.42]} />
        <M color="#f4f1ea" />
      </mesh>
      <mesh position={[0.42, 0.8, -0.16]} castShadow>
        <boxGeometry args={[0.22, 0.09, 0.28]} />
        <M color={PALETTE.softBlue} />
      </mesh>
    </group>
  )
}

/** Cork, a frame and a scatter of paper. */
function NoticeBoard() {
  const notes: Array<[number, number, string]> = [
    [-0.45, 1.42, '#f4f1ea'],
    [-0.05, 1.18, PALETTE.sunshine],
    [0.38, 1.45, '#f4f1ea'],
    [0.45, 1.1, PALETTE.softBlue],
  ]
  return (
    <group>
      <mesh position={[0, 1.28, -0.03]} castShadow receiveShadow>
        <boxGeometry args={[1.4, 0.95, 0.06]} />
        <M color="#c9a178" />
      </mesh>
      <mesh position={[0, 1.28, -0.05]} castShadow>
        <boxGeometry args={[1.5, 1.05, 0.05]} />
        <M color="#6f4b39" />
      </mesh>
      {notes.map(([x, y, color]) => (
        <mesh key={`${x}${y}`} position={[x, y, 0.02]}>
          <boxGeometry args={[0.24, 0.3, 0.01]} />
          <M color={color} />
        </mesh>
      ))}
    </group>
  )
}

/** A commercial range: six burners and a rail. */
function KitchenRange({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.35, 0.9, 0.75]} />
        <M color={STEEL} />
      </mesh>
      <mesh position={[0, 0.92, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.4, 0.06, 0.8]} />
        <M color="#6d747d" />
      </mesh>
      {[-0.42, 0, 0.42].map((x) =>
        [-0.18, 0.18].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.96, z]} rotation-x={Math.PI / 2} castShadow>
            <torusGeometry args={[0.13, 0.03, 5, 12]} />
            <M color={inUse ? '#f0784f' : IRON} />
          </mesh>
        )),
      )}
      {/* the pot rail across the back */}
      <mesh position={[0, 1.45, -0.3]} castShadow>
        <boxGeometry args={[1.3, 0.05, 0.05]} />
        <M color={STEEL} />
      </mesh>
      <mesh position={[-0.3, 1.28, -0.3]} castShadow>
        <cylinderGeometry args={[0.14, 0.11, 0.22, 10]} />
        <M color="#b0b7bf" />
      </mesh>
    </group>
  )
}

/** A double catering sink with a draining board. */
function WashUpSink({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.15, 0.88, 0.65]} />
        <M color={STEEL} />
      </mesh>
      {[-0.28, 0.28].map((x) => (
        <mesh key={x} position={[x, 0.9, 0]} castShadow>
          <boxGeometry args={[0.46, 0.1, 0.5]} />
          <M color="#b6bdc4" />
        </mesh>
      ))}
      <mesh position={[0, 1.12, -0.22]} castShadow>
        <cylinderGeometry args={[0.035, 0.035, 0.44, 8]} />
        <M color="#c9ced4" />
      </mesh>
      {inUse && (
        <mesh position={[-0.28, 0.99, -0.02]}>
          <boxGeometry args={[0.3, 0.09, 0.3]} />
          <M color="#dff0f7" />
        </mesh>
      )}
    </group>
  )
}

/** A set with a handset, a mast and a couple of lamps. */
function RadioDesk({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.76, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.15, 0.07, 0.65]} />
        <M color="#6f4b39" />
      </mesh>
      {[-0.48, 0.48].map((x) => (
        <mesh key={x} position={[x, 0.37, 0]} castShadow>
          <boxGeometry args={[0.1, 0.74, 0.55]} />
          <M color="#6f4b39" />
        </mesh>
      ))}
      <mesh position={[0, 0.94, -0.1]} castShadow>
        <boxGeometry args={[0.62, 0.3, 0.32]} />
        <M color={IRON} />
      </mesh>
      {[-0.16, 0.02, 0.2].map((x) => (
        <mesh key={x} position={[x, 1, 0.07]}>
          <boxGeometry args={[0.08, 0.08, 0.02]} />
          <M color={inUse ? PALETTE.coral : '#5c636b'} />
        </mesh>
      ))}
      <mesh position={[0.26, 1.35, -0.1]} castShadow>
        <cylinderGeometry args={[0.015, 0.015, 0.55, 6]} />
        <M color={STEEL} />
      </mesh>
    </group>
  )
}

/** A cage locker with numbered boxes in it. */
function EvidenceLocker() {
  return (
    <group>
      <mesh position={[0, 0.95, -0.1]} castShadow receiveShadow>
        <boxGeometry args={[0.95, 1.9, 0.45]} />
        <M color="#5d6774" />
      </mesh>
      {[0.4, 0.85, 1.3, 1.7].map((y) => (
        <mesh key={y} position={[0, y, 0.14]} castShadow>
          <boxGeometry args={[0.85, 0.04, 0.06]} />
          <M color={STEEL} />
        </mesh>
      ))}
      {[
        [-0.2, 0.58],
        [0.22, 1.03],
        [-0.18, 1.48],
      ].map(([x, y]) => (
        <mesh key={`${x}${y}`} position={[x!, y!, 0.08]} castShadow>
          <boxGeometry args={[0.34, 0.24, 0.24]} />
          <M color="#d8c9a8" />
        </mesh>
      ))}
    </group>
  )
}

/** A bench of glassware and a centrifuge. */
function LabBench({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.55, 0.88, 0.6]} />
        <M color="#e4e7ea" />
      </mesh>
      <mesh position={[0, 0.92, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 0.06, 0.68]} />
        <M color="#4f5a63" />
      </mesh>
      <mesh position={[-0.5, 1.06, -0.06]} castShadow>
        <cylinderGeometry args={[0.16, 0.16, 0.22, 12]} />
        <M color={inUse ? '#dff0f7' : STEEL} />
      </mesh>
      {[-0.02, 0.14, 0.3].map((x) => (
        <mesh key={x} position={[x, 1.03, 0.04]} castShadow>
          <cylinderGeometry args={[0.045, 0.045, 0.16, 8]} />
          <M color={PALETTE.softBlue} />
        </mesh>
      ))}
      <mesh position={[0.58, 1.09, -0.08]} castShadow>
        <boxGeometry args={[0.3, 0.28, 0.28]} />
        <M color="#c3ccd4" />
      </mesh>
    </group>
  )
}

/** A screw press with a round of cheese under it. */
function CheesePress({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.05, 0.8, 0.85]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      {[-0.42, 0.42].map((x) => (
        <mesh key={x} position={[x, 1.05, 0]} castShadow>
          <boxGeometry args={[0.1, 0.6, 0.1]} />
          <M color={IRON} />
        </mesh>
      ))}
      <mesh position={[0, 1.35, 0]} castShadow>
        <boxGeometry args={[0.95, 0.1, 0.35]} />
        <M color={IRON} />
      </mesh>
      <mesh position={[0, inUse ? 0.98 : 1.15, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 0.3, 8]} />
        <M color={STEEL} />
      </mesh>
      <mesh position={[0, 0.9, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.28, 0.2, 16]} />
        <M color="#f0dfa8" />
      </mesh>
    </group>
  )
}

/** A trough with hay in it. */
function FeedBin() {
  return (
    <group>
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.55, 0.6, 0.62]} />
        <M color="#8a5b46" />
      </mesh>
      <mesh position={[0, 0.62, 0]} castShadow>
        <boxGeometry args={[1.4, 0.12, 0.46]} />
        <M color="#d8c46a" />
      </mesh>
      {[-0.62, 0.62].map((x) => (
        <mesh key={x} position={[x, 0.72, 0]} castShadow>
          <boxGeometry args={[0.12, 0.3, 0.6]} />
          <M color="#6f4b39" />
        </mesh>
      ))}
    </group>
  )
}

/** A thicknesser, with a board half fed through it. */
function PlanerBench({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 0.12, 0.75]} />
        <M color={STEEL} />
      </mesh>
      {[-0.68, 0.68].map((x) => (
        <mesh key={x} position={[x, 0.18, 0]} castShadow>
          <boxGeometry args={[0.14, 0.36, 0.55]} />
          <M color={IRON} />
        </mesh>
      ))}
      {/* the cutter head, hooded */}
      <mesh position={[0, 0.66, -0.05]} castShadow>
        <boxGeometry args={[0.75, 0.4, 0.5]} />
        <M color="#5a6068" />
      </mesh>
      <mesh position={[0.55, 0.5, 0.12]} castShadow>
        <boxGeometry args={[inUse ? 0.9 : 0.6, 0.05, 0.28]} />
        <M color="#d8b98c" />
      </mesh>
    </group>
  )
}

/** Open shelving with bricks laid out to dry. */
function DryingRack() {
  return (
    <group>
      {[-0.8, 0.8].map((x) => (
        <mesh key={x} position={[x, 0.65, 0]} castShadow>
          <boxGeometry args={[0.1, 1.3, 0.5]} />
          <M color="#6f4b39" />
        </mesh>
      ))}
      {[0.4, 0.85, 1.25].map((y) => (
        <group key={y}>
          <mesh position={[0, y, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.7, 0.07, 0.5]} />
            <M color="#8a5b46" />
          </mesh>
          {[-0.55, -0.18, 0.19, 0.56].map((x) => (
            <mesh key={x} position={[x, y + 0.09, 0]} castShadow>
              <boxGeometry args={[0.3, 0.11, 0.4]} />
              <M color="#b45f43" />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}

/** A pallet with a load strapped to it. */
function PalletStack() {
  return (
    <group>
      {[-0.3, 0, 0.3].map((z) => (
        <mesh key={z} position={[0, 0.07, z]} castShadow receiveShadow>
          <boxGeometry args={[1.1, 0.14, 0.16]} />
          <M color="#c9a178" />
        </mesh>
      ))}
      <mesh position={[0, 0.18, 0]} castShadow>
        <boxGeometry args={[1.1, 0.06, 0.9]} />
        <M color="#d8b98c" />
      </mesh>
      {[0.34, 0.62].map((y) => (
        <mesh key={y} position={[0, y, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.95, 0.26, 0.78]} />
          <M color="#b45f43" />
        </mesh>
      ))}
      <mesh position={[0, 0.48, 0]} castShadow>
        <boxGeometry args={[0.99, 0.05, 0.05]} />
        <M color={PALETTE.sunshine} />
      </mesh>
    </group>
  )
}

/** Bin shelving full of small parts. */
function PartsShelf() {
  const bins: Array<[number, number, string]> = [
    [-0.55, 0.5, PALETTE.softBlue],
    [-0.18, 0.5, PALETTE.coral],
    [0.19, 0.5, PALETTE.sunshine],
    [0.56, 0.5, '#9fc98f'],
    [-0.55, 0.95, PALETTE.coral],
    [-0.18, 0.95, PALETTE.sunshine],
    [0.19, 0.95, PALETTE.softBlue],
    [0.56, 0.95, '#9fc98f'],
  ]
  return (
    <group>
      <mesh position={[0, 0.75, -0.15]} castShadow receiveShadow>
        <boxGeometry args={[1.55, 1.5, 0.12]} />
        <M color="#5d6774" />
      </mesh>
      {[0.38, 0.83, 1.28].map((y) => (
        <mesh key={y} position={[0, y, 0.02]} castShadow>
          <boxGeometry args={[1.5, 0.05, 0.4]} />
          <M color={STEEL} />
        </mesh>
      ))}
      {bins.map(([x, y, color]) => (
        <mesh key={`${x}${y}`} position={[x, y + 0.09, 0.06]} castShadow>
          <boxGeometry args={[0.31, 0.18, 0.3]} />
          <M color={color} />
        </mesh>
      ))}
    </group>
  )
}

/** A teacher's desk: pedestal, blotter and a stack of exercise books. */
function MarkingDesk({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.35, 0.08, 0.65]} />
        <M color={PALETTE.woodWarm} />
      </mesh>
      <mesh position={[-0.42, 0.36, 0]} castShadow>
        <boxGeometry args={[0.46, 0.72, 0.6]} />
        <M color="#8a5b46" />
      </mesh>
      <mesh position={[0.58, 0.36, 0]} castShadow>
        <boxGeometry args={[0.1, 0.72, 0.55]} />
        <M color="#8a5b46" />
      </mesh>
      <mesh position={[0.1, 0.79, 0.02]} castShadow>
        <boxGeometry args={[0.5, 0.02, 0.38]} />
        <M color="#3f6d55" />
      </mesh>
      {/* the marking pile, shorter while it is being got through */}
      <mesh position={[0.42, 0.82, -0.14]} castShadow>
        <boxGeometry args={[0.28, inUse ? 0.08 : 0.16, 0.34]} />
        <M color="#f4f1ea" />
      </mesh>
    </group>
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
    // ── the trades ──
    case 'saw-bench':
      return <SawBench inUse={inUse} />
    case 'log-stack':
      return <LogStack />
    case 'lumber-rack':
      return <LumberRack />
    case 'brick-kiln':
      return <BrickKiln inUse={inUse} />
    case 'clay-press':
      return <ClayPress inUse={inUse} />
    case 'milking-stall':
      return <MilkingStall />
    case 'milk-churn':
      return <MilkChurn />
    case 'shop-shelf':
      return <ShopShelf />
    case 'shop-till':
      return <ShopTill inUse={inUse} />
    case 'repair-bay':
      return <RepairBay inUse={inUse} />
    case 'tool-board':
      return <ToolBoard />
    case 'blackboard':
      return <Blackboard inUse={inUse} />
    case 'exam-couch':
      return <ExamCouch />
    case 'medicine-cabinet':
      return <MedicineCabinet inUse={inUse} />
    case 'prep-station':
      return <PrepStation inUse={inUse} />
    case 'service-pass':
      return <ServicePass inUse={inUse} />
    case 'filing-cabinet':
      return <FilingCabinet inUse={inUse} />
    case 'case-board':
      return <CaseBoard />
    case 'hose-rack':
      return <HoseRack />
    case 'kit-locker':
      return <KitLocker inUse={inUse} />
    case 'pupil-desk':
      return <PupilDesk />
    case 'service-counter':
      return <ServiceCounter inUse={inUse} />
    case 'ledger-desk':
      return <LedgerDesk inUse={inUse} />
    case 'notice-board':
      return <NoticeBoard />
    case 'kitchen-range':
      return <KitchenRange inUse={inUse} />
    case 'wash-up-sink':
      return <WashUpSink inUse={inUse} />
    case 'radio-desk':
      return <RadioDesk inUse={inUse} />
    case 'evidence-locker':
      return <EvidenceLocker />
    case 'lab-bench':
      return <LabBench inUse={inUse} />
    case 'cheese-press':
      return <CheesePress inUse={inUse} />
    case 'feed-bin':
      return <FeedBin />
    case 'planer-bench':
      return <PlanerBench inUse={inUse} />
    case 'drying-rack':
      return <DryingRack />
    case 'pallet-stack':
      return <PalletStack />
    case 'parts-shelf':
      return <PartsShelf />
    case 'marking-desk':
      return <MarkingDesk inUse={inUse} />
    default:
      return (
        <mesh position={[0, 0.4, 0]} castShadow>
          <boxGeometry args={[0.6, 0.8, 0.6]} />
          <M color="#c06bd4" />
        </mesh>
      )
  }
}
