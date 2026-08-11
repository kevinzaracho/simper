/**
 * What this game looks like, stated once.
 *
 * The complaint that started this was *"da la sensación de que es un juego muy
 * barato"*, and the diagnosis is not the geometry. Every shape in this village
 * is a procedural box — there is not one texture or model file in the repo and
 * there never will be, because it ships as a static offline page — and boxes
 * are a perfectly good thing for a game to be made of. What reads as cheap is
 * that the boxes are lit and coloured by nobody in particular: flat-ish colours
 * reaching for soft realism (terracotta, slate, sage) and landing between two
 * looks without committing to either.
 *
 * So this file is a *commitment*, and there are three of them to choose
 * between. A treatment is not a filter over the top; it owns the palette, the
 * light rig, the material response, the atmosphere and the post chain, and each
 * of those is a number some other file used to write down by hand.
 *
 * ## Choosing one
 *
 * From the settings panel, or `?art=voxel` on the URL. The panel is the
 * player's way in and the URL is the screenshot tools' — it wins for one page
 * load and **never writes to storage**, so a tool photographing `voxel` cannot
 * change what the player sees next time they open the game.
 *
 * `ART` is a single mutable object, swapped in place by `applyTreatment` so
 * that every `ART.x` call site keeps working with no plumbing. The store is the
 * only writer of `ART_STORAGE_KEY`; a second reader would be a second copy of
 * the fact.
 *
 * ## The rule that makes a live switch safe
 *
 * **A module-level cache derived from `ART` must have the treatment in its
 * key.** Half a treatment is baked into geometry and materials that are built
 * once and shared for the life of the page — `parts.ts` bakes colour into
 * vertices, `surfaceMaterial` bakes the palette, the shading model, the
 * roughness and `flatShading` into a material — and a React remount does not
 * clear a module-level `Map`. A cache that forgets the treatment hands the old
 * look to whatever it covers, and the picture becomes a mixture of two: a
 * village where the houses changed and the sofas did not. `sharedMaterial` in
 * `surface.ts` is the one place to put a shared material for that reason.
 *
 * The default is `base` — the game exactly as it was — so nothing about the
 * shipped build changes until somebody picks.
 */

/** The three candidates, plus the control. */
export type Treatment = 'base' | 'voxel' | 'diorama' | 'flat'

/**
 * Every look there is, in the order the tables and the tests read them off.
 *
 * Exported because the settings panel mirrors this union (`packages/ui` may not
 * depend on `packages/renderer`) and `store.test.ts` asserts the two lists are
 * the same set — a mirror nobody checks is a copy with a delay on it.
 */
export const TREATMENTS: readonly Treatment[] = ['base', 'voxel', 'diorama', 'flat']

export const isTreatment = (value: unknown): value is Treatment =>
  TREATMENTS.includes(value as Treatment)

/** Where the player's choice lives. **The store is the only writer.** */
export const ART_STORAGE_KEY = 'simper-art'

/** What a player who has never opened the settings panel gets. */
export const DEFAULT_TREATMENT: Treatment = 'base'

/** How a surface answers light. */
export interface MaterialTokens {
  /**
   * Faceted or smoothed. Every mesh in this game is flat-shaded today, which
   * is the right answer for a model kit and the wrong one for painted wood.
   */
  flatShading: boolean
  /** Matte through to slightly sheened; nothing here is ever glossy. */
  roughness: number
  /**
   * Physically-based, or the cheap diffuse-only one.
   *
   * Measured (GOTCHAS, "Performance"): on the big matte surfaces Lambert is
   * worth 14% of a software frame and looks identical, because there is no
   * environment map for the GGX lobe to reflect. Standard earns its keep only
   * where a treatment actually wants a highlight.
   */
  lit: 'lambert' | 'standard'
}

