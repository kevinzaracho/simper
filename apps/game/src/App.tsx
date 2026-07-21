import { Canvas } from '@react-three/fiber'
import { CameraRig, LightingEffects, TestLotScene } from '@simper/renderer'
import { CameraToggle, DebugHud, TimeControls } from '@simper/ui'
import { SimDriver } from './SimDriver'
import { runtime } from './game'
import { useGameStore } from './store'

export function App() {
  const ticks = useGameStore((s) => s.ticks)
  const entityCount = useGameStore((s) => s.entityCount)
  const fps = useGameStore((s) => s.fps)
  const speed = useGameStore((s) => s.speed)
  const timeLabel = useGameStore((s) => s.timeLabel)
  const day = useGameStore((s) => s.day)
  const season = useGameStore((s) => s.season)
  const hourOfDay = useGameStore((s) => s.hourOfDay)
  const cameraMode = useGameStore((s) => s.cameraMode)
  const hudExpanded = useGameStore((s) => s.hudExpanded)
  const toggleHud = useGameStore((s) => s.toggleHud)
  const setSpeed = useGameStore((s) => s.setSpeed)
  const toggleCameraMode = useGameStore((s) => s.toggleCameraMode)

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Canvas shadows="percentage">
        <SimDriver />
        <CameraRig mode={cameraMode} />
        <TestLotScene hourOfDay={hourOfDay} treePoints={runtime.treePoints} />
        <LightingEffects />
      </Canvas>
      <DebugHud
        ticks={ticks}
        entityCount={entityCount}
        fps={fps}
        expanded={hudExpanded}
        onToggle={toggleHud}
      />
      <TimeControls
        speed={speed}
        onSpeedChange={setSpeed}
        timeLabel={timeLabel}
        day={day}
        season={season}
      />
      <CameraToggle mode={cameraMode} onToggle={toggleCameraMode} />
    </div>
  )
}
