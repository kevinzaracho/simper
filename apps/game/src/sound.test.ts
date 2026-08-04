import { OBJECTS, VENUE_DEFS } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { ACTION_SOUNDS } from './SimDriver'

/**
 * The sound table is keyed by interaction id, and nothing checks a typo.
 *
 * "Binge Streamflix" was mapped under `binge` while its id is `watch-stream`,
 * so the longest activity in the game played in silence and nobody noticed
 * for a whole release. Both directions are checked here: no key that names
 * nothing, and no interaction that makes no sound unless it is meant to.
 */

const INTERACTIONS = new Map(
  [...OBJECTS, ...VENUE_DEFS].flatMap((def) => def.interactions.map((i) => [i.id, i] as const)),
)

describe('the sound table', () => {
  it('sees the whole catalogue', () => {
    expect(INTERACTIONS.size).toBeGreaterThan(25)
  })

  it('has no key that names a interaction that does not exist', () => {
    const orphans = Object.keys(ACTION_SOUNDS).filter((id) => !INTERACTIONS.has(id))
    expect(orphans, `sounds keyed to nothing: ${orphans.join(', ')}`).toEqual([])
  })

  /**
   * Interactions that are right to leave silent: instantaneous state changes,
   * and one that is silent out of respect.
   */
  const SILENT = new Set([
    'pay-respects',
    // venue rabbit-holes: the sim walks in and the world takes over
    ...[...VENUE_DEFS].flatMap((def) => def.interactions.map((i) => i.id)),
    // furniture with no action of its own beyond being sat at
    'tidy-up-surface',
  ])

  it('covers every interaction a sim can perform', () => {
    const silent = [...INTERACTIONS.keys()].filter(
      (id) => !ACTION_SOUNDS[id] && !SILENT.has(id),
    )
    expect(silent, `these still make no sound: ${silent.join(', ')}`).toEqual([])
  })

  it('gives the toilet a running sound and a flush at the end', () => {
    // the owner's own example of what "everything makes a sound" means
    expect(ACTION_SOUNDS['use-toilet']).toEqual({ loop: 'trickle', end: 'flush' })
  })

  it('gives the microwave its ding', () => {
    expect(ACTION_SOUNDS['heat-snack']?.end).toBe('ding')
  })
})