/** The sun, the sky and the fill — the three lights the whole village has. */
export interface LightTokens {
  /**
   * How hard the sun is, against the fill.
   *
   * This is *the* number. The game shipped with ambient 0.55 and hemisphere
   * 0.33 against a sun of 1.6 — a key-to-fill ratio near 1.8 — which is why
   * every photograph of it is flat: a wall facing the sun and a wall facing
   * away are nearly the same colour, so the boxes have no form. A crisp
   * terminator wants 4:1 or more; a painted diorama wants less, because the
   * whole point of that look is that light wraps.
   */
  sunScale: number
  /** Sky-to-ground fill, as a fraction of what the keyframes ask for. */
  hemiScale: number
  /** Flat, directionless fill. Kept small in every treatment on purpose. */
  ambientScale: number
  /**
   * The PCF kernel, **in shadow-map texels** — and it has a hard ceiling.
   *
   * This is `light.shadow.radius`, and three r185 spends it in a very specific
   * way (`shadowmap_pars_fragment.glsl.js`, `SHADOWMAP_TYPE_PCF`): **five**
   * Vogel-disk taps over `shadowRadius × texelSize`, rotated per pixel by
   * interleaved gradient noise keyed on `gl_FragCoord.xy`. Each tap is a
   * hardware `sampler2DShadow` fetch, so it is bilinear over about one texel.
   *
   * So five ~1-texel footprints have to cover a disk of radius R, and past
   * about `SHADOW_SOFTNESS_CEILING` they no longer touch: what you get is not a
   * blur, it is a **dither** — a stochastic stipple that, because the noise is
   * keyed on the screen, sticks to the glass while the shadow slides under it.
   * That is precisely what the owner reported as *"las sombras tienen mucho
   * diente de sierra"*, and it is a property of the sampler rather than of any
   * number in this file: **there is no value of this token that buys a genuinely
   * soft shadow.** A soft shadow in this renderer would need many more taps
   * (a custom chunk) or a variance map, which changes what casts.
   *
   * Photographed at four zooms, four values, magnified: see stage AH in
   * HANDOFF. Doubling `SHADOW_MAP` while holding this constant in world units
   * changed **nothing**, which is what rules the texel out as the cause.
   */
  shadowSoftness: number
  /** Shadow darkness, as an opacity of the un-lit surface. */
  shadowStrength: number
}

/**
 * The widest PCF kernel that is still a blur rather than a stipple.
 *
 * Derived, not chosen. three r185 lays **five** taps on a Vogel disk of radius
 * `R` texels, at radii `sqrt((i + 0.5) / 5) · R` — 0.32, 0.55, 0.71, 0.84,
 * 0.95 — each one a hardware `sampler2DShadow` fetch, i.e. bilinear over about
 * one texel. Five footprints of radius ~1 tile a disk only while the gaps
 * between adjacent taps stay under ~2 texels, which puts the ceiling at about
 * 1.5. Above it the taps stop touching and the edge becomes a stochastic
 * stipple that reads as a saw-tooth.
 *
 * Held by `shadowSoftness.test.ts` for every treatment, because this is a
 * *taste*-shaped bug: the number that dithered was set by somebody reaching for
 * a softer shadow, which is exactly what the token appears to offer.
 */
export const SHADOW_SOFTNESS_CEILING = 1.5

