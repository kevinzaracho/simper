import type { CSSProperties } from 'react'
import { DOCK_RIGHT, DOCK_TOP, DOCK_WIDTH_VAR } from './theme'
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

/** Position and size only — everything else is `.ui-panel`. */
const panelStyle: CSSProperties = {
  position: 'fixed',
  top: DOCK_TOP,
  right: DOCK_RIGHT,
  width: DOCK_WIDTH_VAR,
  maxHeight: '60vh',
  zIndex: 10,
  display: 'flex',
  flexDirection: 'column',
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

export function RelationshipPanel({ open, rows, memories }: RelationshipPanelProps) {
  const t = useT()
  return (
    <>
      {open && (
        <div className="ui-panel" style={panelStyle} data-testid="rel-panel">
          <div className="ui-panel__head">
            <span className="ui-panel__title">{t('Relationships')}</span>
          </div>
          <div className="ui-panel__body">
            {rows.length === 0 && (
              <div className="ui-row ui-row--quiet">{t('Nobody yet. Go say hi!')}</div>
            )}
            {rows.map((row) => (
              <div
                key={row.name}
                className="ui-row ui-row--stack"
                data-testid={`rel-row-${slug(row.name)}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span className="ui-row__grow">{row.name}</span>
                  <span className="ui-row__num">
                    <span data-testid={`rel-friendship-${slug(row.name)}`}>
                      {Math.round(row.friendship)}
                    </span>
                    {row.romance > 0 && (
                      <span className="ui-heart">♥{Math.round(row.romance)}</span>
                    )}
                  </span>
                </div>
                <div
                  className="ui-meter ui-meter--slim"
                  data-sign={row.friendship < 0 ? 'neg' : undefined}
                >
                  <i style={{ width: `${Math.abs(row.friendship) / 2}%` }} />
                </div>
              </div>
            ))}
            {memories.length > 0 && (
              <>
                <div className="ui-caps" style={{ marginTop: 6 }}>
                  {t('Memories')}
                </div>
                {memories.map((memory, i) => {
                  // job titles are catalogue terms and do get translated; a sim's
                  // name is a name in every language and is spliced in as-is
                  const params = memory.params
                    ? {
                        ...memory.params,
                        ...(memory.params.title ? { title: t(memory.params.title) } : {}),
                      }
                    : undefined
                  return (
                    <div key={i} className="ui-row ui-row--quiet" data-testid="memory-item">
                      · {t(memory.template, params)}{' '}
                      <span className="ui-row__num">
                        ({t('day')} {memory.day})
                      </span>
                    </div>
                  )
                })}
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
