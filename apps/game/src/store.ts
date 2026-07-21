import type { BuildSnapshot, GameSpeed, SimPose, StairData, WallData } from '@simper/core'
import { MAX_FLOOR } from '@simper/core'
import type { CameraMode, CutawayMode, RoofStyle } from '@simper/renderer'
import type { BuildTool, MoodletInfo, NeedInfo, QueueChip } from '@simper/ui'
import { create } from 'zustand'
import { rt } from './game'

export interface MenuState {
  objectEntity: number
  title: string
  options: Array<{ id: string; label: string }>
  x: number
  y: number
}

export interface WallDraft {
  x1: number
  z1: number
  x2: number
  z2: number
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

  buildMode: boolean
  buildTool: BuildTool
  activeFloor: number
  cutaway: CutawayMode
  roofStyle: RoofStyle
  wallCovering: string
  floorFinish: string
  buildSnapshot: BuildSnapshot | null
  wallDraft: WallDraft | null

  setReady: () => void
  createSim: (firstName: string, lastName: string) => void
  toggleHud: () => void
  setSpeed: (speed: GameSpeed) => void
  toggleCameraMode: () => void
  openMenu: (menu: MenuState) => void
  closeMenu: () => void
  pickInteraction: (interactionId: string) => void
  cancelAction: (id: number) => void
  clickGround: (x: number, z: number, y?: number) => void

  toggleBuildMode: () => void
  setBuildTool: (tool: BuildTool) => void
  changeFloor: (delta: 1 | -1) => void
  cycleCutaway: () => void
  cycleRoof: () => void
  setWallCovering: (id: string) => void
  setFloorFinish: (id: string) => void
  setWallDraft: (draft: WallDraft | null) => void
  commitDraft: () => void
  buildClickAt: (x: number, z: number) => void
  wallClicked: (wall: WallData) => void
  stairClicked: (stair: StairData) => void
}

function afterBuildEdit(
  set: (partial: Partial<GameUiState>) => void,
  buildMode: boolean,
): void {
  const runtime = rt()
  // While build mode is open the sim is paused, so the navmesh can wait: the
  // synchronous WASM rebuild would freeze the main thread mid-drag otherwise.
  if (!buildMode) runtime.scheduleNavRebuild()
  set({ buildSnapshot: runtime.build.snapshot() })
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

  buildMode: false,
  buildTool: 'wall',
  activeFloor: 0,
  cutaway: 'cutaway',
  roofStyle: 'gable',
  wallCovering: 'plaster',
  floorFinish: 'wood',
  buildSnapshot: null,
  wallDraft: null,

  setReady: () => set({ ready: true, buildSnapshot: rt().build.snapshot() }),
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
  clickGround: (x, z, y = 0) => {
    const runtime = rt()
    if (get().menu) {
      set({ menu: null })
      return
    }
    if (get().buildMode || runtime.player === null) return
    const snapped = runtime.nav.closestPoint({ x, z, y })
    if (snapped) runtime.simWorld.queueGoHere(runtime.player, snapped)
  },

  toggleBuildMode: () => {
    // entering build pauses the sim, Sims-style; leaving resumes x1
    const entering = !get().buildMode
    rt().loop.speed = entering ? 0 : 1
    if (!entering) rt().scheduleNavRebuild() // apply all build edits to routing
    set({ buildMode: entering, wallDraft: null, menu: null, speed: entering ? 0 : 1 })
  },
  setBuildTool: (tool) => set({ buildTool: tool, wallDraft: null }),
  changeFloor: (delta) =>
    set((s) => ({
      activeFloor: Math.max(0, Math.min(MAX_FLOOR, s.activeFloor + delta)),
      wallDraft: null,
    })),
  cycleCutaway: () =>
    set((s) => ({
      cutaway: s.cutaway === 'full' ? 'cutaway' : s.cutaway === 'cutaway' ? 'down' : 'full',
    })),
  cycleRoof: () =>
    set((s) => ({
      roofStyle: s.roofStyle === 'gable' ? 'flat' : s.roofStyle === 'flat' ? 'none' : 'gable',
    })),
  setWallCovering: (id) => set({ wallCovering: id }),
  setFloorFinish: (id) => set({ floorFinish: id }),
  setWallDraft: (draft) => set({ wallDraft: draft }),
  commitDraft: () => {
    const { wallDraft, buildTool, activeFloor, wallCovering } = get()
    if (!wallDraft) return
    const runtime = rt()
    if (buildTool === 'wall') {
      runtime.build.addWallRun(
        wallDraft.x1,
        wallDraft.z1,
        wallDraft.x2,
        wallDraft.z2,
        activeFloor,
        wallCovering,
      )
    } else if (buildTool === 'floor') {
      const [xa, xb] = wallDraft.x1 <= wallDraft.x2 ? [wallDraft.x1, wallDraft.x2] : [wallDraft.x2, wallDraft.x1]
      const [za, zb] = wallDraft.z1 <= wallDraft.z2 ? [wallDraft.z1, wallDraft.z2] : [wallDraft.z2, wallDraft.z1]
      for (let x = xa; x < Math.max(xb, xa + 1); x++) {
        for (let z = za; z < Math.max(zb, za + 1); z++) {
          runtime.build.setTile(activeFloor, x, z, get().floorFinish)
        }
      }
    }
    set({ wallDraft: null })
    afterBuildEdit(set, get().buildMode)
  },
  buildClickAt: (x, z) => {
    const { buildTool, activeFloor } = get()
    const runtime = rt()
    const tx = Math.floor(x)
    const tz = Math.floor(z)
    if (buildTool === 'stairs') {
      runtime.build.addStairs(tx, tz, 0, activeFloor)
      afterBuildEdit(set, get().buildMode)
    } else if (buildTool === 'delete') {
      if (runtime.build.clearTile(activeFloor, tx, tz)) afterBuildEdit(set, get().buildMode)
    }
  },
  wallClicked: (wall) => {
    const { buildMode, buildTool, wallCovering } = get()
    if (!buildMode) return
    const runtime = rt()
    if (buildTool === 'door' || buildTool === 'window') {
      if (runtime.build.setOpening(wall.edge, buildTool)) afterBuildEdit(set, get().buildMode)
    } else if (buildTool === 'delete') {
      if (runtime.build.removeWall(wall.edge)) afterBuildEdit(set, get().buildMode)
    } else if (buildTool === 'wall') {
      // repaint: clicking an existing wall with the wall tool applies the covering
      if (runtime.build.setCovering(wall.edge, wallCovering)) afterBuildEdit(set, get().buildMode)
    }
  },
  stairClicked: (stair) => {
    const { buildMode, buildTool } = get()
    if (!buildMode || buildTool !== 'delete') return
    if (rt().build.removeStairs(stair.id)) afterBuildEdit(set, get().buildMode)
  },
}))