/** Sky, haze and the horizon. */
export interface AtmosphereTokens {
  /**
   * A dome behind the world, or the flat clear colour the game had.
   *
   * A single flat cyan is the cheapest sky there is and it reads as a cheap
   * sky. The dome is one draw call and a vertical gradient — the first thing
   * that makes the horizon stop looking like a cut edge.
   */
  skyDome: boolean
  /** How much darker the zenith is than the horizon. */
  skyGradient: number
  /** Multipliers on the fog distances the keyframes ask for. */
  fogNearScale: number
  fogFarScale: number
  /** How far the haze is pulled toward the sky colour. 1 = pure sky. */
  hazeTowardSky: number
  /**
   * How much the ground varies in colour, patch to patch, 0..1 of a shade.
   *
   * The largest single object in every screenshot this game has ever taken is
   * an unbroken slab of one green covering a third to a half of the frame, and
   * a surface with no variation in it is the most reliable tell of a cheap
   * render there is — nothing in the world is one colour. This costs no draw
   * calls and no texture: the plane is subdivided and each patch is tinted in
   * its vertices from a seeded roll, so it is a thousand triangles in the same
   * single call the flat plane was.
   */
  groundVariation: number
  /**
   * How much colour the ground gives up after dark, 0..1 of the way to a cool
   * grey of its own luminance.
   *
   * A dim light is a *multiply*, and a multiply cannot take chroma out of
   * anything: at half past nine at night the village's lawns were the same
   * green they are at noon, only darker, which is most of why the night shots
   * read as daylight colours under a dark sky. Eyes lose colour before they
   * lose lightness, so something has to say so, and it belongs here rather than
   * in the light rig — how much of its palette a look keeps in the dark is a
   * decision the look makes. See `nightWash` in `ground.ts`.
   */
  nightDesaturation: number
}

/** The film curves worth choosing between here. */
export type ToneCurve = 'aces' | 'agx' | 'neutral'

/**
 * The same curve in both numberings: three's `toneMapping` constant, and
 * `postprocessing`'s `ToneMappingMode`. They are not the same integers.
 *
 * **The trap, and it cost this game its colour for a whole stage.**
 * `postprocessing`'s enum reads
 * `… UNCHARTED2: 4, OPTIMIZED_CINEON: 5, CINEON: 5, ACES_FILMIC: 6, AGX: 7,
 * NEUTRAL: 8` — `CINEON` and `OPTIMIZED_CINEON` are **the same value**, an
 * alias for one slot, not two. Counting them as two puts every row below one
 * too high, and the consequence is not an error: `ToneMappingEffect`'s `mode`
 * setter falls through to `default: defines.set('toneMapping(texel)', 'texel')`,
 * so an out-of-range mode is a **straight copy** — no tone mapping at all,
 * silently, on exactly the presets that mount a composer. Two of the four
 * treatments shipped that way, one line under the comment that exists to
 * prevent it.
 *
 * Both columns are asserted against the installed packages in
 * `artDirection.test.ts`. This bug is bump-shaped; the test is the guard.
 */
export const TONE_MAPPING: Record<ToneCurve, { three: number; post: number }> = {
  aces: { three: 4, post: 6 },
  agx: { three: 6, post: 7 },
  neutral: { three: 7, post: 8 },
}

/** The screen-space pass. */
export interface PostTokens {
  /**
   * Ambient occlusion strength, and how far it reaches in *pixels*.
   *
   * `aoIntensity` is an **exponent, not a blend**: the shipped shader is
   * `float finalAo = pow(texel.r, intensity)` (`n8ao/dist/N8AO.js`), so 3.4
   * turns a gentle 0.9 of occlusion into 0.70 and a mild 0.7 into 0.30. It
   * compounds badly with `aoColor`, because full occlusion *multiplies* the
   * pixel by that colour rather than mixing toward it.
   */
  aoIntensity: number
  aoPixelRadius: number
  /**
   * How far the occlusion reaches past its own radius, as a multiple of it.
   *
   * With `screenSpaceRadius` the shader sets
   * `distanceFalloffToUse = radiusToUse * distanceFalloff`, so **1 means a
   * sample a whole radius away still occludes at full weight**. At the 42-pixel
   * radius `diorama` was tuned to, that is one building shading the next: a
   * broad wash rather than the crevice shading the look is actually asking for.
   * 1 for every treatment that has not been photographed at anything else.
   */
  aoFalloff: number
  /** What colour the crevices go. Not black in any treatment worth having. */
  aoColor: string
  /** Saturation and contrast, applied after tone mapping. */
  saturation: number
  contrast: number
  brightness: number
  /** Corner falloff. */
  vignetteOffset: number
  vignetteDarkness: number
  /**
   * The film curve, by name — never by number.
   *
   * There are two numberings and they disagree: three's `ACESFilmicToneMapping`
   * is 4 and `postprocessing`'s `ToneMappingMode.ACES_FILMIC` is 6, because
   * postprocessing carries Reinhard2, an adaptive Reinhard2 and Uncharted2 that
   * the renderer does not. A treatment that wrote an integer would be graded one
   * way with the post chain on and another way with it off, which is the exact
   * bug this token exists to close. `TONE_MAPPING` above holds both columns —
   * read the warning on it before you touch a number in it.
   *
   * **Something has to name a mode.** `EffectComposer` sets the renderer's own
   * `toneMapping` to `NoToneMapping` for as long as it is mounted, so with the
   * post chain on this game had *no* tone mapping at all, while `low` — which
   * mounts no composer — kept R3F's ACES default. Two presets of the same game
   * were graded differently and nothing said so.
   *
   * What the choice is about: ACES is a *film* curve. It rolls saturated colour
   * toward white on the way up and desaturates as it goes, which is right for a
   * photographic render and wrong for a painted one — a palette chosen at full
   * saturation arrives on screen chalky. AgX is gentler about it; Khronos
   * Neutral is built to preserve hue and saturation and hold the highlights,
   * which is what a stylised palette wants.
   */
  toneMapping: ToneCurve
  /** Exposure, in stops, applied before the curve. */
  exposure: number
  /**
   * Quantise the picture to this many levels per channel, or 0 to leave it.
   * Flat illustration is the only look that wants it.
   */
  posterise: number
  /** Miniature-model depth blur: 0 is off. */
  tiltShift: number
}

