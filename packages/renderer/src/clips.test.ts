import { describe, expect, it } from 'vitest'
import {
  ACTIVITIES,
  POSTURES,
  STEP_LENGTH,
  STUB_LEG_LENGTH,
  gaitBob,
  postureBlend,
  simVariation,
  stubHipDrop,
  stubStride,
} from './clips'

/**
 * The animation tables, checked as numbers.
 *
 * A clip whose elbow bends the wrong way is a number, and finding out from a
 * screenshot is the slow way round — especially for the fifteen clips that
 * only appear when a particular sim starts a particular action.
 */
describe('animation clips', () => {
  const activities = Object.entries(ACTIVITIES)

  it('has every posture the simulation can ask for', () => {
    for (const key of ['standing', 'walking', 'sitting', 'lying'] as const) {
      expect(POSTURES[key], `no clip for ${key}`).toBeDefined()
    }
  })

  it('bends elbows the way elbows bend', () => {
    // Negative folds the forearm up towards the shoulder. A positive value
    // hyperextends the arm backwards through the elbow, which reads as broken
    // and is the single easiest sign error to make in a table this size.
    for (const [name, clip] of activities) {
      expect(clip.elbowL, `${name} hyperextends the left elbow`).toBeLessThanOrEqual(0)
      expect(clip.elbowR, `${name} hyperextends the right elbow`).toBeLessThanOrEqual(0)
    }
  })

  it('keeps every joint inside a human range', () => {
    for (const [name, clip] of activities) {
      // shoulders swing forward to about straight up; nothing goes further
      for (const shoulder of [clip.shoulderL, clip.shoulderR]) {
        expect(shoulder, `${name} swings a shoulder past vertical`).toBeGreaterThan(-Math.PI)
        expect(shoulder, `${name} swings a shoulder backwards`).toBeLessThanOrEqual(0.2)
      }
      for (const elbow of [clip.elbowL, clip.elbowR]) {
        expect(elbow, `${name} folds an elbow through the upper arm`).toBeGreaterThan(-Math.PI / 2)
      }
      expect(Math.abs(clip.headPitch), `${name} snaps the neck`).toBeLessThan(0.8)
      // and the cycle has to be finite: an amount with no rate never moves,
      // a rate with no amount is a busy loop that renders as stillness
      if (clip.motion === 'none') {
        expect(clip.amount, `${name} is a still clip with an amplitude`).toBe(0)
      } else {
        expect(clip.rate, `${name} animates at no speed`).toBeGreaterThan(0)
        expect(clip.amount, `${name} animates by nothing`).toBeGreaterThan(0)
      }
    }
  })

  it('sits with the shins under the chair, not through the table', () => {
    // The hip folds the thigh forward and the knee has to fold the shin back
    // down by about as much, or the sim sits like a plank with their feet in
    // the tabletop. This is the pair the old rig could not express at all,
    // because it had a hip and no knee.
    const sitting = POSTURES.sitting
    expect(sitting.hip).toBeLessThan(-1)
    expect(sitting.knee).toBeGreaterThan(1)
    expect(Math.abs(sitting.hip + sitting.knee), 'the shins do not hang down').toBeLessThan(0.35)
  })

  it('gives two neighbours different phases from the same clock', () => {
    const a = simVariation(11)
    const b = simVariation(12)
    expect(a.phase).not.toBeCloseTo(b.phase, 2)
    // and the same sim always gets the same wobble, so a reload does not
    // reshuffle the whole street
    expect(simVariation(11).phase).toBe(a.phase)
    for (const seed of [0, 1, 7, 52, 1000, 99999]) {
      const v = simVariation(seed)
      expect(v.phase).toBeGreaterThanOrEqual(0)
      expect(v.phase).toBeLessThanOrEqual(Math.PI * 2)
      expect(v.scale).toBeGreaterThan(0.5)
      expect(v.scale).toBeLessThan(1.5)
    }
  })

  it('varies the gait per sim without ever varying it much', () => {
    // Fifty-two people walking on the same beat is uncanny; fifty-two people
    // walking at visibly different speeds in the same village is worse, and
    // it is what an unbounded multiplier buys. Every trait is a nudge.
    const seeds = Array.from({ length: 60 }, (_, i) => i * 7 + 3)
    const strides = seeds.map((s) => simVariation(s).stride)
    for (const v of seeds.map(simVariation)) {
      expect(v.stride).toBeGreaterThan(0.8)
      expect(v.stride).toBeLessThan(1.2)
      expect(v.swing).toBeGreaterThan(0.7)
      expect(v.swing).toBeLessThan(1.3)
      expect(v.fidget).toBeGreaterThan(0.4)
      expect(v.fidget).toBeLessThan(1.6)
      expect(Math.abs(v.lean)).toBeLessThan(0.06)
    }
    // …and it has to actually vary: a hash that collapses is a village in
    // lockstep that passes every range check above.
    expect(new Set(strides.map((s) => s.toFixed(3))).size).toBeGreaterThan(30)
  })
})

