import { NEED_IDS } from '@simper/core'
import type { Needs } from '@simper/core'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

describe('M2 acceptance: autonomy survival', () => {
  it(
    'an unattended sim survives 3 full sim-days autonomously',
    { timeout: 60_000 },
    async () => {
      const { simWorld, player, nav } = await createStarterScenario({ seed: 1234 })
      const samples: Array<{ hour: number; needs: Needs; mood: number }> = []
      const completed: string[] = []
      simWorld.bus.on('actionCompleted', ({ action }) => completed.push(action.interactionId))

      for (let hour = 1; hour <= 72; hour++) {
        runSimMinutes(simWorld, 60)
        samples.push({
          hour,
          needs: { ...simWorld.getNeeds(player)! },
          mood: simWorld.getMood(player),
        })
      }

      const trajectory = samples
        .filter((s) => s.hour % 6 === 0)
        .map(
          (s) =>
            `h${s.hour}: ` +
            NEED_IDS.map((n) => `${n}=${s.needs[n].toFixed(0)}`).join(' ') +
            ` mood=${s.mood.toFixed(0)}`,
        )
        .join('\n')

      // Physical needs must never collapse to zero for long stretches. Social is
      // expected to sag until M5 brings other people.
      for (const need of ['hunger', 'energy', 'hygiene'] as const) {
        const starvedHours = samples.filter((s) => s.needs[need] <= 1).length
        expect(starvedHours, `${need} flatlined for ${starvedHours}h\n${trajectory}`).toBe(0)
      }
      const burstingHours = samples.filter((s) => s.needs.bladder <= 1).length
      expect(burstingHours, `bladder flatlined for ${burstingHours}h\n${trajectory}`).toBeLessThanOrEqual(2)

      const final = samples[samples.length - 1]!
      for (const need of ['hunger', 'energy', 'hygiene', 'bladder', 'fun'] as const) {
        expect(final.needs[need], `final ${need} too low\n${trajectory}`).toBeGreaterThan(20)
      }
      expect(final.mood, `final mood too low\n${trajectory}`).toBeGreaterThan(30)

      // Autonomy must have actually lived a life: meals, sleep, bathroom, fun.
      expect(completed.length, `only ${completed.length} actions in 3 days`).toBeGreaterThan(20)
      for (const essential of ['sleep', 'use-toilet', 'take-shower']) {
        expect(completed, `never did ${essential}\n${trajectory}`).toContain(essential)
      }
      expect(
        completed.some((id) => id === 'cook-meal' || id === 'grab-snack'),
        `never ate\n${trajectory}`,
      ).toBe(true)

      nav.dispose()
    },
  )
})
