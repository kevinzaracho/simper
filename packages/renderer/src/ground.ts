import * as THREE from 'three'

import { ART } from './artDirection'
import { hexToRgb, lerp, rgbToHex } from './color'

/**
 * The largest surface in every screenshot this game has ever taken.
 *
 * Stage Z broke the two big terrain planes into patches and left the village's
 * *own* lawns — the plaza, the paddocks, the cemetery, and nineteen front
 * gardens — as one flat colour each, so from the town-wide camera the ground is
 * a sheet of coloured paper with a mottled countryside around it. It also left
 * every one of them fully saturated at midnight, which is most of why the night
 * shots read as daylight colours under a dark sky.
 *
 * Both are the same surface and there is one mechanism for each here, shared by
 * everything that draws ground — `Terrain`'s two planes, `Grounds`' open lots
 * and `MergedGardens`' lawn strips — because the alternative is what happened
 * the first time: a second, differently-seeded variation invented in the file
 * that needed it, and two kinds of grass in one frame.
 */

// ── the patches ────────────────────────────────────────────────────────────

/**
 * A repeatable 0..1 roll for a point on the ground.
 *
 * Hashed from the **world** cell, not from a vertex index, and that is the
 * whole reason this is a shared function rather than the loop `groundGeometry`
 * used to hold. A per-vertex stream gives every mesh its own private pattern:
 * two paddocks of the same size come out as the same picture, a lawn does not
 * know what the countryside underneath it is doing, and a garden strip cannot
 * be varied at all because it is not a plane. A world hash is a property of the
 * *ground*, so anything standing on the same square metre agrees about it.
 *
 * A hash rather than the sim's `Rng`: this is renderer jitter, nothing in the
 * simulation may depend on it, and it has to be answerable for one point
 * without replaying a stream. Fixed constants, so two players and two
 * screenshots of the same view see the same field.
 */
export function patchRoll(x: number, z: number, patch: number): number {
  const ix = Math.floor(x / patch) | 0
  const iz = Math.floor(z / patch) | 0
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h ^= h >>> 13
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/**
 * …and the same roll as a multiplier on a colour, centred on 1.
 *
 * The treatment owns how far it goes (`groundVariation`); this owns that it is
 * a *grey* multiplier and never a hue. A patch of lawn is the same green as the
 * lawn, a bit lighter or a bit darker — tinting the hue as well would make the
 * season, the wetness and the palette arguments rather than facts.
 */
export function patchTint(x: number, z: number, patch: number, amount = ART.atmosphere.groundVariation): number {
  if (amount <= 0) return 1
  return 1 - amount / 2 + patchRoll(x, z, patch) * amount
}

const planeCache = new Map<string, THREE.BufferGeometry>()

/**
 * A ground plane in patches rather than in one colour.
 *
 * The grey ramp lives in the vertices and multiplies the material's own colour,
 * so the season, the wetness, the night wash below and the palette all still
 * come from one colour the caller writes and this only says "a bit lighter
 * here, a bit darker there". **One draw call, as before** — a thousand
 * triangles instead of two, on a scene that sits on the vsync ceiling.
 *
 * `at` is where the plane stands in the world, so the pattern is continuous
 * across meshes: the plaza's grass and the countryside it is cut out of vary
 * together instead of each carrying its own private noise.
 *
 * Cached, and **every variant is in the key** (stage S): the treatment, the
 * size, the patch, where it stands and how strong the variation is. A key that
 * forgets one hands the wrong pattern to every plane in the village.
 *
 * The treatment is named as well as its `groundVariation`, and the redundancy
 * is deliberate: the four amounts happen to be distinct today (0.06 / 0.13 /
 * 0.10 / 0.11), so keying on the number alone is *accidentally* safe, and two
 * looks that ever agreed about the variation would silently share a plane.
 */
export function patchedPlane(
  width: number,
  depth: number,
  patch: number,
  at: { x: number; z: number } = { x: 0, z: 0 },
): THREE.BufferGeometry {
  const amount = ART.atmosphere.groundVariation
  const key = `${ART.name}|${width}|${depth}|${patch}|${at.x}|${at.z}|${amount}`
  const found = planeCache.get(key)
  if (found) return found
  // Sixty-four a side is the ceiling for the same reason the patch size is the
  // floor: this is a mottle, not a texture, and 64² quads on the horizon plane
  // is already 8,000 triangles for something nobody looks at directly.
  const segments = amount > 0 ? Math.min(64, Math.max(1, Math.round(Math.max(width, depth) / patch))) : 1
  const plane = new THREE.PlaneGeometry(width, depth, segments, segments)
  if (amount > 0) {
    const position = plane.attributes.position as THREE.BufferAttribute
    const shade = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) {
      // the plane is built in its own xy and laid down by a −90° x rotation, so
      // its local +y is the world's −z
      const value = patchTint(at.x + position.getX(i), at.z - position.getY(i), patch, amount)
      shade[i * 3] = value
      shade[i * 3 + 1] = value
      shade[i * 3 + 2] = value
    }
    plane.setAttribute('color', new THREE.BufferAttribute(shade, 3))
  }
  planeCache.set(key, plane)
  return plane
}

