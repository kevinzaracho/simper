import * as THREE from 'three'
import { cameraHolder } from './cameraHolder'

/**
 * A profiler for the picture, as opposed to a profiler for the machine.
 *
 * Every performance number this project recorded before today was a *frame
 * period* — one over the fps counter — and the frame period is the sim tick,
 * the store sync, React, the browser and whatever else has the CPU. HANDOFF
 * records identical builds measuring 19 and 11 fps in consecutive runs for
 * exactly that reason, so the honest conclusion from an fps delta under 2× is
 * "no conclusion".
 *
 * This times `gl.render(scene, camera)` and nothing else, `finish()`ed so the
 * GPU is actually done, over enough samples to take a median. Two questions it
 * can answer that the frame period cannot:
 *
 * 1. **Is the scene fill-bound?** `scale(0.5)` renders the same scene into a
 *    quarter of the pixels. If the cost falls with it, the cost is per-pixel
 *    and no amount of merging geometry will touch it; if it does not, the cost
 *    is per-object and geometry is worth working on.
 * 2. **Which group is it?** `without('weather', 'water')` hides named groups
 *    for the duration of the measurement and puts them back. Subtraction is
 *    the only way to attribute a cost that does not show up in the draw count.
 */

export interface RenderTiming {
  /** Milliseconds per `gl.render()`, median of `samples`. */
  median: number
  min: number
  max: number
  samples: number
  /** Drawing-buffer pixels the samples were rendered into. */
  pixels: number
  calls: number
  triangles: number
}

/** Median of a list, without mutating the caller's array. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const value =
    sorted.length % 2 === 0 ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2 : (sorted[mid] ?? 0)
  return Math.round(value * 100) / 100
}

/**
 * Time `gl.render()` `samples` times, optionally into a smaller buffer.
 *
 * `finish()` after each render is the whole point: without it a WebGL call
 * returns as soon as the commands are queued and the number measured is how
 * fast JavaScript can talk, not how fast the picture draws.
 */
function time(samples: number, scale: number): RenderTiming {
  const gl = cameraHolder.gl
  const scene = cameraHolder.scene as THREE.Scene | null
  const camera = cameraHolder.camera as THREE.PerspectiveCamera | null
  if (!gl || !scene || !camera) {
    return { median: 0, min: 0, max: 0, samples: 0, pixels: 0, calls: 0, triangles: 0 }
  }
  const ctx = gl.getContext()
  // The drawing buffer, not the CSS box: the pixels actually shaded are what
  // this is trying to find out about.
  const width = ctx.drawingBufferWidth
  const height = ctx.drawingBufferHeight
  const pixelRatio = gl.getPixelRatio()
  const cssWidth = Math.round(width / pixelRatio)
  const cssHeight = Math.round(height / pixelRatio)

  if (scale !== 1) {
    // `updateStyle: false` keeps the canvas the same size on the page, so the
    // camera aspect, every viewport-relative click and the layout are all
    // untouched — only the number of pixels changes.
    gl.setPixelRatio(pixelRatio * scale)
    gl.setSize(cssWidth, cssHeight, false)
  }

  const timings: number[] = []
  let calls = 0
  let triangles = 0
  try {
    // one warm-up: the first render after a resize recompiles nothing but does
    // reallocate the depth buffer, and that frame is not representative
    gl.render(scene, camera)
    ctx.finish()
    for (let i = 0; i < samples; i++) {
      gl.info.reset()
      const start = performance.now()
      gl.render(scene, camera)
      ctx.finish()
      timings.push(performance.now() - start)
      calls = gl.info.render.calls
      triangles = gl.info.render.triangles
    }
  } finally {
    if (scale !== 1) {
      gl.setPixelRatio(pixelRatio)
      gl.setSize(cssWidth, cssHeight, false)
    }
  }

  const pixels = Math.round(width * scale) * Math.round(height * scale)
  return {
    median: median(timings),
    min: Math.round(Math.min(...timings) * 100) / 100,
    max: Math.round(Math.max(...timings) * 100) / 100,
    samples: timings.length,
    pixels,
    calls,
    triangles,
  }
}

/** A node and everything under it, flattened. */
function descendants(root: THREE.Object3D): THREE.Object3D[] {
  const all: THREE.Object3D[] = []
  root.traverse((o) => all.push(o))
  return all
}

/** Every object whose nearest named ancestor is one of `names`. */
function nodesNamed(names: string[]): THREE.Object3D[] {
  const scene = cameraHolder.scene
  const found: THREE.Object3D[] = []
  scene?.traverse((o) => {
    if (o.name && names.includes(o.name)) found.push(o)
  })
  return found
}

