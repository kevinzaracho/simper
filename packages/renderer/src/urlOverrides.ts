/**
 * The one-page-load overrides the screenshot tools drive the post chain with.
 *
 * They live in their own module, apart from `Effects.tsx`, for one reason:
 * **this is the code that produced the most expensive wrong answer in this
 * project's history, and it has to be testable without a graphics card.**
 *
 * The bug, in full, because the shape of it is what matters: the first version
 * of the number reader was
 *
 * ```ts
 * const asked = Number(new URLSearchParams(location.search).get(`ao-${name}`))
 * return Number.isFinite(asked) && asked >= 0 ? asked : fallback
 * ```
 *
 * `URLSearchParams.get` answers **`null`** for a parameter nobody passed,
 * `Number(null)` is **0**, and 0 is finite and non-negative — so every override
 * defaulted to zero. An occlusion radius of zero and an intensity of zero is a
 * pass that cannot change a pixel: `finalAo = pow(texel.r, 0)` is exactly 1.0,
 * which is N8AO's own word for *no occlusion*. The reader switched off the very
 * thing it existed to photograph, on every page load, while reading like a
 * guard.
 *
 * What it cost: a whole stage concluded from those photographs that `<N8AO>`
 * produces no occlusion in this game, wrote it into HANDOFF, GOTCHAS and
 * BACKLOG, and left the most expensive pass in the renderer standing as
 * "costs frames, buys black specks". It does not. It changes 39-53% of the
 * pixels in every view. The reader was fixed in the same commit that published
 * the finding, and the measurements were never actually retaken.
 *
 * So: **absent is tested before the cast, never after it**, and there is a test
 * per reader that passes no query at all. A defaulting reader is a switch with
 * no label on it.
 */

/** N8AO's own display modes, read off the compositor's `renderMode` branch. */
export const AO_MODES = [0, 1, 2, 3, 4] as const
export type AoMode = (typeof AO_MODES)[number]

export const TONE_CURVES = ['aces', 'agx', 'neutral'] as const
export type ToneCurveName = (typeof TONE_CURVES)[number]

/**
 * The query string of the page, or an empty one where there is no page.
 *
 * Read per render rather than once at module load: a tool photographing a
 * ladder differs from the shipped game by a URL and by nothing else, and none
 * of these ever reach storage — so what the player sees next time is not
 * changed by a screenshot run.
 */
export function pageQuery(): URLSearchParams {
  return new URLSearchParams(typeof location === 'undefined' ? '' : location.search)
}

/** `?tone=neutral` — the film curve, for one page load. */
export function curveFrom(q: URLSearchParams, fallback: ToneCurveName): ToneCurveName {
  const asked = q.get('tone')
  return TONE_CURVES.includes(asked as ToneCurveName) ? (asked as ToneCurveName) : fallback
}

/** `?ao=1` — what `<N8AO>` puts on the screen. 0 is the shipped, combined frame. */
export function aoModeFrom(q: URLSearchParams): AoMode {
  const raw = q.get('ao')
  if (raw === null) return 0
  const asked = Number(raw)
  return (AO_MODES as readonly number[]).includes(asked) ? (asked as AoMode) : 0
}

/** `?ao-intensity=2.2` — one occlusion number, for one page load. */
export function aoNumberFrom(q: URLSearchParams, name: string, fallback: number): number {
  const raw = q.get(`ao-${name}`)
  // Absent, before the cast — see this file's header for what the other order
  // cost. `Number(null)` is 0, and 0 passes every test a number can pass.
  //
  // And `?ao-radius=` with nothing after it is the *same* bug one step in:
  // `URLSearchParams` reports it present with a value of `''`, and `Number('')`
  // is also 0. A parameter that says nothing is a parameter nobody passed —
  // found by the test below rather than by another afternoon of photographs.
  if (raw === null || raw.trim() === '') return fallback
  const asked = Number(raw)
  return Number.isFinite(asked) && asked >= 0 ? asked : fallback
}

/**
 * `?ao-color=3a4260` — a hex **without the hash**, because a `#` in a URL is a
 * fragment and never reaches the query string at all.
 */
export function aoColourFrom(q: URLSearchParams, fallback: string): string {
  const asked = q.get('ao-color')
  return asked && /^[0-9a-f]{6}$/i.test(asked) ? `#${asked}` : fallback
}