/**
 * Whether a ground mesh needs `vertexColors` at all under this treatment.
 *
 * A function and not a constant, because a constant is read once at import and
 * a treatment can be switched after that. All four looks vary the ground today,
 * so a frozen `true` would be harmless — right up to the day a look sets 0, and
 * then every lawn in the village would ask for a vertex attribute the plane no
 * longer carries, which WebGL answers with black.
 */
export const groundVaried = (): boolean => ART.atmosphere.groundVariation > 0

// ── the night ──────────────────────────────────────────────────────────────

/**
 * The cool grey a surface goes toward in the dark, as a tint of its own
 * luminance.
 *
 * Below about 0.01 cd/m² the cones stop answering and the rods take over: the
 * eye keeps lightness and loses hue, and what is left reads blue because that
 * is where rod sensitivity peaks. So the anchor is the colour's **own
 * luminance**, tinted cool and knocked back a little — never a fixed "night
 * colour", which would paint a lawn and a brick wall the same at midnight and
 * is the thing this file exists not to do.
 */
const NIGHT_TINT: [number, number, number] = [0.8, 0.87, 1.02]

/**
 * A colour as the dark leaves it.
 *
 * `night` is `nightAmount(hourOfDay)` and the treatment decides how far it goes
 * (`ART.atmosphere.nightDesaturation`), because how much colour a look keeps
 * after dark is a decision a look makes: a model kit under a moon still shows
 * its paint, a painted diorama loses most of it.
 *
 * Applied **before** the palette, i.e. on the colour the catalogue wrote rather
 * than on the one the treatment produced, so the treatment always has the last
 * word. That order has one consequence worth knowing about, and it is what
 * decides three of the four numbers in `artDirection.ts` rather than taste:
 * three of the palettes floor any colour still above `SATURATION_GATE` (0.22)
 * back up to 0.34-0.42, so **a wash that leaves the lawn above the gate is
 * undone entirely** — measured, voxel at 0.42 leaves spring grass at 0.233 and
 * the palette puts it straight back to 0.42, i.e. greener at midnight than the
 * base game. Every treatment has to take the lawn under the gate.
 * `ground.test.ts` holds all four to it.
 *
 * It swaps a surface's own chroma for a small cool one, so a colour that had
 * little to start with has little to lose: tarmac (0.062 saturation),
 * kerbstone (0.043) and the gardens' masonry (0.070) all come back under
 * `SATURATION_GATE`, i.e. still structural grey, a shade cooler than they went
 * in. That is why only the green things call this — grass and foliage are the
 * only large, saturated, unbroken surfaces in a night frame, and the rest of
 * the village would be paying for a transform that cannot change it.
 */
export function nightWash(
  hex: string,
  night: number,
  strength = ART.atmosphere.nightDesaturation,
): string {
  const amount = night * strength
  if (amount <= 0.001) return hex
  const [r, g, b] = hexToRgb(hex)
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return rgbToHex([
    lerp(r, lum * NIGHT_TINT[0], amount),
    lerp(g, lum * NIGHT_TINT[1], amount),
    lerp(b, lum * NIGHT_TINT[2], amount),
  ])
}
