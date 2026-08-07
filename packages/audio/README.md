# @simper/audio

Every sound in SIMPER, synthesised. **There are no asset files in this package
and there must never be any**: the game ships as a static page behind a CSP that
blocks every external host, so a sound is either arithmetic or it is silence.

Nothing here may import react, three, zustand, `@simper/ui` or the simulation.
It is handed numbers — an hour, a season, a weather, a position — and makes
noises out of them.

## The pieces

| file             | what it is                                                       |
| ---------------- | ---------------------------------------------------------------- |
| `rng.ts`         | the seeded roll every cue varies itself with                     |
| `synth.ts`       | `Synth`: the graph builder, over **any** `BaseAudioContext`      |
| `voices.ts`      | the looping voices: activities, room tones, which machines carry |
| `cues.ts`        | the one-shots, as recipes                                        |
| `ambience.ts`    | the layered bed and its scatter (birds, crickets, thunder)       |
| `engine.ts`      | `audio`: settings, cooldowns, the unlock gesture, the tab        |
| `fakeContext.ts` | a WebAudio graph _recorder_, so the tests can run in Node        |

`Synth` taking any context is the load-bearing decision. It is why the tests can
render the real thing rather than a model of it.

## Hearing it

```
node packages/audio/tools/audition.mjs           # render everything, measure it
node packages/audio/tools/audition.mjs --page    # a page you can click through
node packages/audio/tools/audition.mjs --cost    # what it costs the frame
```

The first mode builds `Synth` on an `OfflineAudioContext` in a real Chromium,
renders every cue, every ambient scene, a wound-on clock's worth of scatter and
a saw bench at five ranges, and fails if anything clips, renders silence, never
decays, or produces a NaN. **It takes no port and starts no dev server.**

The second writes a self-contained HTML file to the temp directory — one button
per sound, the hour and the weather on sliders — and then clicks every control
in a headless browser to prove the page works. Open it and listen: it is the
only way anybody finds out whether the sawmill sounds like a sawmill.

## Rules learned the hard way

- **A one-shot that never decays is an oscillator that never stops.** The
  offline render asserts every cue's tail ends before the buffer does.
- **`exponentialRampToValueAtTime(0, …)` throws in a browser.** Every envelope
  ends at `1e-4`; `fakeContext` throws on zero too, so a stub cannot hide it.
- **Levels are a table, not a habit.** `BUS_TRIM` in `synth.ts` sets the
  absolute loudness once so the cue gains can stay _relative_ to each other.
- **Nothing exists before a user gesture.** No `AudioContext` is constructed
  until `audio.unlock()`, and every method is a no-op until then.
- **A hidden tab is a suspended context**, not a quiet one.
