import { Canvas } from '@react-three/fiber'
import { CameraRig, House, LightingEffects, LotScene } from '@simper/renderer'
import {
  ActionQueueBar,
  CameraToggle,
  CreationScreen,
  DebugHud,
  InteractionMenu,
  NeedsPanel,
  TimeControls,
} from '@simper/ui'
import { useEffect, useState } from 'react'
import type { WebGLRenderer } from 'three'
import { SimDriver } from './SimDriver'
import { loadRuntime, rt } from './game'
import { useGameStore } from './store'
import { CharacterView, GroundClickCatcher, ObjectsView } from './views'

/** Software GL (headless CI) can't afford the postprocessing chain. */
function isSoftwareRenderer(gl: WebGLRenderer): boolean {
  try {
    const ctx = gl.getContext()
    const info = ctx.getExtension('WEBGL_debug_renderer_info')
    const name = info ? String(ctx.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
    return /swiftshader|llvmpipe|software/i.test(name)
  } catch {
    return false
  }
}

export function App() {
  const ready = useGameStore((s) => s.ready)
  const setReady = useGameStore((s) => s.setReady)

  useEffect(() => {
    let cancelled = false
    void loadRuntime().then(() => {
      if (!cancelled) setReady()
    })
    return () => {
      cancelled = true
    }
  }, [setReady])

  if (!ready) {
    return (
      <div
        data-testid="loading-screen"
        style={{
          position: 'fixed',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#1b2440',
          color: '#f4f2ec',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        }}
      >
        building the neighborhood…
      </div>
    )
  }

  return <Game />
}

function Game() {
  const [effectsOn, setEffectsOn] = useState(true)
  const created = useGameStore((s) => s.created)
  const ticks = useGameStore((s) => s.ticks)
  const fps = useGameStore((s) => s.fps)
  const speed = useGameStore((s) => s.speed)
  const timeLabel = useGameStore((s) => s.timeLabel)
  const day = useGameStore((s) => s.day)
  const season = useGameStore((s) => s.season)
  const hourOfDay = useGameStore((s) => s.hourOfDay)
  const cameraMode = useGameStore((s) => s.cameraMode)
  const hudExpanded = useGameStore((s) => s.hudExpanded)
  const needs = useGameStore((s) => s.needs)
  const mood = useGameStore((s) => s.mood)
  const moodlets = useGameStore((s) => s.moodlets)
  const queue = useGameStore((s) => s.queue)
  const menu = useGameStore((s) => s.menu)
  const createSim = useGameStore((s) => s.createSim)
  const toggleHud = useGameStore((s) => s.toggleHud)
  const setSpeed = useGameStore((s) => s.setSpeed)
  const toggleCameraMode = useGameStore((s) => s.toggleCameraMode)
  const pickInteraction = useGameStore((s) => s.pickInteraction)
  const cancelAction = useGameStore((s) => s.cancelAction)
  const closeMenu = useGameStore((s) => s.closeMenu)

  const runtime = rt()

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Canvas
        shadows="percentage"
        onCreated={({ gl }) => {
          if (isSoftwareRenderer(gl)) setEffectsOn(false)
        }}
      >
        <SimDriver />
        <CameraRig mode={cameraMode} />
        <LotScene hourOfDay={hourOfDay} treePoints={runtime.treePoints}>
          <House house={runtime.lot.house} walls={runtime.lot.walls} />
          <ObjectsView />
          <GroundClickCatcher />
          {created && <CharacterView />}
        </LotScene>
        {effectsOn && <LightingEffects />}
      </Canvas>

      {!created && <CreationScreen onCreate={createSim} />}

      {created && <NeedsPanel needs={needs} mood={mood} moodlets={moodlets} />}
      {created && <ActionQueueBar actions={queue} onCancel={cancelAction} />}
      <TimeControls
        speed={speed}
        onSpeedChange={setSpeed}
        timeLabel={timeLabel}
        day={day}
        season={season}
      />
      <DebugHud
        ticks={ticks}
        entityCount={runtime.simWorld.world.entityCount}
        fps={fps}
        expanded={hudExpanded}
        onToggle={toggleHud}
      />
      <CameraToggle mode={cameraMode} onToggle={toggleCameraMode} />
      {menu && (
        <InteractionMenu
          title={menu.title}
          options={menu.options}
          x={menu.x}
          y={menu.y}
          onPick={pickInteraction}
          onClose={closeMenu}
        />
      )}
    </div>
  )
}
