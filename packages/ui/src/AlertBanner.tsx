import { actionText, useT } from './i18n'

export interface AlertInfo {
  id: number
  kind: 'fire' | 'injury'
  /** 0 → 1 as responders work the scene. */
  progress: number
}

/**
 * Why an order the player gave is not going to happen.
 *
 * The ids are the simulation's own `actionFailed` reasons, passed through
 * untranslated: the words belong here, the fact belongs to core. Anything not
 * in `REFUSAL` still gets a sentence — an order that fails for a reason nobody
 * has written words for must still say so, or the silence is back.
 */
export interface OrderRefusal {
  id: number
  /** The interaction's own label, e.g. `Read a Book`. Translated here. */
  what: string
  /**
   * Whom it was with, for a social order. Spliced verbatim, never translated —
   * see `actionText`.
   */
  name?: string
  reason: string
}

/**
 * Orders the player had lined up that something else took away.
 *
 * Not a refusal: nothing was wrong with them. A shift started, an ambulance
 * called, somebody got hurt — and `clearQueue` emptied the lot. One of these
 * per clearing, carrying how many orders went, because three orders lost to
 * one shift bell is one piece of news and three banners is a punishment.
 */
export interface OrderCancellation {
  id: number
  /** How many player orders were dropped. At least 1. */
  count: number
  /** A `OrderCancelReason` from the simulation. */
  reason: string
}

/**
 * Why the orders went. A clause, not a sentence: it is translated and then
 * spliced into one of the two shells below, so a fifth reason costs one string
 * rather than two. Both halves go through `t()` — a parameter is spliced
 * verbatim, so composing first and translating after is how a sentence ends up
 * half in English.
 */
export const CANCEL_REASON: Record<string, string> = {
  shift: 'your shift started',
  'call-out': 'you were called out to an emergency',
  injury: 'your sim got hurt',
  'shown-out': 'the visit was over',
}

/** A clearing nobody has written a clause for yet. */
export const CANCEL_UNEXPLAINED = 'something came up'

/** The two shells. Spanish agrees its verb with the number, so there are two. */
export const CANCELLED_ONE = 'Order cancelled: {why}.'
export const CANCELLED_MANY = '{n} orders cancelled: {why}.'

/** One line per reason, in the second person, in the player's language. */
export const REFUSAL: Record<string, string> = {
  'in-use': '{what}: somebody else got there first.',
  'no-path': '{what}: there is no way through to it.',
  'missing-object': '{what}: it is not there any more.',
  'missing-target': '{what}: they are not around any more.',
  'target-moved': '{what}: they walked off.',
  busy: '{what}: they are in the middle of something.',
  'no-power': '{what}: the power is cut.',
  'no-service': '{what}: the subscription is cut off.',
  unaffordable: '{what}: you cannot afford it.',
  'queue-full': '{what}: too many orders queued already.',
  'hands-full': '{what}: their hands are full.',
  'hands-empty': '{what}: they are not carrying it.',
}

/** Anything core can fail on that nobody has written a sentence for yet. */
export const UNEXPLAINED = '{what}: it could not be done.'

export interface AlertBannerProps {
  alerts: AlertInfo[]
  /** Point the camera at the incident. */
  onFocus: (id: number) => void
  /** The last order that could not be carried out, if any. */
  refusal?: OrderRefusal | null
  onDismissRefusal?: () => void
  /** The last batch of the player's orders something else took away. */
  cancellation?: OrderCancellation | null
  onDismissCancellation?: () => void
}

/**
 * "Something is on fire on the other side of town."
 *
 * An incident the player never notices may as well not have happened, and the
 * camera is almost never pointed at one when it starts. Clicking takes you
 * there; the bar tracks how far the responders have got.
 *
 * It hangs in the middle band of `HudFrame` rather than centring itself, so at
 * 700 px it can no longer land on top of the relationships panel — the band
 * steps aside from the dock, and the banner ellipsises inside what is left.
 *
 * **The progress meter used to read as an empty unlabelled button.** It was a
 * bare 60 px pill sitting in a row of words, and at 0 % — which is where an
 * incident starts, and where the play-test found one still sitting a sim-day
 * later — it is a dark rounded rectangle with nothing in it, immediately beside
 * something that genuinely is a button. Nothing said what it measured, nothing
 * said what its value was, and a meter you cannot read the value of is not a
 * meter. It is a captioned line now: what is being measured, the number, and
 * the trough, on their own row under the headline.
 */