export interface RenderProfileApi {
  /** Median cost of one `gl.render()` at full resolution. */
  render: (samples?: number) => RenderTiming
  /**
   * The same scene into `scale²` of the pixels.
   *
   * Cost proportional to pixels means fill-bound; cost flat means the frame is
   * spent on the CPU submitting objects, and pixels are not the lever.
   */
  scale: (scale: number, samples?: number) => RenderTiming
  /** Cost with the named groups hidden — subtract to attribute. */
  without: (names: string[], samples?: number) => RenderTiming
  /** Cost with the shadow pass off, everything else untouched. */
  noShadows: (samples?: number) => RenderTiming
  /** Names present in the scene graph, so `without` can be aimed. */
  groups: () => string[]
  /** The nodes behind a name, for experiments this API has not thought of. */
  nodes: (names: string[]) => THREE.Object3D[]
  /**
   * Rescale the drawing buffer and leave it there, so the *frame loop* renders
   * fewer pixels rather than one off-loop render call.
   *
   * The distinction matters more than it sounds: an off-loop `gl.render()` is
   * never presented, and presenting a software-rendered canvas is its own
   * cost. This is the only way to ask whether the frame — the thing the player
   * and the E2E suite actually wait for — is paid per pixel.
   */
  setScale: (scale: number) => void
  /** The live renderer, for the same reason. */
  gl: () => THREE.WebGLRenderer | null
  /**
   * Swap every standard material for a Lambert one and report how many moved.
   *
   * The question this answers is "how much of the frame is the physically-based
   * fragment shader", and it is worth asking before rewriting any of them:
   * every surface in this game is matte, flat-shaded and roughness ~1, which is
   * exactly the case where PBR buys nothing and costs per pixel.
   */
  toLambert: (only?: string[]) => number
  restoreMaterials: () => number
}

/**
 * Install the profiler on `window.__simperPerf`.
 *
 * Dev-only, like `window.__simper`: it renders extra frames on demand and has
 * no business in a production bundle.
 */
/** The renderer's own pixel ratio, before any experiment moved it. */
let baseRatio: number | undefined

/** Materials `toLambert` displaced, so `restoreMaterials` can put them back. */
const swappedMaterials: Array<{ mesh: THREE.Mesh; original: THREE.Material }> = []

export function installRenderProfile(): void {
  if (typeof window === 'undefined' || !import.meta.env.DEV) return
  const api: RenderProfileApi = {
    render: (samples = 20) => time(samples, 1),
    scale: (scale, samples = 20) => time(samples, scale),
    without: (names, samples = 20) => {
      const hidden = nodesNamed(names).filter((o) => o.visible)
      for (const o of hidden) o.visible = false
      try {
        return time(samples, 1)
      } finally {
        for (const o of hidden) o.visible = true
      }
    },
    noShadows: (samples = 20) => {
      const gl = cameraHolder.gl
      if (!gl) return time(samples, 1)
      const was = gl.shadowMap.enabled
      gl.shadowMap.enabled = false
      try {
        return time(samples, 1)
      } finally {
        gl.shadowMap.enabled = was
        gl.shadowMap.needsUpdate = true
      }
    },
    groups: () => {
      const names = new Set<string>()
      cameraHolder.scene?.traverse((o) => {
        if (o.name) names.add(o.name)
      })
      return [...names].sort()
    },
    nodes: nodesNamed,
    toLambert: (only) => {
      let swapped = 0
      const wanted = only ? new Set(nodesNamed(only).flatMap((n) => descendants(n))) : null
      cameraHolder.scene?.traverse((o) => {
        const mesh = o as THREE.Mesh
        const material = mesh.material as THREE.MeshStandardMaterial | undefined
        if (!mesh.isMesh || !material || !(material instanceof THREE.MeshStandardMaterial)) return
        if (wanted && !wanted.has(mesh)) return
        const lambert = new THREE.MeshLambertMaterial({
          color: material.color,
          vertexColors: material.vertexColors,
          flatShading: material.flatShading,
          transparent: material.transparent,
          opacity: material.opacity,
          depthWrite: material.depthWrite,
          side: material.side,
          emissive: material.emissive,
          emissiveIntensity: material.emissiveIntensity,
        })
        swappedMaterials.push({ mesh, original: material })
        mesh.material = lambert
        swapped++
      })
      return swapped
    },
    restoreMaterials: () => {
      for (const { mesh, original } of swappedMaterials) {
        const lambert = mesh.material as THREE.Material
        mesh.material = original
        lambert.dispose()
      }
      const count = swappedMaterials.length
      swappedMaterials.length = 0
      return count
    },
    setScale: (scale) => {
      const gl = cameraHolder.gl
      if (!gl) return
      const ctx = gl.getContext()
      const ratio = gl.getPixelRatio()
      // remembered on first use so repeated calls compose from the renderer's
      // real ratio and not from whatever the last experiment left behind
      baseRatio ??= ratio
      const cssWidth = Math.round(ctx.drawingBufferWidth / ratio)
      const cssHeight = Math.round(ctx.drawingBufferHeight / ratio)
      gl.setPixelRatio(baseRatio * scale)
      gl.setSize(cssWidth, cssHeight, false)
    },
    gl: () => cameraHolder.gl,
  }
  ;(window as unknown as { __simperPerf?: RenderProfileApi }).__simperPerf = api
}
