import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ART } from './artDirection'

/**
 * A piece of furniture, described as boxes, and drawn in one call.
 *
 * The owner's complaint was that the catalogue is made of blocks — "la
 * biblioteca es un rectángulo relleno, no se le ven libros". The obvious fix is
 * more boxes, and the obvious fix is also how you lose the frame rate: every
 * `<mesh>` is a draw call, six hundred and seventy-seven pieces are placed in
 * the village, and the scene was already spending ~900 calls a frame telling
 * the GPU about boxes instead of drawing them.
 *
 * So detail is not paid for in draw calls here. A piece is a *list of boxes*
 * that merges into one vertex-coloured geometry, cached per mesh id, shared by
 * every instance of it in the world. Thirty-four books on a shelf and one plank
 * cost the same: one call. What they cost instead is triangles, which this
 * scene has to spare — the same measurement that started this said the frame
 * goes on React re-renders and draw calls, not on geometry.
 *
 * This is the same trick `TownView` plays on the village shells; it is only
 * applied per *piece* rather than per town, because a piece of furniture can be
 * bought, sold, moved and re-tinted while a wall cannot.
 */
export interface Part {
  /** Hex, converted through `THREE.Color` so it matches `<meshStandardMaterial color>`. */
  color: string
  /** Centre of the shape, in the piece's own frame. +z is the way it faces. */
  pos: readonly [number, number, number]
  /** A box: width, height, depth. */
  size?: readonly [number, number, number]
  /** A cylinder: radius at the top, radius at the bottom, height, sides. */
  cyl?: readonly [number, number, number, number?]
  /** A sphere: radius, and how coarse. */
  ball?: readonly [number, number?]
  /** A ring: radius, thickness, sides round the tube, sides round the ring. */
  ring?: readonly [number, number, number?, number?]
  /** Rotation in radians, X then Y then Z. */
  rot?: readonly [number, number, number]
  /**
   * What the rotation turns around, defaulting to the shape's own centre.
   *
   * A fridge door is the reason this exists: it swings on its hinge, which is
   * at one edge, and a door that spins about its middle sweeps through the
   * carcass and out the back of the fridge.
   */
  about?: readonly [number, number, number]
}

/** A box. */
export function bx(
  color: string,
  pos: readonly [number, number, number],
  size: readonly [number, number, number],
  extra?: Omit<Part, 'color' | 'pos' | 'size'>,
): Part {
  return { color, pos, size, ...extra }
}

/** A cylinder: `[radiusTop, radiusBottom, height, sides?]`. */
export function cy(
  color: string,
  pos: readonly [number, number, number],
  cyl: readonly [number, number, number, number?],
  extra?: Omit<Part, 'color' | 'pos' | 'cyl'>,
): Part {
  return { color, pos, cyl, ...extra }
}

/** A ring: `[radius, tube, tubularSegments?, radialSegments?]`. */
export function tor(
  color: string,
  pos: readonly [number, number, number],
  ring: readonly [number, number, number?, number?],
  extra?: Omit<Part, 'color' | 'pos' | 'ring'>,
): Part {
  return { color, pos, ring, ...extra }
}

/**
 * A colour a shade darker or lighter than another.
 *
 * Flat shading gives two coplanar faces the same normal and therefore the same
 * light, so a drawer front proud of its carcass by a centimetre is *invisible*
 * unless it is also a different colour. Every reveal, panel and shadow line in
 * the catalogue is drawn with this rather than with geometry that cannot be
 * seen. Straight sRGB arithmetic on the hex: the values go through
 * `THREE.Color.set` later like every other colour, so the conversion is the
 * same one the rest of the palette gets.
 */
export function shade(hex: string, factor: number): string {
  const value = parseInt(hex.slice(1), 16)
  const clamp = (channel: number) => Math.max(0, Math.min(255, Math.round(channel * factor)))
  const mixed =
    (clamp((value >> 16) & 255) << 16) | (clamp((value >> 8) & 255) << 8) | clamp(value & 255)
  return `#${mixed.toString(16).padStart(6, '0')}`
}

/** A sphere: `[radius, detail?]`. */
export function sp(
  color: string,
  pos: readonly [number, number, number],
  ball: readonly [number, number?],
  extra?: Omit<Part, 'color' | 'pos' | 'ball'>,
): Part {
  return { color, pos, ball, ...extra }
}

const euler = new THREE.Euler()
const rotation = new THREE.Matrix4()
const shift = new THREE.Matrix4()
const colour = new THREE.Color()

