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
  { hour: 5, sky: '#1f2a4a', fog: '#232c4a', sun: '#a8bde8', sunIntensity: 0.2, ambient: 0.24 },
  { hour: 6.5, sky: '#f2c7a0', fog: '#e8bfa5', sun: '#ffd2a8', sunIntensity: 0.85, ambient: 0.4 },
  { hour: 8.5, sky: '#aee3f5', fog: '#cfe8f0', sun: '#fff2dd', sunIntensity: 1.6, ambient: 0.55 },
  { hour: 15.5, sky: '#aee3f5', fog: '#cfe8f0', sun: '#fff2dd', sunIntensity: 1.6, ambient: 0.55 },
  { hour: 17.5, sky: '#e8cba8', fog: '#e0bfa4', sun: '#ffd9a8', sunIntensity: 1.1, ambient: 0.48 },
  { hour: 19.2, sky: '#e89a78', fog: '#d99a85', sun: '#ffb98a', sunIntensity: 0.6, ambient: 0.36 },
  { hour: 20.5, sky: '#242f52', fog: '#28304f', sun: '#a8bde8', sunIntensity: 0.2, ambient: 0.24 },
  { hour: 24, sky: '#1b2440', fog: '#1b2440', sun: '#a8bde8', sunIntensity: 0.18, ambient: 0.22 },
]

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
  const t = span === 0 ? 0 : (hour - prev.hour) / span

  // Sun travels east → west between 6:00 and 20:00; otherwise a dim "moon"
  // from a fixed high angle keeps shadows stable at night.
  const dayAngle = ((hour - 6) / 14) * Math.PI
  const elevation = Math.sin(dayAngle)
  const sunPosition: [number, number, number] =
    elevation > 0.02
      ? [Math.cos(dayAngle) * 42, elevation * 34 + 3, 16]
      : [-18, 26, -14]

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
