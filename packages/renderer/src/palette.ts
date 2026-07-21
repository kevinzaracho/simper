/**
 * SIMPER art palette — single source of truth for colors.
 * Sims-adjacent pastels: warm greens, soft blues, coral/salmon accents.
 * Slightly saturated, never neon.
 */
export const PALETTE = {
  // World
  sky: '#aee3f5',
  skyDusk: '#f5c8a8',
  grass: '#8fd18c',
  grassDry: '#c9d67e',
  dirt: '#c9a178',
  road: '#8d939c',
  water: '#7cc4e8',

  // Buildings & props
  wallCream: '#f4e9d4',
  wallSage: '#cfe0c3',
  roofCoral: '#e8836f',
  roofSlate: '#7d8a99',
  woodWarm: '#c98d5f',

  // Accents
  coral: '#f08a75',
  salmon: '#f5a98f',
  softBlue: '#8fb8de',
  lavender: '#b9a7d8',
  sunshine: '#f5d98f',

  // UI
  uiPanel: '#2b3140',
  uiText: '#f4f2ec',
  uiAccent: '#f08a75',
} as const

export type PaletteToken = keyof typeof PALETTE
