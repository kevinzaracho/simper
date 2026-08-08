import * as THREE from 'three'
import { ART } from './artDirection'

/**
 * What the village is made of, in one place.
 *
 * Before this, "a surface" was spelled seventeen different ways across four
 * files: `meshStandardMaterial roughness={0.9} flatShading` here,
 * `meshLambertMaterial flatShading` there, `roughness={1}` on the trees,
 * `roughness={0.95}` on the walls of the player's house and `roughness={0.2}`
 * on a pane of glass that has no gloss to speak of. None of those numbers was
 * ever chosen against another one — and a *material response* is one of the
 * three things a look is made of, so it cannot be seventeen decisions taken
 * separately.
 *
 * Two rules this keeps, both measured rather than preferred:
 *
 * - **Lambert unless a treatment asks otherwise.** There is no environment map
 *   in this game and nothing in it is glossy, so the GGX lobe standard shading
 *   computes per pixel has nothing to reflect. Measured town-wide on software
 *   GL, swapping the big matte surfaces to Lambert was worth 14% of the whole
 *   frame and looked identical. The painted-diorama treatment is the one that
 *   wants the sheen back, and it says so.
 * - **Flat shading is a look, not a default.** Two coplanar faces get the same
 *   normal and therefore the same light, which is why every reveal and plinth in
 *   the catalogue is drawn with `shade()` rather than with geometry. A treatment
 *   that smooths the normals gets softer boxes and loses some of that — which is
 *   the trade the diorama is making on purpose.
 */
export interface SurfaceOptions {
  /** Omitted for a vertex-coloured geometry, where colour lives in the mesh. */
  color?: string
  vertexColors?: boolean
  opacity?: number
  depthWrite?: boolean
  side?: THREE.Side
  /**
   * Skip the palette transform.
   *
   * For the handful of surfaces that are not *objects in the world*: the
   * placement ghost, a selection tint, a light's own glow. Grading a ghost with
   * the village's palette makes it agree with the walls it is meant to stand
   * out against.
   */
  raw?: boolean
}

/**
 * One material, built the way this treatment builds materials.
 *
 * Returns a fresh material every call, so callers that want one shared across
 * six hundred meshes must hold onto it themselves — which they all do, because
 * that sharing is what keeps the draw call count where stage S left it.
 */
export function surfaceMaterial(options: SurfaceOptions = {}): THREE.Material {
  const { color, vertexColors = false, opacity = 1, depthWrite, side, raw = false } = options
  const graded = color === undefined ? undefined : raw ? color : ART.color(color)
  const shared = {
    ...(graded === undefined ? {} : { color: new THREE.Color(graded) }),
    vertexColors,
    flatShading: ART.material.flatShading,
    transparent: opacity < 1,
    opacity,
    // a ghosted wall must not occlude the sim behind it
    depthWrite: depthWrite ?? opacity >= 1,
    ...(side === undefined ? {} : { side }),
  }
  return ART.material.lit === 'standard'
    ? new THREE.MeshStandardMaterial({ ...shared, roughness: ART.material.roughness })
    : new THREE.MeshLambertMaterial(shared)
}

const shared = new Map<string, THREE.Material>()

/**
 * A material shared by hundreds of meshes — one per treatment.
 *
 * Stage S's rule applied to materials: **a cached thing must have every variant
 * in its key**, and the variant here is the treatment, because
 * `surfaceMaterial` reads the palette, the shading model, the roughness and
 * `flatShading` off the live tokens. These used to be `const X =
 * surfaceMaterial(…)` at module scope, which is built once at import and
 * survives the Canvas remount that a treatment change rides on — so the
 * furniture, the merged village and the tree trunks would have kept the look
 * they were imported in while everything built per-mount changed. A village
 * where the houses changed and the sofas did not is the "mixture of two looks"
 * this whole feature had to avoid.
 *
 * Entries are **kept rather than disposed**: R3F's frame loop is rAF-driven and
 * independent of React's commit, so a frame can be drawn between
 * `applyTreatment` and the remount, and disposing on the way out would draw it
 * with a material that no longer has a program. Four treatments' worth of
 * materials is a handful of objects; the bounded cost is the cheaper mistake.
 */
export function sharedMaterial(id: string, build: () => THREE.Material): THREE.Material {
  const key = `${ART.name}|${id}`
  let found = shared.get(key)
  if (!found) {
    found = build()
    shared.set(key, found)
  }
  return found
}

/**
 * The colour a surface would be, graded.
 *
 * For the places that cannot take a material — an `<instancedMesh>`'s per
 * instance colour, a lawn tint computed per frame — but must still land in the
 * same palette as everything beside them.
 */
export const paint = (hex: string): string => ART.color(hex)
