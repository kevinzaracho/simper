import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei'

export type CameraMode = 'perspective' | 'orthographic'

/**
 * Sims-style free camera: smooth orbit/pan/zoom with damping, clamped so the
 * player can't go under the ground, plus an orthographic toggle.
 */
export function CameraRig({
  mode,
  rotateEnabled = true,
}: {
  mode: CameraMode
  /** Disabled while build tools own the left-drag gesture. */
  rotateEnabled?: boolean
}) {
  return (
    <>
      {mode === 'perspective' ? (
        <PerspectiveCamera makeDefault position={[16, 13, 16]} fov={45} />
      ) : (
        <OrthographicCamera makeDefault position={[24, 24, 24]} zoom={28} />
      )}
      <OrbitControls
        makeDefault
        enableRotate={rotateEnabled}
        enableDamping
        dampingFactor={0.08}
        target={[0, 0.5, 0]}
        maxPolarAngle={Math.PI / 2.08}
        minDistance={5}
        maxDistance={260}
      />
    </>
  )
}
