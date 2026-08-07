import { describe, expect, it } from 'vitest'
import { AudioManager, audio } from './index'
import { Ambience, QUIET_SCENE, birdCurve, cricketCurve } from './ambience'
import { CUES, CUE_NAMES } from './cues'
import { FakeBufferSource, FakeGain, FakeOscillator, fakeContext } from './fakeContext'
import type { FakeContext } from './fakeContext'
import { Rng } from './rng'
import { Synth } from './synth'
import { ACTIVITY_VOICES, MACHINE_VOICES, ROOM_VOICES, roomToneFor } from './voices'
import type { SceneState } from './ambience'

describe('AudioManager', () => {
  it('clamps volumes to 0..1', () => {
    const manager = new AudioManager()
    manager.setVolume('sfx', 1.7)
    expect(manager.getVolume('sfx')).toBe(1)
    manager.setVolume('sfx', -2)
    expect(manager.getVolume('sfx')).toBe(0)
  })

  it('combines master and bus gain, mute wins', () => {
    const manager = new AudioManager()
    manager.setVolume('master', 0.5)
    manager.setVolume('music', 0.5)
    expect(manager.effectiveGain('music')).toBeCloseTo(0.25)
    manager.setMuted(true)
    expect(manager.effectiveGain('music')).toBe(0)
  })
})

function build(): { ctx: FakeContext; synth: Synth; rng: Rng } {
  const { ctx, as } = fakeContext()
  return { ctx, synth: new Synth(as, 12345), rng: new Rng(999) }
}

/**
 * The peak an authored one-shot may schedule.
 *
 * Not a limiter setting — the limiter is in the graph and does its own job.
 * This is the mixing rule: no single cue may be authored more than four times
 * louder than the quietest one, because a table where one entry is 0.4 and the
 * rest are 0.05 is a table somebody will "fix" by turning the master down.
 */
const CUE_CEILING = 0.3

describe('the synthesis graph', () => {
  it('schedules nothing that is not a finite number', () => {
    const { ctx, synth, rng } = build()
    for (const name of CUE_NAMES) CUES[name](synth, rng, { x: 3, z: -4 })
    const events = ctx.allEvents()
    expect(events.length).toBeGreaterThan(60)
    const bad = events.filter((e) => !Number.isFinite(e.value) || !Number.isFinite(e.time))
    expect(bad, `NaN or Infinity scheduled: ${JSON.stringify(bad.slice(0, 3))}`).toEqual([])
    expect(events.every((e) => e.time >= 0)).toBe(true)
  })

  it('gives every one-shot an envelope that ends', () => {
    for (const name of CUE_NAMES) {
      const { ctx, synth, rng } = build()
      CUES[name](synth, rng)
      const envelopes = ctx.nodes
        .filter((n): n is FakeGain => n instanceof FakeGain)
        .map((n) => n.gain.events)
        .filter((events) => events.length > 1)
      expect(envelopes.length, `${name} scheduled no envelope`).toBeGreaterThan(0)
      for (const events of envelopes) {
        const last = events[events.length - 1]!
        const first = events[0]!
        // it ends, it ends at silence, and it ends after it started
        expect(last.value, `${name} does not decay to silence`).toBeLessThan(0.002)
        expect(last.time, `${name} has an envelope that never ends`).toBeGreaterThan(first.time)
      }
    }
  })

  it('keeps every one-shot inside the mixing ceiling', () => {
    for (const name of CUE_NAMES) {
      const { ctx, synth, rng } = build()
      for (let i = 0; i < 40; i++) CUES[name](synth, rng)
      const peak = Math.max(
        ...ctx.nodes
          .filter((n): n is FakeGain => n instanceof FakeGain)
          .flatMap((n) => n.gain.events.map((e) => e.value)),
      )
      expect(peak, `${name} peaks at ${peak}`).toBeLessThanOrEqual(CUE_CEILING)
    }
  })

  it('stops every source it starts', () => {
    const { ctx, synth, rng } = build()
    for (const name of CUE_NAMES) CUES[name](synth, rng)
    const sources = ctx.sources()
    expect(sources.length).toBeGreaterThan(20)
    const immortal = sources.filter((s) => s.stopped === null)
    expect(immortal, `${immortal.length} sources never stop`).toEqual([])
    // and once the clock passes their stop time, nothing is left running
    ctx.advance(10)
    expect(synth.live).toBe(0)
    expect(ctx.running.size).toBe(0)
  })

  it('never plays the same grain twice', () => {
    // The whole point of the seeded stream: a hundred clinks must be a hundred
    // clinks, not one clink a hundred times.
    const { ctx, synth, rng } = build()
    for (let i = 0; i < 20; i++) CUES.clink(synth, rng)
    const pitches = ctx.nodes
      .filter((n): n is FakeOscillator => n instanceof FakeOscillator)
      .map((n) => n.frequency.events[0]?.value ?? 0)
    expect(new Set(pitches).size).toBeGreaterThan(15)
  })

  it('replays exactly, given the same seed', () => {
    const roll = (): number[] => {
      const { ctx, synth } = build()
      const rng = new Rng(4242)
      for (let i = 0; i < 8; i++) CUES.bird(synth, rng)
      return ctx.nodes
        .filter((n): n is FakeOscillator => n instanceof FakeOscillator)
        .map((n) => n.frequency.events[0]?.value ?? 0)
    }
    expect(roll()).toEqual(roll())
  })
})

