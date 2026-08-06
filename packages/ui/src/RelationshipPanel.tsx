import type { CSSProperties } from 'react'
import { DOCK_RIGHT, DOCK_TOP, DOCK_WIDTH } from './theme'
import { useT } from './i18n'

export interface RelationshipRow {
  name: string
  friendship: number
  romance: number
}

/**
 * A memory as the sim recorded it: a translatable template plus its values,
 * rather than a pre-built sentence. `params.title` is looked up in the
 * dictionary (job titles are game terms); `params.name` never is.
 */
export interface MemoryRow {
  template: string
  params?: Record<string, string>
  day: number
}

export interface RelationshipPanelProps {
  open: boolean
  rows: RelationshipRow[]
  memories: MemoryRow[]
}

const panelStyle: CSSProperties = {
  position: 'fixed',
  top: DOCK_TOP,
  right: DOCK_RIGHT,
  width: DOCK_WIDTH,
  maxHeight: '60vh',
  overflowY: 'auto',
  padding: 12,
  borderRadius: 12,
  background: 'rgba(43, 49, 64, 0.92)',
  color: '#f4f2ec',
  fontFamily: 'var(--font-ui)',
  fontSize: 12,
  zIndex: 10,
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

export function RelationshipPanel({ open, rows, memories }: RelationshipPanelProps) {
  const t = useT()
  return (
    <>
      {open && (
        <div style={panelStyle} data-testid="rel-panel">
          <div style={{ fontWeight: 700, marginBottom: 8 }}>{t('Relationships')}</div>
          {rows.length === 0 && <div style={{ opacity: 0.6 }}>{t('Nobody yet. Go say hi!')}</div>}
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
              <div style={{ fontWeight: 700, margin: '10px 0 6px' }}>{t('Memories')}</div>
              {memories.map((memory, i) => {
                // job titles are catalogue terms and do get translated; a sim's
                // name is a name in every language and is spliced in as-is
                const params = memory.params
                  ? { ...memory.params, ...(memory.params.title ? { title: t(memory.params.title) } : {}) }
                  : undefined
                return (
                  <div key={i} data-testid="memory-item" style={{ opacity: 0.8, marginBottom: 3 }}>
                    · {t(memory.template, params)} ({t('day')} {memory.day})
                  </div>
                )
              })}
            </>
          )}
        </div>
      )}
    </>
  )
}