function shapeOf(part: Part): THREE.BufferGeometry {
  if (part.size) return new THREE.BoxGeometry(part.size[0], part.size[1], part.size[2])
  if (part.cyl) {
    const [top, bottom, height, sides] = part.cyl
    return new THREE.CylinderGeometry(top, bottom, height, sides ?? 10)
  }
  if (part.ball) {
    const [radius, detail] = part.ball
    return new THREE.SphereGeometry(
      radius,
      detail ?? 10,
      Math.max(4, Math.round((detail ?? 10) / 2)),
    )
  }
  if (part.ring) {
    const [radius, tube, tubular, radial] = part.ring
    return new THREE.TorusGeometry(radius, tube, tubular ?? 6, radial ?? 14)
  }
  throw new Error('a part must be a box, a cylinder, a sphere or a ring')
}

/** One geometry from many shapes, each keeping its own colour. */
export function mergeParts(parts: readonly Part[]): THREE.BufferGeometry {
  const built: THREE.BufferGeometry[] = []
  for (const part of parts) {
    const geometry = shapeOf(part)
    const about = part.about ?? part.pos
    if (part.rot) {
      euler.set(part.rot[0], part.rot[1], part.rot[2])
      rotation.makeRotationFromEuler(euler)
      // T(about) · R · T(pos − about): turn about the pivot, not the centre.
      rotation.multiply(
        shift.makeTranslation(
          part.pos[0] - about[0],
          part.pos[1] - about[1],
          part.pos[2] - about[2],
        ),
      )
      rotation.premultiply(shift.makeTranslation(about[0], about[1], about[2]))
      geometry.applyMatrix4(rotation)
    } else {
      geometry.translate(part.pos[0], part.pos[1], part.pos[2])
    }
    /**
     * The catalogue's own colour, through the treatment's palette.
     *
     * This is where the palette reaches the furniture — all six hundred and
     * seventy-seven pieces of it, plus the fifteen trades' machinery and every
     * book on every shelf — because `parts.ts` is the one place a piece's
     * colours turn into vertices. It is baked into a cached geometry, which is
     * exactly why a treatment is chosen at load and not toggled at runtime.
     */
    colour.set(ART.color(part.color))
    const count = geometry.attributes.position!.count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      colors[i * 3] = colour.r
      colors[i * 3 + 1] = colour.g
      colors[i * 3 + 2] = colour.b
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    built.push(geometry)
  }
  const merged = mergeGeometries(built)
  for (const geometry of built) geometry.dispose()
  if (!merged) throw new Error('a piece of furniture merged to nothing')
  return merged
}

/**
 * Every piece's geometry, built once and shared by every instance of it.
 *
 * Keyed by mesh id plus whatever changes the shape — an open fridge door, an
 * accent colour — because those bake into the vertices rather than into a
 * material. The village places 677 objects and the catalogue holds about
 * seventy meshes, so this is seventy geometries however many houses are
 * furnished.
 *
 * **The treatment is part of the key**, and it has to be: `mergeParts` bakes
 * `ART.color(part.color)` into the vertices above, and this map is module-level
 * so a Canvas remount does not clear it. Without the treatment in the key, a
 * player switching look would keep every piece of furniture in the village in
 * the palette the page was imported in.
 */
const cache = new Map<string, THREE.BufferGeometry>()

export function solidGeometry(key: string, build: () => Part[]): THREE.BufferGeometry {
  const full = `${ART.name}|${key}`
  const found = cache.get(full)
  if (found) return found
  const geometry = mergeParts(build())
  cache.set(full, geometry)
  return geometry
}

/**
 * A seeded pseudo-random, for scattering things that must not twitch.
 *
 * Book spines, jars in a fridge, bricks on a drying rack: they are chosen once,
 * baked into a cached geometry and never re-rolled, so every copy of a bookcase
 * in the village is the same bookcase. `Math.random()` here would still look
 * fine — nothing re-rolls — but the house rule is that only renderer *jitter*
 * may use it, and a geometry is not jitter.
 */
export function lcg(seed: number): () => number {
  let state = seed >>> 0 || 1
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** Pick from a list with a seeded roll. */
export function pick<T>(random: () => number, list: readonly T[]): T {
  return list[Math.floor(random() * list.length) % list.length] as T
}

/** A number in a range, with a seeded roll. */
export function span(random: () => number, low: number, high: number): number {
  return low + random() * (high - low)
}