export interface ArtTokens {
  name: Treatment
  material: MaterialTokens
  light: LightTokens
  atmosphere: AtmosphereTokens
  post: PostTokens
  /**
   * Every colour in the world goes through this.
   *
   * A palette is not a list of hexes somebody liked; it is a *relationship*
   * between the colours, and the only way to impose one on a catalogue of
   * seventy meshes, fifteen venue colours, four seasons of grass and fifty-two
   * wardrobes is to transform them all through one function. Called from
   * `parts.ts` (which bakes colour into vertices), from `TownView`'s materials
   * and from `ObjectMesh`, i.e. from every place a colour enters the renderer.
   */
  color: (hex: string) => string
}

// ── the colour transforms ──────────────────────────────────────────────────

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

function toRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16)
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
}

function toHex(r: number, g: number, b: number): string {
  const byte = (v: number) => Math.round(clamp01(v) * 255)
  return `#${((byte(r) << 16) | (byte(g) << 8) | byte(b)).toString(16).padStart(6, '0')}`
}

/** sRGB hex → HSL, because saturation and hue are what a palette is about. */
function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = toRgb(hex)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h: number
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
  else if (max === g) h = ((b - r) / d + 2) / 6
  else h = ((r - g) / d + 4) / 6
  return [h, s, l]
}

function fromHsl(h: number, s: number, l: number): string {
  if (s <= 0) return toHex(l, l, l)
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const channel = (t: number) => {
    let v = t
    if (v < 0) v += 1
    if (v > 1) v -= 1
    if (v < 1 / 6) return p + (q - p) * 6 * v
    if (v < 1 / 2) return q
    if (v < 2 / 3) return p + (q - p) * (2 / 3 - v) * 6
    return p
  }
  return toHex(channel(h + 1 / 3), channel(h), channel(h - 1 / 3))
}

/** Leave every colour exactly as the catalogue wrote it. */
const asIs = (hex: string): string => hex

/**
 * Where "this is a colour" starts, in HSL saturation.
 *
 * Measured off the palette rather than picked: tarmac (`#8d939c`) is 0.062,
 * kerb stone (`#b8bcc2`) 0.043, slate (`#7d8a99`) 0.114, plaster (`#f4e9d4`)
 * 0.556. So a gate anywhere under about 0.15 makes the *roads* eligible for a
 * saturation floor, and the first voxel town came out with a blue road network
 * for exactly that reason. 0.22 keeps every structural grey in the village grey
 * and still catches every wall, roof and paint colour.
 */
