import type { ThreeEvent } from '@react-three/fiber'
import { LEVEL_HEIGHT, STAIR_RUN } from '@simper/core'
import type { BuildSnapshot, StairData, WallData } from '@simper/core'
import { PALETTE } from './palette'

export type CutawayMode = 'full' | 'cutaway' | 'down'

const WALL_COLORS: Record<string, string> = {
  plaster: PALETTE.wallCream,
  sage: PALETTE.wallSage,
  white: '#f2efe8',
  coral: PALETTE.salmon,
}

const FLOOR_COLORS: Record<string, string> = {
  wood: '#e2cba4',
  tile: '#d8e2e4',
  carpet: '#d9b8c4',
  concrete: '#c9c8c0',
}

const WALL_T = 0.14
const wallHeightFor = (mode: CutawayMode): number =>
  mode === 'full' ? 2.85 : mode === 'cutaway' ? 1.05 : 0.14

/**
 * Wall segments are exactly one grid cell long.
 *
 * They used to be 1.1 on a 1.0 grid, so every neighbouring pair overlapped by
 * 10 cm — two coplanar boxes fighting for the same pixels, which is the flicker
 * you saw along walls and around every door and window. Butt-jointed segments
 * only ever touch face-to-face, and a coincident pair of faces is a backface
 * from either side, so nothing z-fights. Corners are closed by explicit posts
 * (see `WallPosts`) instead of by overlapping the segments.
 */
const SEG_LEN = 1

const Mat = ({ color }: { color: string }) => (
  <meshStandardMaterial color={color} roughness={0.95} flatShading />
)

interface WallProps {
  wall: WallData
  height: number
  onClick?: ((wall: WallData, e: ThreeEvent<MouseEvent>) => void) | undefined
}

