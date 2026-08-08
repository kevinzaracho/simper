import type { ThreeEvent } from '@react-three/fiber'
import { useMemo } from 'react'
import { LEVEL_HEIGHT, STAIR_RUN } from '@simper/core'
import type { BuildSnapshot, StairData, WallData } from '@simper/core'
import type * as THREE from 'three'
import { ART } from './artDirection'
import { gableGeometry } from './geometry'
import { PALETTE } from './palette'
import { surfaceMaterial } from './surface'
import { CUT_WALL_HEIGHT, DOWN_WALL_HEIGHT, FULL_WALL_HEIGHT } from './TownView'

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
/** The floor slab the walls stand on; the roof starts at `+ FULL_WALL_HEIGHT`. */
const WALL_BASE = 0.1

/**
 * The three wall modes, in the same metres the rest of the village uses.
 *
 * These used to be private numbers here (2.85 / 1.05 / 0.14) while `TownView`
 * used *fractions* of each building's own height, so "walls: cutaway" cut the
 * player's house to 1.05 m and left every other building in the village at its
 * full height with the roof taken off. Whatever these are, they must be what
 * the town uses — that is the whole of the owner's third complaint.
 */
const wallHeightFor = (mode: CutawayMode): number =>
  mode === 'full' ? FULL_WALL_HEIGHT : mode === 'cutaway' ? CUT_WALL_HEIGHT : DOWN_WALL_HEIGHT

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
  <primitive object={houseMaterial(color)} attach="material" />
)

/**
 * The player's own house, in the same materials as everybody else's.
 *
 * This file used to carry four different inline materials — 0.95 roughness on a
 * wall, 1 on a floor slab, 0.2 on a pane of glass with no gloss in it — none of
 * which was chosen against the numbers  was using for the *same*
 * surfaces two streets away. A player walking out of their front door should
 * not see the material response change.
 */
const houseMaterials = new Map<string, THREE.Material>()

function houseMaterial(color: string): THREE.Material {
  // the treatment belongs in the key for the same reason the colour does — it
  // decides what that colour comes out as, and whether the wall is Lambert or
  // standard, faceted or smooth
  const key = `${ART.name}|${color}`
  let found = houseMaterials.get(key)
  if (!found) {
    found = surfaceMaterial({ color })
    houseMaterials.set(key, found)
  }
  return found
}

interface WallProps {
  wall: WallData
  height: number
  onClick?: ((wall: WallData, e: ThreeEvent<MouseEvent>) => void) | undefined
}

