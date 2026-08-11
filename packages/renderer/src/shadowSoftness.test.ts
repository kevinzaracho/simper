import { describe, expect, it } from 'vitest'
import { SHADOW_SOFTNESS_CEILING, TREATMENTS, treatment } from './artDirection'

/**
 * The PCF kernel has a ceiling, and it is not a matter of taste.
 *
 * ## Why this file exists
 *
 * `shadowSoftness` is `light.shadow.radius`, and it reads like a dial: bigger
 * number, softer shadow. It is not. three r185's PCF branch
 * (`three/src/renderers/shaders/ShaderChunk/shadowmap_pars_fragment.glsl.js`)
 * spends the radius on exactly **five** taps:
 *
 *     float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
 *     shadow = ( texture(…, vogelDiskSample(0, 5, phi) * radius …) + … ) * 0.2;
 *
 * where `radius = shadowRadius * texelSize.x`. Each tap is a hardware
 * `sampler2DShadow` fetch — bilinear, so about one texel wide. Five footprints
 * of radius ~1 cover a disk of radius R only while the gaps between adjacent
 * Vogel taps stay under about two texels; past that the taps stop touching and
 * the "blur" becomes a **stipple**, rotated per pixel by noise keyed on
 * `gl_FragCoord`, i.e. a pattern that sticks to the screen while the shadow
 * slides under it.
 *
 * `diorama` shipped at **2.4**, chosen — reasonably, and with a comment saying
 * so — because a painted look wants a gradient rather than a step. The owner
 * played it and reported *"las sombras tienen mucho diente de sierra"*. It was
 * photographed at four zooms against a ladder of radii, and against an arm that
 * doubled `SHADOW_MAP` while holding the kernel's width in world units: the map
 * size changed **nothing**, every value at or under 1.4 was clean, and 2.4 was a
 * visible stipple at every zoom.
 *
 * ## Why a test rather than a comment
 *
 * This is a *taste*-shaped bug, which is the kind a comment does not stop. The
 * next person who wants a softer shadow for a new treatment will reach for this
 * exact number, for this exact reason, and get this exact artefact — and the
 * artefact is two pixels wide, so it survives a screenshot, a montage and a
 * glance. Nothing else in the repo can see it: it is invisible to draw calls,
 * to the mesh census, to the frame time and to every existing spec.
 *
 * The honest limitation: this asserts the *ceiling*, not the picture. It cannot
 * tell you 1.2 looks better than 1.0. It can only stop the next 2.4.
 */
describe('the PCF kernel', () => {
  it.each(TREATMENTS)('%s asks for a kernel five taps can actually fill', (name) => {
    const { shadowSoftness } = treatment(name).light
    expect(
      shadowSoftness,
      `${name} asks for a ${shadowSoftness}-texel PCF disk; three r185 lays five taps on it, ` +
        `so anything over ${SHADOW_SOFTNESS_CEILING} is a stipple rather than a blur`,
    ).toBeLessThanOrEqual(SHADOW_SOFTNESS_CEILING)
  })

  it('is a positive number everywhere — zero is a one-tap hard edge', () => {
    for (const name of TREATMENTS) {
      expect(treatment(name).light.shadowSoftness).toBeGreaterThan(0)
    }
  })

  /**
   * The other half of the pair, and the reason it is asserted here rather than
   * left to the eye: `shadow.intensity` ends `mix(1.0, shadow, shadowIntensity)`
   * in the same shader, so 0 is *no cast shadow at all* — which looks exactly
   * like the `far`-plane failure GOTCHAS warns about, and would be diagnosed as
   * one.
   */
  it('keeps every treatment casting a shadow at all', () => {
    for (const name of TREATMENTS) {
      const { shadowStrength } = treatment(name).light
      expect(shadowStrength, `${name} casts no shadow`).toBeGreaterThan(0.2)
      expect(shadowStrength).toBeLessThanOrEqual(1)
    }
  })
})
