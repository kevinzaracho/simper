import type { GameSpeed, SimPose } from '@simper/core'
import type { CameraMode } from '@simper/renderer'
import type { MoodletInfo, NeedInfo, QueueChip } from '@simper/ui'
import { create } from 'zustand'
import { rt } from './game'

export interface MenuState {
  objectEntity: number
  title: string
  options: Array<{ id: string; label: string }>
  x: number
  y: number
}

/**
 * The only bridge between the simulation world and React. SimDriver pushes
 * snapshots in; UI reads state and dispatches intents back through actions.
 */
interface GameUiState {
  ready: boolean
  created: boolean
  ticks: number
  fps: number
  speed: GameSpeed
  timeLabel: string
  day: number
  season: string
  hourOfDay: number
  cameraMode: CameraMode
  hudExpanded: boolean
  needs: NeedInfo[]
  mood: number
  moodlets: MoodletInfo[]
  queue: QueueChip[]
  playerPose: SimPose
  objectsInUse: Record<number, boolean>
  menu: MenuState | null

  setReady: () => void
  createSim: (firstName: string, lastName: string) => void
  toggleHud: () => void
  setSpeed: (speed: GameSpeed) => void
  toggleCameraMode: () => void
  openMenu: (menu: MenuState) => void
  closeMenu: () => void
  pickInteraction: (interactionId: string) => void
  cancelAction: (id: number) => void
  clickGround: (x: number, z: number) => void
}

export const useGameStore = create<GameUiState>()((set, get) => ({
  ready: false,
  created: false,
  ticks: 0,
  fps: 0,
  speed: 1,
  timeLabel: '08:00',
  day: 1,
  season: 'spring',
  hourOfDay: 8,
  cameraMode: 'perspective',
  hudExpanded: false,
  needs: [],
  mood: 50,
  moodlets: [],
  queue: [],
  playerPose: 'idle',
  objectsInUse: {},
  menu: null,

  setReady: () => set({ ready: true }),
  createSim: (firstName, lastName) => {
    rt().startSim(firstName, lastName)
    set({ created: true })
  },
  toggleHud: () => set((s) => ({ hudExpanded: !s.hudExpanded })),
  setSpeed: (speed) => {
    rt().loop.speed = speed
    set({ speed })
  },
  toggleCameraMode: () =>
    set((s) => ({ cameraMode: s.cameraMode === 'perspective' ? 'orthographic' : 'perspective' })),
  openMenu: (menu) => set({ menu }),
  closeMenu: () => set({ menu: null }),
  pickInteraction: (interactionId) => {
    const { menu } = get()
    const runtime = rt()
    if (!menu || runtime.player === null) return
    runtime.simWorld.queueInteraction(runtime.player, menu.objectEntity, interactionId)
    set({ menu: null })
  },
  cancelAction: (id) => {
    const runtime = rt()
    if (runtime.player === null) return
    runtime.simWorld.cancelAction(runtime.player, id)
  },
  clickGround: (x, z) => {
    const runtime = rt()
    if (get().menu) {
      set({ menu: null })
      return
    }
    if (runtime.player === null) return
    const snapped = runtime.nav.closestPoint({ x, z })
    if (snapped) runtime.simWorld.queueGoHere(runtime.player, snapped)
  },
}))
