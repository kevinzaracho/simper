import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { Position } from '@simper/core'
import { Character, ObjectMesh } from '@simper/renderer'
import { useRef } from 'react'
import type * as THREE from 'three'
import { NPC_COLORS, rt } from './game'
import { useGameStore } from './store'

const damp = (a: number, b: number, dt: number, speed = 14) =>
  a + (b - a) * (1 - Math.exp(-speed * dt))

/** Shortest-arc angle interpolation so the sim doesn't spin the long way. */
const dampAngle = (a: number, b: number, dt: number) => {
  let diff = (b - a) % (Math.PI * 2)
  if (diff > Math.PI) diff -= Math.PI * 2
  if (diff < -Math.PI) diff += Math.PI * 2
  return a + diff * (1 - Math.exp(-12 * dt))
}

function SimView({
  entity,
  pose,
  colors,
  onClick,
}: {
  entity: number
  pose: Parameters<typeof Character>[0]['pose']
  colors?: Parameters<typeof Character>[0]['colors']
  onClick?: (e: ThreeEvent<MouseEvent>) => void
}) {
  const group = useRef<THREE.Group>(null)

  useFrame((_, dt) => {
    const g = group.current
    if (!g) return
    const pos = rt().simWorld.world.getComponent(entity, Position)
    if (!pos) return
    g.position.x = damp(g.position.x, pos.x, dt)
    g.position.y = damp(g.position.y, pos.y + 0.1, dt)
    g.position.z = damp(g.position.z, pos.z, dt)
    g.rotation.y = dampAngle(g.rotation.y, pos.facing, dt)
  })

  return (
    <group ref={group} onClick={onClick}>
      <Character pose={pose} colors={colors} />
    </group>
  )
}

/** Every awake sim on the lot: the player plus visiting neighbors. */
export function SimsView() {
  const sims = useGameStore((s) => s.sims)
  const buildMode = useGameStore((s) => s.buildMode)
  const buyMode = useGameStore((s) => s.buyMode)
  const openSocialMenu = useGameStore((s) => s.openSocialMenu)

  return (
    <>
      {sims.map((sim) => (
        <SimView
          key={sim.entity}
          entity={sim.entity}
          pose={sim.pose}
          colors={
            sim.criminal
              ? { skin: '#d8a878', shirt: '#3a3f4a', pants: '#23262d', hair: '#1a1c20' }
              : sim.isPlayer
                ? undefined
                : NPC_COLORS.get(sim.firstName)
          }
          onClick={
            sim.isPlayer || buildMode || buyMode
              ? undefined
              : (e) => {
                  e.stopPropagation()
                  if (e.delta > 5) return
                  openSocialMenu(sim.entity, e.nativeEvent.clientX, e.nativeEvent.clientY)
                }
          }
        />
      ))}
    </>
  )
}

/** All placed objects (live from the ECS); click opens interaction or sell menus. */
export function ObjectsView() {
  const placedObjects = useGameStore((s) => s.placedObjects)
  const openMenu = useGameStore((s) => s.openMenu)
  const openSellMenu = useGameStore((s) => s.openSellMenu)
  const created = useGameStore((s) => s.created)
  const buildMode = useGameStore((s) => s.buildMode)
  const buyMode = useGameStore((s) => s.buyMode)

  const selectedBuyItem = useGameStore((s) => s.selectedBuyItem)

  const handleClick = (entity: number, defId: string) => (e: ThreeEvent<MouseEvent>) => {
    if (!created || buildMode || e.delta > 5) return
    // while placing, clicks pass through to the placement plane behind
    if (buyMode && selectedBuyItem) return
    e.stopPropagation()
    if (buyMode) {
      openSellMenu(entity, e.nativeEvent.clientX, e.nativeEvent.clientY)
      return
    }
    const def = rt().simWorld.getDefinition(defId)
    if (!def || def.interactions.length === 0) return
    openMenu({
      objectEntity: entity,
      title: def.name,
      options: def.interactions.map((i) => ({ id: i.id, label: i.label })),
      x: e.nativeEvent.clientX,
      y: e.nativeEvent.clientY,
    })
  }

  return (
    <>
      {placedObjects.map((obj) => (
        <group
          key={obj.entity}
          position={[obj.x, 0.1 + obj.y, obj.z]}
          rotation-y={(obj.rotation * Math.PI) / 2}
          onClick={handleClick(obj.entity, obj.defId)}
        >
          <ObjectMesh defId={obj.meshId} tint={obj.tint} inUse={obj.inUse} />
        </group>
      ))}
    </>
  )
}

/** Buy-mode ghost: follows the pointer, green/red validity ring, click places. */
export function BuyController() {
  const selectedBuyItem = useGameStore((s) => s.selectedBuyItem)
  const buyGhost = useGameStore((s) => s.buyGhost)
  const moveBuyGhost = useGameStore((s) => s.moveBuyGhost)
  const placeBuy = useGameStore((s) => s.placeBuy)
  const def = selectedBuyItem ? rt().simWorld.getDefinition(selectedBuyItem) : null

  return (
    <>
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, 0.04, 0]}
        onPointerMove={(e) => moveBuyGhost(e.point.x, e.point.z)}
        onClick={(e) => {
          if (e.delta > 5) return
          e.stopPropagation()
          placeBuy()
        }}
      >
        <planeGeometry args={[60, 60]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {def && buyGhost && (
        <group
          position={[buyGhost.x, 0.1, buyGhost.z]}
          rotation-y={(buyGhost.rotation * Math.PI) / 2}
        >
          <ObjectMesh defId={def.meshId ?? def.id} tint={def.tint} />
          <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.5, 0.75, 24]} />
            <meshBasicMaterial
              color={buyGhost.valid ? '#8fd18c' : '#f08a75'}
              transparent
              opacity={0.85}
            />
          </mesh>
        </group>
      )}
    </>
  )
}

/** Invisible plane that turns ground clicks into go-here commands. */
export function GroundClickCatcher() {
  const clickGround = useGameStore((s) => s.clickGround)
  const buildMode = useGameStore((s) => s.buildMode)
  if (buildMode) return null
  return (
    <mesh
      rotation-x={-Math.PI / 2}
      // above the terrain AND its decals (dirt path at 0.012) so every ground
      // click lands here first
      position={[0, 0.03, 0]}
      onClick={(e) => {
        if (e.delta > 5) return
        clickGround(e.point.x, e.point.z)
      }}
    >
      <planeGeometry args={[90, 90]} />
      {/* opacity 0 (not visible=false): raycasting skips invisible materials */}
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  )
}
