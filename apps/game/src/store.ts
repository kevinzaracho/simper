import type { GameSpeed } from '@simper/core'
import type { CameraMode } from '@simper/renderer'
import { create } from 'zustand'
import { runtime } from './game'

/**
 * The only bridge between the simulation world and React. SimDriver pushes
 * snapshots in every ~150ms; UI reads state and dispatches intents back.
 */
interface GameUiState {
  ticks: number
  entityCount: number
  fps: number
  speed: GameSpeed
  timeLabel: string
  day: number
  season: string
  hourOfDay: number
  cameraMode: CameraMode
  hudExpanded: boolean
  toggleHud: () => void
  setSpeed: (speed: GameSpeed) => void
  toggleCameraMode: () => void
}

export const useGameStore = create<GameUiState>()((set) => ({
  ticks: 0,
  entityCount: 0,
  fps: 0,
  speed: 1,
  timeLabel: runtime.clock.timeLabel,
  day: runtime.clock.day,
  season: runtime.clock.season,
  hourOfDay: runtime.clock.hourOfDay,
  cameraMode: 'perspective',
  hudExpanded: false,
  toggleHud: () => set((s) => ({ hudExpanded: !s.hudExpanded })),
  setSpeed: (speed) => {
    runtime.loop.speed = speed
    set({ speed })
  },
  toggleCameraMode: () =>
    set((s) => ({ cameraMode: s.cameraMode === 'perspective' ? 'orthographic' : 'perspective' })),
}))
