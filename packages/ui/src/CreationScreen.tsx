import { useState } from 'react'
import type { CSSProperties } from 'react'

export interface CreationScreenProps {
  onCreate: (firstName: string, lastName: string) => void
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
export function CreationScreen({ onCreate }: CreationScreenProps) {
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
          Who is moving into the little house?
        </div>
        <input
          style={inputStyle}
          data-testid="first-name-input"
          placeholder="First name"
          value={firstName}
          maxLength={24}
          onChange={(e) => setFirstName(e.target.value)}
        />
        <input
          style={inputStyle}
          data-testid="last-name-input"
          placeholder="Last name"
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
          Start Living
        </button>
      </div>
    </div>
  )
}
