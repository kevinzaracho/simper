import { LEVEL_HEIGHT } from '@simper/core'
import type { BuildSnapshot, WallData } from '@simper/core'
import { useMemo } from 'react'
import '@react-three/fiber'

/** A connected group of floor tiles — i.e. one room. */
export interface Room {
  floor: number
  cx: number
  cz: number
  tiles: number
}

const key = (x: number, z: number) => `${x}|${z}`

/**
 * Split a floor's tiles into rooms.
 *
 * Flood-fills the tile grid, refusing to cross any wall that is not a doorway.
 * Doing it properly matters: a single lamp at the centre of the house leaves
 * the bathroom pitch dark, and "one light per room" is the thing that reads as
 * a lit house at night.
 */
export function roomsOf(snapshot: BuildSnapshot, floor: number): Room[] {
  const tiles = snapshot.tiles.filter((t) => t.floor === floor)
  const present = new Set(tiles.map((t) => key(t.x, t.z)))
  // Every wall bounds a room, doorways included. A door is a hole you walk
  // through, not an opening light floods through — treat it as passable and the
  // bathroom merges into the living room and never gets its own lamp.
  const blockers = new Set(
    snapshot.walls
      .filter((w: WallData) => w.edge.floor === floor)
      .map((w) => `${w.edge.dir}|${w.edge.x}|${w.edge.z}`),
  )
  const blocked = (from: { x: number; z: number }, dx: number, dz: number): boolean => {
    if (dx === 1) return blockers.has(`v|${from.x + 1}|${from.z}`)
    if (dx === -1) return blockers.has(`v|${from.x}|${from.z}`)
    if (dz === 1) return blockers.has(`h|${from.x}|${from.z + 1}`)
    return blockers.has(`h|${from.x}|${from.z}`)
  }

  const seen = new Set<string>()
  const rooms: Room[] = []
  for (const start of tiles) {
    if (seen.has(key(start.x, start.z))) continue
    const queue = [{ x: start.x, z: start.z }]
    seen.add(key(start.x, start.z))
    let sumX = 0
    let sumZ = 0
    let count = 0
    while (queue.length > 0) {
      const cell = queue.pop()!
      sumX += cell.x + 0.5
      sumZ += cell.z + 0.5
      count++
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = cell.x + dx
        const nz = cell.z + dz
        const id = key(nx, nz)
        if (seen.has(id) || !present.has(id)) continue
        if (blocked(cell, dx, dz)) continue
        seen.add(id)
        queue.push({ x: nx, z: nz })
      }
    }
    rooms.push({ floor, cx: sumX / count, cz: sumZ / count, tiles: count })
  }
  return rooms
}

export interface InteriorLightsProps {
  snapshot: BuildSnapshot
  hourOfDay: number
  /** Off entirely when the household has no power (unpaid bills). */
  powered?: boolean
}

/** How lit the inside of a house should be, 0 by day → 1 deep at night. */
export function lampStrength(hourOfDay: number): number {
  const h = ((hourOfDay % 24) + 24) % 24
  // ramp on across dusk and off across dawn, never a hard switch
  const dusk = Math.min(1, Math.max(0, (h - 17.6) / 1.8))
  const dawn = Math.min(1, Math.max(0, (7.6 - h) / 1.6))
  return Math.min(1, Math.max(h > 12 ? dusk : dawn, 0))
}

/**
 * A warm lamp in every room, fading in at dusk and out at dawn.
 *
 * Point lights are cheap here because there are only a handful of rooms, and
 * they are deliberately shadowless: a shadow-casting light per room would cost
 * a full shadow map each and buys nothing at this art style.
 */
export function InteriorLights({ snapshot, hourOfDay, powered = true }: InteriorLightsProps) {
  const rooms = useMemo(() => {
    const floors = new Set(snapshot.tiles.map((t) => t.floor))
    return [...floors].flatMap((floor) => roomsOf(snapshot, floor)).filter((r) => r.tiles >= 2)
  }, [snapshot])

  const strength = powered ? lampStrength(hourOfDay) : 0
  if (strength <= 0.01) return null

  return (
    <>
      {rooms.map((room) => (
        <pointLight
          key={`${room.floor}|${room.cx}|${room.cz}`}
          position={[room.cx, room.floor * LEVEL_HEIGHT + 2.35, room.cz]}
          color="#ffd9a0"
          // bigger rooms need a brighter bulb to read as lit
          intensity={strength * (3.5 + Math.min(room.tiles, 40) * 0.22)}
          distance={Math.max(6, Math.sqrt(room.tiles) * 3.4)}
          decay={1.5}
        />
      ))}
    </>
  )
}