function WallMesh({ wall, height, onClick }: WallProps) {
  const { edge, opening } = wall
  const baseY = edge.floor * LEVEL_HEIGHT + 0.1
  const horizontal = edge.dir === 'h'
  const cx = horizontal ? edge.x + 0.5 : edge.x
  const cz = horizontal ? edge.z : edge.z + 0.5
  const len = SEG_LEN
  const color = WALL_COLORS[wall.covering] ?? PALETTE.wallCream
  const size = (l: number, h: number): [number, number, number] =>
    horizontal ? [l, h, WALL_T] : [WALL_T, h, l]
  const offset = (d: number): [number, number, number] => (horizontal ? [d, 0, 0] : [0, 0, d])

  const handle = onClick ? (e: ThreeEvent<MouseEvent>) => onClick(wall, e) : undefined

  if (opening === 'door') {
    const postH = height
    return (
      <group position={[cx, baseY, cz]} onClick={handle}>
        {[-0.42, 0.42].map((d) => {
          const o = offset(d)
          return (
            <mesh key={d} position={[o[0], postH / 2, o[2]]} castShadow>
              <boxGeometry args={size(0.16, postH)} />
              <Mat color={PALETTE.woodWarm} />
            </mesh>
          )
        })}
        {height > 2.2 && (
          <mesh position={[0, 2.1 + (height - 2.1) / 2, 0]} castShadow>
            <boxGeometry args={size(len, height - 2.1)} />
            <Mat color={color} />
          </mesh>
        )}
      </group>
    )
  }

  if (opening === 'window') {
    const sillH = Math.min(0.95, height)
    return (
      <group position={[cx, baseY, cz]} onClick={handle}>
        <mesh position={[0, sillH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={size(len, sillH)} />
          <Mat color={color} />
        </mesh>
        {height > 2.2 && (
          <>
            <mesh position={[0, 0.95 + 0.55, 0]}>
              <boxGeometry args={size(0.98, 1.1)} />
              <meshStandardMaterial color="#bcdcec" transparent opacity={0.4} roughness={0.2} />
            </mesh>
            <mesh position={[0, 2.05 + (height - 2.05) / 2, 0]} castShadow>
              <boxGeometry args={size(len, height - 2.05)} />
              <Mat color={color} />
            </mesh>
          </>
        )}
      </group>
    )
  }

  return (
    <group position={[cx, baseY, cz]} onClick={handle}>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={size(len, height)} />
        <Mat color={color} />
      </mesh>
    </group>
  )
}

/**
 * Corner posts at every wall endpoint.
 *
 * Butt-jointed segments leave a WALL_T × WALL_T notch wherever two walls meet
 * at an angle — the gap the old 1.1-long segments papered over by overlapping.
 * Posts fill it properly. Endpoints are de-duplicated through a Set: two posts
 * stacked in the same place would be coincident geometry, i.e. exactly the
 * z-fighting we are getting rid of.
 */
function WallPosts({ walls, height }: { walls: WallData[]; height: number }) {
  const nodes = new Map<string, { x: number; z: number; floor: number }>()
  for (const { edge } of walls) {
    const ends =
      edge.dir === 'h'
        ? [
            { x: edge.x, z: edge.z },
            { x: edge.x + 1, z: edge.z },
          ]
        : [
            { x: edge.x, z: edge.z },
            { x: edge.x, z: edge.z + 1 },
          ]
    for (const end of ends) {
      nodes.set(`${end.x}|${end.z}|${edge.floor}`, { ...end, floor: edge.floor })
    }
  }
  return (
    <>
      {[...nodes.entries()].map(([key, node]) => (
        <mesh
          key={key}
          position={[node.x, node.floor * LEVEL_HEIGHT + 0.1 + height / 2, node.z]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[WALL_T, height, WALL_T]} />
          <Mat color={PALETTE.wallCream} />
        </mesh>
      ))}
    </>
  )
}

function StairMesh({
  stair,
  onClick,
}: {
  stair: StairData
  onClick?: ((stair: StairData, e: ThreeEvent<MouseEvent>) => void) | undefined
}) {
  const dir = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ][stair.rotation % 4] as [number, number]
  const steps = 12
  const rise = LEVEL_HEIGHT / steps
  const depth = STAIR_RUN / steps
  const startX = stair.x + 0.5 - (dir[0] * 1) / 2
  const startZ = stair.z + 0.5 - (dir[1] * 1) / 2
  const boxes = []
  for (let i = 0; i < steps; i++) {
    const along = (i + 0.5) * depth
    boxes.push({
      x: startX + dir[0] * along,
      z: startZ + dir[1] * along,
      // solid step: box rises from the floor to its tread height
      y: 0.1 + stair.floor * LEVEL_HEIGHT + ((i + 1) * rise) / 2,
      i,
    })
  }
  const sizeFor = (i: number): [number, number, number] =>
    dir[0] === 0 ? [0.98, (i + 1) * rise, depth] : [depth, (i + 1) * rise, 0.98]
  return (
    <group onClick={onClick ? (e) => onClick(stair, e) : undefined}>
      {boxes.map((b) => (
        <mesh key={b.i} position={[b.x, b.y, b.z]} castShadow receiveShadow>
          <boxGeometry args={sizeFor(b.i)} />
          <Mat color={b.i % 2 === 0 ? PALETTE.woodWarm : '#b8804f'} />
        </mesh>
      ))}
    </group>
  )
}

export type RoofStyle = 'gable' | 'flat' | 'none'

export interface BuildViewProps {
  snapshot: BuildSnapshot
  cutaway: CutawayMode
  activeFloor: number
  /** Roof over the top floor; only drawn in `full` cutaway. */
  roof?: RoofStyle
  onWallClick?: (wall: WallData, e: ThreeEvent<MouseEvent>) => void
  onStairClick?: (stair: StairData, e: ThreeEvent<MouseEvent>) => void
  /** Upper-slab clicks (go-here / floor painting live on the app side). */
  onSlabClick?: (point: { x: number; y: number; z: number }, e: ThreeEvent<MouseEvent>) => void
}

/** Union-find clustering of walls into connected buildings via shared corners. */
function wallClusters(walls: WallData[]): WallData[][] {
  const parent = new Map<string, string>()
  const find = (a: string): string => {
    let root = a
    while (parent.get(root) !== root) root = parent.get(root) ?? root
    parent.set(a, root)
    return root
  }
  const union = (a: string, b: string) => {
    for (const n of [a, b]) if (!parent.has(n)) parent.set(n, n)
    parent.set(find(a), find(b))
  }
  const nodes = (w: WallData): [string, string] =>
    w.edge.dir === 'h'
      ? [`${w.edge.x}|${w.edge.z}`, `${w.edge.x + 1}|${w.edge.z}`]
      : [`${w.edge.x}|${w.edge.z}`, `${w.edge.x}|${w.edge.z + 1}`]
  for (const w of walls) union(...nodes(w))
  const clusters = new Map<string, WallData[]>()
  for (const w of walls) {
    const root = find(nodes(w)[0])
    const list = clusters.get(root) ?? []
    list.push(w)
    clusters.set(root, list)
  }
  return [...clusters.values()]
}

function AutoRoof({ snapshot, style }: { snapshot: BuildSnapshot; style: RoofStyle }) {
  if (style === 'none') return null
  const topFloor = Math.max(0, ...snapshot.walls.map((w) => w.edge.floor))
  const walls = snapshot.walls.filter((w) => w.edge.floor === topFloor)
  if (walls.length === 0) return null
  return (
    <>
      {wallClusters(walls)
        // fences and fragments don't get roofs
        .filter((cluster) => cluster.length >= 8)
        .map((cluster, i) => (
          <ClusterRoof key={i} walls={cluster} topFloor={topFloor} style={style} />
        ))}
    </>
  )
}

function ClusterRoof({
  walls,
  topFloor,
  style,
}: {
  walls: WallData[]
  topFloor: number
  style: RoofStyle
}) {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const w of walls) {
    minX = Math.min(minX, w.edge.x)
    maxX = Math.max(maxX, w.edge.x + (w.edge.dir === 'h' ? 1 : 0))
    minZ = Math.min(minZ, w.edge.z)
    maxZ = Math.max(maxZ, w.edge.z + (w.edge.dir === 'v' ? 1 : 0))
  }
  const width = maxX - minX + 0.6
  const depth = maxZ - minZ + 0.6
  const cx = (minX + maxX) / 2
  const cz = (minZ + maxZ) / 2
  const baseY = (topFloor + 1) * LEVEL_HEIGHT + 0.05
  if (style === 'flat') {
    return (
      <mesh position={[cx, baseY + 0.09, cz]} castShadow>
        <boxGeometry args={[width, 0.18, depth]} />
        <Mat color={PALETTE.roofSlate} />
      </mesh>
    )
  }
  const roofH = Math.min(2.2, depth * 0.4)
  const slopeLen = Math.hypot(depth / 2, roofH)
  const angle = Math.atan2(roofH, depth / 2)
  return (
    <group position={[cx, baseY, cz]}>
      {[1, -1].map((side) => (
        <mesh
          key={side}
          position={[0, roofH / 2, (side * depth) / 4]}
          rotation-x={side * angle}
          castShadow
        >
          <boxGeometry args={[width, 0.14, slopeLen]} />
          <Mat color={PALETTE.roofCoral} />
        </mesh>
      ))}
    </group>
  )
}

