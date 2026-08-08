import {
  BrightnessContrast,
  ColorDepth,
  EffectComposer,
  HueSaturation,
  N8AO,
  SMAA,
  TiltShift2,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing'
import type { ReactElement } from 'react'
import { ART, TONE_MAPPING } from './artDirection'

/**
 * Lighting pass: ambient occlusion, anti-aliasing and colour grading.
 * Beauty comes from light, not geometry — keep effects subtle and fast.
 *
 * **Ambient occlusion is by far the most expensive thing the renderer does,
 * and the rest of this chain is nearly free.** That distinction is the whole
 * reason `ao` is a prop. Measured on the owner's card (Radeon RX 550), the
 * whole village in frame, camera asserted at (117.6, 92.4, 117.6), the *pixel
 * ratio pinned* so all three arms draw the same 1.30 Mpx, and the shadow pass
 * on in all three — frame period from rAF to rAF, p25 because the machine had
 * other work on it:
 *
 * | what runs | ms/frame |
 * | --- | --- |
 * | this chain, AO included | 25-43 |
 * | this chain without `<N8AO>` | 11-17 |
 * | no composer at all | 9-13 |
 *
 * So SMAA plus the grade plus the vignette — everything the picture's *look*
 * comes from — is 2-5 ms, and the occlusion is another 14-20 on top. `medium`
 * can afford the look; only `high` can afford the occlusion.
 *
 * Repeated on an **idle** machine once the other agents had finished, three
 * pairs, same page, same camera, 1.30 Mpx in all three arms:
 *
 * | preset | what runs | median frame | fps |
 * | --- | --- | --- | --- |
 * | high | shadows + grade + AO | 25.9-31.0 ms | 32-39 |
 * | medium | shadows + grade | 13.0-14.6 ms | 68-77 |
 * | low | neither | ~13 ms | ~77 |
 *
 * **`low` is not faster than `medium`.** Turning off the shadow pass *and* the
 * whole colour grade buys nothing measurable on this card — which is the
 * evidence that giving `medium` the grade costs the player nothing, and the
 * reason `low` now exists for machines this one cannot speak for rather than
 * for this one.
 *
 * Two things this table corrects. It is **not six times**: the "high 2 fps,
 * medium 12, low 19" that Effects.tsx, GOTCHAS and HANDOFF all carried was
 * measured on a machine that turned out to have a game running on the other
 * half of the GPU, and HANDOFF's own later idle table (38/70/65) already
 * disagreed with it without anyone reconciling the two. And it is **not
 * resolution**: `dpr` was unpinned on `high` only, which sounded like an
 * explanation and is not one on a display at 100% — see `GRAPHICS_DPR` in
 * `apps/game/src/App.tsx` for what that variable really costs and where.
 *
 * `halfRes` is the single biggest lever on N8AO: the AO buffer is a soft,
 * low-frequency signal, so quarter of the pixels costs almost nothing visible
 * and roughly quarters the work.
 *
 * ## What this chain says, as opposed to what it does
 *
 * Every number below now comes from `artDirection.ts`, because a colour grade
 * is not a set of small adjustments — it is half of what a look *is*, and it
 * has to agree with the palette and the light rig or it is a filter over the
 * top of somebody else's picture. The two structural changes, which are true
 * of every treatment including `base`:
 *
 * - **Tone mapping is named.** `EffectComposer` sets the renderer's own
 *   `toneMapping` to `NoToneMapping` for as long as it is mounted, so with the
 *   post chain on, this game had *none* — while `low`, which mounts no
 *   composer, kept R3F's ACES default. Two presets of the same game were
 *   graded differently and nothing in the repo said so.
 * - **The occlusion is zoom-aware.** Its radius was 0.9 *metres*, which at the
 *   town-wide camera is a fraction of a pixel, so the backlog's "`high` and
 *   `medium` differ by a vignette" was literally true: the most expensive pass
 *   in the renderer was invisible in the view the owner plays in. In screen
 *   space the radius is pixels and the pass costs and shows the same at every
 *   zoom.
 */
export function LightingEffects({ ao = true }: { ao?: boolean }) {
  const { post } = ART
  // An array rather than `{ao && …}` in the JSX: `EffectComposer` types its
  // children as elements, and a `false` child does not typecheck even though
  // React would drop it.
  const passes: ReactElement[] = []
  // A treatment may refuse the occlusion outright, and one does: flat
  // illustration has no soft gradients in it by construction, and a half-res
  // occlusion buffer run through a posterise pass is not shading, it is
  // *speckle* — measured off the first flat screenshot, a mottled patch across
  // the whole lawn.
  if (ao && post.aoIntensity > 0) {
    passes.push(
      <N8AO
        key="ao"
        halfRes
        // Pixels, not metres. `screenSpaceRadius` is what makes an occlusion
        // pass mean the same thing on a doorstep and across a village; with a
        // world radius the town-wide view sampled inside one texel and the
        // whole pass did nothing but cost.
        screenSpaceRadius
        aoRadius={post.aoPixelRadius}
        intensity={post.aoIntensity}
        color={post.aoColor}
        distanceFalloff={1}
        quality="performance"
      />,
    )
  }
  passes.push(<SMAA key="smaa" />)
  if (post.tiltShift > 0) {
    // The miniature: a band of focus across the middle and blur at the top and
    // bottom of frame. Cheaper than a depth-of-field pass and it is the *right*
    // cheat here — the subject is a model on a table, not a lens.
    // The band of focus runs nearly the whole frame. The first attempt was
    // 0.28-0.72 at blur 0.42 and it blurred a third of a classroom into
    // porridge — a look that makes the game unreadable is not a look, it is a
    // bug with a mood board. This is a *suggestion* of a lens, at the very top
    // and bottom of frame, where nothing the player has to read ever is.
    passes.push(
      <TiltShift2 key="tilt" blur={post.tiltShift} taper={0.6} start={[0, 0.14]} end={[1, 0.9]} />,
    )
  }
  passes.push(
    <ToneMapping key="tone" mode={TONE_MAPPING[post.toneMapping].post as never} />,
    <HueSaturation key="hue" saturation={post.saturation} />,
    <BrightnessContrast key="contrast" contrast={post.contrast} brightness={post.brightness} />,
  )
  if (post.posterise > 0) {
    /**
     * `ColorDepth` takes a *total* bit depth and gives each channel a quarter
     * of it, so a request for `n` levels a channel is `4 · log₂ n` bits.
     * Writing "6" and getting sixty-four levels is a posterise pass that does
     * nothing, which is how this sort of effect usually ends up shipped.
     */
    passes.push(<ColorDepth key="posterise" bits={Math.round(4 * Math.log2(post.posterise))} />)
  }
  passes.push(
    <Vignette
      key="vignette"
      eskil={false}
      offset={post.vignetteOffset}
      darkness={post.vignetteDarkness}
    />,
  )
  return <EffectComposer>{passes}</EffectComposer>
}
