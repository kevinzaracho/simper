import {
  BrightnessContrast,
  EffectComposer,
  HueSaturation,
  N8AO,
  SMAA,
  Vignette,
} from '@react-three/postprocessing'

/**
 * Lighting pass: ambient occlusion, anti-aliasing and gentle color grading.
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
 */
export function LightingEffects({ ao = true }: { ao?: boolean }) {
  // An array rather than `{ao && …}` in the JSX: `EffectComposer` types its
  // children as elements, and a `false` child does not typecheck even though
  // React would drop it.
  const passes = [
    ...(ao
      ? [
          <N8AO
            key="ao"
            halfRes
            aoRadius={0.9}
            intensity={2.2}
            distanceFalloff={1}
            quality="performance"
            // The town view looks 200 m down the z axis; letting AO reach that
            // far is a lot of depth samples for occlusion nobody can see at
            // that size.
            screenSpaceRadius={false}
          />,
        ]
      : []),
    <SMAA key="smaa" />,
    <HueSaturation key="hue" saturation={0.12} />,
    <BrightnessContrast key="contrast" contrast={0.05} />,
    <Vignette key="vignette" eskil={false} offset={0.12} darkness={0.42} />,
  ]
  return <EffectComposer>{passes}</EffectComposer>
}
