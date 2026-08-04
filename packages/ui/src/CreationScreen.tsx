import { useState } from 'react'
import { useT } from './i18n'
import type { CSSProperties } from 'react'

export interface SaveSlotInfo {
  slotId: string
  label: string
  day: number
  timeLabel: string
  funds: number
  simName: string | null
}

export interface CreationScreenProps {
  onCreate: (firstName: string, lastName: string) => void
  /** Existing saves shown as a "continue" list under the name form. */
  slots?: SaveSlotInfo[]
  onLoadSlot?: (slotId: string) => void
}

const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'linear-gradient(160deg, rgba(27,36,64,0.92), rgba(43,49,64,0.88))',
  zIndex: 30,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
}

const cardStyle: CSSProperties = {
  width: 360,
  padding: '28px 30px',
  borderRadius: 18,
  background: 'rgba(244, 242, 236, 0.98)',
  color: '#2b3140',
  boxShadow: '0 18px 50px rgba(0,0,0,0.4)',
}

const inputStyle: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '10px 12px',
  marginBottom: 12,
  borderRadius: 10,
  border: '2px solid #cfd6de',
  fontFamily: 'inherit',
  fontSize: 14,
}

/** New-sim screen: a simper needs a real name before life can start. */
export function CreationScreen({ onCreate, slots = [], onLoadSlot }: CreationScreenProps) {
  const t = useT()
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const valid = firstName.trim().length > 0 && lastName.trim().length > 0

  return (
    <div style={overlayStyle} data-testid="creation-screen">
      <div style={cardStyle}>
        <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4, color: '#f08a75' }}>
          SIMPER
        </div>
        <div style={{ marginBottom: 18, fontSize: 13, opacity: 0.75 }}>
          {t('Who is moving into the little house?')}
        </div>
        <input
          style={inputStyle}
          data-testid="first-name-input"
          placeholder={t('First name')}
          value={firstName}
          maxLength={24}
          onChange={(e) => setFirstName(e.target.value)}
        />
        <input
          style={inputStyle}
          data-testid="last-name-input"
          placeholder={t('Last name')}
          value={lastName}
          maxLength={24}
          onChange={(e) => setLastName(e.target.value)}
        />
        <button
          data-testid="create-sim-button"
          disabled={!valid}
          onClick={() => valid && onCreate(firstName.trim(), lastName.trim())}
          style={{
            width: '100%',
            padding: '11px 0',
            borderRadius: 10,
            border: 'none',
            fontFamily: 'inherit',
            fontWeight: 700,
            fontSize: 15,
            cursor: valid ? 'pointer' : 'not-allowed',
            background: valid ? '#f08a75' : '#cfd6de',
            color: valid ? '#2b3140' : '#8a929c',
          }}
        >
          {t('Start Living')}
        </button>
        {slots.length > 0 && onLoadSlot && (
          <div style={{ marginTop: 18 }}>
            <div style={{ fontSize: 12, opacity: 0.65, marginBottom: 8 }}>
              {t('or continue a life')}
            </div>
            {slots.map((slot) => (
              <button
                key={slot.slotId}
                type="button"
                data-testid={`load-slot-${slot.slotId}`}
                onClick={() => onLoadSlot(slot.slotId)}
                style={{
                  width: '100%',
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '9px 12px',
                  marginBottom: 6,
                  borderRadius: 10,
                  border: '2px solid #cfd6de',
                  background: '#fff',
                  fontFamily: 'inherit',
                  fontSize: 12,
                  cursor: 'pointer',
                  color: '#2b3140',
                }}
              >
                <span style={{ fontWeight: 700 }}>{slot.simName ?? slot.label}</span>
                <span style={{ opacity: 0.7 }}>
                  {t('day')} {slot.day} {slot.timeLabel} · Ƶ{slot.funds.toLocaleString('en-US')}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
