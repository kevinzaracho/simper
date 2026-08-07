import type * as THREE from 'three'

/**
 * Last-known render camera + viewport, captured by SimDriver each frame.
 * Used by the dev debug API to project world points to screen pixels so E2E
 * tests can click 3D objects like a player would.
 */
export const cameraHolder: {
  camera: THREE.Camera | null
  size: { width: number; height: number } | null
  controls: { target: THREE.Vector3; update: () => void } | null
  /**
   * Last frame's draw calls and triangles.
   *
   * Frames per second tell you *that* a scene is slow; these tell you *why*,
   * and this project has now twice written the wrong culprit into its own
   * handover notes for want of them. Sampled inside `useFrame` on purpose:
   * `gl.info` auto-resets at the top of every render, so reading it from
   * outside the loop — which is what the first attempt at this did — reports
   * whatever the last stray pass drew, and answers "1".
   */
  render: { calls: number; triangles: number }
  /** The scene, so the debug API can ask *which* groups are drawing. */
  scene: THREE.Object3D | null
  /**
   * The renderer, so `renderProfile` can time `gl.render()` on its own.
   *
   * The frame *period* includes the sim tick, the store sync, React, and
   * whatever else the machine is doing — on this host that is worth a factor
   * of two on its own. The render call is the only number here that answers
   * "how expensive is the picture".
   */
  gl: THREE.WebGLRenderer | null
} = {
  camera: null,
  size: null,
  controls: null,
  render: { calls: 0, triangles: 0 },
  scene: null,
  gl: null,
}
