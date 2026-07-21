import { useFrame } from '@react-three/fiber'
import { Moodlets, NEED_IDS, WorldObject } from '@simper/core'
import type { Entity } from '@simper/core'
import type { MoodletInfo, QueueChip } from '@simper/ui'
import { useRef } from 'react'
import { cameraHolder } from './cameraHolder'
import { MOODLET_LABELS, NEED_LABELS, rt } from './game'
import { useGameStore } from './store'

const SYNC_INTERVAL = 0.15

function moodletInfos(player: Entity): MoodletInfo[] {
  const moodlets = rt().simWorld.world.getComponent(player, Moodlets)
  return (moodlets?.active ?? []).map((m) => ({
    id: m.defId,
    label: MOODLET_LABELS.get(m.defId) ?? m.defId,
    weight: m.weight,
  }))
}

/**
 * Lives inside the Canvas: advances the fixed-timestep loop every frame and
 * throttles state snapshots into the Zustand bridge.
 */
export function SimDriver() {
  const fpsEma = useRef(60)
  const sinceSync = useRef(0)
  const lastBuildVersion = useRef(-1)

  useFrame((state, delta) => {
    cameraHolder.camera = state.camera
    cameraHolder.size = { width: state.size.width, height: state.size.height }
    const runtime = rt()
    runtime.loop.advance(delta)
    if (delta > 0) fpsEma.current = fpsEma.current * 0.92 + (1 / delta) * 0.08
    sinceSync.current += delta
    if (sinceSync.current < SYNC_INTERVAL) return
    sinceSync.current = 0

    const { simWorld, player } = runtime
    if (runtime.build.version !== lastBuildVersion.current) {
      lastBuildVersion.current = runtime.build.version
      useGameStore.setState({ buildSnapshot: runtime.build.snapshot() })
    }
    const objectsInUse: Record<number, boolean> = {}
    for (const [entity, object] of simWorld.world.query(WorldObject)) {
      objectsInUse[entity] = object.inUseBy !== null
    }

    const base = {
      ticks: simWorld.world.tickCount,
      timeLabel: simWorld.clock.timeLabel,
      day: simWorld.clock.day,
      season: simWorld.clock.season,
      hourOfDay: simWorld.clock.hourOfDay,
      fps: Math.round(fpsEma.current),
      objectsInUse,
    }

    if (player === null) {
      useGameStore.setState(base)
      return
    }

    const needsData = simWorld.getNeeds(player)
    const queueData = simWorld.getQueue(player)
    const queue: QueueChip[] = []
    if (queueData?.current) {
      queue.push({
        id: queueData.current.id,
        label: simWorld.labelFor(queueData.current),
        phase: queueData.current.phase,
      })
    }
    for (const action of queueData?.queue ?? []) {
      queue.push({ id: action.id, label: simWorld.labelFor(action), phase: 'queued' })
    }

    useGameStore.setState({
      ...base,
      needs: needsData
        ? NEED_IDS.map((id) => ({ id, label: NEED_LABELS[id], value: needsData[id] }))
        : [],
      mood: simWorld.getMood(player),
      moodlets: moodletInfos(player),
      queue,
      playerPose: simWorld.getPose(player),
    })
  })

  return null
}
