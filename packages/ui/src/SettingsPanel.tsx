import type { CSSProperties } from 'react'
import { LOCALES, useT } from './i18n'
import type { Locale } from './i18n'

export type GraphicsPreset = 'low' | 'medium' | 'high'

export interface SettingsPanelProps {
  open: boolean
  graphics: GraphicsPreset
  volumes: { master: number; sfx: number; ambience: number }
  cameraMode: string
  cutaway: string
  locale: Locale
  onLocale: (locale: Locale) => void
  onToggle: () => void
  onGraphics: (preset: GraphicsPreset) => void
  onVolume: (channel: 'master' | 'sfx' | 'ambience', value: number) => void
  onCameraToggle: () => void
  onCycleCutaway: () => void
}

const buttonStyle: CSSProperties = {
  position: 'fixed',
  top: 12,
  right: 392,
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
  right: 392,
  width: 300,
  padding: 16,
  borderRadius: 14,
  background: 'rgba(43, 49, 64, 0.96)',
  border: '1px solid #5c6578',
  color: '#f4f2ec',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 12,
  zIndex: 20,
}

const sectionTitle: CSSProperties = {
  fontSize: 11,
  textTransform: 'uppercase',
  letterSpacing: 1,
  opacity: 0.6,
  margin: '12px 0 6px',
}

const KEYBINDS: Array<[string, string]> = [
  ['WASD', 'drive the camera'],
  ['drag', 'pan the ground / draw walls'],
  ['wheel', 'zoom camera'],
  ['R', 'rotate object (buy mode)'],
  ['Esc', 'cancel selection'],
]

/** Settings: graphics presets, camera, cutaway and synthesized-audio volumes. */
export function SettingsPanel({
  open,
  graphics,
  volumes,
  cameraMode,
  cutaway,
  locale,
  onLocale,
  onToggle,
  onGraphics,
  onVolume,
  onCameraToggle,
  onCycleCutaway,
}: SettingsPanelProps) {
  const t = useT()
  return (
    <>
      <button type="button" style={buttonStyle} data-testid="settings-toggle" onClick={onToggle}>
        ⚙ {t('settings')}
      </button>
      {open && (
        <div style={panelStyle} data-testid="settings-panel">
          <div style={{ ...sectionTitle, marginTop: 0 }}>{t('Language')}</div>
          <div style={{ display: 'flex', gap: 6 }}>
            {LOCALES.map((option) => (
              <button
                key={option.id}
                type="button"
                data-testid={`locale-${option.id}`}
                onClick={() => onLocale(option.id)}
                style={{
                  flex: 1,
                  padding: '7px 0',
                  borderRadius: 8,
                  border: 'none',
                  fontFamily: 'inherit',
                  fontSize: 12,
                  cursor: 'pointer',
                  background: locale === option.id ? '#f08a75' : 'rgba(255,255,255,0.1)',
                  color: locale === option.id ? '#2b3140' : '#f4f2ec',
                  fontWeight: locale === option.id ? 700 : 400,
                }}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div style={sectionTitle}>{t('Graphics')}</div>
          <div style={{ display: 'flex', gap: 6 }}>
            {(['low', 'medium', 'high'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                data-testid={`graphics-${preset}`}
                onClick={() => onGraphics(preset)}
                style={{
                  flex: 1,
                  padding: '7px 0',
                  borderRadius: 8,
                  border: 'none',
                  fontFamily: 'inherit',
                  fontSize: 12,
                  cursor: 'pointer',
                  background: graphics === preset ? '#f08a75' : 'rgba(255,255,255,0.1)',
                  color: graphics === preset ? '#2b3140' : '#f4f2ec',
                  fontWeight: graphics === preset ? 700 : 400,
                }}
              >
                {t(preset)}
              </button>
            ))}
          </div>

          <div style={sectionTitle}>{t('Volume')}</div>
          {(['master', 'sfx', 'ambience'] as const).map((channel) => (
            <label
              key={channel}
              style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}
            >
              <span style={{ width: 70 }}>{t(channel)}</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(volumes[channel] * 100)}
                data-testid={`volume-${channel}`}
                onChange={(e) => onVolume(channel, Number(e.target.value) / 100)}
                style={{ flex: 1 }}
              />
              <span style={{ width: 32, textAlign: 'right', opacity: 0.7 }}>
                {Math.round(volumes[channel] * 100)}
              </span>
            </label>
          ))}

          <div style={sectionTitle}>
            {t('Camera')} &amp; {t('Walls')}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              data-testid="settings-camera"
              onClick={onCameraToggle}
              style={{
                flex: 1,
                padding: '7px 0',
                borderRadius: 8,
                border: 'none',
                fontFamily: 'inherit',
                fontSize: 12,
                cursor: 'pointer',
                background: 'rgba(255,255,255,0.1)',
                color: '#f4f2ec',
              }}
            >
              {t('Camera')}: {cameraMode === 'perspective' ? t('persp') : t('ortho')}
            </button>
            <button
              type="button"
              data-testid="settings-cutaway"
              onClick={onCycleCutaway}
              style={{
                flex: 1,
                padding: '7px 0',
                borderRadius: 8,
                border: 'none',
                fontFamily: 'inherit',
                fontSize: 12,
                cursor: 'pointer',
                background: 'rgba(255,255,255,0.1)',
                color: '#f4f2ec',
              }}
            >
              {t('Walls')}: {t(cutaway)}
            </button>
          </div>

          <div style={sectionTitle}>{t('keybinds')}</div>
          {KEYBINDS.map(([key, what]) => (
            <div key={key} style={{ display: 'flex', gap: 10, marginBottom: 3, opacity: 0.85 }}>
              <span style={{ width: 52, fontWeight: 700 }}>{t(key)}</span>
              <span>{t(what)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
