import type { CSSProperties } from 'react'
import { DOCK_RIGHT, DOCK_TOP, DOCK_WIDTH } from './theme'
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
  onGraphics: (preset: GraphicsPreset) => void
  onVolume: (channel: 'master' | 'sfx' | 'ambience', value: number) => void
  onCameraToggle: () => void
  onCycleCutaway: () => void
}

/** Position and size only — everything else is `.ui-panel`. */
const panelStyle: CSSProperties = {
  position: 'fixed',
  top: DOCK_TOP,
  right: DOCK_RIGHT,
  width: DOCK_WIDTH,
  maxHeight: '82vh',
  zIndex: 20,
  display: 'flex',
  flexDirection: 'column',
}

/** A little air above each section label, none below it. */
const section: CSSProperties = { marginTop: 6 }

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
  onGraphics,
  onVolume,
  onCameraToggle,
  onCycleCutaway,
}: SettingsPanelProps) {
  const t = useT()
  return (
    <>
      {open && (
        <div className="ui-panel" style={panelStyle} data-testid="settings-panel">
          <div className="ui-panel__head">
            <span className="ui-panel__title">{t('settings')}</span>
          </div>
          <div className="ui-panel__body">
            <div className="ui-caps">{t('Language')}</div>
            <div className="ui-seg ui-seg--fill" role="group" aria-label={t('Language')}>
              {LOCALES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="ui-seg__item"
                  data-testid={`locale-${option.id}`}
                  aria-pressed={locale === option.id}
                  onClick={() => onLocale(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="ui-caps" style={section}>
              {t('Graphics')}
            </div>
            <div className="ui-seg ui-seg--fill" role="group" aria-label={t('Graphics')}>
              {(['low', 'medium', 'high'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="ui-seg__item"
                  data-testid={`graphics-${preset}`}
                  aria-pressed={graphics === preset}
                  onClick={() => onGraphics(preset)}
                >
                  {t(preset)}
                </button>
              ))}
            </div>

            <div className="ui-caps" style={section}>
              {t('Volume')}
            </div>
            {(['master', 'sfx', 'ambience'] as const).map((channel) => (
              <label key={channel} className="ui-setting">
                <span className="ui-setting__label">{t(channel)}</span>
                <input
                  type="range"
                  // the Chrome default blue appeared nowhere else in the game
                  // and was the loudest "unfinished" tell in this panel
                  className="ui-range"
                  min={0}
                  max={100}
                  value={Math.round(volumes[channel] * 100)}
                  data-testid={`volume-${channel}`}
                  onChange={(e) => onVolume(channel, Number(e.target.value) / 100)}
                  style={{ ['--fill']: `${Math.round(volumes[channel] * 100)}%` } as CSSProperties}
                />
                <span className="ui-setting__val">{Math.round(volumes[channel] * 100)}</span>
              </label>
            ))}

            <div className="ui-caps" style={section}>
              {t('Camera')} &amp; {t('Walls')}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="ui-btn"
                style={{ flex: 1, justifyContent: 'center' }}
                data-testid="settings-camera"
                onClick={onCameraToggle}
              >
                {t('Camera')}: {cameraMode === 'perspective' ? t('persp') : t('ortho')}
              </button>
              <button
                type="button"
                className="ui-btn"
                style={{ flex: 1, justifyContent: 'center' }}
                data-testid="settings-cutaway"
                onClick={onCycleCutaway}
              >
                {t('Walls')}: {t(cutaway)}
              </button>
            </div>

            <div className="ui-caps" style={section}>
              {t('keybinds')}
            </div>
            {KEYBINDS.map(([key, what]) => (
              <div key={key} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                {/* fixed column so five keycaps of five widths still line up */}
                <span style={{ flex: 'none', width: 62 }}>
                  <kbd className="ui-kbd">{t(key)}</kbd>
                </span>
                <span className="ui-meta">{t(what)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
