import { Position } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

/**
 * Sims routinely aim at the identical spot — the same object's stand offset,
 * the same go-here click, the same bathroom door — and with nothing pushing
 * them apart they stacked into one flickering pile at exactly the same
 * coordinates.
 */
describe('personal space', () => {
  it('sims stacked on one another are pushed apart', async () => {
    const { simWorld, player, npcs, nav } = await createStarterScenario({
      seed: 71,
      deathEnabled: false,
    })
    const crowd = [player, ...npcs]
    for (const sim of crowd) {
      simWorld.setAutonomyEnabled(sim, false)
      const pos = simWorld.world.getComponent(sim, Position)!
      // exactly coincident, the worst case
      pos.x = 0
      pos.z = 0
    }

    runSimMinutes(simWorld, 6)

    const spots = crowd.map((sim) => simWorld.world.getComponent(sim, Position)!)
    let closest = Infinity
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        closest = Math.min(
          closest,
          Math.hypot(spots[i]!.x - spots[j]!.x, spots[i]!.z - spots[j]!.z),
        )
      }
    }
    expect(closest, `${crowd.length} sims are still piled up`).toBeGreaterThan(0.3)
    nav.dispose()
  })

  it('separation never shoves anyone off the walkable floor', async () => {
    const { simWorld, player, npcs, nav } = await createStarterScenario({
      seed: 72,
      deathEnabled: false,
    })
    const crowd = [player, ...npcs]
    // Snap to real walkable ground first: dropping sims straight onto (3.4,
    // -2.5) puts them inside the shower, which is a nav obstacle, and then the
    // assertion would be measuring the test's own bad placement.
    const corner = nav.closestPoint({ x: 3.2, y: 0, z: -2.2 })!
    for (const sim of crowd) {
      simWorld.setAutonomyEnabled(sim, false)
      const pos = simWorld.world.getComponent(sim, Position)!
      // jammed into the bathroom corner, where walls are close on two sides
      pos.x = corner.x
      pos.z = corner.z
    }

    runSimMinutes(simWorld, 8)

    for (const sim of crowd) {
      const pos = simWorld.world.getComponent(sim, Position)!
      const snapped = nav.closestPoint({ x: pos.x, y: pos.y, z: pos.z })
      expect(snapped).not.toBeNull()
      // still standing on navigable ground, not shoved through a wall
      expect(Math.hypot(snapped!.x - pos.x, snapped!.z - pos.z)).toBeLessThan(0.35)
    }
    nav.dispose()
  })
})
