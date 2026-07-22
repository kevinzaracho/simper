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
} = { camera: null, size: null, controls: null }
