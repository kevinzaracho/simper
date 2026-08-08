import * as THREE from 'three'

import { ART } from './artDirection'

/**
 * The village, built out of two shapes.
 *
 * Every wall, floor, roof pane, door leaf, window and kerb in Simperton is
 * either a box or a gable — a triangular prism, which is the piece that was
 * missing and the reason you could see into every house in the village. A
 * pitched roof over a rectangular box needs a triangle at each end, and with
 * no triangle there is a hole the height of the rise: 1.4 m of open air over
 * every neighbour's bedroom, 2.2 m over the player's own.
 *
 * The whole village merges into one vertex-coloured geometry for draw-call
 * reasons (F4: 980 calls → 432), so this is a *builder* rather than a set of
 * components: you push shapes at it and it hands back one `BufferGeometry`.
 * The earlier version built a `THREE.BoxGeometry` per slab and handed the pile
 * to `mergeGeometries`, which was fine at 250 slabs and is not at 1,700 —
 * doors and windows multiply the count, and the merge is rebuilt every time
 * the player walks through a doorway. This writes straight into the buffers.
 */

/** A unit box, read once, so a wall costs an array copy rather than a class. */
const UNIT = new THREE.BoxGeometry(1, 1, 1)
const UNIT_POS = UNIT.attributes.position!.array as Float32Array
const UNIT_NRM = UNIT.attributes.normal!.array as Float32Array
const UNIT_UV = UNIT.attributes.uv!.array as Float32Array
const UNIT_IDX = Array.from(UNIT.index!.array)

export interface Placement {
  x: number
  y: number
  z: number
  /** Tilt about x — roof panes on a ridge that runs east–west. */
  tiltX?: number
  /** Tilt about z — roof panes on a ridge that runs north–south. */
  tiltZ?: number
  /** Quarter turn about y — a gable end whose base runs the other way. */
  turnY?: number
}

const scratchColour = new THREE.Color()
const scratchQuat = new THREE.Quaternion()
const scratchEuler = new THREE.Euler()
const scratchVec = new THREE.Vector3()

/** Accumulates boxes and gables into one vertex-coloured geometry. */
export class MeshBuilder {
  private readonly position: number[] = []
  private readonly normal: number[] = []
  private readonly uv: number[] = []
  private readonly color: number[] = []
  private readonly index: number[] = []

  /**
   * Every colour that goes into the village passes through the treatment's
   * palette here — the merged shells, the roads, the fences, the gardens, all of
   * it, in one line, because they all come through this one builder.
   *
   * `raw` is the escape hatch and it has exactly one customer: the night glow.
   * A lit window and the pool under a street lamp are *light sources*, not
   * painted surfaces, and grading them with a palette built to knock the
   * village's colours back turns the whole night grey.
   */
  constructor(private readonly raw = false) {}

  private tint(color: string): string {
    return this.raw ? color : ART.color(color)
  }

  get empty(): boolean {
    return this.index.length === 0
  }

  /**
   * A box of `w × h × d` centred on `at`.
   *
   * Rotation is applied to the *placed* box, not to its dimensions, so the
   * caller writes the size in the shape's own frame and the tilt separately.
   * Normals are rotated but not scaled: every face of a box is axis-aligned,
   * so a non-uniform scale leaves the direction alone.
   */
  box(at: Placement, w: number, h: number, d: number, color: string): void {
    scratchEuler.set(at.tiltX ?? 0, at.turnY ?? 0, at.tiltZ ?? 0)
    scratchQuat.setFromEuler(scratchEuler)
    scratchColour.set(this.tint(color))
    const base = this.position.length / 3
    for (let i = 0; i < UNIT_POS.length; i += 3) {
      scratchVec.set(UNIT_POS[i]! * w, UNIT_POS[i + 1]! * h, UNIT_POS[i + 2]! * d)
      scratchVec.applyQuaternion(scratchQuat)
      this.position.push(scratchVec.x + at.x, scratchVec.y + at.y, scratchVec.z + at.z)
      scratchVec.set(UNIT_NRM[i]!, UNIT_NRM[i + 1]!, UNIT_NRM[i + 2]!)
      scratchVec.applyQuaternion(scratchQuat)
      this.normal.push(scratchVec.x, scratchVec.y, scratchVec.z)
      this.color.push(scratchColour.r, scratchColour.g, scratchColour.b)
    }
    for (let i = 0; i < UNIT_UV.length; i++) this.uv.push(UNIT_UV[i]!)
    for (const i of UNIT_IDX) this.index.push(base + i)
  }

