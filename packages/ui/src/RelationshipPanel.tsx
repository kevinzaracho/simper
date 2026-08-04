import type { CSSProperties } from 'react'

export interface RelationshipRow {
  name: string
  friendship: number
  romance: number
}

export interface RelationshipPanelProps {
  open: boolean
  rows: RelationshipRow[]
  memories: string[]
  onToggle: () => void
}

const toggleStyle = (active: boolean): CSSProperties => ({
  position: 'fixed',
  top: 12,
  right: 200,
  padding: '8px 12px',
  borderRadius: 10,
  border: 'none',
  cursor: 'pointer',
  background: active ? '#f08a75' : 'rgba(43, 49, 64, 0.85)',
  color: active ? '#2b3140' : '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 13,
  fontWeight: 700,
  zIndex: 11,
})

const panelStyle: CSSProperties = {
  position: 'fixed',
  top: 60,
  right: 12,
  width: 250,
  maxHeight: '60vh',
  overflowY: 'auto',
  padding: 12,
  borderRadius: 12,
  background: 'rgba(43, 49, 64, 0.92)',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 12,
  zIndex: 10,
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

export function RelationshipPanel({ open, rows, memories, onToggle }: RelationshipPanelProps) {
  return (
    <>
      <button style={toggleStyle(open)} data-testid="rel-toggle" onClick={onToggle}>
        ☺ friends
      </button>
      {open && (
        <div style={panelStyle} data-testid="rel-panel">
          <div style={{ fontWeight: 700, marginBottom: 8 }}>Relationships</div>
          {rows.length === 0 && <div style={{ opacity: 0.6 }}>Nobody yet. Go say hi!</div>}
          {rows.map((row) => (
            <div
              key={row.name}
              data-testid={`rel-row-${slug(row.name)}`}
              style={{ marginBottom: 8 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{row.name}</span>
                <span>
                  <span data-testid={`rel-friendship-${slug(row.name)}`}>
                    {Math.round(row.friendship)}
                  </span>
                  {row.romance > 0 && (
                    <span style={{ color: '#f08a75', marginLeft: 4 }}>
                      ♥{Math.round(row.romance)}
                    </span>
                  )}
                </span>
              </div>
              <div style={{ height: 6, borderRadius: 3, background: 'rgba(244,242,236,0.15)' }}>
                <div
                  style={{
                    height: '100%',
                    borderRadius: 3,
                    width: `${Math.abs(row.friendship) / 2}%`,
                    marginLeft: row.friendship < 0 ? 'auto' : undefined,
                    background: row.friendship >= 0 ? '#8fd18c' : '#f08a75',
                    transition: 'width 0.4s',
                  }}
                />
              </div>
            </div>
          ))}
          {memories.length > 0 && (
            <>
              <div style={{ fontWeight: 700, margin: '10px 0 6px' }}>Memories</div>
              {memories.map((memory, i) => (
                <div key={i} data-testid="memory-item" style={{ opacity: 0.8, marginBottom: 3 }}>
                  · {memory}
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </>
  )
}
