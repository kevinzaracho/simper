import type { Entity, SimWorld } from '@simper/core'

/**
 * Tell the player when an order of theirs will not happen.
 *
 * `actionFailed` has been on the bus since the first action queue and until now
 * the only thing subscribed to it was `installDebugApi`'s ring buffer, which is
 * dev-only and invisible. Everything else in this game is a sim deciding for
 * itself, and a decision that changes is the simulation working — but an
 * *order*, given by the player and accepted by the interface, that is then
 * dropped by `startAction` on `no-path` or `in-use` is the game lying about
 * what it took on. Worse than a refusal, because a refusal can be answered.
 *
 * Two filters and nothing else, both load-bearing:
 *
 * - **`source === 'player'`.** Autonomy fails constantly and by design — the
 *   whole `Autonomy.avoid` machinery exists because it does — and a banner for
 *   every neighbour who could not path to a washbasin is noise that would teach
 *   the player to ignore the one message that matters.
 * - **`sim === player`.** The played sim, read on each event rather than
 *   captured, because it changes when one dies and a new one moves in — the
 *   same reason `connectAudio` reads it that way.
 *
 * Returns an unsubscribe function.
 */
export function connectRefusals(
  simWorld: SimWorld,
  playerOf: () => Entity | null,
  report: (what: string, reason: string) => void,
): () => void {
  return simWorld.bus.on('actionFailed', ({ sim, action, reason }) => {
    if (action.source !== 'player' || sim !== playerOf()) return
    report(simWorld.labelFor(action), reason)
  })
}