/** Renders the whole BuildState: walls, floor tiles, slabs, stairs, roof. */
export function BuildView({
  snapshot,
  cutaway,
  activeFloor,
  roof = 'gable',
  onWallClick,
  onStairClick,
  onSlabClick,
}: BuildViewProps) {
  const wallHeight = wallHeightFor(cutaway)
  const topBuiltFloor = Math.max(
    0,
    ...snapshot.walls.map((w) => w.edge.floor),
    ...snapshot.tiles.map((t) => t.floor),
  )
  return (
    // Named because an unattributed mesh is an unmeasured mesh: the player's
    // own house is the largest single group in the scene after the village
    // itself, and for three sessions it sat in `getRenderStats` under
    // `unlabelled` along with the trees and the lot.
    <group name="build">
      {snapshot.walls.map((wall) => {
        if (wall.edge.floor > activeFloor) return null
        const height = wall.edge.floor < activeFloor ? 2.85 : wallHeight
        return (
          <WallMesh
            key={`${wall.edge.floor}|${wall.edge.dir}|${wall.edge.x}|${wall.edge.z}`}
            wall={wall}
            height={height}
            onClick={onWallClick}
          />
        )
      })}
      {/* posts close the corners the butt-jointed segments leave open */}
      <WallPosts
        walls={snapshot.walls.filter((w) => w.edge.floor === activeFloor)}
        height={wallHeight}
      />
      <WallPosts walls={snapshot.walls.filter((w) => w.edge.floor < activeFloor)} height={2.85} />
      {snapshot.tiles.map((tile) => {
        if (tile.floor > activeFloor) return null
        const color = FLOOR_COLORS[tile.finish] ?? '#e2cba4'
        if (tile.floor === 0) {
          return (
            <mesh
              key={`t0|${tile.x}|${tile.z}`}
              position={[tile.x + 0.5, 0.06, tile.z + 0.5]}
              rotation-x={-Math.PI / 2}
              receiveShadow
            >
              <planeGeometry args={[1, 1]} />
              <meshStandardMaterial color={color} roughness={1} />
            </mesh>
          )
        }
        const y = tile.floor * LEVEL_HEIGHT
        return (
          <mesh
            key={`t${tile.floor}|${tile.x}|${tile.z}`}
            position={[tile.x + 0.5, y - 0.06, tile.z + 0.5]}
            castShadow
            receiveShadow
            onClick={
              onSlabClick
                ? (e) => {
                    // without this the ray continues to the ground catcher and
                    // queues a second go-here that walks the sim back down
                    e.stopPropagation()
                    onSlabClick({ x: e.point.x, y, z: e.point.z }, e)
                  }
                : undefined
            }
          >
            <boxGeometry args={[1, 0.12, 1]} />
            <meshStandardMaterial color={color} roughness={1} />
          </mesh>
        )
      })}
      {snapshot.stairs.map((stair) =>
        stair.floor + 1 > activeFloor ? null : (
          <StairMesh key={stair.id} stair={stair} onClick={onStairClick} />
        ),
      )}
      {cutaway === 'full' && activeFloor >= topBuiltFloor && (
        <AutoRoof snapshot={snapshot} style={roof} />
      )}
    </group>
  )
}

/** Build-mode tile grid at the active floor height. */
export function BuildGrid({ activeFloor, size = 60 }: { activeFloor: number; size?: number }) {
  return (
    <gridHelper
      args={[size, size, '#ffffff', '#ffffff']}
      position={[0, activeFloor * LEVEL_HEIGHT + 0.12, 0]}
    >
      <lineBasicMaterial transparent opacity={0.22} color="#ffffff" />
    </gridHelper>
  )
}
