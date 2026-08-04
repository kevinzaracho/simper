import { useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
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
  onToggle: () => void
  onSelect: (id: string | null) => void
}

const panelStyle: CSSProperties = {
  position: 'fixed',
  top: 60,
  right: 12,
  bottom: 76,
  width: 260,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: 12,
  borderRadius: 12,
  background: 'rgba(43, 49, 64, 0.92)',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 12,
  zIndex: 10,
}

const toggleStyle = (active: boolean): CSSProperties => ({
  position: 'fixed',
  top: 12,
  right: 110,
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

const stars = (tier: number) => '★'.repeat(tier) + '☆'.repeat(3 - tier)

export function BuyCatalog({
  open,
  items,
  funds,
  selectedId,
  onToggle,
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
      <button style={toggleStyle(open)} data-testid="buy-toggle" onClick={onToggle}>
        🛋 {t('buy')}
      </button>
      {open && (
        <div style={panelStyle} data-testid="buy-catalog">
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
            <span>{t('Catalog ({n})', { n: visible.length })}</span>
            <span data-testid="funds" style={{ color: '#8fd18c' }}>
              Ƶ{funds.toLocaleString('en-US')}
            </span>
          </div>
          <input
            data-testid="buy-search"
            placeholder={t('search…')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              padding: '6px 9px',
              borderRadius: 8,
              border: 'none',
              fontFamily: 'inherit',
              fontSize: 12,
            }}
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
          <div style={{ display: 'flex', gap: 4 }}>
            {[1, 2, 3].map((t) => (
              <FilterChip
                key={t}
                label={stars(t)}
                active={tierFilter === t}
                onClick={() => setTierFilter(tierFilter === t ? null : t)}
                testid={`quality-filter-${t}`}
              />
            ))}
          </div>
          <div
            style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}
          >
            {visible.map((item) => (
              <button
                key={item.id}
                data-testid={`buy-item-${item.id}`}
                onClick={() => onSelect(selectedId === item.id ? null : item.id)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '7px 9px',
                  borderRadius: 8,
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontFamily: 'inherit',
                  fontSize: 12,
                  background: selectedId === item.id ? '#f08a75' : 'rgba(244, 242, 236, 0.08)',
                  color: selectedId === item.id ? '#2b3140' : '#f4f2ec',
                }}
              >
                <span style={{ flex: 1 }}>
                  {name(item)}
                  <span style={{ opacity: 0.6, marginLeft: 4 }}>{stars(item.qualityTier)}</span>
                </span>
                <span
                  style={{ fontWeight: 700, color: funds >= item.price ? undefined : '#f08a75' }}
                >
                  Ƶ{item.price}
                </span>
              </button>
            ))}
          </div>
          {selectedId && (
            <div style={{ fontSize: 11, opacity: 0.75 }} data-testid="buy-hint">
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
      data-testid={testid}
      onClick={onClick}
      style={{
        padding: '3px 8px',
        borderRadius: 7,
        border: 'none',
        cursor: 'pointer',
        fontFamily: 'inherit',
        fontSize: 11,
        background: active ? '#f5d98f' : 'rgba(244, 242, 236, 0.1)',
        color: active ? '#2b3140' : '#f4f2ec',
      }}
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
        data-testid="sell-menu"
        style={{
          position: 'fixed',
          left: Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1440) - 200),
          top: Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 900) - 120),
          padding: 10,
          borderRadius: 12,
          background: 'rgba(43, 49, 64, 0.95)',
          color: '#f4f2ec',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: 13,
          zIndex: 20,
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 8, color: '#f5d98f' }}>{label}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {onMove && (
            <button
              data-testid="move-button"
              onClick={onMove}
              style={{
                padding: '7px 12px',
                borderRadius: 8,
                border: 'none',
                cursor: 'pointer',
                fontFamily: 'inherit',
                fontWeight: 700,
                background: '#8fb8de',
                color: '#2b3140',
              }}
            >
              {t('Reposition (R to turn)')}
            </button>
          )}
          <button
            data-testid="sell-button"
            onClick={onSell}
            style={{
              padding: '7px 12px',
              borderRadius: 8,
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontWeight: 700,
              background: '#8fd18c',
              color: '#2b3140',
            }}
          >
            {t('Sell for')} Ƶ{resale}
          </button>
        </div>
      </div>
    </>
  )
}
