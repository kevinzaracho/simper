import type { CSSProperties } from 'react'
import { DOCK_RIGHT, DOCK_TOP, DOCK_WIDTH_VAR } from './theme'
import type { SaveSlotInfo } from './CreationScreen'
import { useT } from './i18n'

export interface SaveMenuProps {
  open: boolean
  slots: SaveSlotInfo[]
  onSave: (slotId: string) => void
  onLoad: (slotId: string) => void
  onDelete: (slotId: string) => void
}

const MANUAL_SLOTS = ['slot-1', 'slot-2', 'slot-3']

/** Position and size only — everything else is `.ui-panel`. */
const panelStyle: CSSProperties = {
  position: 'fixed',
  top: DOCK_TOP,
  right: DOCK_RIGHT,
  width: DOCK_WIDTH_VAR,
  zIndex: 20,
}

/** Save/load panel: three manual slots plus the nightly autosave. */
export function SaveMenu({ open, slots, onSave, onLoad, onDelete }: SaveMenuProps) {
  const t = useT()
  const bySlot = new Map(slots.map((s) => [s.slotId, s]))
  return (
    <>
      {open && (
        <div className="ui-panel" style={panelStyle} data-testid="save-menu">
          <div className="ui-panel__head">
            <span className="ui-panel__title">{t('Saves')}</span>
          </div>
          <div className="ui-panel__body">
            {MANUAL_SLOTS.map((slotId, i) => {
              const slot = bySlot.get(slotId)
              return (
                <div key={slotId} className="ui-row" data-testid={`save-row-${slotId}`}>
                  <span className="ui-row__grow">
                    {slot ? (
                      <>
                        {slot.simName ?? t(slot.label)}{' '}
                        <span className="ui-row__num">
                          · {t('day')} {slot.day} {slot.timeLabel}
                        </span>
                      </>
                    ) : (
                      <span className="ui-meta">{t('Slot {n} — empty', { n: i + 1 })}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    className="ui-btn ui-btn--sm ui-btn--accent"
                    data-testid={`save-to-${slotId}`}
                    onClick={() => onSave(slotId)}
                  >
                    {t('save')}
                  </button>
                  {slot && (
                    <>
                      <button
                        type="button"
                        className="ui-btn ui-btn--sm"
                        data-testid={`load-${slotId}`}
                        onClick={() => onLoad(slotId)}
                      >
                        {t('load')}
                      </button>
                      <button
                        type="button"
                        className="ui-btn ui-btn--sm ui-btn--danger"
                        data-testid={`delete-${slotId}`}
                        aria-label={t('delete')}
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
              <div className="ui-row" data-testid="save-row-autosave">
                <span className="ui-row__grow">
                  {t('autosave')}{' '}
                  <span className="ui-row__num">
                    · {t('day')} {bySlot.get('autosave')!.day} {bySlot.get('autosave')!.timeLabel}
                  </span>
                </span>
                <button
                  type="button"
                  className="ui-btn ui-btn--sm"
                  data-testid="load-autosave"
                  onClick={() => onLoad('autosave')}
                >
                  {t('load')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
