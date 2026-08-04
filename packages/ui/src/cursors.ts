/**
 * Contextual cursors.
 *
 * Each custom cursor is the ordinary arrow with a meaning badge clipped to its
 * lower-right, the way OS drag-and-drop cursors work. Keeping the arrow means
 * the hotspot stays at (2,2) and clicks land exactly where the player aims —
 * a centred crosshair-style cursor would shift every click by half an icon.
 *
 * `blocked` deliberately uses the native `not-allowed` cursor: it is the shape
 * players already know, and no drawing of ours beats that recognition.
 */
export type CursorKind = 'default' | 'walk' | 'action' | 'social' | 'blocked' | 'place'

const INK = '#2b3140'
const PAPER = '#f4f2ec'
const ACCENT = '#f08a75'
const GO = '#8fd18c'

/** Classic arrow, drawn dark-outlined so it reads on grass, road or night. */
const ARROW = `<path d="M2 1.5 L2 20.5 L7.2 15.8 L10.6 23 L14.2 21.3 L10.9 14.4 L17.4 14.2 Z" fill="${PAPER}" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>`

const badge = (inner: string) =>
  `<circle cx="22.5" cy="22.5" r="8.6" fill="${INK}" stroke="${PAPER}" stroke-width="1.4"/>${inner}`

/** Go-here marker: a target ring with a centre pip. */
const WALK_BADGE = badge(
  `<circle cx="22.5" cy="22.5" r="4.6" fill="none" stroke="${GO}" stroke-width="1.7"/>` +
    `<circle cx="22.5" cy="22.5" r="1.5" fill="${GO}"/>`,
)

/** Cog: a ring plus eight radial teeth — legible even at 10 px. */
const ACTION_BADGE = badge(
  `<circle cx="22.5" cy="22.5" r="3" fill="none" stroke="${ACCENT}" stroke-width="1.7"/>` +
    Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4
      const x1 = 22.5 + Math.cos(a) * 4.4
      const y1 = 22.5 + Math.sin(a) * 4.4
      const x2 = 22.5 + Math.cos(a) * 6.3
      const y2 = 22.5 + Math.sin(a) * 6.3
      return `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${ACCENT}" stroke-width="1.6" stroke-linecap="round"/>`
    }).join(''),
)

/** Speech bubble with a tail: "talk to this sim". */
const SOCIAL_BADGE = badge(
  `<path d="M18.3 20.2 h8.4 a1.5 1.5 0 0 1 1.5 1.5 v3.1 a1.5 1.5 0 0 1 -1.5 1.5 h-4.2 l-2.9 2.2 v-2.2 h-1.3 a1.5 1.5 0 0 1 -1.5 -1.5 v-3.1 a1.5 1.5 0 0 1 1.5 -1.5 z" fill="${PAPER}"/>`,
)

function svgCursor(badgeMarkup: string, fallback: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${ARROW}${badgeMarkup}</svg>`
  // encodeURIComponent keeps '#' in the hex colours from truncating the URI
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 2 2, ${fallback}`
}

export const CURSORS: Record<CursorKind, string> = {
  default: 'default',
  walk: svgCursor(WALK_BADGE, 'pointer'),
  action: svgCursor(ACTION_BADGE, 'pointer'),
  social: svgCursor(SOCIAL_BADGE, 'pointer'),
  blocked: 'not-allowed',
  place: 'crosshair',
}

export function cursorFor(kind: CursorKind): string {
  return CURSORS[kind] ?? CURSORS.default
}
