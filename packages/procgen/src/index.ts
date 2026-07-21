export { scatterPoints } from './scatter'
export type { Rect, ScatterOptions, ScatterPoint } from './scatter'

export interface LotSpec {
  /** Width in tiles. */
  width: number
  /** Depth in tiles. */
  depth: number
}

export interface Tile {
  x: number
  y: number
}

/** Enumerate a lot's tiles in row-major order. */
export function lotTiles(spec: LotSpec): Tile[] {
  const tiles: Tile[] = []
  for (let y = 0; y < spec.depth; y++) {
    for (let x = 0; x < spec.width; x++) {
      tiles.push({ x, y })
    }
  }
  return tiles
}
