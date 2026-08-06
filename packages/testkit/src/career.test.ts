import { BALANCE } from '@simper/content'
import { describe, expect, it } from 'vitest'
import { createStarterScenario, runSimMinutes } from './scenario'

describe('M6 acceptance: jobs and bills', () => {
  it(
    'a working sim stays financially afloat over 2 sim-weeks (paying bills)',
    // Two sim-weeks of full simulation is the longest single test in the repo,
    // and its wall-clock is the host's, not the code's: the same commit has
    // measured 89 s idle and 152 s with a browser suite running beside it. A
    // 120 s budget sat inside that spread, so the suite failed on load rather
    // than on anything it was testing. This is the clock, not the assertions —
    // the balance margin that BACKLOG warns about reads "hunger collapsed".
    { timeout: 420_000 },
    async () => {
      // No neighbours: this test is about one wage and one bill, and the ring
      // of fifty-one is pure cost here. They used to be nearly free because
      // they spent the fortnight asleep behind `Npc.dormant`; awake, they walk
      // and talk and path-find for fourteen sim-days and the run went from
      // ~150 s to 513 s, past its own 420 s budget, without testing anything.
      const { simWorld, player, nav } = await createStarterScenario({
        seed: 2026,
        withNpcs: false,
      })
      simWorld.assignCareer(player, 'business')

      const paychecks: number[] = []
      const billsPaid: number[] = []
      let everCut = false
      simWorld.bus.on('paycheck', ({ amount }) => paychecks.push(amount))
      simWorld.bus.on('billsPaid', ({ amount }) => billsPaid.push(amount))
      simWorld.bus.on('utilitiesCut', () => (everCut = true))
      // a responsible player pays the bill when it lands in the mailbox
      const mailbox = simWorld.listObjects().find((o) => o.def.id === 'mailbox')!
      simWorld.bus.on('billIssued', () => {
        simWorld.queueInteraction(player, mailbox.entity, 'pay-bills')
      })

      const startFunds = simWorld.funds
      for (let day = 0; day < 14; day++) runSimMinutes(simWorld, 24 * 60)

      const summary = `paychecks=${paychecks.length} (${paychecks.reduce((a, b) => a + b, 0)}Ƶ) bills=${JSON.stringify(billsPaid)} groceries=${simWorld.groceries} funds=${simWorld.funds}`
      expect(
        paychecks.length,
        `only ${paychecks.length} paychecks — ${summary}`,
      ).toBeGreaterThanOrEqual(7)
      expect(billsPaid.length, `no bill was ever paid — ${summary}`).toBeGreaterThanOrEqual(1)
      expect(everCut, `utilities were cut despite paying — ${summary}`).toBe(false)
      expect(simWorld.funds, `household lost money — ${summary}`).toBeGreaterThan(startFunds)
      // needs stayed livable around the work schedule
      const needs = simWorld.getNeeds(player)!
      for (const need of ['hunger', 'energy', 'hygiene', 'bladder'] as const) {
        expect(needs[need], `${need} collapsed`).toBeGreaterThan(10)
      }
      nav.dispose()
    },
  )

  it('unpaid bills cut the power and eventually summon the repo man', async () => {
    // No neighbours, for the same reason as above and for the reason this test
    // already switched their free will off: they are noise here. Switching off
    // autonomy is not switching off a sim — `tickNpcs` still walks them home
    // and `tickPersonalSpace` still separates them — and a village that no
    // longer sleeps behind a flag put this run past its budget.
    const { simWorld, player, nav } = await createStarterScenario({
      seed: 3,
      deathEnabled: false,
      withNpcs: false,
    })
    simWorld.setAutonomyEnabled(player, false)
    const cfg = BALANCE.economy.billing
    const events: string[] = []
    let pendingAfterRepo = -1
    simWorld.bus.on('utilitiesCut', () => events.push('cut'))
    simWorld.bus.on('repoMan', ({ defId }) => {
      events.push(`repo:${defId}`)
      pendingAfterRepo = simWorld.billing.pending
    })

    // run until the first bill issues, then ignore it
    for (let day = 0; day < cfg.periodDays + 2 && simWorld.billing.pending === 0; day++) {
      runSimMinutes(simWorld, 24 * 60)
    }
    expect(simWorld.billing.pending).toBeGreaterThan(0)

    // TV refuses to work once the power is cut
    runSimMinutes(simWorld, cfg.cutoffDays * 24 * 60)
    expect(events).toContain('cut')
    const tv = simWorld.listObjects().find((o) => o.def.id === 'tv-basic')!
    const failures: string[] = []
    simWorld.bus.on('actionFailed', ({ reason }) => failures.push(reason))
    simWorld.queueInteraction(player, tv.entity, 'watch-tv')
    runSimMinutes(simWorld, 30)
    expect(failures).toContain('no-power')

    // keep ignoring it → repossession covers the debt
    runSimMinutes(simWorld, (cfg.repoDays - cfg.cutoffDays + 1) * 24 * 60)
    expect(events.some((e) => e.startsWith('repo:'))).toBe(true)
    expect(pendingAfterRepo).toBe(0)
    nav.dispose()
  })

  it('streaming binge is blocked while the bill is overdue; news rots the brain', async () => {
    const { simWorld, player, nav } = await createStarterScenario({ seed: 9 })
    simWorld.setAutonomyEnabled(player, false)
    const tv = simWorld.listObjects().find((o) => o.def.id === 'tv-basic')!

    // watching the news erodes logic skill and leaves brain-rot
    const skills = simWorld.getSkills(player)
    skills.xp['logic'] = 150
    simWorld.queueInteraction(player, tv.entity, 'watch-news')
    runSimMinutes(simWorld, 90)
    expect(simWorld.getSkills(player).xp['logic']).toBeLessThan(150)
    expect(simWorld.getMemories(player).length >= 0 && simWorld.getMood(player) < 60).toBe(true)

    // force the overdue state: streaming refuses
    simWorld.billing.pending = 300
    simWorld.billing.issuedDay = 1
    simWorld.billing.utilitiesCut = true
    const failures: string[] = []
    simWorld.bus.on('actionFailed', ({ reason }) => failures.push(reason))
    simWorld.queueInteraction(player, tv.entity, 'watch-stream')
    runSimMinutes(simWorld, 20)
    expect(failures.some((r) => r === 'no-service' || r === 'no-power')).toBe(true)
    nav.dispose()
  })
})