describe('loops', () => {
  it('does not rebuild a loop that is already running', () => {
    const { ctx, synth } = build()
    synth.setLoop('saw', ACTIVITY_VOICES.sawing, { at: { x: 10, z: 0 } })
    const after = ctx.sources().length
    for (let i = 0; i < 12; i++)
      synth.setLoop('saw', ACTIVITY_VOICES.sawing, { at: { x: 10, z: 0 } })
    expect(ctx.sources().length).toBe(after)
    expect(synth.loopCount).toBe(1)
  })

  it('leaves no oscillator alive for an object that is gone', () => {
    const { ctx, synth } = build()
    for (const [i, kind] of (['sawing', 'machinery', 'livestock', 'sizzle'] as const).entries()) {
      synth.setLoop(`mach:${i}`, ACTIVITY_VOICES[kind], { at: { x: i * 4, z: 0 } })
    }
    expect(synth.loopCount).toBe(4)
    // the lfo/pulse oscillators are the ones that used to be forgotten
    expect(ctx.sources().filter((s) => s.stopped === null).length).toBeGreaterThan(4)

    synth.stopAll()
    expect(synth.loopCount).toBe(0)
    ctx.advance(5)
    expect(synth.live, 'a loop outlived the object that owned it').toBe(0)
    expect(ctx.sources().every((s) => s.stopped !== null)).toBe(true)
  })

  it('moves a loop rather than restarting it when the machine has not changed', () => {
    const { ctx, synth } = build()
    synth.setLoop('saw', ACTIVITY_VOICES.sawing, { at: { x: 0, z: 0 } })
    const sources = ctx.sources().length
    synth.setLoop('saw', ACTIVITY_VOICES.sawing, { at: { x: 30, z: 12 } })
    expect(ctx.sources().length).toBe(sources)
  })

  it('loops the noise buffer instead of allocating one per sound', () => {
    const { ctx, synth, rng } = build()
    for (let i = 0; i < 30; i++) CUES.flush(synth, rng)
    const buffers = new Set(
      ctx.nodes
        .filter((n): n is FakeBufferSource => n instanceof FakeBufferSource)
        .map((n) => n.buffer),
    )
    expect(buffers.size, 'the noise buffer is being rebuilt per burst').toBe(1)
  })
})

describe('the ambient bed', () => {
  const scene = (over: Partial<SceneState>): SceneState => ({ ...QUIET_SCENE, ...over })

  it('sings at dawn and not at midnight', () => {
    expect(birdCurve(5.8)).toBeGreaterThan(0.8)
    expect(birdCurve(13)).toBeLessThan(0.05)
    expect(birdCurve(2)).toBe(0)
    expect(cricketCurve(23)).toBe(1)
    expect(cricketCurve(13)).toBe(0)
  })

  it('runs wind outdoors and swaps it for a muffled one indoors', () => {
    const { synth } = build()
    const bed = new Ambience(synth, new Rng(7))
    bed.apply(scene({ hourOfDay: 12 }))
    expect(synth.loopIds()).toContain('amb:wind')
    expect(synth.loopIds()).not.toContain('amb:room')
    bed.apply(scene({ hourOfDay: 12, indoors: 'workshop' }))
    expect(synth.loopIds()).toContain('amb:room')
    expect(bed.state.mix.wind!).toBeGreaterThan(0)
  })

  it('follows the weather, and stops the rain when it stops raining', () => {
    const { synth } = build()
    const bed = new Ambience(synth, new Rng(7))
    bed.apply(scene({ weather: { kind: 'rain', intensity: 0.9 } }))
    expect(synth.loopIds()).toContain('amb:rain')
    bed.apply(scene({ weather: { kind: 'clear', intensity: 0 } }))
    expect(synth.loopIds()).not.toContain('amb:rain')
    expect(bed.state.mix.rain).toBe(0)
  })

  it('does not put crickets in a winter afternoon', () => {
    const { synth } = build()
    const bed = new Ambience(synth, new Rng(7))
    bed.apply(scene({ hourOfDay: 14, season: 'winter' }))
    expect(synth.loopIds()).not.toContain('amb:crickets')
    bed.apply(scene({ hourOfDay: 23, season: 'summer' }))
    expect(synth.loopIds()).toContain('amb:crickets')
  })

  it('keeps every layer inside its own headroom', () => {
    const { synth } = build()
    const bed = new Ambience(synth, new Rng(7))
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      for (const kind of ['clear', 'rain', 'snow', 'fog', 'heatwave']) {
        for (let h = 0; h < 24; h += 0.5) {
          bed.apply(scene({ hourOfDay: h, season, weather: { kind, intensity: 1 } }))
          for (const [layer, level] of Object.entries(bed.state.mix)) {
            expect(Number.isFinite(level), `${layer} is not a number`).toBe(true)
            expect(level, `${layer} at ${kind}/${season}/${h}h`).toBeLessThanOrEqual(1.4)
            expect(level).toBeGreaterThanOrEqual(0)
          }
        }
      }
    }
  })

  it('ducks the whole bed while the game is paused', () => {
    const { synth } = build()
    const bed = new Ambience(synth, new Rng(7))
    bed.apply(scene({ hourOfDay: 12, speed: 1 }))
    const running = bed.state.mix.wind!
    bed.apply(scene({ hourOfDay: 12, speed: 0 }))
    expect(bed.state.mix.wind!).toBeLessThan(running)
  })
})

