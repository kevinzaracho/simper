import { useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { DOCK_RIGHT, DOCK_TOP, DOCK_WIDTH_VAR } from './theme'
import { useName, useT } from './i18n'
import type { ComposedName } from './i18n'

export interface CatalogItem {
  id: string
  name: string
  /** Set for pipeline-generated variants; see `translateName`. */
  nameTemplate?: string
  nameParams?: Record<string, string>
  price: number
  qualityTier: number
  category: string
}

export interface BuyCatalogProps {
  open: boolean
  items: CatalogItem[]
  funds: number
  selectedId: string | null
  onSelect: (id: string | null) => void
}

/** Position and size only — everything else is `.ui-panel`. */
const panelStyle: CSSProperties = {
  position: 'fixed',
  top: DOCK_TOP,
  right: DOCK_RIGHT,
  bottom: 76,
  width: DOCK_WIDTH_VAR,
  display: 'flex',
  flexDirection: 'column',
  zIndex: 10,
}

const stars = (tier: number) => '★'.repeat(tier) + '☆'.repeat(3 - tier)

/**
 * A stable tone per category, so the same shelf is the same colour in every
 * session and in both languages. Hashing the (English) category id rather
 * than its translation is the whole reason for that.
 */
const TONES = ['clay', 'olive', 'brass', 'azulejo', 'vino'] as const
const toneFor = (category: string): string => {
  let hash = 0
  for (let i = 0; i < category.length; i++) hash = (hash * 31 + category.charCodeAt(i)) >>> 0
  return TONES[hash % TONES.length]!
}

export function BuyCatalog({
  open,
  items,
  funds,
  selectedId,
  onSelect,
}: BuyCatalogProps) {
  const t = useT()
  const name = useName()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [tierFilter, setTierFilter] = useState<number | null>(null)

  const categories = useMemo(() => [...new Set(items.map((i) => i.category))].sort(), [items])
  const visible = useMemo(
    () => {
      const needle = search.toLowerCase()
      return items
        .filter((i) => !category || i.category === category)
        .filter((i) => !tierFilter || i.qualityTier === tierFilter)
        // both spellings match: the player searches for what the panel shows
        // them ("heladera"), not for the English name underneath it
        .filter(
          (i) =>
            i.name.toLowerCase().includes(needle) || name(i).toLowerCase().includes(needle),
        )
        .sort((a, b) => a.price - b.price)
    },
    [items, category, tierFilter, search, name],
  )

  return (
    <>
      {open && (
        <div className="ui-panel" style={panelStyle} data-testid="buy-catalog">
          {/* The funds line stays put while the list scrolls: what you can
              afford is the one number that matters on every row below it. */}
          <div className="ui-panel__head">
            <span className="ui-panel__title">{t('Catalog ({n})', { n: visible.length })}</span>
            <span className="ui-num ui-money" data-testid="funds" style={{ marginLeft: 'auto' }}>
              Ƶ{funds.toLocaleString('en-US')}
            </span>
          </div>
          <div className="ui-panel__tools">
            <input
              className="ui-field"
              data-testid="buy-search"
              placeholder={t('search…')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              <FilterChip
                label={t('all')}
                active={!category}
                onClick={() => setCategory(null)}
                testid="cat-all"
              />
              {categories.map((c) => (
                <FilterChip
                  key={c}
                  label={t(c)}
                  active={category === c}
                  onClick={() => setCategory(c)}
                  testid={`cat-${c}`}
                />
              ))}
            </div>
            <div className="ui-seg" role="group" aria-label={t('quality')}>
              {[1, 2, 3].map((tier) => (
                <button
                  key={tier}
                  type="button"
                  className="ui-seg__item"
                  data-testid={`quality-filter-${tier}`}
                  aria-pressed={tierFilter === tier}
                  onClick={() => setTierFilter(tierFilter === tier ? null : tier)}
                >
                  {stars(tier)}
                </button>
              ))}
            </div>
          </div>
          <div className="ui-panel__body" style={{ gap: 3 }}>
            {visible.map((item) => {
              const label = t(item.category)
              return (
                <button
                  key={item.id}
                  type="button"
                  className="ui-row"
                  data-selected={selectedId === item.id}
                  data-testid={`buy-item-${item.id}`}
                  onClick={() => onSelect(selectedId === item.id ? null : item.id)}
                >
                  <span className="ui-mark" data-tone={toneFor(item.category)} aria-hidden="true">
                    {label.slice(0, 1)}
                  </span>
                  <span className="ui-row__grow">
                    <span className="ui-buy__name">{name(item)}</span>
                    <span className="ui-buy__meta">
                      {label} · {stars(item.qualityTier)}
                    </span>
                  </span>
                  <span
                    className="ui-row__num ui-buy__price"
                    data-afford={funds >= item.price ? 'yes' : 'no'}
                  >
                    Ƶ{item.price}
                  </span>
                </button>
              )
            })}
          </div>
          {selectedId && (
            <div className="ui-panel__foot" data-testid="buy-hint">
              {t('click the lot to place · R rotates · Esc cancels')}
            </div>
          )}
        </div>
      )}
    </>
  )
}

function FilterChip({
  label,
  active,
  onClick,
  testid,
}: {
  label: string
  active: boolean
  onClick: () => void
  testid: string
}) {
  return (
    <button
      type="button"
      className="ui-chip"
      data-testid={testid}
      aria-pressed={active}
      onClick={onClick}
    >
      {label}
    </button>
  )
}

export interface SellMenuProps {
  name: string | ComposedName
  resale: number
  x: number
  y: number
  onSell: () => void
  /** Lift the piece and follow the cursor. Absent = selling only. */
  onMove?: () => void
  onClose: () => void
}

export function SellMenu({ name, resale, x, y, onSell, onMove, onClose }: SellMenuProps) {
  const t = useT()
  const composed = useName()
  const label = typeof name === 'string' ? t(name) : composed(name)
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 19 }} />
      <div
        className="ui-panel"
        data-testid="sell-menu"
        style={{
          position: 'fixed',
          left: Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1440) - 200),
          top: Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 900) - 120),
          minWidth: 180,
          zIndex: 20,
        }}
      >
        <div className="ui-panel__head">
          <span className="ui-panel__title">{label}</span>
        </div>
        <div className="ui-panel__body">
          {onMove && (
            <button
              type="button"
              className="ui-btn ui-btn--block"
              data-testid="move-button"
              onClick={onMove}
            >
              {t('Reposition (R to turn)')}
            </button>
          )}
          <button
            type="button"
            className="ui-btn ui-btn--block ui-btn--accent"
            data-testid="sell-button"
            onClick={onSell}
          >
            {t('Sell for')} Ƶ{resale}
          </button>
        </div>
      </div>
    </>
  )
}
