import { Movement, Position } from '@simper/core'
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

  /**
   * The perfect standoff.
   *
   * Two sims walking at the *same* point meet nose to nose, and separation
   * along the line between two bodies is then exactly opposite to the step
   * each of them is taking. Both stop dead — measured on the village, seed 41:
   * byte-identical coordinates for forty consecutive ticks, 0.62 m apart (the
   * separation radius, to the centimetre), both still in phase `moving`,
   * aimed at the same recast funnel vertex. Every path through a doorway
   * shares that vertex, so three married couples froze on their own doorsteps
   * in the browser and seven sims froze on the school's.
   *
   * Ten metres of open lawn here, and nothing else in the way: if these two
   * cannot walk past each other, no doorway in the village will save them.
   */
  it('two sims walking at the same spot do not deadlock on it', async () => {
    const { simWorld, player, npcs, nav } = await createStarterScenario({
      seed: 73,
      deathEnabled: false,
    })
    const pair = [player, npcs[0]!]
    for (const sim of pair) simWorld.setAutonomyEnabled(sim, false)
    // open lawn, well clear of the house and its obstacles
    const meeting = nav.closestPoint({ x: 0, y: 0, z: 9 })!
    const approach = [
      nav.closestPoint({ x: -5, y: 0, z: 9 })!,
      nav.closestPoint({ x: 5, y: 0, z: 9 })!,
    ]
    for (const [i, sim] of pair.entries()) {
      const pos = simWorld.world.getComponent(sim, Position)!
      pos.x = approach[i]!.x
      pos.z = approach[i]!.z
      // straight through each other, to the same point, from opposite sides
      simWorld.queueGoHere(sim, { x: meeting.x, z: meeting.z })
    }

    runSimMinutes(simWorld, 8)

    for (const sim of pair) {
      const pos = simWorld.world.getComponent(sim, Position)!
      const gap = Math.hypot(pos.x - meeting.x, pos.z - meeting.z)
      expect(
        simWorld.world.hasComponent(sim, Movement),
        `${simWorld.simName(sim)} is still walking after eight sim-minutes, ${gap.toFixed(2)} m short`,
      ).toBe(false)
      // arrived: one body's width of the point they were both sent to
      expect(gap, `${simWorld.simName(sim)} never reached the meeting point`).toBeLessThan(1)
    }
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
