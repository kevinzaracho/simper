import { TOWN } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { createTownScenario } from './townScenario'

/**
 * Can you actually get there from here?
 *
 * Proximity to the navmesh is not reachability — recast lays walkable polygons
 * on top of solid obstacles, so a spot can look fine and be unreachable. Every
 * routine in the game assumes a resident can walk from their own front door to
 * the places the village expects them at. This is that assumption, tested.
 */
describe('getting around the village', () => {
  it('routes from every front door to every institution', async () => {
    const town = await createTownScenario()
    const { simWorld } = town
    const targets = ['venue-school', 'venue-store', 'venue-clinic', 'venue-police'].map(
      (id) => TOWN.venues.find((v) => v.id === id)!,
    )

    const failures: string[] = []
    for (const home of TOWN.npcHomes) {
      for (const target of targets) {
        const path = simWorld.pathFinder?.findPath({ ...home.door }, { ...target.door })
        if (!path || path.length === 0) failures.push(`${home.id} → ${target.id}`)
      }
    }
    expect(failures, `no way to walk: ${failures.join(', ')}`).toHaveLength(0)
    town.dispose()
  }, 120_000)
})