  /**
   * A gable end: a triangular prism `w` across the base, `h` to the ridge and
   * `d` thick, standing with its base on `at.y`.
   *
   * Built with real dimensions rather than by scaling a template, because the
   * two sloping faces are the one place in the village where a non-uniform
   * scale would skew a normal and light the roof wrong.
   */
  gable(at: Placement, w: number, h: number, d: number, color: string): void {
    const hw = w / 2
    const hd = d / 2
    const a: [number, number, number] = [-hw, 0, -hd]
    const b: [number, number, number] = [hw, 0, -hd]
    const c: [number, number, number] = [hw, 0, hd]
    const e: [number, number, number] = [-hw, 0, hd]
    const r1: [number, number, number] = [0, h, -hd]
    const r2: [number, number, number] = [0, h, hd]
    const slope = Math.hypot(h, hw)
    const faces: Array<{
      verts: Array<[number, number, number]>
      n: [number, number, number]
    }> = [
      { verts: [a, b, c, e], n: [0, -1, 0] },
      { verts: [a, r1, b], n: [0, 0, -1] },
      { verts: [e, c, r2], n: [0, 0, 1] },
      { verts: [a, e, r2, r1], n: [-h / slope, hw / slope, 0] },
      { verts: [b, r1, r2, c], n: [h / slope, hw / slope, 0] },
    ]
    scratchEuler.set(at.tiltX ?? 0, at.turnY ?? 0, at.tiltZ ?? 0)
    scratchQuat.setFromEuler(scratchEuler)
    scratchColour.set(this.tint(color))
    for (const face of faces) {
      const base = this.position.length / 3
      for (const v of face.verts) {
        scratchVec.set(v[0], v[1], v[2]).applyQuaternion(scratchQuat)
        this.position.push(scratchVec.x + at.x, scratchVec.y + at.y, scratchVec.z + at.z)
        scratchVec.set(face.n[0], face.n[1], face.n[2]).applyQuaternion(scratchQuat)
        this.normal.push(scratchVec.x, scratchVec.y, scratchVec.z)
        this.color.push(scratchColour.r, scratchColour.g, scratchColour.b)
        this.uv.push(0, 0)
      }
      this.index.push(base, base + 1, base + 2)
      if (face.verts.length === 4) this.index.push(base, base + 2, base + 3)
    }
  }

  /**
   * A flat disc lying in the xz plane, bright at the middle and black at the
   * rim — the pool a lamp throws on the ground.
   *
   * The falloff is carried in the vertex colours rather than in a texture or a
   * shader, because the whole point is that it merges: fifty pools of light in
   * the village cost one draw call and no material of their own. Drawn with
   * additive blending, a black rim adds nothing, so the disc has no visible
   * edge at any radius.
   */
  disc(at: Placement, radius: number, color: string, segments = 18, rings = 3): void {
    scratchEuler.set(at.tiltX ?? 0, at.turnY ?? 0, at.tiltZ ?? 0)
    scratchQuat.setFromEuler(scratchEuler)
    scratchColour.set(this.tint(color))
    const centre = this.position.length / 3
    const push = (x: number, z: number, w: number) => {
      scratchVec.set(x, 0, z).applyQuaternion(scratchQuat)
      this.position.push(scratchVec.x + at.x, scratchVec.y + at.y, scratchVec.z + at.z)
      scratchVec.set(0, 1, 0).applyQuaternion(scratchQuat)
      this.normal.push(scratchVec.x, scratchVec.y, scratchVec.z)
      this.color.push(scratchColour.r * w, scratchColour.g * w, scratchColour.b * w)
      this.uv.push(0, 0)
    }

    // Rings rather than one fan, because a fan interpolates *linearly* from the
    // middle to the rim: at half the radius it is still at half brightness, so
    // fifty lamps read as fifty flat cream blobs the size of a house. Squared
    // falloff over three rings gives a small bright core and a wide soft edge,
    // which is what a lamp on a pole actually throws.
    push(0, 0, 1)
    for (let k = 1; k <= rings; k++) {
      const t = k / rings
      const weight = (1 - t) ** 2.2
      for (let i = 0; i < segments; i++) {
        const angle = (i / segments) * Math.PI * 2
        push(Math.cos(angle) * radius * t, Math.sin(angle) * radius * t, weight)
      }
    }

    // Wound anticlockwise seen from *above*. The first version of this was the
    // other way round, so every pool of light in the village was a back face
    // and the only lamps that lit anything were the three that have a real
    // light on them — which reads exactly like "the pools are too faint", and
    // is not.
    for (let i = 0; i < segments; i++) {
      this.index.push(centre, centre + 1 + ((i + 1) % segments), centre + 1 + i)
    }
    for (let k = 1; k < rings; k++) {
      const inner = centre + 1 + (k - 1) * segments
      const outer = inner + segments
      for (let i = 0; i < segments; i++) {
        const j = (i + 1) % segments
        this.index.push(inner + i, inner + j, outer + j)
        this.index.push(inner + i, outer + j, outer + i)
      }
    }
  }

  build(): THREE.BufferGeometry | null {
    if (this.index.length === 0) return null
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3))
    geometry.setIndex(this.index)
    geometry.computeBoundingSphere()
    return geometry
  }
}

/**
 * One gable end as a standalone geometry.
 *
 * The player's own house is not merged — it is the one building that changes —
 * so it needs the same triangle as its own mesh.
 */
export function gableGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  // raw: the vertices are pure white so the *material's* colour is what shows
  // through, and a palette that quantises white is a palette that tints the
  // player's own roof by accident
  const builder = new MeshBuilder(true)
  builder.gable({ x: 0, y: 0, z: 0 }, w, h, d, '#ffffff')
  return builder.build()!
}

/**
 * A colour, one step towards black. Used for the shaded side of a thing.
 *
 * Deliberately **not** graded: this derives one colour from another, and both
 * ends of it go through the palette later, at the moment they reach the mesh.
 * Grading here would apply the transform twice to everything with a shaded
 * face, which on a quantising palette is two different answers for the same
 * wall.
 */
export function shade(color: string, factor: number): string {
  return `#${scratchColour.set(color).multiplyScalar(factor).getHexString()}`
}
