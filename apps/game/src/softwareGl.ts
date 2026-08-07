import type { WebGLRenderer } from 'three'

/**
 * Is this WebGL context a CPU rasteriser (SwiftShader, llvmpipe)?
 *
 * Headless Chromium always is. Three things already hang off this answer:
 * postprocessing is switched off, the automatic quality step-down is disabled
 * (the frame rate says nothing about a graphics card that is not there), and
 * now the drawing buffer is halved — see `SOFTWARE_BUFFER_SCALE`.
 */
export function isSoftwareRenderer(gl: WebGLRenderer): boolean {
  try {
    const ctx = gl.getContext()
    const info = ctx.getExtension('WEBGL_debug_renderer_info')
    const name = info ? String(ctx.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
    return /swiftshader|llvmpipe|software/i.test(name)
  } catch {
    return false
  }
}

/**
 * Linear scale applied to the drawing buffer when the renderer is software.
 *
 * **This scene is fill-bound and the evidence is unambiguous.** Measured
 * headless at 1440 × 900, whole village in frame, 408 draw calls: hiding every
 * mesh in the scene takes the frame from 456 ms to 16 ms, and the frame time
 * then tracks the number of pixels almost exactly — 1.30 Mpx 456 ms, 0.73 Mpx
 * 267 ms, 0.32 Mpx 194 ms, 0.08 Mpx 143 ms. Geometry is not the lever: hiding
 * all 144 sim meshes saves 9 ms and hiding the player's entire 113-mesh house
 * saves 3.
 *
 * So on a renderer with no graphics card behind it, the honest thing is to
 * rasterise fewer pixels. Half the linear resolution takes the headless frame
 * from ~450 ms to ~190 ms, and **every Playwright round trip in the suite waits
 * on a frame** — that is the difference between a fifty-minute suite and a
 * twenty-minute one.
 *
 * Two things this deliberately does not touch: the canvas's CSS size, so every
 * viewport-relative click in the suite lands exactly where it did; and any
 * machine with a real GPU, where the player is and where the pixels are worth
 * paying for. A headless screenshot is now half-resolution — judge the picture
 * with `pnpm screenshot`, which runs headed, exactly as CLAUDE.md already says.
 */
export const SOFTWARE_BUFFER_SCALE = 0.5
