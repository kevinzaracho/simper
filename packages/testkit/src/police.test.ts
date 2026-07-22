import {
  BALANCE,
  CALENDAR,
  CAREERS,
  MOODLETS,
  OBJECTS,
  SOCIALS,
  TOWN,
  VENUE_DEFS,
  createStarterBuild,
  crimeSpots,
  policeDutyScript,
  townNavObstacles,
} from '@simper/content'
import { SimWorld } from '@simper/core'
import { LotNavMesh, RoadGraph } from '@simper/nav'
import { describe, expect, it } from 'vitest'

describe('M9 acceptance: a full police shift, in-world', () => {
  it(
    'report in → patrol → dispatch → chase → arrest → clock out, paid by results',
    { timeout: 120_000 },
    async () => {
      const build = createStarterBuild()
      const nav = await LotNavMesh.create(
        {
          halfExtent: TOWN.halfExtent,
          obstacles: townNavObstacles(TOWN),
          build: build.snapshot(),
        },
        { cs: 0.35 },
      )
      const simWorld = new SimWorld({
        calendar: CALENDAR,
        balance: BALANCE,
        catalog: [...OBJECTS, ...VENUE_DEFS],
        moodlets: MOODLETS,
        socials: SOCIALS,
        careers: CAREERS,
        dutyScripts: { 'law-enforcement': policeDutyScript(TOWN) },
        crimeSpots: crimeSpots(TOWN),
        roadRouter: new RoadGraph(TOWN.roadNodes, TOWN.roadEdges),
        seed: 4711,
        pathFinder: nav,
        build,
        halfExtent: TOWN.halfExtent,
      })
      const officer = simWorld.spawnSim(
        { firstName: 'Val', lastName: 'Ley', isPlayer: true },
        { x: 0.5, z: 8 },
      )
      simWorld.setAutonomyEnabled(officer, false)
      simWorld.assignCareer(officer, 'law-enforcement')

      const events: string[] = []
      simWorld.bus.on('dutyStarted', () => events.push('started'))
      simWorld.bus.on('dutyTaskAdvanced', ({ taskId }) => events.push(`task:${taskId}`))
      simWorld.bus.on('crimeReported', () => events.push('crime'))
      simWorld.bus.on('arrestMade', () => events.push('arrest'))
      simWorld.bus.on('dutyCompleted', ({ score, pay }) => events.push(`done:${score}:${pay}`))

      // "the player": whenever the duty points somewhere, walk there; when the
      // suspect flees, give chase.
      const playTick = () => {
        const duty = simWorld.getDuty(officer)
        if (!duty) return
        const task = duty.tasks[duty.taskIndex]
        const queue = simWorld.getQueue(officer)
        if (!task || !queue || queue.current || queue.queue.length > 0) return
        if (task.kind === 'arrest' && duty.criminal !== undefined) {
          simWorld.queueSocial(officer, duty.criminal, 'arrest')
        } else {
          const target = task.location === 'crime-scene' ? duty.crimeScene : task.location
          if (target) simWorld.queueGoHere(officer, target)
        }
      }

      const startFunds = simWorld.funds
      const dt = CALENDAR.simMinutesPerTick
      const maxTicks = Math.round((10 * 60) / dt) // a 10-hour window
      for (let i = 0; i < maxTicks; i++) {
        simWorld.world.tick(dt)
        if (i % 20 === 0) playTick()
        if (events.some((e) => e.startsWith('done:'))) break
      }

      expect(events[0]).toBe('started')
      expect(events).toContain('task:report-in')
      expect(events).toContain('task:patrol-1')
      expect(events).toContain('crime')
      expect(events).toContain('arrest')
      const done = events.find((e) => e.startsWith('done:'))
      expect(done, `events: ${events.join(', ')}`).toBeDefined()
      const [, score, pay] = done!.split(':')
      expect(Number(score)).toBeGreaterThanOrEqual(1)
      expect(Number(pay)).toBeGreaterThan(0)
      expect(simWorld.funds).toBeGreaterThan(startFunds)
      // the arrest is remembered
      expect(simWorld.getMemories(officer).some((m) => m.text.startsWith('Arrested'))).toBe(true)
      nav.dispose()
    },
  )
})
