import type { Entity, SimWorld } from '@simper/core'
import { TREATMENTS } from '@simper/renderer'
import { ART_STYLES } from '@simper/ui'
import { describe, expect, it } from 'vitest'
import { connectCancellations, connectRefusals } from './refusalBridge'
import { useGameStore } from './store'

/**
 * `ArtStyle` in `packages/ui` and `Treatment` in `packages/renderer` are the
 * same set written twice, because the dependency direction forbids the UI from
 * importing the renderer. Nothing in the type system can join them, so a
 * runtime test does: add a fifth look to one side and this goes red rather than
 * shipping a settings panel with a button missing or a button that does nothing.
 */
describe('the two lists of art styles are one list', () => {
  it('names exactly the same treatments', () => {
    expect(ART_STYLES.map((s) => s.id).sort()).toEqual([...TREATMENTS].sort())
  })

  it('gives each one a distinct label', () => {
    const labels = ART_STYLES.map((s) => s.label)
    expect(new Set(labels).size).toBe(labels.length)
  })
})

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

  /**
   * An order of the player's that cannot happen is said out loud.
   *
   * `actionFailed` has been on the bus since the first action queue, and until
   * this bridge existed the only subscriber was a dev-only ring buffer inside
   * `installDebugApi`. So the simulation had been reporting every dropped order
   * for the game's whole life, to nobody. This is the wiring, and the two
   * filters that keep it from becoming noise.
   */
  describe('an order the game cannot carry out', () => {
    /** Just enough of a SimWorld: a bus you can fire, and a label. */
    function aWorld() {
      type Failure = { sim: Entity; action: { source: string }; reason: string }
      let listener: ((e: Failure) => void) | null = null
      const world = {
        bus: {
          on: (_event: string, fn: (e: Failure) => void) => {
            listener = fn
            return () => {
              listener = null
            }
          },
        },
        labelFor: () => ({ label: 'Read a Book' }),
      } as unknown as SimWorld
      return {
        world,
        fail: (sim: Entity, source: string, reason: string) =>
          listener?.({ sim, action: { source }, reason }),
      }
    }

    const PLAYER = 7 as Entity

    it('reaches the player in words, with the deny cue', () => {
      const { world, fail } = aWorld()
      const off = connectRefusals(world, () => PLAYER, useGameStore.getState().reportRefusal)
      fail(PLAYER, 'player', 'in-use')
      expect(useGameStore.getState().refusal).toMatchObject({
        what: 'Read a Book',
        reason: 'in-use',
      })
      useGameStore.getState().dismissRefusal()
      expect(useGameStore.getState().refusal).toBe(null)
      off()
    })

    it('ignores autonomy, and other people', () => {
      const { world, fail } = aWorld()
      const off = connectRefusals(world, () => PLAYER, useGameStore.getState().reportRefusal)
      // The neighbours fail to path all day long by design; a banner each would
      // teach the player to ignore the one message that matters.
      fail(PLAYER, 'autonomy', 'no-path')
      expect(useGameStore.getState().refusal).toBe(null)
      fail((PLAYER + 1) as Entity, 'player', 'no-path')
      expect(useGameStore.getState().refusal).toBe(null)
      off()
    })

    it('carries the partner of a social order beside the label, not inside it', () => {
      const { world, fail } = aWorld()
      // `labelFor` used to hand back `Tell a Joke (Ramón Álvarez)` as one
      // string, which no dictionary can hold — so the banner printed half in
      // English. The two halves arrive separately now.
      ;(world as unknown as { labelFor: () => unknown }).labelFor = () => ({
        label: 'Tell a Joke',
        name: 'Ramón Álvarez',
      })
      const off = connectRefusals(world, () => PLAYER, useGameStore.getState().reportRefusal)
      fail(PLAYER, 'player', 'target-moved')
      expect(useGameStore.getState().refusal).toMatchObject({
        what: 'Tell a Joke',
        name: 'Ramón Álvarez',
      })
      useGameStore.getState().dismissRefusal()
      off()
    })
  })

  /**
   * …and the orders nothing was wrong with, that something else took away.
   *
   * `clearQueue` is right about the sim and was silent to the player: a shift
   * starting emptied three orders at once and said nothing at all.
   */
  describe('orders something else took away', () => {
    function aWorld() {
      type Cancelled = { sim: Entity; reason: string; count: number }
      let listener: ((e: Cancelled) => void) | null = null
      const world = {
        bus: {
          on: (_event: string, fn: (e: Cancelled) => void) => {
            listener = fn
            return () => {
              listener = null
            }
          },
        },
      } as unknown as SimWorld
      return {
        world,
        cancel: (sim: Entity, reason: string, count: number) =>
          listener?.({ sim, reason, count }),
      }
    }

    const PLAYER = 7 as Entity

    it('says how many went and what took them', () => {
      const { world, cancel } = aWorld()
      const off = connectCancellations(
        world,
        () => PLAYER,
        useGameStore.getState().reportCancellation,
      )
      cancel(PLAYER, 'shift', 3)
      expect(useGameStore.getState().cancellation).toMatchObject({ count: 3, reason: 'shift' })
      useGameStore.getState().dismissCancellation()
      expect(useGameStore.getState().cancellation).toBe(null)
      off()
    })

    it('says nothing about anybody else', () => {
      const { world, cancel } = aWorld()
      const off = connectCancellations(
        world,
        () => PLAYER,
        useGameStore.getState().reportCancellation,
      )
      cancel((PLAYER + 1) as Entity, 'call-out', 2)
      expect(useGameStore.getState().cancellation).toBe(null)
      off()
    })
  })
})
