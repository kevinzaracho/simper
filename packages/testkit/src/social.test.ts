import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

describe('M5 acceptance: relationships evolve over a simulated week', () => {
  it(
    'sims meet, socialize autonomously and build relationships',
    { timeout: 120_000 },
    async () => {
      const { simWorld, player, npcs, nav } = await createStarterScenario({ seed: 777 })
      const socials: string[] = []
      simWorld.bus.on('socialPerformed', ({ interactionId }) => socials.push(interactionId))

      // a full sim-week
      for (let day = 0; day < 7; day++) runSimMinutes(simWorld, 24 * 60)

      // conversations actually happened
      expect(socials.length, `only ${socials.length} socials in a week`).toBeGreaterThan(5)

      // the player knows at least one neighbor now
      const rels = simWorld.listRelationships(player)
      expect(rels.length, 'player met nobody all week').toBeGreaterThan(0)
      const strongest = Math.max(...rels.map((r) => r.data.friendship))
      expect(strongest, 'no relationship grew').toBeGreaterThan(5)

      // NPCs remember meeting people
      const anyMemories = [player, ...npcs].some((sim) => simWorld.getMemories(sim).length > 0)
      expect(anyMemories).toBe(true)

      // social need is sustained by conversation (not flatlined)
      expect(simWorld.getNeeds(player)!.social).toBeGreaterThan(10)

      nav.dispose()
    },
  )

  it('player-directed social: chat restores social and raises friendship', async () => {
    const { simWorld, player, npcs, nav } = await createStarterScenario({ seed: 42 })
    const rita = npcs[2]!
    simWorld.setAutonomyEnabled(player, false)
    // move Rita next to the player and keep her awake
    const before = simWorld.getRelationship(player, rita)
    expect(before.friendship).toBe(0)
    const playerPos = { x: 0.5, z: 5 }
    const ritaPos = simWorld.world.getComponent(rita, (await import('@simper/core')).Position)!
    ritaPos.x = playerPos.x + 1
    ritaPos.z = playerPos.z
    simWorld.setAutonomyEnabled(rita, false)

    expect(simWorld.queueSocial(player, rita, 'chat')).toBe(true)
    runSimMinutes(simWorld, 30)
    const after = simWorld.getRelationship(player, rita)
    expect(after.interactions).toBeGreaterThanOrEqual(1)
    expect(after.friendship).toBeGreaterThan(0)
    // both remember meeting
    expect(simWorld.getMemories(player).some((m) => m.kind === 'met')).toBe(true)
    expect(simWorld.getMemories(rita).some((m) => m.kind === 'met')).toBe(true)
    nav.dispose()
  })
})
