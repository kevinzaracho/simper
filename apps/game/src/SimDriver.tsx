import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { runtime } from './game'
import { useGameStore } from './store'

const SYNC_INTERVAL = 0.15

/**
 * Lives inside the Canvas: advances the fixed-timestep loop every frame and
 * throttles state snapshots into the Zustand bridge.
 */
export function SimDriver() {
  const fpsEma = useRef(60)
  const sinceSync = useRef(0)

  useFrame((_, delta) => {
    runtime.loop.advance(delta)
    if (delta > 0) fpsEma.current = fpsEma.current * 0.92 + (1 / delta) * 0.08
    sinceSync.current += delta
    if (sinceSync.current < SYNC_INTERVAL) return
    sinceSync.current = 0
    useGameStore.setState({
      ticks: runtime.world.tickCount,
      entityCount: runtime.world.entityCount,
      timeLabel: runtime.clock.timeLabel,
      day: runtime.clock.day,
      season: runtime.clock.season,
      hourOfDay: runtime.clock.hourOfDay,
      fps: Math.round(fpsEma.current),
    })
  })

  return null
}
