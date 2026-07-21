import { create } from 'zustand'

/**
 * The only bridge between the simulation world and React. Systems push
 * snapshots in; UI reads and dispatches intents back through actions.
 */
interface GameUiState {
  ticks: number
  entityCount: number
  hudExpanded: boolean
  toggleHud: () => void
}

export const useGameStore = create<GameUiState>()((set) => ({
  ticks: 0,
  entityCount: 0,
  hudExpanded: false,
  toggleHud: () => set((s) => ({ hudExpanded: !s.hudExpanded })),
}))