const SATURATION_GATE = 0.22

/**
 * A colour transform in HSL, with the levels quantised.
 *
 * Quantising the *lightness* is what makes a palette read as a palette: it
 * collapses the catalogue's ninety hand-picked beiges into a handful of steps,
 * so two things that were nearly the same colour become exactly the same colour
 * and the picture gains edges it did not have.
 */
function grade(options: {
  saturation: number
  lightness: number
  /**
   * Every colour that is *already* a colour comes up to at least this much.
   *
   * Multiplying is not enough on its own and the first voxel screenshot proved
   * it: this catalogue is full of pale things — plaster, the beiges every wall
   * in the village is painted — and 1.5 × almost nothing is almost nothing, so
   * the "saturated palette" arrived as the same beige town with greener grass.
   * A floor is what makes a committed palette committed.
   *
   * **But the gate has to be well clear of grey**, and the second screenshot
   * proved that: at a threshold of 0.05 the floor caught the tarmac — `#8d939c`
   * is a grey with a whisper of blue in it — and every road in Simperton came
   * out cornflower. A road that is not grey is not a road. `SATURATION_GATE` is
   * where "this thing has a colour" starts.
   */
  minSaturation?: number
  /**
   * …and a ceiling, for the same reason in the other direction.
   *
   * Grass is the most saturated large thing in the village and it is also most
   * of the frame. Multiplied and then floored, spring green came out at 0.63
   * saturation across half the picture — measured off the voxel contact sheet,
   * an acid lime that reads as AstroTurf and fights every building standing on
   * it. A palette that commits still has to be *liveable* at forty hours.
   */
  maxSaturation?: number
  /**
   * Pull every hue this far toward `warmth`, 0..1 — **gently**.
   *
   * At 0.42 the diorama turned the blue cars green and the tarmac purple, which
   * is what happens when you rotate every hue toward one anchor: the wheel
   * collapses and the relationships between colours, which is the whole of what
   * a palette is, go with it. This is a *tint*, not a remap.
   */
  toward?: number
  warmth?: number
  /** Lightness steps, or 0 for continuous. */
  steps?: number
  /** Floor and ceiling on lightness, so nothing goes to pure black or white. */
  floor?: number
  ceiling?: number
}): (hex: string) => string {
  const {
    saturation,
    lightness,
    minSaturation = 0,
    maxSaturation = 1,
    toward = 0,
    warmth = 0.08,
    steps = 0,
    floor = 0,
    ceiling = 1,
  } = options
  return (hex: string) => {
    // a grey has no hue to move and a hue transform would invent one
    const [h, s, l] = toHsl(hex)
    const coloured = s > SATURATION_GATE
    let hue = h
    if (toward > 0 && coloured) {
      // shortest way round the wheel toward the warm anchor
      let delta = warmth - h
      if (delta > 0.5) delta -= 1
      if (delta < -0.5) delta += 1
      hue = (h + delta * toward + 1) % 1
    }
    let light = clamp01(0.5 + (l - 0.5) * lightness)
    if (steps > 0) light = Math.round(light * (steps - 1)) / (steps - 1)
    light = floor + light * (ceiling - floor)
    const sat = coloured
      ? Math.min(maxSaturation, Math.max(s * saturation, minSaturation))
      : s * saturation
    return fromHsl(hue, clamp01(sat), light)
  }
}

// ── the four looks ─────────────────────────────────────────────────────────

/**
 * The game as it stands, so every measurement has a control and nothing about
 * the shipped build moves until the owner picks a direction.
 *
 * Its numbers are the ones the files carried before this stage, *except* the
 * ones that were bugs rather than choices — the shadow volume that covered a
 * third of the town and the tone mapping nobody had named. Those are fixed in
 * every arm, including this one, which is the whole of "land what helps
 * regardless of the choice".
 */
