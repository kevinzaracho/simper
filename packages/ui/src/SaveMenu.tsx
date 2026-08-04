import type { CSSProperties } from 'react'
import type { SaveSlotInfo } from './CreationScreen'
import { useT } from './i18n'

export interface SaveMenuProps {
  open: boolean
  slots: SaveSlotInfo[]
  onToggle: () => void
  onSave: (slotId: string) => void
  onLoad: (slotId: string) => void
  onDelete: (slotId: string) => void
}

const MANUAL_SLOTS = ['slot-1', 'slot-2', 'slot-3']

const buttonStyle: CSSProperties = {
  position: 'fixed',
  top: 12,
  right: 296,
  padding: '8px 14px',
  borderRadius: 10,
  border: 'none',
  background: 'rgba(43, 49, 64, 0.92)',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 13,
  cursor: 'pointer',
  zIndex: 11,
}

const panelStyle: CSSProperties = {
  position: 'fixed',
  top: 52,
  right: 296,
  width: 320,
  padding: 14,
  borderRadius: 14,
  background: 'rgba(43, 49, 64, 0.96)',
  border: '1px solid #5c6578',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 12,
  zIndex: 20,
}

const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '7px 8px',
  marginBottom: 6,
  borderRadius: 8,
  background: 'rgba(255,255,255,0.06)',
}

const smallButton: CSSProperties = {
  padding: '5px 9px',
  borderRadius: 7,
  border: 'none',
  fontFamily: 'inherit',
  fontSize: 11,
  cursor: 'pointer',
  background: '#5b8dbf',
  color: '#f4f2ec',
}

/** Save/load panel: three manual slots plus the nightly autosave. */
export function SaveMenu({ open, slots, onToggle, onSave, onLoad, onDelete }: SaveMenuProps) {
  const t = useT()
  const bySlot = new Map(slots.map((s) => [s.slotId, s]))
  return (
    <>
      <button type="button" style={buttonStyle} data-testid="save-toggle" onClick={onToggle}>
        💾 {t('save')}
      </button>
      {open && (
        <div style={panelStyle} data-testid="save-menu">
          {MANUAL_SLOTS.map((slotId, i) => {
            const slot = bySlot.get(slotId)
            return (
              <div key={slotId} style={rowStyle} data-testid={`save-row-${slotId}`}>
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {slot
                    ? `${slot.simName ?? t(slot.label)} · ${t('day')} ${slot.day} ${slot.timeLabel}`
                    : t('Slot {n} — empty', { n: i + 1 })}
                </span>
                <button
                  type="button"
                  style={smallButton}
                  data-testid={`save-to-${slotId}`}
                  onClick={() => onSave(slotId)}
                >
                  {t('save')}
                </button>
                {slot && (
                  <>
                    <button
                      type="button"
                      style={{ ...smallButton, background: '#3f7a52' }}
                      data-testid={`load-${slotId}`}
                      onClick={() => onLoad(slotId)}
                    >
                      {t('load')}
                    </button>
                    <button
                      type="button"
                      style={{ ...smallButton, background: '#8a4b4b' }}
                      data-testid={`delete-${slotId}`}
                      onClick={() => onDelete(slotId)}
                    >
                      ✕
                    </button>
                  </>
                )}
              </div>
            )
          })}
          {bySlot.has('autosave') && (
            <div style={rowStyle} data-testid="save-row-autosave">
              <span style={{ flex: 1 }}>
                {t('autosave')} · {t('day')} {bySlot.get('autosave')!.day}{' '}
                {bySlot.get('autosave')!.timeLabel}
              </span>
              <button
                type="button"
                style={{ ...smallButton, background: '#3f7a52' }}
                data-testid="load-autosave"
                onClick={() => onLoad('autosave')}
              >
                {t('load')}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  )
}
