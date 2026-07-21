import { OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { BootstrapScene, PALETTE } from '@simper/renderer'
import { DebugHud } from '@simper/ui'
import { useEffect } from 'react'
import { startGame } from './game'
import { useGameStore } from './store'

export function App() {
  useEffect(() => startGame(), [])
  const ticks = useGameStore((s) => s.ticks)
  const entityCount = useGameStore((s) => s.entityCount)
  const hudExpanded = useGameStore((s) => s.hudExpanded)
  const toggleHud = useGameStore((s) => s.toggleHud)

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Canvas
        shadows="percentage"
        camera={{ position: [10, 9, 10], fov: 45 }}
        style={{ background: PALETTE.sky }}
      >
        <BootstrapScene />
        <OrbitControls makeDefault target={[0, 0.5, 0]} />
      </Canvas>
      <DebugHud
        ticks={ticks}
        entityCount={entityCount}
        expanded={hudExpanded}
        onToggle={toggleHud}
      />
    </div>
  )
}