const BASE: ArtTokens = {
  name: 'base',
  material: { flatShading: true, roughness: 0.9, lit: 'lambert' },
  light: { sunScale: 1, hemiScale: 0.6, ambientScale: 1, shadowSoftness: 1, shadowStrength: 1 },
  atmosphere: {
    skyDome: false,
    skyGradient: 0,
    fogNearScale: 1,
    fogFarScale: 1,
    hazeTowardSky: 0.75,
    // the one number `base` does not keep from the old game, because it is
    // foundation rather than treatment: a lawn with no variation in it is the
    // single most reliable tell of a cheap render, and it costs nothing
    groundVariation: 0.06,
    // foundation rather than treatment, for the same reason the line above is:
    // a lawn that is noon-green at midnight is a bug in every look
    nightDesaturation: 0.55,
  },
  post: {
    aoIntensity: 2.2,
    aoPixelRadius: 26,
    aoFalloff: 1,
    aoColor: '#000000',
    saturation: 0.12,
    contrast: 0.05,
    brightness: 0,
    vignetteOffset: 0.12,
    vignetteDarkness: 0.42,
    toneMapping: 'aces',
    exposure: 1,
    posterise: 0,
    tiltShift: 0,
  },
  color: asIs,
}

/**
 * **Hard voxel — a model kit, and proud of it.**
 *
 * The argument: this village is *already* made of boxes, so stop apologising
 * for it. Saturated primaries, a sun hard enough that a lit face and a shaded
 * face are plainly two different colours, almost no fill, a shadow with an edge
 * you can point at, and no haze to speak of — the far end of the village is as
 * crisp as the near end, the way a model on a table is.
 *
 * What it risks: fifty-two saturated buildings can shout. The lightness
 * quantisation is what keeps that in hand — eight steps means the whole town is
 * built from eight values, so however many hues there are, the *picture* has a
 * structure.
 */
const VOXEL: ArtTokens = {
  name: 'voxel',
  material: { flatShading: true, roughness: 1, lit: 'lambert' },
  light: {
    sunScale: 1.45,
    hemiScale: 0.34,
    ambientScale: 0.42,
    // a model kit has hard shadows: this is the whole reason the token exists
    shadowSoftness: 0.35,
    shadowStrength: 1,
  },
  atmosphere: {
    skyDome: true,
    skyGradient: 0.42,
    // the far side of the village stays crisp; haze is what makes a model look
    // like a landscape, and this look is not a landscape
    fogNearScale: 2.4,
    fogFarScale: 1.7,
    hazeTowardSky: 0.9,
    // patchwork: hard steps between patches, which is what a model kit's
    // painted baseboard looks like
    groundVariation: 0.13,
    // Not a matter of taste: this look's `minSaturation` is 0.42 and it applies
    // to anything still over `SATURATION_GATE`, so a *gentler* wash is worse
    // than none — measured, 0.42 leaves spring grass at 0.233, over the gate,
    // and the floor puts it back to 0.42, greener at midnight than the base
    // game. Under the gate is the only place this number can be.
    nightDesaturation: 0.55,
  },
  post: {
    aoIntensity: 1.5,
    aoPixelRadius: 18,
    aoFalloff: 1,
    aoColor: '#1c2436',
    saturation: 0.16,
    contrast: 0.16,
    brightness: 0.01,
    vignetteOffset: 0.3,
    vignetteDarkness: 0.28,
    // Neutral: ACES pulls saturated colour toward white and desaturates it,
    // which is precisely what a saturated palette cannot afford
    toneMapping: 'neutral',
    exposure: 1.02,
    posterise: 0,
    tiltShift: 0,
  },
  color: grade({
    saturation: 1.5,
    minSaturation: 0.42,
    // 0.6 was still AstroTurf. Grass is both the most saturated thing in the
    // catalogue and about half the frame, so the ceiling is really a decision
    // about the lawn and everything else has to live under it.
    maxSaturation: 0.5,
    lightness: 1.06,
    steps: 8,
    floor: 0.1,
    ceiling: 0.93,
  }),
}

