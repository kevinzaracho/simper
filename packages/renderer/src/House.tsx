import '@react-three/fiber'
import { PALETTE } from './palette'

/** Structural copies of content's lot types — renderer stays data-driven. */
export interface HouseDimsSpec {
  width: number
  depth: number
  height: number
  roofHeight: number
}

export interface WallBoxSpec {
  x: number
  z: number
  w: number
  d: number
  h: number
}

export interface HouseProps {
  house: HouseDimsSpec
  walls: WallBoxSpec[]
  /**
   * Sims-style cutaway: walls render at this height so the interior stays
   * playable. Full/Cutaway/Down modes arrive properly in M3.
   */
  cutawayHeight?: number
}

/** Data-driven house: slab + walls from the lot definition, cutaway by default. */
export function House({ house, walls, cutawayHeight = 1.05 }: HouseProps) {
  return (
    <group>
      {/* Slab */}
      <mesh position={[0, 0.04, 0]} receiveShadow>
        <boxGeometry args={[house.width + 0.4, 0.1, house.depth + 0.4]} />
        <meshStandardMaterial color="#d8d2c4" roughness={1} />
      </mesh>
      {/* Interior floor */}
      <mesh position={[0, 0.1, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[house.width - 0.1, house.depth - 0.1]} />
        <meshStandardMaterial color="#e2cba4" roughness={1} />
      </mesh>
      {walls.map((wall, i) => {
        const h = Math.min(wall.h, cutawayHeight)
        return (
          <mesh key={i} position={[wall.x, 0.1 + h / 2, wall.z]} castShadow receiveShadow>
            <boxGeometry args={[wall.w, h, wall.d]} />
            <meshStandardMaterial
              color={i % 2 === 0 ? PALETTE.wallCream : PALETTE.wallSage}
              roughness={0.95}
              flatShading
            />
          </mesh>
        )
      })}
      {/* Front door frame posts */}
      {[-0.62, 0.62].map((x) => (
        <mesh key={x} position={[x, 0.1 + cutawayHeight / 2, house.depth / 2]} castShadow>
          <boxGeometry args={[0.12, cutawayHeight, 0.24]} />
          <meshStandardMaterial color={PALETTE.woodWarm} roughness={0.95} flatShading />
        </mesh>
      ))}
    </group>
  )
}
