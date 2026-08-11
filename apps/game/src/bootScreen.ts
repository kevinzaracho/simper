/**
 * The loading screen, which is deliberately not a React component.
 *
 * It lives in `apps/game/index.html` as markup, because its entire purpose is
 * to be on the glass **before React exists** — the module graph pulls in
 * three.js, and until this existed the first thing a player saw was an empty
 * page for as long as that took to parse. A React component cannot be earlier
 * than React. Writing one anyway means shipping two loading screens that
 * almost match, and photographed, the handover between them restarts the bar's
 * animation: the segment slides off the left edge and comes back, a visible
 * stutter in the one thing that is meant to be continuous.
 *
 * So the element is owned from out here, and this module is the whole of the
 * API. Three things about it are load-bearing:
 *
 * - **`hide()` hides; it does not remove.** The bar comes back: building the
 *   world happens when the player presses Play, not at boot, and that is the
 *   0.6 s of synchronous WASM navmesh the bar exists to cover.
 * - **The travel is a CSS `transform`**, declared in the document, so it runs
 *   on the compositor and keeps moving *through* that synchronous block. A bar
 *   animated on a layout property would stand still for exactly the six tenths
 *   of a second it is there to fill.
 * - **The caption starts empty and is only ever set from here**, because the
 *   document cannot know the player's language before any script has run.
 *
 * Guarded for Node: `apps/game/src` is imported by vitest, where there is no
 * document — the same reason `game.ts` guards `window`.
 */

const boot = (): HTMLElement | null =>
  typeof document === 'undefined' ? null : document.getElementById('boot')

const caption = (): HTMLElement | null =>
  typeof document === 'undefined' ? null : document.getElementById('boot-caption')

declare global {
  interface Window {
    /** Installed by the watchdog script in `index.html`. */
    __simperBooted?: () => void
  }
}

export const bootScreen = {
  /**
   * Call it off. `index.html` starts a timer that accuses the boot of having
   * stalled; the module graph having loaded at all is proof that it has not,
   * however long the world then takes to build.
   */
  alive() {
    if (typeof window !== 'undefined') window.__simperBooted?.()
  },

  /**
   * Put it back up. Pass a caption when there is a locale to write one in —
   * on the very first boot there is not, and no sentence is better than an
   * English one in a Spanish game.
   */
  show(text?: string) {
    const el = boot()
    if (!el) return
    bootScreen.setCaption(text ?? '')
    el.removeAttribute('data-hidden')
  },

  hide() {
    boot()?.setAttribute('data-hidden', 'true')
  },

  setCaption(text: string) {
    const el = caption()
    if (el) el.textContent = text
  },

  /** Whether it is currently covering the page. Exported for tests. */
  isShowing(): boolean {
    const el = boot()
    return el !== null && el.getAttribute('data-hidden') !== 'true'
  },
}
