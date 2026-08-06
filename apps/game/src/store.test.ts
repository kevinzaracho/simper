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

  /**
   * The five right-hand panels share one corner, and for three of them nothing
   * closed anything: opening the agenda drew it on top of the relationships
   * list. GOTCHAS had asked for the exclusivity to be extended every time a
   * panel was added, and it never was — so there is one value now instead of
   * five booleans that have to agree.
   */
  describe('the right dock holds one panel', () => {
    it('closes whatever was open when another opens, and toggles itself shut', () => {
      const s = () => useGameStore.getState()
      s().toggleSchedule()
      expect(s().rightPanel).toBe('schedule')
      s().toggleRelPanel()
      expect(s().rightPanel).toBe('relationships')
      s().toggleSettings()
      expect(s().rightPanel).toBe('settings')
      s().toggleSettings()
      expect(s().rightPanel).toBe(null)
    })

    it('keeps buyMode authoritative and lets the dock follow it', () => {
      const s = () => useGameStore.getState()
      s().toggleBuyMode()
      expect(s().buyMode).toBe(true)
      expect(s().rightPanel).toBe('buy')

      // opening another panel must not leave a placement ghost live behind it
      s().toggleSaveMenu()
      expect(s().rightPanel).toBe('saves')
      expect(s().buyMode).toBe(false)

      s().toggleSaveMenu()
      expect(s().rightPanel).toBe(null)
    })
  })
})
