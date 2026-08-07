import type { CSSProperties } from 'react'
import { DOCK_RIGHT, DOCK_TOP, DOCK_WIDTH_VAR } from './theme'
import { LOCALES, useT } from './i18n'
import type { Locale } from './i18n'

export type GraphicsPreset = 'low' | 'medium' | 'high'

/**
 * Which enamel the HUD is painted in.
 *
 * `auto` follows the operating system. A heads-up display over a 3-D scene is
 * night by nature and that stays the default, but the town is genuinely white
 * in snow and at summer noon, and dark chips on a white ground had no contrast
 * strategy at all.
 */
export type UiTheme = 'night' | 'day' | 'auto'

export const UI_THEMES: UiTheme[] = ['night', 'day', 'auto']

export interface SettingsPanelProps {
  open: boolean
  graphics: GraphicsPreset
  uiTheme: UiTheme
  onUiTheme: (theme: UiTheme) => void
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
  width: DOCK_WIDTH_VAR,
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
  uiTheme,
  onUiTheme,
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
              {t('Theme')}
            </div>
            <div className="ui-seg ui-seg--fill" role="group" aria-label={t('Theme')}>
              {UI_THEMES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="ui-seg__item"
                  data-testid={`ui-theme-${option}`}
                  aria-pressed={uiTheme === option}
                  onClick={() => onUiTheme(option)}
                >
                  {t(option)}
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
              <div key={key} style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
                {/* A column, so five keycaps of five widths still line up —
                    but a minimum rather than a fixed width, because Spanish
                    turns `drag` into `arrastrar` and the cap has to grow. */}
                <span style={{ flex: 'none', minWidth: 62 }}>
                  <kbd className="ui-kbd">{t(key)}</kbd>
                </span>
                {/* wraps rather than pushing the panel sideways */}
                <span className="ui-meta" style={{ flex: 1, minWidth: 0 }}>
                  {t(what)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
