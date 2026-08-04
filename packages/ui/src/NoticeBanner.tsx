import type { CSSProperties } from 'react'
import { useT } from './i18n'

export type NoticeKind = 'replanned'

export interface NoticeBannerProps {
  notice: NoticeKind | null
  onDismiss: () => void
}

const backdrop: CSSProperties = {
  position: 'fixed',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'rgba(16, 14, 26, 0.62)',
  zIndex: 42,
}

const card: CSSProperties = {
  width: 420,
  padding: '26px 30px',
  borderRadius: 14,
  background: 'linear-gradient(160deg, #2b3140, #232833)',
  border: '1px solid #5c6578',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  boxShadow: '0 18px 60px rgba(0,0,0,0.5)',
}

const button: CSSProperties = {
  marginTop: 20,
  padding: '10px 20px',
  borderRadius: 9,
  border: 'none',
  background: '#f08a75',
  color: '#2b3140',
  fontFamily: 'inherit',
  fontSize: 13,
  fontWeight: 700,
  cursor: 'pointer',
}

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
    <div style={backdrop} data-testid="notice-banner">
      <div style={card}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
          {t('Simperton was rebuilt')}
        </div>
        <div style={{ fontSize: 13, lineHeight: 1.65, opacity: 0.9 }}>
          {t(
            'This save is from before the town was replanned. Your sim came across with everything that is theirs — needs, memories, relationships, job and money. The old buildings did not: every street moved, so there was nowhere honest to put them.',
          )}
        </div>
        <button type="button" style={button} data-testid="notice-dismiss" onClick={onDismiss}>
          {t('Have a look around')}
        </button>
      </div>
    </div>
  )
}