/**
 * The two curves that carry the timing.
 *
 * Both used to be one exponential damp at speed 10 for everything, which is
 * the shape with no beginning and no end — and the bob was in the wrong phase
 * on top of it. Numbers, so a screenshot is not the only instrument.
 */
describe('weight and timing', () => {
  it('winds up, swings through, overshoots and then stops exactly on the pose', () => {
    const sit = POSTURES.sitting
    // the wind-up: nothing has moved yet, and the anticipation is at its peak
    const early = postureBlend(sit.enter * sit.antic * 0.5, sit)
    expect(early.blend, 'the sit starts moving before the body gathers itself').toBe(0)
    expect(early.antic).toBeGreaterThan(0.5)

    // the follow-through: somewhere past the wind-up it goes past the target
    const samples = Array.from({ length: 40 }, (_, i) =>
      postureBlend((sit.enter * (i + 1)) / 40, sit),
    )
    expect(Math.max(...samples.map((s) => s.blend)), 'the sit has no overshoot').toBeGreaterThan(
      1.02,
    )

    // and it lands, exactly. `rootPitch` and `rootZ` lay a sleeper along their
    // own bed; a curve that only approaches 1 leaves every sleeper a few
    // centimetres off their own pillow, for ever.
    for (const clip of Object.values(POSTURES)) {
      expect(postureBlend(clip.enter, clip)).toEqual({ blend: 1, antic: 0 })
      expect(postureBlend(clip.enter * 100, clip).blend).toBe(1)
      expect(postureBlend(0, clip).blend, 'a posture change starts somewhere else').toBe(0)
    }
  })

  it('takes longer to lie down than to sit down than to take a step', () => {
    expect(POSTURES.lying.enter).toBeGreaterThan(POSTURES.sitting.enter)
    expect(POSTURES.sitting.enter).toBeGreaterThan(POSTURES.standing.enter)
    expect(POSTURES.standing.enter).toBeGreaterThan(POSTURES.walking.enter)
    for (const [name, clip] of Object.entries(POSTURES)) {
      expect(clip.enter, `${name} changes posture instantly`).toBeGreaterThan(0)
      expect(clip.antic, `${name} spends most of the move winding up`).toBeLessThan(0.4)
      expect(clip.antic).toBeGreaterThanOrEqual(0)
    }
  })

  it('drops the body at double support and lifts it at mid-stance', () => {
    // The hips swing ±stride·sin φ, so φ = 0 and π are legs-together (one
    // straight leg holding everything up: the high point) and φ = ±π/2 is the
    // widest part of the stride (the low point). `|sin|` had it exactly the
    // wrong way round and never went below standing height at all.
    expect(gaitBob(Math.sin(0))).toBeGreaterThan(0)
    expect(gaitBob(Math.sin(Math.PI))).toBeGreaterThan(0)
    expect(gaitBob(Math.sin(Math.PI / 2))).toBeLessThan(0)
    expect(gaitBob(Math.sin(-Math.PI / 2))).toBeLessThan(0)
    // symmetric about zero, so a walk does not drift upwards over a street
    const mean =
      Array.from({ length: 64 }, (_, i) => gaitBob(Math.sin((i * Math.PI * 2) / 64))).reduce(
        (a, b) => a + b,
        0,
      ) / 64
    expect(Math.abs(mean)).toBeLessThan(1e-9)
  })

  it('takes a step exactly as long as the leg swinging it can reach', () => {
    // The gait phase advances π per step *of ground covered*, so the swing
    // amplitude and `STEP_LENGTH` are one fact stated twice. Get them out of
    // step and the feet slide — which is what a fixed `sin(t · 9)` did at
    // every speed but one.
    const HIP_TO_ANKLE = 0.59 // the rig: hip pivot 0.56, ankle −0.03
    const reach = 2 * HIP_TO_ANKLE * Math.sin(POSTURES.walking.stride)
    expect(
      Math.abs(reach - STEP_LENGTH) / STEP_LENGTH,
      `a ${POSTURES.walking.stride} rad swing reaches ${reach.toFixed(2)} m ` +
        `and the gait spends ${STEP_LENGTH} m on it`,
    ).toBeLessThan(0.1)
  })

  it('walks the stand-in on its feet rather than through them', () => {
    // The far body has no knee, so its legs are a compass: the foot spread is
    // 2·L·sin θ and the hips have to fall by L(1 − cos θ) or the planted foot
    // leaves the ground. Both halves are held here because a stand-in that
    // skates is the bug this replaced, and a stand-in that floats is the same
    // bug with the sign flipped.
    for (const scale of [0.88, 1, 1.14]) {
      const theta = stubStride(scale)
      const reach = 2 * STUB_LEG_LENGTH * Math.sin(theta)
      expect(
        Math.abs(reach - STEP_LENGTH * scale) / STEP_LENGTH,
        `a ${theta.toFixed(2)} rad swing reaches ${reach.toFixed(2)} m and the gait ` +
          `spends ${(STEP_LENGTH * scale).toFixed(2)} m on it`,
      ).toBeLessThan(0.02)
      // the foot, in the body's own frame: down L·cos θ, and the hips make up
      // the rest — so its height above the ground is zero at every angle
      const foot = STUB_LEG_LENGTH - STUB_LEG_LENGTH * Math.cos(theta) + stubHipDrop(theta)
      expect(Math.abs(foot), `the foot is ${foot.toFixed(3)} m off the ground`).toBeLessThan(1e-9)
    }
    // and standing still is standing still, not a body sunk into the pavement
    expect(Math.abs(stubHipDrop(0))).toBe(0)
  })

  it('gives a gesture beats, and a saw none', () => {
    // A metronome is not a gesture: conversation pauses and resumes, and a
    // burst envelope is how the hands say so. A machine tool does not pause.
    expect(ACTIVITIES.talking.burst ?? 0).toBeGreaterThan(0)
    expect(ACTIVITIES.working.burst ?? 0).toBe(0)
    // …and a trade is legible from across the street because the torso turns,
    // not because a forearm does — at forty pixels a forearm is not there.
    expect(ACTIVITIES.working.twist ?? 0).toBeGreaterThan(0.1)
    for (const [name, clip] of Object.entries(ACTIVITIES)) {
      expect(Math.abs(clip.twist ?? 0), `${name} wrings its own spine`).toBeLessThan(0.35)
      expect(Math.abs(clip.push ?? 0), `${name} walks about while standing still`).toBeLessThan(0.2)
      expect(Math.abs(clip.nod ?? 0), `${name} nods its head off`).toBeLessThan(0.25)
      if (clip.burst !== undefined) {
        expect(clip.burst, `${name} bursts faster than it cycles`).toBeLessThan(clip.rate)
      }
    }
  })

  it('leaves nobody in the village perfectly still', () => {
    // The mannequin test. This village has a classroom of fifteen and a dairy
    // with six, and a crowd of statues is what makes a place read as a model
    // railway. Every clip either cycles or is a posture the body breathes in.
    const frozen = Object.entries(ACTIVITIES).filter(
      ([, c]) => c.motion === 'none' && !c.nod && !c.twist,
    )
    // `none` is idle — the component gives it the weight shift and the glance
    // — and a sleeper, a driver and a pair of full hands are meant to hold.
    expect(frozen.map(([name]) => name).sort()).toEqual(['carrying', 'driving', 'none', 'sleeping'])
  })
})