function WallMesh({ wall, height, onClick }: WallProps) {
  const { edge, opening } = wall
  const baseY = edge.floor * LEVEL_HEIGHT + WALL_BASE
  const horizontal = edge.dir === 'h'
  const cx = horizontal ? edge.x + 0.5 : edge.x
  const cz = horizontal ? edge.z : edge.z + 0.5
  const len = SEG_LEN
  const color = WALL_COLORS[wall.covering] ?? PALETTE.wallCream
  const size = (l: number, h: number): [number, number, number] =>
    horizontal ? [l, h, WALL_T] : [WALL_T, h, l]
  /**
   * The same box with a thickness of its own.
   *
   * A pane of glass exactly as thick as its wall has its two big faces
   * *coplanar* with the wall's, and two coplanar faces fight for the pixel —
   * which is the vertical flicker the owner reported at every window. Glass is
   * a third of the wall now and centred in it, so it sits in a reveal.
   */
  const sizeT = (l: number, h: number, t: number): [number, number, number] =>
    horizontal ? [l, h, t] : [t, h, l]
  const offset = (d: number): [number, number, number] => (horizontal ? [d, 0, 0] : [0, 0, d])

  const handle = onClick ? (e: ThreeEvent<MouseEvent>) => onClick(wall, e) : undefined

  if (opening === 'door') {
    const postH = height
    const head = Math.min(2.1, height)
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
        {/* The leaf. A doorframe with nothing hanging in it is what the owner
            meant by "there are no doors": recessed into the wall so no face of
            it can ever be coplanar with the jambs beside it. */}
        {height > 1.6 && (
          <mesh position={[0, head / 2, 0]} castShadow>
            <boxGeometry args={sizeT(0.66, head - 0.06, 0.06)} />
            <Mat color="#8a5a3c" />
          </mesh>
        )}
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
              <boxGeometry args={sizeT(0.98, 1.1, 0.05)} />
              <meshStandardMaterial color="#bcdcec" transparent opacity={0.4} roughness={0.2} />
            </mesh>
            {/* the ledge, projecting past the plaster on both sides: without
                it a window reads as a painted panel rather than an opening */}
            <mesh position={[0, 0.95, 0]} castShadow receiveShadow>
              <boxGeometry args={sizeT(0.96, 0.08, WALL_T + 0.16)} />
              <Mat color="#e6dcc6" />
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
 * Corner posts, at the corners and nowhere else.
 *
 * Butt-jointed segments leave a WALL_T × WALL_T notch wherever two walls meet
 * at an angle — the gap the old 1.1-long segments papered over by overlapping.
 * A post fills it properly. Two things about this were wrong for a year and
 * both of them are the z-fighting the owner sees inside his own house:
 *
 * - **A post went on every endpoint**, including the twenty-odd where two
 *   collinear segments simply carry on. A post is 0.14 across and centred on
 *   the node, so it buried 7 cm of the segment either side of it and its two
 *   long faces were *exactly coplanar* with the wall's — a fighting strip
 *   every metre, along every wall in the house. A run of wall needs no post.
 * - **A post was exactly as thick as the wall.** Even at a real corner that
 *   leaves coplanar faces over the 7 cm it overlaps. It stands 1 cm proud now,
 *   which reads as a pilaster and cannot fight anything.
 */
const POST_T = WALL_T + 0.02

function WallPosts({ walls, height }: { walls: WallData[]; height: number }) {
  const nodes = new Map<string, { x: number; z: number; floor: number; dirs: Set<string> }>()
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
      const key = `${end.x}|${end.z}|${edge.floor}`
      const node = nodes.get(key) ?? { ...end, floor: edge.floor, dirs: new Set<string>() }
      node.dirs.add(edge.dir)
      nodes.set(key, node)
    }
  }
  return (
    <>
      {[...nodes.entries()]
        .filter(([, node]) => node.dirs.size > 1)
        .map(([key, node]) => (
          <mesh
            key={key}
            position={[node.x, node.floor * LEVEL_HEIGHT + WALL_BASE + height / 2, node.z]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[POST_T, height, POST_T]} />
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
  const spanX = maxX - minX
  const spanZ = maxZ - minZ
  const cx = (minX + maxX) / 2
  const cz = (minZ + maxZ) / 2
  /**
   * The top of the walls, and not a guess at it.
   *
   * This used to be `(topFloor + 1) * LEVEL_HEIGHT + 0.05` — 3.05 — while the
   * walls stood from 0.1 to 2.95. Ten centimetres of daylight all the way
   * round the house, which is the gap in the silhouette the owner drew.
   */
  const baseY = topFloor * LEVEL_HEIGHT + WALL_BASE + FULL_WALL_HEIGHT
  const EAVE = 0.35
  if (style === 'flat') {
    return (
      <mesh position={[cx, baseY + 0.09, cz]} castShadow>
        <boxGeometry args={[spanX + 2 * EAVE, 0.18, spanZ + 2 * EAVE]} />
        <Mat color={PALETTE.roofSlate} />
      </mesh>
    )
  }
  const ridgeAlongX = spanX >= spanZ
  const major = ridgeAlongX ? spanX : spanZ
  const minor = ridgeAlongX ? spanZ : spanX
  const roofH = Math.min(2.2, minor * 0.4)
  const run = minor / 2
  const slope = Math.hypot(run, roofH)
  // the pane runs from the ridge down past the wall line by the eaves, so the
  // roof lands *on* the wall rather than hovering over it
  const paneLen = slope + EAVE
  const angle = Math.atan2(roofH, run)
  return (
    <group position={[cx, baseY, cz]}>
      {[1, -1].map((side) => {
        const across = (side * paneLen * run) / (2 * slope)
        const y = roofH - (paneLen * roofH) / (2 * slope)
        return (
          <mesh
            key={side}
            position={ridgeAlongX ? [0, y, across] : [across, y, 0]}
            rotation-x={ridgeAlongX ? side * angle : 0}
            rotation-z={ridgeAlongX ? 0 : -side * angle}
            castShadow
          >
            <boxGeometry
              args={
                ridgeAlongX
                  ? [major + 2 * EAVE, 0.14, paneLen]
                  : [paneLen, 0.14, major + 2 * EAVE]
              }
            />
            <Mat color={PALETTE.roofCoral} />
          </mesh>
        )
      })}
      {/* The gable ends. Without them a pitched roof is a lid held up over two
          triangles of open air, and you look straight into the bedroom from
          either end of the house — 2.2 m of it here. */}
      <GableEnds ridgeAlongX={ridgeAlongX} major={major} minor={minor} rise={roofH} />
    </group>
  )
}

function GableEnds({
  ridgeAlongX,
  major,
  minor,
  rise,
}: {
  ridgeAlongX: boolean
  major: number
  minor: number
  rise: number
}) {
  const geometry = useMemo(() => gableGeometry(minor, rise, WALL_T), [minor, rise])
  return (
    <>
      {[1, -1].map((end) => (
        <mesh
          key={end}
          geometry={geometry}
          position={ridgeAlongX ? [(end * major) / 2, 0, 0] : [0, 0, (end * major) / 2]}
          rotation-y={ridgeAlongX ? Math.PI / 2 : 0}
          castShadow
          receiveShadow
        >
          <Mat color={PALETTE.wallCream} />
        </mesh>
      ))}
    </>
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
        const height = wall.edge.floor < activeFloor ? FULL_WALL_HEIGHT : wallHeight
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
      <WallPosts
        walls={snapshot.walls.filter((w) => w.edge.floor < activeFloor)}
        height={FULL_WALL_HEIGHT}
      />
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
              <primitive object={houseMaterial(color)} attach="material" />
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
            <primitive object={houseMaterial(color)} attach="material" />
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
