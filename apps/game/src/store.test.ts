import { describe, expect, it } from 'vitest'
import { useGameStore } from './store'

describe('game store', () => {
  it('toggles the debug HUD', () => {
    expect(useGameStore.getState().hudExpanded).toBe(false)
    useGameStore.getState().toggleHud()
    expect(useGameStore.getState().hudExpanded).toBe(true)
    useGameStore.getState().toggleHud()
    expect(useGameStore.getState().hudExpanded).toBe(false)
  })
})
