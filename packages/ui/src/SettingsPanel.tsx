import type { CSSProperties } from 'react'
import { DOCK_STYLE } from './theme'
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

/**
 * Which of the four looks the village is wearing.
 *
 * A mirror of `Treatment` in `@simper/renderer`, written out rather than
 * imported: this package is pure presentation and must not gain a dependency on
 * the renderer. `store.test.ts` asserts the two lists are the same set, because
 * a mirror nobody checks is a copy with a delay on it.
 */
export type ArtStyle = 'base' | 'voxel' | 'diorama' | 'flat'

/**
 * The four looks, in the order a player should meet them: the painted one
 * first, then the two loud ones, then the game as it was.
 *
 * The labels are read off this table by the i18n coverage test rather than
 * hand-copied into it, so a fifth look cannot ship in English.
 */
export const ART_STYLES: ReadonlyArray<{ id: ArtStyle; label: string }> = [
  { id: 'diorama', label: 'Painted' },
  { id: 'voxel', label: 'Blocks' },
  { id: 'flat', label: 'Flat' },
  { id: 'base', label: 'Classic' },
]

export interface SettingsPanelProps {
  open: boolean
  graphics: GraphicsPreset
  artStyle: ArtStyle
  onArtStyle: (style: ArtStyle) => void
  uiTheme: UiTheme
  onUiTheme: (theme: UiTheme) => void
  volumes: { master: number; sfx: number; ambience: number }
  locale: Locale
  onLocale: (locale: Locale) => void
  onGraphics: (preset: GraphicsPreset) => void
  onVolume: (channel: 'master' | 'sfx' | 'ambience', value: number) => void
  /**
   * The camera and the walls, which only exist while a game does.
   *
   * This panel is also the front door's Configuración, and on the front door
   * there is no camera to flip and no walls to cut down. Both rows are
   * therefore optional and are drawn only when their handler is given —
   * a control that does nothing is worse than no control, and this game has
   * already shipped a screenful of them.
   */
  cameraMode?: string
  onCameraToggle?: () => void
  cutaway?: string
  onCycleCutaway?: () => void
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
  artStyle,
  onArtStyle,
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
  // A row needs both halves to be a control: the thing it does, and the thing
  // it currently says. Half of either is a caller mistake, and it costs the row
  // rather than a `??` that would quietly print somebody else's default.
  const showCamera = onCameraToggle !== undefined && cameraMode !== undefined
  const showWalls = onCycleCutaway !== undefined && cutaway !== undefined
  return (
    <>
      {open && (
        <div className="ui-panel" style={DOCK_STYLE} data-testid="settings-panel">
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
              {t('Art style')}
            </div>
            {/* Four segments where every other group in this panel has three,
                and the dock is 240 px on a narrow window. `--wrap` is what
                stops "Clásico" being drawn over the panel's edge: a widget
                gives ground by wrapping, never by clipping a word. */}
            <div
              className="ui-seg ui-seg--fill ui-seg--wrap"
              role="group"
              aria-label={t('Art style')}
            >
              {ART_STYLES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="ui-seg__item"
                  data-testid={`art-${option.id}`}
                  aria-pressed={artStyle === option.id}
                  onClick={() => onArtStyle(option.id)}
                >
                  {t(option.label)}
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

            {(showCamera || showWalls) && (
              <>
                <div className="ui-caps" style={section}>
                  {showCamera && showWalls ? (
                    <>
                      {t('Camera')} &amp; {t('Walls')}
                    </>
                  ) : (
                    t(showCamera ? 'Camera' : 'Walls')
                  )}
                </div>
                <div className="ui-btnrow">
                  {showCamera && (
                    <button
                      type="button"
                      className="ui-btn"
                      data-testid="settings-camera"
                      onClick={onCameraToggle}
                    >
                      {t('Camera')}: {cameraMode === 'perspective' ? t('persp') : t('ortho')}
                    </button>
                  )}
                  {showWalls && (
                    <button
                      type="button"
                      className="ui-btn"
                      data-testid="settings-cutaway"
                      onClick={onCycleCutaway}
                    >
                      {t('Walls')}: {t(cutaway!)}
                    </button>
                  )}
                </div>
              </>
            )}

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
