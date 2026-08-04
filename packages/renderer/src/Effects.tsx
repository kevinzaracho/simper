import {
  BrightnessContrast,
  EffectComposer,
  HueSaturation,
  N8AO,
  SMAA,
  Vignette,
} from '@react-three/postprocessing'

/**
 * Lighting pass v1: ambient occlusion, anti-aliasing and gentle color grading.
 * Beauty comes from light, not geometry — keep effects subtle and fast.
 */
export function LightingEffects() {
  return (
    <EffectComposer>
      <N8AO aoRadius={1.1} intensity={2.2} distanceFalloff={1} quality="performance" />
      <SMAA />
      <HueSaturation saturation={0.12} />
      <BrightnessContrast contrast={0.05} />
      <Vignette eskil={false} offset={0.12} darkness={0.42} />
    </EffectComposer>
  )
}
