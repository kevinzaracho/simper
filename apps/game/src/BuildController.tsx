import { LEVEL_HEIGHT } from '@simper/core'
import { BuildGrid } from '@simper/renderer'
import { useRef } from 'react'
import { useGameStore } from './store'

/**
 * Build-mode pointer surface at the active floor's height: drag to draft
 * walls/floor rects, click to place stairs or delete tiles.
 */
export function BuildController() {
  const buildTool = useGameStore((s) => s.buildTool)
  const activeFloor = useGameStore((s) => s.activeFloor)
  const wallDraft = useGameStore((s) => s.wallDraft)
  const setWallDraft = useGameStore((s) => s.setWallDraft)
  const commitDraft = useGameStore((s) => s.commitDraft)
  const buildClickAt = useGameStore((s) => s.buildClickAt)
  const dragStart = useRef<{ x: number; z: number } | null>(null)

  const planeY = activeFloor * LEVEL_HEIGHT + 0.05
  const draggable = buildTool === 'wall' || buildTool === 'floor'

  const snap = (x: number, z: number) => ({ x: Math.round(x), z: Math.round(z) })

  return (
    <>
      <BuildGrid activeFloor={activeFloor} />
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, planeY, 0]}
        onPointerDown={(e) => {
          if (!draggable) return
          e.stopPropagation()
          const p = snap(e.point.x, e.point.z)
          dragStart.current = p
          setWallDraft({ x1: p.x, z1: p.z, x2: p.x, z2: p.z })
        }}
        onPointerMove={(e) => {
          const start = dragStart.current
          if (!start) return
          const p = snap(e.point.x, e.point.z)
          if (buildTool === 'wall') {
            // axis-lock to the dominant direction
            if (Math.abs(p.x - start.x) >= Math.abs(p.z - start.z)) {
              setWallDraft({ x1: start.x, z1: start.z, x2: p.x, z2: start.z })
            } else {
              setWallDraft({ x1: start.x, z1: start.z, x2: start.x, z2: p.z })
            }
          } else {
            setWallDraft({ x1: start.x, z1: start.z, x2: p.x, z2: p.z })
          }
        }}
        onPointerUp={() => {
          if (!dragStart.current) return
          dragStart.current = null
          commitDraft()
        }}
        onClick={(e) => {
          if (draggable || e.delta > 5) return
          buildClickAt(e.point.x, e.point.z)
        }}
      >
        <planeGeometry args={[60, 60]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {wallDraft && <DraftPreview draft={wallDraft} tool={buildTool} y={planeY} />}
    </>
  )
}

function DraftPreview({
  draft,
  tool,
  y,
}: {
  draft: { x1: number; z1: number; x2: number; z2: number }
  tool: string
  y: number
}) {
  if (tool === 'wall') {
    const len = Math.max(Math.abs(draft.x2 - draft.x1), Math.abs(draft.z2 - draft.z1), 0.1)
    const cx = (draft.x1 + draft.x2) / 2
    const cz = (draft.z1 + draft.z2) / 2
    const horizontal = Math.abs(draft.x2 - draft.x1) >= Math.abs(draft.z2 - draft.z1)
    return (
      <mesh position={[cx, y + 0.6, cz]}>
        <boxGeometry args={horizontal ? [len, 1.2, 0.1] : [0.1, 1.2, len]} />
        <meshStandardMaterial color="#f4f2ec" transparent opacity={0.55} />
      </mesh>
    )
  }
  const w = Math.max(Math.abs(draft.x2 - draft.x1), 1)
  const d = Math.max(Math.abs(draft.z2 - draft.z1), 1)
  const cx = (Math.min(draft.x1, draft.x2) * 2 + w) / 2
  const cz = (Math.min(draft.z1, draft.z2) * 2 + d) / 2
  return (
    <mesh position={[cx, y + 0.03, cz]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[w, d]} />
      <meshStandardMaterial color="#8fd18c" transparent opacity={0.4} />
    </mesh>
  )
}