describe('the engine', () => {
  it('makes no sound and throws nothing before a user gesture', () => {
    expect(audio.unlocked).toBe(false)
    audio.play('chime')
    audio.setActivity('sawing')
    audio.setScene({ hourOfDay: 4 })
    audio.setMachines([{ defId: 'saw-bench', x: 0, z: 0, inUse: true }])
    audio.footstep()
    expect(audio.state().unlocked).toBe(false)
  })

  it('honours a cooldown so a warning cannot become a buzz', () => {
    const { ctx, as } = fakeContext()
    audio.unlock(as)
    const before = ctx.sources().length
    for (let i = 0; i < 20; i++) audio.play('critical')
    const once = ctx.sources().length - before
    expect(once).toBeGreaterThan(0)
    for (let i = 0; i < 20; i++) audio.play('critical')
    expect(ctx.sources().length - before, 'critical fired more than once').toBe(once)
  })

  it('hears the six nearest machines and no more', () => {
    const { ctx, as } = fakeContext()
    audio.unlock(as)
    audio.setListener(0, 0)
    const objects = Array.from({ length: 40 }, (_, i) => ({
      defId: 'saw-bench',
      x: i * 1.5,
      z: 0,
      inUse: true,
    }))
    audio.setMachines(objects)
    expect(audio.state().machines).toBe(6)
    // and everything out of earshot is not a quiet node, it is no node
    ctx.advance(1)
    audio.setMachines(objects.map((o) => ({ ...o, x: o.x + 400 })))
    expect(audio.state().machines).toBe(0)
    ctx.advance(2)
    expect(audio.state().loops.filter((id) => id.startsWith('mach:'))).toEqual([])
    // …and the ambient bed is the only thing left alive, until it is told to go
    audio.reset()
    ctx.advance(2)
    expect(audio.state().live, 'something outlived the whole engine').toBe(0)
  })

  it('stops a machine that stops being used', () => {
    const { ctx, as } = fakeContext()
    audio.unlock(as)
    audio.setListener(0, 0)
    audio.setMachines([{ defId: 'clay-press', x: 4, z: 0, inUse: true }])
    expect(audio.state().machines).toBe(1)
    ctx.advance(1)
    audio.setMachines([{ defId: 'clay-press', x: 4, z: 0, inUse: false }])
    expect(audio.state().machines).toBe(0)
    ctx.advance(2)
    expect(audio.state().loops.filter((id) => id.startsWith('mach:'))).toEqual([])
  })

  it('ignores furniture that has no business making a noise', () => {
    const { as } = fakeContext()
    audio.unlock(as)
    audio.setListener(0, 0)
    audio.setMachines([{ defId: 'filing-cabinet', x: 1, z: 0, inUse: true }])
    expect(audio.state().machines).toBe(0)
  })
})

describe('the tables', () => {
  it('gives every activity a voice and every voice a sane gain', () => {
    for (const [kind, voice] of Object.entries(ACTIVITY_VOICES)) {
      expect(voice.gain, kind).toBeGreaterThan(0)
      expect(voice.gain, kind).toBeLessThanOrEqual(0.12)
      expect(voice.frequency, kind).toBeGreaterThan(20)
    }
    for (const [room, voice] of Object.entries(ROOM_VOICES)) {
      // a room tone must sit under everything else in the room
      expect(voice.gain, room).toBeLessThanOrEqual(0.06)
    }
  })

  it('names only voices that exist', () => {
    for (const [defId, kind] of Object.entries(MACHINE_VOICES)) {
      expect(ACTIVITY_VOICES[kind], `${defId} names ${kind}`).toBeDefined()
    }
  })

  it('gives every venue kind in the village a room tone', () => {
    const kinds = [
      'church',
      'hall',
      'school',
      'clinic',
      'police',
      'gas',
      'restaurant',
      'fire',
      'store',
      'club',
      'dairy',
      'sawmill',
      'brickworks',
      'home',
    ]
    const silent = kinds.filter((k) => roomToneFor(k) === null)
    expect(silent, `no room tone for: ${silent.join(', ')}`).toEqual([])
    // …and open ground has none, which is the point
    expect(roomToneFor('field')).toBeNull()
    expect(roomToneFor(null)).toBeNull()
  })
})