export function AlertBanner({
  alerts,
  onFocus,
  refusal = null,
  onDismissRefusal,
  cancellation = null,
  onDismissCancellation,
}: AlertBannerProps) {
  const t = useT()
  if (alerts.length === 0 && !refusal && !cancellation) return null
  return (
    <div className="ui-alerts" data-testid="alert-banner">
      {cancellation && (
        // Orders the player gave and something else took away. Same surface as
        // a refusal — it is the same kind of news — but its own row, because
        // the two can land together and merging them would drop one.
        <div
          className="ui-alert"
          data-kind="refused"
          data-testid="orders-cancelled"
          style={{ cursor: 'default' }}
        >
          <span className="ui-alert__icon">🗙</span>
          <span className="ui-alert__text">
            <span className="ui-alert__label">
              {t(cancellation.count === 1 ? CANCELLED_ONE : CANCELLED_MANY, {
                n: cancellation.count,
                why: t(CANCEL_REASON[cancellation.reason] ?? CANCEL_UNEXPLAINED),
              })}
            </span>
          </span>
          <button
            type="button"
            className="ui-queue__x"
            data-testid="orders-cancelled-dismiss"
            aria-label={t('cancel')}
            onClick={() => onDismissCancellation?.()}
          >
            ✕
          </button>
        </div>
      )}
      {refusal && (
        // An order the player gave and the game will not carry out. It is the
        // same surface as an incident on purpose: a thing that happened to you
        // rather than a thing you can click. The ✕ is the only control, because
        // there is nowhere to be taken to — the order is already gone.
        <div
          className="ui-alert"
          data-kind="refused"
          data-testid="order-refused"
          // the box itself goes nowhere; only the ✕ is a control
          style={{ cursor: 'default' }}
        >
          <span className="ui-alert__icon">🚫</span>
          <span className="ui-alert__text">
            <span className="ui-alert__label">
              {t(REFUSAL[refusal.reason] ?? UNEXPLAINED, {
                what: actionText(t, refusal.what, refusal.name),
              })}
            </span>
          </span>
          <button
            type="button"
            className="ui-queue__x"
            data-testid="order-refused-dismiss"
            aria-label={t('cancel')}
            onClick={() => onDismissRefusal?.()}
          >
            ✕
          </button>
        </div>
      )}
      {alerts.map((alert) => {
        const pct = Math.round(alert.progress * 100)
        return (
          <button
            key={alert.id}
            type="button"
            className="ui-alert"
            data-kind={alert.kind}
            data-testid={`alert-${alert.kind}`}
            onClick={() => onFocus(alert.id)}
          >
            <span className="ui-alert__icon">{alert.kind === 'fire' ? '🔥' : '🚑'}</span>
            <span className="ui-alert__text">
              <span className="ui-alert__label">
                {t(alert.kind === 'fire' ? 'Fire in town!' : 'Somebody is hurt!')}
              </span>
              {/* How far the responders have got. Captioned and numbered,
                  because a 60 px trough on its own is indistinguishable from a
                  disabled button — and at 0 % it is indistinguishable from an
                  empty one. */}
              <span className="ui-alert__progress">
                <span className="ui-caps ui-alert__caption">{t('response')}</span>
                <span
                  className="ui-meter ui-meter--slim ui-alert__meter"
                  data-level={pct > 0 ? 'warn' : 'low'}
                  role="progressbar"
                  aria-label={t('response')}
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <i data-testid="alert-progress" style={{ width: `${pct}%` }} />
                </span>
                <span className="ui-num ui-alert__pct">{t('{n}%', { n: pct })}</span>
              </span>
            </span>
            <span className="ui-alert__go ui-meta">{t('go there')}</span>
          </button>
        )
      })}
    </div>
  )
}
