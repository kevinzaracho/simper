import { Position } from '@simper/core'
import type { Entity, SimWorld } from '@simper/core'
import { audio } from '@simper/audio'
import type { Cue } from '@simper/audio'

/**
 * One-shot sound effects, driven off the simulation's own events.
 *
 * The looping voices are polled from the queue snapshot in SimDriver, which is
 * fine for a sound that lasts minutes. Cues are different: a flush happens at
 * one instant, and polling four times a second either misses it or plays it
 * twice. These come straight from the bus.
 */

/** How far a sim's noises carry. Beyond this the town is quiet. */
const EARSHOT = 9

export interface ActionCues {
  start?: Cue
  end?: Cue
}

/**
 * Subscribe the synthesizer to a world. Returns an unsubscribe function.
 *
 * `playerOf` is read on every event rather than captured, because the played
 * sim changes when one dies and a new one moves in.
 */
export function connectAudio(
  simWorld: SimWorld,
  cuesFor: (interactionId: string) => ActionCues | undefined,
  playerOf: () => Entity | null,
): () => void {
  const audible = (sim: Entity): boolean => {
    const player = playerOf()
    if (player === null) return false
    if (sim === player) return true
    // other sims are heard only nearby: the whole town flushing at once,
    // at full volume, from the far side of the map, is not ambience
    const here = simWorld.world.getComponent(player, Position)
    const there = simWorld.world.getComponent(sim, Position)
    if (!here || !there) return false
    return Math.hypot(there.x - here.x, there.z - here.z) <= EARSHOT
  }

  /**
   * Sim-to-sim actions borrow ids from the object catalogue — the wall
   * phone's interaction is also called `chat` — so a face-to-face
   * conversation would open with a phone ringing out. Cues are for things
   * you do to objects.
   */
  const isSocial = (action: { targetSim?: number }) => action.targetSim !== undefined

  const offPerforming = simWorld.bus.on('actionPerforming', ({ sim, action }) => {
    if (isSocial(action)) return
    const cue = cuesFor(action.interactionId)?.start
    if (cue && audible(sim)) audio.play(cue)
  })

  const offCompleted = simWorld.bus.on('actionCompleted', ({ sim, action }) => {
    if (isSocial(action)) return
    const cue = cuesFor(action.interactionId)?.end
    if (cue && audible(sim)) audio.play(cue)
  })

  return () => {
    offPerforming()
    offCompleted()
  }
}
