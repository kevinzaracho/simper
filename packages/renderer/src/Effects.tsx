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
import { useCallback, type ReactElement } from 'react'
import { ART, TONE_MAPPING } from './artDirection'
import { aoColourFrom, aoModeFrom, aoNumberFrom, curveFrom, pageQuery } from './urlOverrides'

/**
 * The one-page-load URL overrides — `?tone=`, `?ao=`, `?ao-*` — live in
 * `urlOverrides.ts`, apart from this file and importing nothing, because they
 * are the code that produced the most expensive wrong answer in this project's
 * history and they have to be testable without a graphics card. **Read that
 * file's header before touching any of them.**
 *
 * What each is for:
 *
 * - **`?tone=neutral`** — a treatment owns its film curve, and choosing between
 *   two curves is a decision made by *looking*. The only honest way to put two
 *   curves side by side is two identical pages that differ in one word; the
 *   alternative is a one-word edit sitting in a shared working tree for the
 *   length of a screenshot run, which is how a temporary value gets swept into
 *   somebody else's commit. It reaches only the presets that mount a composer —
 *   on `low` the curve is `FilmCurve`'s to write, because `EffectComposer` is
 *   what takes tone mapping off the renderer in the first place.
 * - **`?ao=1`** — N8AO's own display modes, off the compositor's `renderMode`
 *   branch: **0** the graded scene, **1** the occlusion term alone on white,
 *   **2** the scene with the pass bypassed, **3** a split of 0 against 2, **4**
 *   a split of 1 against 2. *"The shadows are too dark on high"* is a report
 *   about a pass mixed into everything else, and **0 against 2 is the only
 *   measurement that can say what the pass adds** — it is what
 *   `tools/screenshots/ao.mjs` shoots and `diff.mjs` counts.
 * - **`?ao-intensity=2.2`** and the rest — a ladder costs page loads instead of
 *   edits to a token three other agents are committing around.
 * - **`?ao-debug=1`** — publishes the live pass on `window.__simperAo`, which is
 *   how `tools/screenshots/ao-probe.mjs` reads its buffers back.
 *
 * None of them is written to storage and none is documented in game.
 */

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
 * Re-measured in 2026-08 the other way round — **vsync off**, the pass toggled
 * on and off in one page, three A/B/A/B rounds, indoor zoom at 1280×800, and a
 * machine somebody else was also using, so read the ratio and not the numbers:
 * **10.1 / 10.1 / 12.7 ms with the occlusion against 5.8 / 5.8 / 5.7 without.**
 * It roughly doubles the frame, which agrees in direction with the table above.
 *
 * **With vsync on, both arms read 16.7 ms and this question cannot be asked at
 * all.** A stage quoted "60 fps at `high` town-wide" from exactly that and it is
 * a ceiling, not a measurement.
 *
 * And it *earns* it: `high` against the same frame with the pass bypassed
 * (`?ao=2`) changes 30-40% of the pixels, and `medium` against that bypassed
 * arm is the same picture to 0.03% — so `high` is `medium` plus this pass, and
 * this pass is contact shading you can see. See HANDOFF stage AI; the claim
 * that it produces nothing is retracted.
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
 *
 *   Naming it was not enough: the table that turns the name into
 *   `postprocessing`'s integer was one too high in every row, so `medium` and
 *   `high` went on being graded with a curve nobody chose — and for two of the
 *   four treatments, with no curve at all, because an out-of-range mode is a
 *   silent copy rather than an error. See `TONE_MAPPING` and its guard in
 *   `toneMapping.test.ts`. **Never write an integer here.**
 * - **The occlusion is zoom-aware.** Its radius was 0.9 *metres*, which at the
 *   town-wide camera is a fraction of a pixel, so the backlog's "`high` and
 *   `medium` differ by a vignette" was literally true: the most expensive pass
 *   in the renderer was invisible in the view the owner plays in. In screen
 *   space the radius is pixels and the pass costs and shows the same at every
 *   zoom.
 */
export function LightingEffects({ ao = true }: { ao?: boolean }) {
  const { post } = ART
  const url = pageQuery()
  /**
   * The live `N8AOPostPass`, published on `window.__simperAo` under `?ao-debug`.
   *
   * Every question worth asking about this pass is about state nothing else can
   * see: which depth texture postprocessing handed it, whether it decided the
   * scene is transparency-aware, and what is actually in its internal buffers.
   * Two stages in a row reasoned about that from the shipped source and got a
   * plausible wrong answer, so the pass is reachable now and the answers are
   * read off it.
   *
   * Gated on the parameter and never written to storage, exactly like `?ao=`
   * and `?tone=`: a handle onto a render pass is not something a player's page
   * should be carrying.
   */
  const publishAo = useCallback((pass: unknown) => {
    if (!pageQuery().has('ao-debug')) return
    ;(globalThis as unknown as Record<string, unknown>).__simperAo = pass
  }, [])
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
        ref={publishAo}
        /**
         * Quarter of the pixels for a soft, low-frequency signal — and it is
         * the single biggest lever on this pass's cost.
         *
         * `?ao-halfres=0` turns it off for one page load, because the half-res
         * path is a *different shader* (`#define HALFRES` selects a
         * depth-aware upsample instead of a straight read), so "is the
         * occlusion wrong, or is the upsample wrong" is a question you can only
         * answer by taking it out.
         */
        halfRes={aoNumberFrom(url, 'halfres', 1) > 0}
        // Pixels, not metres. `screenSpaceRadius` is what makes an occlusion
        // pass mean the same thing on a doorstep and across a village; with a
        // world radius the town-wide view sampled inside one texel and the
        // whole pass did nothing but cost.
        screenSpaceRadius
        aoRadius={aoNumberFrom(url, 'radius', post.aoPixelRadius)}
        intensity={aoNumberFrom(url, 'intensity', post.aoIntensity)}
        color={aoColourFrom(url, post.aoColor)}
        /**
         * How far the occlusion reaches beyond its own radius, as a multiple of
         * it — `distanceFalloffToUse = radiusToUse * distanceFalloff` in the
         * shipped shader, under `screenSpaceRadius`. A token rather than the
         * literal `1` it was, because 1 means *"a sample as far away as the
         * whole radius still occludes at full weight"*: on a 42-pixel radius
         * that is a building darkening its neighbour, which is a wash and not
         * contact shading. Every other treatment keeps 1, so nothing but
         * `diorama` moves.
         */
        distanceFalloff={aoNumberFrom(url, 'falloff', post.aoFalloff)}
        quality="performance"
        renderMode={aoModeFrom(url)}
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
    <ToneMapping key="tone" mode={TONE_MAPPING[curveFrom(url, post.toneMapping)].post as never} />,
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
  return <EffectComposer multisampling={aoNumberFrom(url, 'msaa', 8)}>{passes}</EffectComposer>
}
