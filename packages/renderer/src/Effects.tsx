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
 * **Ambient occlusion is by far the most expensive thing the renderer does.**
 * Measured on the owner's card (Radeon RX 550), town-wide, 432 draw calls and
 * 27k triangles:
 *
 * | preset | what runs | fps |
 * | --- | --- | --- |
 * | high | this pass + shadows | 2 |
 * | medium | shadows only | 12 |
 * | low | neither | 19 |
 *
 * Six times the frame time for one screen-space pass. The geometry was never
 * the problem on this machine and two sessions spent optimising it — this is
 * why `getRenderStats` now exists, and why the table above is written down
 * rather than remembered.
 *
 * `halfRes` is the single biggest lever on N8AO: the AO buffer is a soft,
 * low-frequency signal, so quarter of the pixels costs almost nothing visible
 * and roughly quarters the work.
 */
export function LightingEffects() {
  return (
    <EffectComposer>
      <N8AO
        halfRes
        aoRadius={0.9}
        intensity={2.2}
        distanceFalloff={1}
        quality="performance"
        // The town view looks 200 m down the z axis; letting AO reach that far
        // is a lot of depth samples for occlusion nobody can see at that size.
        screenSpaceRadius={false}
      />
      <SMAA />
      <HueSaturation saturation={0.12} />
      <BrightnessContrast contrast={0.05} />
      <Vignette eskil={false} offset={0.12} darkness={0.42} />
    </EffectComposer>
  )
}
