import type { Entity, OrderCancelReason, SimWorld } from '@simper/core'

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
  report: (what: string, name: string | undefined, reason: string) => void,
): () => void {
  return simWorld.bus.on('actionFailed', ({ sim, action, reason }) => {
    if (action.source !== 'player' || sim !== playerOf()) return
    const { label, name } = simWorld.labelFor(action)
    report(label, name, reason)
  })
}

/**
 * Tell the player when orders of theirs are taken away by something else.
 *
 * The sibling of the above, one layer out and with a different kind of news in
 * it: nothing was wrong with these orders. A shift started, an ambulance was
 * called, somebody got hurt, a visit ended — and `clearQueue` emptied the whole
 * queue, correctly for the sim and wordlessly for the person who had lined
 * three things up.
 *
 * Core does the counting, because only core knows an action is a **pair** and
 * that a posture plus its pastime is one instruction. Core also does the
 * `source === 'player'` filter, so this event does not fire at all for the
 * fifty-one neighbours whose plans are torn up all day long. The one filter
 * left here is the same one the refusals use: it has to be the sim on screen,
 * read on each event rather than captured, because it changes when one dies.
 */
export function connectCancellations(
  simWorld: SimWorld,
  playerOf: () => Entity | null,
  report: (count: number, reason: OrderCancelReason) => void,
): () => void {
  return simWorld.bus.on('ordersCancelled', ({ sim, reason, count }) => {
    if (sim !== playerOf()) return
    report(count, reason)
  })
}
