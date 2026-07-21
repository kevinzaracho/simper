import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { Position } from '@simper/core'
import { Character, ObjectMesh } from '@simper/renderer'
import { useRef } from 'react'
import type * as THREE from 'three'
import { rt } from './game'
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

/** Follows the player entity's ECS position each frame (no React re-renders). */
export function CharacterView() {
  const group = useRef<THREE.Group>(null)
  const pose = useGameStore((s) => s.playerPose)

  useFrame((_, dt) => {
    const runtime = rt()
    const g = group.current
    if (!g || runtime.player === null) return
    const pos = runtime.simWorld.world.getComponent(runtime.player, Position)
    if (!pos) return
    g.position.x = damp(g.position.x, pos.x, dt)
    g.position.y = damp(g.position.y, pos.y + 0.1, dt)
    g.position.z = damp(g.position.z, pos.z, dt)
    g.rotation.y = dampAngle(g.rotation.y, pos.facing, dt)
  })

  return (
    <group ref={group} position={[rt().lot.spawn.x, 0, rt().lot.spawn.z]}>
      <Character pose={pose} />
    </group>
  )
}

/** All placed lot objects; click opens the interaction menu. */
export function ObjectsView() {
  const objectsInUse = useGameStore((s) => s.objectsInUse)
  const openMenu = useGameStore((s) => s.openMenu)
  const created = useGameStore((s) => s.created)

  const buildMode = useGameStore((s) => s.buildMode)

  const handleClick = (entity: number, defId: string) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (!created || buildMode || e.delta > 5) return
    const def = rt().simWorld.getDefinition(defId)
    if (!def) return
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
      {rt().objects.map(({ entity, placement }) => (
        <group
          key={entity}
          position={[placement.x, 0.1, placement.z]}
          rotation-y={(placement.rotation * Math.PI) / 2}
          onClick={handleClick(entity, placement.defId)}
        >
          <ObjectMesh defId={placement.defId} inUse={objectsInUse[entity] ?? false} />
        </group>
      ))}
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
