import type { CSSProperties } from 'react'
import { useT } from './i18n'

export type NoticeKind = 'replanned'

export interface NoticeBannerProps {
  notice: NoticeKind | null
  onDismiss: () => void
}

const backdrop: CSSProperties = { zIndex: 42 }
const card: CSSProperties = { width: 420 }

/**
 * Told once, on load, when something happened to the save that the player did
 * not ask for.
 *
 * The town was replanned: every street and building moved, so a save from
 * before it cannot bring its furniture across. The sim and their whole history
 * do come across — and that is worth saying out loud, because a world that
 * quietly rearranges itself under a returning player reads as data loss.
 */
export function NoticeBanner({ notice, onDismiss }: NoticeBannerProps) {
  const t = useT()
  if (!notice) return null
  return (
    <div className="ui-scrim" style={backdrop} data-testid="notice-banner">
      <div className="ui-modal" style={card}>
        <div className="ui-modal__body">
          <div className="ui-display">{t('Simperton was rebuilt')}</div>
          <div className="ui-lede">
            {t(
              'This save is from before the town was replanned. Your sim came across with everything that is theirs — needs, memories, relationships, job and money. The old buildings did not: every street moved, so there was nowhere honest to put them.',
            )}
          </div>
          <button
            type="button"
            className="ui-btn ui-btn--accent"
            style={{ marginTop: 8, alignSelf: 'flex-start' }}
            data-testid="notice-dismiss"
            onClick={onDismiss}
          >
            {t('Have a look around')}
          </button>
        </div>
      </div>
    </div>
  )
}
