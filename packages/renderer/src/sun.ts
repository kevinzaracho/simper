import { lerp, lerpHex } from './color'

export interface SunState {
  /** World-space position for the directional light. */
  sunPosition: [number, number, number]
  sunIntensity: number
  sunColor: string
  ambientIntensity: number
  skyColor: string
  fogColor: string
  /** -1..1, sine of the sun's elevation angle. Negative = below horizon. */
  elevation: number
}

interface Keyframe {
  hour: number
  sky: string
  fog: string
  sun: string
  sunIntensity: number
  ambient: number
}

/**
 * Lighting keyframes across the day. Values are interpolated between
 * neighbouring keyframes; hour 24 wraps to hour 0.
 */
const KEYFRAMES: Keyframe[] = [
  { hour: 0, sky: '#1b2440', fog: '#1b2440', sun: '#a8bde8', sunIntensity: 0.18, ambient: 0.22 },
  { hour: 4.2, sky: '#1d2646', fog: '#212a4a', sun: '#a8bde8', sunIntensity: 0.19, ambient: 0.23 },
  { hour: 5.4, sky: '#2f3a63', fog: '#36406a', sun: '#b9c6e8', sunIntensity: 0.28, ambient: 0.27 },
  { hour: 6.2, sky: '#7d7796', fog: '#8a8298', sun: '#e8bda8', sunIntensity: 0.5, ambient: 0.33 },
  { hour: 6.9, sky: '#f2c7a0', fog: '#e8bfa5', sun: '#ffd2a8', sunIntensity: 0.85, ambient: 0.4 },
  { hour: 7.8, sky: '#cfdcef', fog: '#dbe6ef', sun: '#ffeacd', sunIntensity: 1.25, ambient: 0.48 },
  { hour: 8.8, sky: '#aee3f5', fog: '#cfe8f0', sun: '#fff2dd', sunIntensity: 1.6, ambient: 0.55 },
  { hour: 15.5, sky: '#aee3f5', fog: '#cfe8f0', sun: '#fff2dd', sunIntensity: 1.6, ambient: 0.55 },
  { hour: 17.5, sky: '#e8cba8', fog: '#e0bfa4', sun: '#ffd9a8', sunIntensity: 1.1, ambient: 0.48 },
  { hour: 18.6, sky: '#eeb187', fog: '#e3ab90', sun: '#ffc79a', sunIntensity: 0.82, ambient: 0.42 },
  { hour: 19.4, sky: '#e89a78', fog: '#d99a85', sun: '#ffb98a', sunIntensity: 0.55, ambient: 0.36 },
  { hour: 20.1, sky: '#9c7280', fog: '#977383', sun: '#d9a8b0', sunIntensity: 0.36, ambient: 0.3 },
  { hour: 20.9, sky: '#4a4468', fog: '#4b4667', sun: '#b2b6da', sunIntensity: 0.25, ambient: 0.26 },
  { hour: 21.8, sky: '#242f52', fog: '#28304f', sun: '#a8bde8', sunIntensity: 0.2, ambient: 0.24 },
  { hour: 24, sky: '#1b2440', fog: '#1b2440', sun: '#a8bde8', sunIntensity: 0.18, ambient: 0.22 },
]

/** Cubic ease with zero slope at both ends. */
const smoothstep = (t: number): number => t * t * (3 - 2 * t)

/** Smoothstep between two edges, clamped outside them. */
function smoothBetween(edge0: number, edge1: number, value: number): number {
  const t = (value - edge0) / (edge1 - edge0)
  return smoothstep(t < 0 ? 0 : t > 1 ? 1 : t)
}

/**
 * How much of a night it is, 0..1 — derived from the light rig, not from a
 * bedtime.
 *
 * Multiplying a colour by a dim light darkens it and leaves its *chroma* alone,
 * which is why the village's grass at half past nine at night was the same
 * green it is at noon: the ambient light is a warm white at 0.22 and 0.22 of a
 * saturated green is a saturated green. Eyes do not work that way — colour goes
 * first and lightness last — so something has to take the chroma out, and the
 * only honest input to "how dark is it" this game has is the sun's own
 * intensity, which is what the keyframes above already say.
 *
 * The lower edge is midnight's own 0.18 and the upper is 0.9, which lands
 * between the 0.85 of 06:54 and the 1.25 of 07:48: the wash is gone by the time
 * the morning is properly up and it is complete around nine at night.
 *
 * **Quantised to four steps, and that is load-bearing.** This value reaches the
 * merged garden and fence geometries through `WorldSurface`, and those are
 * `useMemo`d on it — `hourOfDay` arrives quantised to the sim-minute, so an
 * unquantised wash would rebuild and re-upload both geometries four hundred
 * times a night. Four steps is ten rebuilds a day, which is the same order as
 * the lit-window set stage T settled on, and no step of a wash this soft is
 * visible.
 */
export function nightAmount(hourOfDay: number): number {
  const { sunIntensity } = computeSunState(hourOfDay)
  const lit = smoothBetween(0.18, 0.9, sunIntensity)
  return Math.round((1 - lit) * NIGHT_STEPS) / NIGHT_STEPS
}

const NIGHT_STEPS = 4

export function computeSunState(hourOfDay: number): SunState {
  const hour = ((hourOfDay % 24) + 24) % 24
  let next = KEYFRAMES[KEYFRAMES.length - 1] as Keyframe
  let prev = KEYFRAMES[0] as Keyframe
  for (let i = 1; i < KEYFRAMES.length; i++) {
    const candidate = KEYFRAMES[i] as Keyframe
    if (candidate.hour >= hour) {
      next = candidate
      prev = KEYFRAMES[i - 1] as Keyframe
      break
    }
  }
  const span = next.hour - prev.hour
  const raw = span === 0 ? 0 : (hour - prev.hour) / span
  // Ease rather than lerp: straight linear interpolation is continuous in value
  // but not in slope, so every keyframe showed up as a visible "kink" in the
  // sky. Smoothstep flattens the rate of change at each one.
  const t = smoothstep(raw)

  // The sun rides an east→west arc between 06:00 and 20:00. Below the horizon a
  // dim fixed "moon" keeps shadows stable — but the light used to *teleport*
  // between the two the instant elevation crossed 0.02, snapping every shadow
  // in the world at dawn and dusk. Blend across the crossing instead.
  const dayAngle = ((hour - 6) / 14) * Math.PI
  const elevation = Math.sin(dayAngle)
  const NIGHT: [number, number, number] = [-18, 26, -14]
  const day: [number, number, number] = [
    Math.cos(dayAngle) * 42,
    Math.max(elevation, 0) * 34 + 3,
    16,
  ]
  const risen = smoothBetween(-0.16, 0.16, elevation)
  const sunPosition: [number, number, number] = [
    lerp(NIGHT[0], day[0], risen),
    lerp(NIGHT[1], day[1], risen),
    lerp(NIGHT[2], day[2], risen),
  ]

  return {
    sunPosition,
    sunIntensity: lerp(prev.sunIntensity, next.sunIntensity, t),
    sunColor: lerpHex(prev.sun, next.sun, t),
    ambientIntensity: lerp(prev.ambient, next.ambient, t),
    skyColor: lerpHex(prev.sky, next.sky, t),
    fogColor: lerpHex(prev.fog, next.fog, t),
    elevation,
  }
}
