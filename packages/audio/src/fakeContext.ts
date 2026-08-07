/**
 * A WebAudio graph recorder, so the synthesis can be tested in Node.
 *
 * This does **no** signal processing and is not trying to. It answers the
 * questions that can be got wrong in the graph rather than in the sound: does
 * anything schedule a NaN, does every envelope end, does every source that
 * starts also stop, is anything still running after the thing that owned it
 * went away. Those are the bugs that leak oscillators and blow the mix; the
 * ones that need actual samples — peak level, clipping, the length of a tail —
 * are measured for real in a browser by `tools/audition.mjs`, against an
 * `OfflineAudioContext` and the same `Synth`.
 *
 * Two failure modes worth knowing about, both of which this catches:
 * `exponentialRampToValueAtTime(0, …)` throws in a real browser and is silently
 * fine in a hand-rolled stub, and a `stop()` that is never called is invisible
 * until the twentieth minute of play.
 */

export interface ParamEvent {
  kind: 'set' | 'expo' | 'linear' | 'target' | 'cancel'
  value: number
  time: number
}

export class FakeParam {
  value: number
  readonly events: ParamEvent[] = []

  constructor(value = 0) {
    this.value = value
  }

  setValueAtTime(value: number, time: number): FakeParam {
    this.events.push({ kind: 'set', value, time })
    this.value = value
    return this
  }

  exponentialRampToValueAtTime(value: number, time: number): FakeParam {
    // The browser throws on a target of exactly zero. Mirror that: a test that
    // passes here and throws in Chrome is worse than no test.
    if (value === 0) throw new RangeError('exponentialRampToValueAtTime(0) is not allowed')
    this.events.push({ kind: 'expo', value, time })
    this.value = value
    return this
  }

  linearRampToValueAtTime(value: number, time: number): FakeParam {
    this.events.push({ kind: 'linear', value, time })
    this.value = value
    return this
  }

  setTargetAtTime(value: number, time: number, constant: number): FakeParam {
    this.events.push({ kind: 'target', value, time })
    void constant
    this.value = value
    return this
  }

  cancelScheduledValues(time: number): FakeParam {
    this.events.push({ kind: 'cancel', value: this.value, time })
    return this
  }
}

export class FakeNode {
  readonly connections: FakeNode[] = []
  readonly params = new Map<string, FakeParam>()
  disconnected = false

  constructor(
    readonly nodeKind: string,
    readonly ctx: FakeContext,
  ) {}

  protected param(name: string, initial = 0): FakeParam {
    let found = this.params.get(name)
    if (!found) {
      found = new FakeParam(initial)
      this.params.set(name, found)
    }
    return found
  }

  connect(target: FakeNode | FakeParam): FakeNode | FakeParam {
    if (target instanceof FakeNode) this.connections.push(target)
    return target
  }

  disconnect(): void {
    this.disconnected = true
  }
}

export class FakeSource extends FakeNode {
  started: number | null = null
  stopped: number | null = null
  onended: (() => void) | null = null

  start(when = 0, offset?: number): void {
    if (this.started !== null) throw new Error('a source may only be started once')
    void offset
    this.started = when
    this.ctx.running.add(this)
  }

  stop(when = 0): void {
    if (this.started === null) throw new Error('stop() before start()')
    if (this.stopped !== null) throw new Error('a source may only be stopped once')
    this.stopped = when
  }

  /** What the browser does when the source reaches its stop time. */
  end(): void {
    this.ctx.running.delete(this)
    this.onended?.()
  }
}

export class FakeOscillator extends FakeSource {
  type: OscillatorType = 'sine'
  get frequency(): FakeParam {
    return this.param('frequency', 440)
  }
  get detune(): FakeParam {
    return this.param('detune')
  }
}

export class FakeBufferSource extends FakeSource {
  buffer: { duration: number } | null = null
  loop = false
  get playbackRate(): FakeParam {
    return this.param('playbackRate', 1)
  }
}

export class FakeGain extends FakeNode {
  get gain(): FakeParam {
    return this.param('gain', 1)
  }
}

export class FakeFilter extends FakeNode {
  type: BiquadFilterType = 'lowpass'
  get frequency(): FakeParam {
    return this.param('frequency', 350)
  }
  get Q(): FakeParam {
    return this.param('Q', 1)
  }
}

export class FakePanner extends FakeNode {
  panningModel: PanningModelType = 'equalpower'
  distanceModel: DistanceModelType = 'inverse'
  refDistance = 1
  maxDistance = 10000
  rolloffFactor = 1
  get positionX(): FakeParam {
    return this.param('positionX')
  }
  get positionY(): FakeParam {
    return this.param('positionY')
  }
  get positionZ(): FakeParam {
    return this.param('positionZ')
  }
}

export class FakeCompressor extends FakeNode {
  get threshold(): FakeParam {
    return this.param('threshold', -24)
  }
  get knee(): FakeParam {
    return this.param('knee', 30)
  }
  get ratio(): FakeParam {
    return this.param('ratio', 12)
  }
  get attack(): FakeParam {
    return this.param('attack', 0.003)
  }
  get release(): FakeParam {
    return this.param('release', 0.25)
  }
}

export class FakeContext {
  currentTime = 0
  sampleRate = 44100
  readonly nodes: FakeNode[] = []
  readonly running = new Set<FakeSource>()
  readonly listener = {
    positionX: new FakeParam(),
    positionY: new FakeParam(),
    positionZ: new FakeParam(),
  }

  private track<T extends FakeNode>(node: T): T {
    this.nodes.push(node)
    return node
  }

  createGain(): FakeGain {
    return this.track(new FakeGain('gain', this))
  }
  createBiquadFilter(): FakeFilter {
    return this.track(new FakeFilter('filter', this))
  }
  createOscillator(): FakeOscillator {
    return this.track(new FakeOscillator('oscillator', this))
  }
  createBufferSource(): FakeBufferSource {
    return this.track(new FakeBufferSource('buffer-source', this))
  }
  createPanner(): FakePanner {
    return this.track(new FakePanner('panner', this))
  }
  createDynamicsCompressor(): FakeCompressor {
    return this.track(new FakeCompressor('compressor', this))
  }
  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    const data = new Float32Array(length)
    return {
      duration: length / sampleRate,
      length,
      numberOfChannels: channels,
      sampleRate,
      getChannelData: () => data,
    } as unknown as AudioBuffer
  }

  /** Advance the clock and end everything whose stop time has passed. */
  advance(seconds: number): void {
    this.currentTime += seconds
    for (const source of [...this.running]) {
      if (source.stopped !== null && source.stopped <= this.currentTime) source.end()
    }
  }

  /** Every source ever created, whether it stopped, and when. */
  sources(): FakeSource[] {
    return this.nodes.filter((n): n is FakeSource => n instanceof FakeSource)
  }

  /** Every scheduled value on every parameter, for the NaN sweep. */
  allEvents(): ParamEvent[] {
    return this.nodes.flatMap((n) => [...n.params.values()].flatMap((p) => p.events))
  }
}

/** The cast every test needs; the shape is right, the DSP is absent. */
export function fakeContext(): { ctx: FakeContext; as: BaseAudioContext } {
  const ctx = new FakeContext()
  return { ctx, as: ctx as unknown as BaseAudioContext }
}
