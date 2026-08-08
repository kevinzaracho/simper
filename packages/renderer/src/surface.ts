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

/**
 * The colour a surface would be, graded.
 *
 * For the places that cannot take a material — an `<instancedMesh>`'s per
 * instance colour, a lawn tint computed per frame — but must still land in the
 * same palette as everything beside them.
 */
export const paint = (hex: string): string => ART.color(hex)
