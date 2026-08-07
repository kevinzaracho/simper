import { createContext, useContext, useMemo } from 'react'
import type { ReactNode } from 'react'
import { lerpHex } from './color'

/**
 * What the weather has done to the ground, for anything that draws ground.
 *
 * The season used to reach `Terrain` and `Trees` — both children of `LotScene`
 * — as props, and stop there. `TownView` is composed in as a *child* by the
 * app, so the village's own lawns never heard about winter: the montage's
 * winter shot is a park in high summer with snow lying either side of it.
 *
 * A context rather than another prop on `TownViewProps` on purpose. This is
 * scene state, true of every surface at once, and threading it through the
 * app's JSX would mean every future caller had to remember to pass it — which
 * is exactly how the lawns were missed the first time.
 */
export interface WorldSurface {
  season: string
  /** 0..1 of lying snow. */
  snowCover: number
  /** 0..1 of wet ground. */
  wetness: number
}

const DEFAULT: WorldSurface = { season: 'spring', snowCover: 0, wetness: 0 }

const SurfaceContext = createContext<WorldSurface>(DEFAULT)

export function WorldSurfaceProvider({
  season = 'spring',
  snowCover = 0,
  wetness = 0,
  children,
}: {
  season?: string
  snowCover?: number
  wetness?: number
  children: ReactNode
}) {
  const value = useMemo(
    () => ({ season, snowCover, wetness }),
    [season, snowCover, wetness],
  )
  return <SurfaceContext.Provider value={value}>{children}</SurfaceContext.Provider>
}

export function useWorldSurface(): WorldSurface {
  return useContext(SurfaceContext)
}

/** Grass, per season — the same four the lot's terrain uses. */
const SEASON_LAWN: Record<string, string> = {
  spring: '#7cc47a',
  summer: '#6fb96d',
  autumn: '#a8ae63',
  winter: '#9aab93',
}

/**
 * A lawn, in the season it is actually standing in.
 *
 * Snow settles on it last, because a white field with a bright green square in
 * the middle of it is the exact bug this exists to fix.
 */
export function lawnColor(surface: WorldSurface, base = '#7cc47a'): string {
  const seasonal = SEASON_LAWN[surface.season] ?? base
  const wet = surface.wetness > 0.05 ? lerpHex(seasonal, '#5a7a58', surface.wetness * 0.6) : seasonal
  if (surface.snowCover <= 0.02) return wet
  return lerpHex(wet, '#f4f7fa', Math.min(0.95, surface.snowCover))
}