/**
 * **Painted diorama — the same shapes as painted wood.**
 *
 * The argument: keep the shapes, change what they are *made of*. Everything is
 * a toy that somebody painted: colours knocked back and pulled toward a warm
 * anchor so the whole village reads as one paint set, light that wraps rather
 * than cuts, occlusion in every crevice — under every desk leg, in every
 * doorway, where every wall meets every floor — and a shallow blur at the top
 * and bottom of frame so it sits on a table rather than in a world.
 *
 * This is the current cosy-game idiom and it is the most impact per hour of
 * work, because the thing it needs most is the thing the game was missing
 * anyway: contact shading.
 */
const DIORAMA: ArtTokens = {
  name: 'diorama',
  material: { flatShading: false, roughness: 0.82, lit: 'standard' },
  light: {
    sunScale: 1.12,
    hemiScale: 0.95,
    ambientScale: 0.7,
    /**
     * Painted wood under a soft sky — but 2.4 was not a softer shadow, it was
     * a *dithered* one. See `SHADOW_SOFTNESS_CEILING`; this is as soft as five
     * taps go, and the owner's "diente de sierra" was this number.
     */
    shadowSoftness: 1.2,
    shadowStrength: 0.82,
  },
  atmosphere: {
    skyDome: true,
    skyGradient: 0.3,
    fogNearScale: 1.6,
    fogFarScale: 1.2,
    hazeTowardSky: 0.6,
    groundVariation: 0.1,
    // the strongest wash of the four: this is the look whose night is already
    // its best picture, and a painted model at dusk is nearly monochrome
    nightDesaturation: 0.62,
  },
  post: {
    /**
     * Occlusion you can see, and no longer occlusion you can see *everywhere*.
     *
     * 3.4 and a falloff of 1 were the owner's *"en gráficos altos las sombras
     * están muy oscuras"*, measured: at that pair the darkest pixel in the frame
     * loses **404 of 765** counts against `medium`, and the darkening reaches
     * right across the road and into the far half of the village — a wash, not
     * contact shading. Photographed as a four-rung ladder, one variable at a
     * time, against `medium` at the same camera and clock
     * (`docs/shots/oclusion-escalera-*.png`).
     *
     * The reach is the structural half and it is `aoFalloff`. The exponent is
     * the depth of the darkest values, and 2.0 halves them (204 of 765) while
     * keeping 40% of the frame changed.
     */
    aoIntensity: 2,
    aoPixelRadius: 42,
    aoFalloff: 0.4,
    // occlusion is not black — a crevice is lit by the sky, and a warm scene
    // with cool shadows is most of what "painted" means
    aoColor: '#2a3352',
    saturation: 0.06,
    contrast: 0.08,
    brightness: 0.012,
    vignetteOffset: 0.2,
    vignetteDarkness: 0.5,
    toneMapping: 'agx',
    exposure: 1.06,
    posterise: 0,
    tiltShift: 0.16,
  },
  color: grade({
    saturation: 0.86,
    lightness: 0.92,
    toward: 0.08,
    warmth: 0.09,
    floor: 0.15,
    ceiling: 0.9,
  }),
}

/**
 * **Flat illustration — a small palette and no gradients worth the name.**
 *
 * The argument: stop pretending there is a sun at all. Ten values, hard steps
 * between them, colour doing the work that shading does in the other two. It is
 * the most distinctive of the three and the least forgiving: it has nothing to
 * hide a badly proportioned object behind, and every silhouette in the
 * catalogue has to be right on its own.
 *
 * Four levels of quantisation, applied at two ends: the *palette* is snapped to
 * five lightness steps at build time, and the *picture* is snapped again in
 * post, which is what catches the sims and the sky as well.
 */
