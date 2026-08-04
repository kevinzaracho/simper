import { TOWN, boxOf, facing, furnitureIn } from '@simper/content'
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

  it('lets every household reach a chair to eat in', async () => {
    const town = await createTownScenario()
    const { simWorld } = town
    const unseated: string[] = []
    for (const home of TOWN.npcHomes) {
      const chairs = furnitureIn(home.id).filter((i) => i.defId.startsWith('chair-'))
      // Approached from behind: walking to the front of a chair means walking
      // through the table it faces, which is what `no-path` meant when the
      // first cooked meal in the village was carried around forever.
      const reachable = chairs.filter((chair) => {
        const dir = facing(chair.rotation)
        const box = boxOf(chair.defId, chair.x, chair.z, chair.rotation)
        const reach = (dir.x !== 0 ? box.w : box.d) / 2 + 0.6
        const behind = { x: chair.x - dir.x * reach, z: chair.z - dir.z * reach }
        return (simWorld.pathFinder?.findPath({ ...home.door }, behind)?.length ?? 0) > 0
      })
      if (reachable.length === 0) unseated.push(`${home.id} (${chairs.length} chairs)`)
    }
    expect(unseated, `nobody can sit down in: ${unseated.join(', ')}`).toHaveLength(0)
    town.dispose()
  }, 120_000)
})