const FLAT: ArtTokens = {
  name: 'flat',
  material: { flatShading: true, roughness: 1, lit: 'lambert' },
  light: {
    // enough sun to separate two faces of a box into two of the palette's
    // steps, and no more: the posterise pass does the rest
    sunScale: 1.2,
    hemiScale: 0.5,
    ambientScale: 0.85,
    shadowSoftness: 0.5,
    shadowStrength: 0.6,
  },
  atmosphere: {
    skyDome: true,
    skyGradient: 0.22,
    fogNearScale: 3,
    fogFarScale: 2.2,
    hazeTowardSky: 1,
    // the posterise pass would turn a fine variation into banding, so the
    // patches have to be far enough apart to survive being quantised
    groundVariation: 0.11,
    // stage Z's open item: this look's night spends its whole range in the
    // bottom posterise steps, and taking the chroma out of the ground first is
    // half of what it needed — the lawn stops being a flat saturated block.
    // Bounded below by its own 0.34 floor, the same way voxel's is.
    nightDesaturation: 0.55,
  },
  post: {
    // none: see `LightingEffects`. Occlusion is a soft gradient and this look
    // has no soft gradients in it — quantised, it is speckle across the lawn.
    aoIntensity: 0,
    aoPixelRadius: 30,
    aoFalloff: 1,
    aoColor: '#2c2a46',
    saturation: 0.12,
    contrast: 0.1,
    brightness: 0.02,
    vignetteOffset: 0.5,
    vignetteDarkness: 0.2,
    toneMapping: 'neutral',
    exposure: 1.04,
    // Eight levels a channel. Six was the first try and it survives daylight
    // but not the night: a dark scene spends its whole range in the bottom two
    // steps, so the village came out as flat black and flat red blocks with the
    // lamps punching holes in them. This is the number the *night* sets.
    posterise: 8,
    tiltShift: 0,
  },
  color: grade({
    saturation: 1.24,
    minSaturation: 0.34,
    maxSaturation: 0.55,
    lightness: 1.06,
    steps: 5,
    floor: 0.16,
    ceiling: 0.92,
  }),
}

const ALL: Record<Treatment, ArtTokens> = {
  base: BASE,
  voxel: VOXEL,
  diorama: DIORAMA,
  flat: FLAT,
}

/**
 * Which look this page opens in.
 *
 * Read order: **`?art=` first, then the player's stored choice, then the
 * default.** The URL wins for this page load only and never writes to storage —
 * it is the screenshot tools' affordance (`tools/screenshots/art.mjs` builds one
 * page per treatment) rather than a setting, and a tool that photographed
 * `voxel` must not change what the player next opens the game in.
 *
 * `location` and `localStorage` are both guarded: this module is imported by
 * vitest in Node, where there is no window, and reading storage on an opaque
 * origin throws rather than returning null.
 */
function chosen(): Treatment {
  if (typeof location !== 'undefined') {
    const asked = new URLSearchParams(location.search).get('art')
    if (isTreatment(asked)) return asked
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(ART_STORAGE_KEY)
      if (isTreatment(stored)) return stored
    }
  } catch {
    /* opaque origin, private mode */
  }
  return DEFAULT_TREATMENT
}

/**
 * The live tokens — **mutated in place**, never reassigned.
 *
 * A copy rather than the table entry, so `applyTreatment` can overwrite it
 * without touching `ALL`, which every test and the montage read as the
 * immutable statement of what a look is. `Object.assign` copies *references* to
 * the nested `material` / `light` / `atmosphere` / `post` objects: nothing in
 * the renderer mutates those, and nothing may start, or one look would leak
 * into another.
 */
export const ART: ArtTokens = { ...ALL[chosen()] }

/** The treatment this page is wearing, for the store to seed itself from. */
export const currentTreatment = (): Treatment => ART.name

/**
 * Swap the look.
 *
 * **Call this before the store key that drives the `<Canvas key>` is set**, so
 * that every material and geometry built during the remount render already sees
 * the new tokens. `store.ts`'s `setArtStyle` is the one caller and carries the
 * ordering in a comment.
 *
 * It does not write storage: the store is the single writer of
 * `ART_STORAGE_KEY`.
 */
export function applyTreatment(name: Treatment): void {
  Object.assign(ART, ALL[name])
}

/** For tests and for the treatment montage, which builds one page per look. */
export const treatment = (name: Treatment): ArtTokens => ALL[name]
