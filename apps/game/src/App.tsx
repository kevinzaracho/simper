import { Canvas } from '@react-three/fiber'
import {
  DEFAULT_APPEARANCE,
  HAIR_COLORS,
  SKIN_TONES,
  TOWN,
  WEEKDAYS,
  appearanceFrom,
} from '@simper/content'
import {
  Beacon,
  BuildView,
  CameraRig,
  Emergencies,
  InteriorLights,
  LightingEffects,
  LotScene,
  TownView,
} from '@simper/renderer'
import {
  ActionQueueBar,
  AlertBanner,
  NoticeBanner,
  BuildBar,
  BuyCatalog,
  CameraBar,
  cursorFor,
  I18nProvider,
  CreationScreen,
  DebugHud,
  GameOverOverlay,
  InteractionMenu,
  DutyPanel,
  HudFrame,
  MainMenu,
  SchedulePanel,
  NeedsPanel,
  RelationshipPanel,
  SaveMenu,
  SellMenu,
  SettingsPanel,
  TimeControls,
  Toolbar,
  ToolbarButton,
  UiStyles,
  useT,
} from '@simper/ui'
import { memo, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import type { Sex, StairData, WallData } from '@simper/core'
import type { AppearanceOption, SimAppearance, SimSex, UiTheme } from '@simper/ui'
import { audio } from '@simper/audio'
import { BuildController } from './BuildController'
import { buyableCatalog } from './catalog'
import { connectAudio } from './audioBridge'
import { connectCancellations, connectRefusals } from './refusalBridge'
import { ACTION_SOUNDS, SimDriver } from './SimDriver'
import { SimPreview } from './SimPreview'
import { bootScreen } from './bootScreen'
import { rt } from './game'
import { isSoftwareRenderer } from './softwareGl'
import { useGameStore } from './store'
import { BuyController, GroundClickCatcher, ObjectsView, SimsView } from './views'

/**
 * Drawing-buffer scale per preset — pinned, never inherited from the display.
 *
 * `high` used to pass no `dpr` at all, which is not "1": R3F's default is
 * `[1, 2]`, i.e. *whatever `window.devicePixelRatio` says*, clamped. On the
 * owner's machine (Windows at 96 DPI) that resolves to 1 and always has, which
 * is why the preset gap was never resolution — measured with all three presets
 * side by side, `gl.getPixelRatio()` reads 1 for every one of them. But on any
 * scaled display it resolves to 2, and 2 is **four times the pixels of `low`**
 * on the one preset that is fill-bound: at a pinned dpr the whole high↔medium
 * gap is the ambient-occlusion pass, and that pass is the part that scales with
 * pixels (1.30 Mpx → 2.92 Mpx took `high` from ~28 ms to ~50-130 ms a frame
 * while `medium` moved 11 → 13). So the most expensive preset was the one whose
 * cost nobody had written down, and a player on a 150% laptop got a slideshow
 * for a reason no setting on this machine could reproduce.
 *
 * Capped at the same 1.5 `medium` already had, so the ladder reads as one
 * change per step: `low` no shadows and no effects, `medium` shadows and the
 * colour grade, `high` the same picture plus ambient occlusion.
 */
const GRAPHICS_DPR: Record<string, number | [number, number]> = {
  low: 1,
  medium: [1, 1.5],
  high: [1, 1.5],
}

const WEATHER_ICONS: Record<string, string> = {
  clear: '☀',
  rain: '🌧',
  snow: '❄',
  fog: '🌫',
  heatwave: '🔥',
}

/**
 * Resolve `auto` against the operating system, and keep resolving it.
 *
 * A player who flips their machine to light mode at dusk should not have to
 * find the settings panel; a player who picked `night` or `day` explicitly
 * should never be overruled, which is why this only ever answers the `auto`
 * case. `matchMedia` is absent under `renderToStaticMarkup` and in old
 * headless contexts, so the miss falls back to night rather than throwing.
 */
const LIGHT_QUERY = '(prefers-color-scheme: light)'
const subscribeToScheme = (onChange: () => void) => {
  if (typeof matchMedia !== 'function') return () => {}
  const query = matchMedia(LIGHT_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
const systemPrefersLight = () =>
  typeof matchMedia === 'function' && matchMedia(LIGHT_QUERY).matches

function useResolvedTheme(preference: UiTheme): 'night' | 'day' {
  const systemLight = useSyncExternalStore(
    subscribeToScheme,
    systemPrefersLight,
    // no window to ask during a static render: the HUD's default is night
    () => false,
  )
  if (preference !== 'auto') return preference
  return systemLight ? 'day' : 'night'
}

/**
 * The whole application, which is a front door and a game and never both.
 *
 * This used to be `ready ? <Game/> : null` with `loadRuntime()` in a mount
 * effect, so the player waited 610-740 ms for a village before they could name
 * a sim — and then the creation screen was drawn as a scrim *over that
 * village*. Both are gone. The runtime is built behind whichever button starts
 * a game, and until then there is no world, no `<Canvas>` and no `rt()`.
 *
 * The two branches are mutually exclusive on purpose and not for tidiness: at
 * most one WebGL context may be alive, because `e2e/helpers.ts` and
 * `m11-settings` both wait on `page.locator('canvas')` and a second one alive
 * for a frame fails most of the suite at once.
 *
 * `I18nProvider`, `UiStyles` and the `.simper-ui` wrapper moved up here from
 * `Game`, because the front door needs all three. The **cursor** deliberately
 * did not: it changes on every hover, and a subscription to it up here would
 * re-render the branch. It stays on an inner div inside `Game`, which is the
 * only screen that has a scene to point at.
 */
export function App() {
  const phase = useGameStore((s) => s.phase)
  const locale = useGameStore((s) => s.locale)
  const uiTheme = useGameStore((s) => s.uiTheme)
  const resolvedTheme = useResolvedTheme(uiTheme)

  useEffect(() => {
    void useGameStore.getState().openFrontDoor()
  }, [])

  /*
   * There is no React loading screen, and that is the point.
   *
   * `index.html` carries one in markup — `#boot`, `data-testid="loading-screen"`
   * — so the first paint does not wait for three.js to parse. React used to
   * draw a second, near-identical one and hand over to it; photographed, that
   * handover **restarts the bar's animation**, so the segment slides off the
   * left edge and comes back. A loading screen that visibly stutters at the one
   * moment nothing is happening is worse than no handover at all.
   *
   * It is taken away as soon as there is a screen to show, which is now the
   * front door rather than the village — reading the saved lives is a few
   * milliseconds of IndexedDB. It comes **back** when the player presses a
   * button that builds a world (`createSim` / `beginLoad` put it up), and
   * `SimDriver` takes it away again on the first frame it has actually drawn.
   * That is why `bootScreen.hide()` hides rather than removes.
   *
   * `main.tsx`'s error boundary hides it too, because `#boot` sits at
   * `z-index: 100` and a crash during boot must show the crash.
   */
  useEffect(() => {
    if (phase !== 'boot' && phase !== 'loading') bootScreen.hide()
  }, [phase])

  /*
   * Unlocking the audio context on the first pointer down anywhere.
   *
   * Up here rather than in `Game` since the front door exists: the first thing
   * a player now clicks is Jugar, and a browser will not start an
   * `AudioContext` outside a gesture. Held in `Game` it would have missed that
   * click and waited for the next one.
   */
  useEffect(() => {
    const unlock = () => audio.unlock()
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  return (
    <I18nProvider locale={locale}>
      {/* one <style> element for the whole design system; every token and
          every prefers-* query is scoped to `.simper-ui` below, so nothing
          leaks onto the canvas */}
      <UiStyles />
      <div className="simper-ui" data-ui-theme={resolvedTheme} style={{ position: 'fixed', inset: 0 }}>
        {/* `boot` and `loading` render nothing at all: the document's own bar is
            over the page, and mounting a screen underneath it would only be a
            screen nobody can see — with a WebGL context in it. */}
        {phase === 'playing' && <Game />}
        {phase === 'menu' && <MenuScreen />}
        {phase === 'creating' && <CreateScreen />}
      </div>
    </I18nProvider>
  )
}

/* ── the front door ──────────────────────────────────────────────────────── */

/**
 * What the player picked about themselves, in the shape the picker speaks.
 *
 * `'m'` rather than `'f'` as the opening state for one reason that is not a
 * preference: short hair *is* the sim every player-created character in this
 * game has had, because the player used to pass no colours at all and take
 * `Character`'s own defaults. Together with `DEFAULT_APPEARANCE` — which is
 * those defaults, hex for hex — it means a player who touches nothing on this
 * screen gets exactly the game as it shipped.
 */
const OPENING_LOOK: SimAppearance = {
  skin: DEFAULT_APPEARANCE.skin,
  hair: DEFAULT_APPEARANCE.hair,
  sex: 'm',
}

/**
 * The picker speaks `f`/`m`; the simulation speaks `female`/`male`.
 *
 * **Both spellings are deliberate and neither package is going to change** —
 * this map is the whole of the seam, and deleting it as redundant is how one
 * of the two sides silently starts storing the other's word. `packages/ui`
 * cannot import `@simper/core` at all (lint-enforced), so it has no way to
 * spell `Sex`; `@simper/core` writes the long form because that is what a save
 * carries and `'f'` is not a word. The composition root is where every other
 * cross-package translation in this app already happens.
 *
 * The `sex-f` / `sex-m` test ids belong to the picker and stay as they are:
 * they name a button, not a saved value.
 */
const SEX_OF: Record<SimSex, Sex> = { f: 'female', m: 'male' }

/** …and the one visible consequence of it, which is how the hair is cut. */
const hairStyleOf = (sex: Sex | undefined): 'short' | 'long' =>
  sex === 'female' ? 'long' : 'short'

/**
 * The swatch rows, built once from the content tables.
 *
 * `packages/ui` may not import `@simper/content`, so the tables arrive as
 * props — and they are module constants rather than a `useMemo` because they
 * never change and a new array per render would re-render the picker on every
 * keystroke in the name field.
 */
const SKIN_OPTIONS: AppearanceOption[] = SKIN_TONES.map((s) => ({ ...s }))
const HAIR_OPTIONS: AppearanceOption[] = HAIR_COLORS.map((s) => ({ ...s }))

/**
 * Configuración, on the front door.
 *
 * Rendered as a **child** of the menu and never as a sibling. `SettingsPanel`
 * spreads `DOCK_STYLE`, which sits at z-index 16; the front door is its own
 * stacking context at 30. Beside it the panel is drawn *underneath* the screen
 * and dead to every click — which is byte for byte the failure that made the
 * whole toolbar unusable behind the old creation scrim.
 *
 * `onCameraToggle` and `onCycleCutaway` are deliberately not passed: there is
 * no camera and no house to cut away, and the panel omits both rows when they
 * are absent. Nothing that does nothing is drawn.
 */
const FrontDoorSettings = memo(function FrontDoorSettings() {
  const open = useGameStore((s) => s.rightPanel === 'settings')
  const graphics = useGameStore((s) => s.graphics)
  const artStyle = useGameStore((s) => s.artStyle)
  const onArtStyle = useGameStore((s) => s.setArtStyle)
  const uiTheme = useGameStore((s) => s.uiTheme)
  const onUiTheme = useGameStore((s) => s.setUiTheme)
  const volumes = useGameStore((s) => s.volumes)
  const cameraMode = useGameStore((s) => s.cameraMode)
  const cutaway = useGameStore((s) => s.cutaway)
  const locale = useGameStore((s) => s.locale)
  const onLocale = useGameStore((s) => s.setLocale)
  const onGraphics = useGameStore((s) => s.setGraphics)
  const onVolume = useGameStore((s) => s.setVolume)
  return (
    <SettingsPanel
      open={open}
      graphics={graphics}
      artStyle={artStyle}
      onArtStyle={onArtStyle}
      uiTheme={uiTheme}
      onUiTheme={onUiTheme}
      volumes={volumes}
      cameraMode={cameraMode}
      cutaway={cutaway}
      locale={locale}
      onLocale={onLocale}
      onGraphics={onGraphics}
      onVolume={onVolume}
    />
  )
})

/** The list of saved lives, and the big button the owner asked for. */
function MenuScreen() {
  const slots = useGameStore((s) => s.slots)
  const selectedSlot = useGameStore((s) => s.selectedSlot)
  const locale = useGameStore((s) => s.locale)
  const onLocale = useGameStore((s) => s.setLocale)

  // The sim in the *selected* save, which is the whole reason `SlotMeta` carries
  // an appearance: the menu draws a head without deserialising a world. A slot
  // written before appearance existed carries none, and the preview then draws
  // the default sim rather than inventing one.
  const chosen = slots.find((s) => s.slotId === selectedSlot)

  return (
    <MainMenu
      slots={slots}
      selectedSlot={selectedSlot}
      onSelectSlot={(slotId) => useGameStore.getState().selectSlot(slotId)}
      onPlay={() => void useGameStore.getState().beginLoad()}
      onNewGame={() => useGameStore.getState().openCreation()}
      onSettings={() => useGameStore.getState().toggleSettings()}
      onDeleteSlot={(slotId) => void useGameStore.getState().deleteSave(slotId)}
      locale={locale}
      onLocale={onLocale}
      preview={
        <SimPreview
          {...(chosen?.appearance ? { appearance: chosen.appearance } : {})}
          hairStyle={hairStyleOf(chosen?.sex)}
        />
      }
    >
      <FrontDoorSettings />
    </MainMenu>
  )
}

/** Naming a sim and choosing a face, with that face drawn beside the form. */
function CreateScreen() {
  const locale = useGameStore((s) => s.locale)
  const onLocale = useGameStore((s) => s.setLocale)
  // Going back only exists when there is a list to go back to — a first-ever
  // boot has nothing behind this screen.
  const hasSaves = useGameStore((s) => s.slots.length > 0)
  const [look, setLook] = useState<SimAppearance>(OPENING_LOOK)

  const appearance = useMemo(
    () => appearanceFrom({ skin: look.skin, hair: look.hair }),
    [look.skin, look.hair],
  )

  return (
    <CreationScreen
      onCreate={(firstName, lastName) =>
        void useGameStore.getState().createSim(firstName, lastName, {
          sex: SEX_OF[look.sex],
          skin: look.skin,
          hair: look.hair,
        })
      }
      {...(hasSaves ? { onBack: () => useGameStore.getState().openMainMenu() } : {})}
      appearance={{ skins: SKIN_OPTIONS, hairs: HAIR_OPTIONS, value: look, onChange: setLook }}
      preview={<SimPreview appearance={appearance} hairStyle={hairStyleOf(SEX_OF[look.sex])} />}
      locale={locale}
      onLocale={onLocale}
    />
  )
}

/*
 * ─────────────────────────────────────────────────────────────────────────────
 * How this file is arranged, and why it matters more than what is in it
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * `Game` used to be one component. It selected about ninety store keys — the
 * clock, the frame rate, the needs bars, the player's position — **and** it
 * rendered the whole `<Canvas>` subtree. So the clock ticking reconciled six
 * hundred and seventy-seven objects, fifty-two sims and the house's hundred and
 * thirteen meshes, 6.7 times a second, for a scene that changes when somebody
 * buys a sofa. Measured town-wide on the owner's card, that was the *entire*
 * frame budget: 17.5 fps running, 60.1 with `setState` stubbed out, while
 * hiding every mesh in the scene bought four (HANDOFF, stage O).
 *
 * Stage O memoised the two biggest views and got 55. The rest of the gap was
 * this shape, and freezing store keys one group at a time proved it: with a
 * single component subscribed to everything, freezing the HUD's keys or the
 * scene's keys made **no difference at all** — 46-50 late frames per four
 * seconds either way — while not calling `setState` left three. One subscriber
 * to ninety keys re-renders on all ninety.
 *
 * So the file is now a tree of small components, each subscribed to the least
 * it can be, and the two halves cannot reach each other:
 *
 *   Game            locale, theme, cursor          ← hover moves this and nothing else
 *   ├── GameCanvas  graphics                       ← memo, no props: the HUD cannot touch it
 *   │   ├── Rig     camera + playerPos
 *   │   └── World   hourOfDay, season, weather
 *   │       ├── TownLayer / HouseLayer / HouseLights / ObjectsView / SimsView …
 *   └── Hud         created, dock                  ← memo, no props: the scene cannot touch it
 *       ├── DebugBridge (ticks, fps) · ClockBridge (timeLabel) · NeedsBridge (needs) …
 *
 * Three rules fall out of it, and breaking any one puts the whole thing back:
 *
 * 1. **A component that renders something heavy must not select something
 *    frequent.** If you need the clock next to the village, put the clock in its
 *    own leaf.
 * 2. **Every one of these bridges takes no props**, so `memo` genuinely bails
 *    when its parent re-renders. A prop built in the parent's render — a
 *    closure, an object literal, an array — makes `memo` a no-op. Handlers that
 *    need store state read it with `useGameStore.getState()` at the moment of
 *    the event, which is why they can be module constants.
 * 3. **A selector should return a primitive.** `s.rightPanel !== null` and
 *    `s.duty?.target ?? null` are subscriptions to an *answer*; `s.duty` is a
 *    subscription to everything about it.
 */

/**
 * The top-right chrome, composed in the composition root.
 *
 * Every one of these buttons used to place itself, from inside the panel it
 * opened, at a hand-typed `right:` offset — and two of them had been given the
 * same one, so the save menu could not be clicked at all. Deciding where a
 * button sits relative to five other buttons is not a panel's job; it is this
 * file's. The panels now render only their panel.
 *
 * It is its own component so that it sits *inside* `<I18nProvider>` and can
 * call `useT()` — `Game` renders the provider, so it is above it and would
 * translate against the default locale.
 *
 * Every `data-testid` here is the one the panel used to carry. The E2E suite
 * clicks all six.
 */
const ChromeToolbar = memo(function ChromeToolbar() {
  const t = useT()
  const created = useGameStore((s) => s.created)
  const cameraMode = useGameStore((s) => s.cameraMode)
  const toggleCameraMode = useGameStore((s) => s.toggleCameraMode)
  const settingsOpen = useGameStore((s) => s.rightPanel === 'settings')
  const onSettings = useGameStore((s) => s.toggleSettings)
  const saveMenuOpen = useGameStore((s) => s.rightPanel === 'saves')
  const onSaveMenu = useGameStore((s) => s.toggleSaveMenu)
  const scheduleOpen = useGameStore((s) => s.rightPanel === 'schedule')
  const onSchedule = useGameStore((s) => s.toggleSchedule)
  const relPanelOpen = useGameStore((s) => s.rightPanel === 'relationships')
  const onRelPanel = useGameStore((s) => s.toggleRelPanel)
  const buyMode = useGameStore((s) => s.buyMode)
  const onBuyMode = useGameStore((s) => s.toggleBuyMode)

  return (
    <Toolbar>
      <ToolbarButton
        testId="settings-toggle"
        icon="settings"
        label={t('settings')}
        active={settingsOpen}
        onClick={onSettings}
      />
      {created && (
        <ToolbarButton
          testId="save-toggle"
          icon="save"
          label={t('save')}
          active={saveMenuOpen}
          onClick={onSaveMenu}
        />
      )}
      {created && (
        <ToolbarButton
          testId="schedule-toggle"
          icon="calendar"
          label={t('week')}
          active={scheduleOpen}
          onClick={onSchedule}
        />
      )}
      {created && (
        <ToolbarButton
          testId="rel-toggle"
          icon="friends"
          label={t('friends')}
          active={relPanelOpen}
          onClick={onRelPanel}
        />
      )}
      {created && (
        <ToolbarButton
          testId="buy-toggle"
          icon="buy"
          label={t('buy')}
          active={buyMode}
          onClick={onBuyMode}
        />
      )}
      <ToolbarButton
        testId="camera-toggle"
        icon="camera"
        label={`${t('cam')}: ${cameraMode === 'perspective' ? t('persp') : t('ortho')}`}
        onClick={toggleCameraMode}
      />
    </Toolbar>
  )
})

/* ── the scene ───────────────────────────────────────────────────────────── */

/**
 * Module-level handlers, so every scene bridge below can take zero props.
 *
 * A closure built during a render is a new reference every render, and a new
 * reference is what makes `memo` a no-op — the lesson stage O paid for on six
 * hundred `CulledObject`s. These read the live store at the moment of the
 * event, which is more correct as well as cheaper: a handler closed over
 * `buyMode` is closed over the value it had when the frame was drawn.
 */
const venueHover = () => useGameStore.getState().setCursor('action')

const venueClick = (venue: { id: string }, e: ThreeEvent<MouseEvent>) => {
  e.stopPropagation()
  if (e.delta > 5) return
  useGameStore.getState().openVenueMenu(venue.id, e.nativeEvent.clientX, e.nativeEvent.clientY)
}

const wallClicked = (wall: WallData) => useGameStore.getState().wallClicked(wall)
const stairClicked = (stair: StairData) => useGameStore.getState().stairClicked(stair)

/** Walking to a spot on an upper-floor slab. */
const slabClicked = (
  point: { x: number; y: number; z: number },
  e: { nativeEvent: MouseEvent },
) =>
  useGameStore
    .getState()
    .clickGround(point.x, point.z, point.y, e.nativeEvent.clientX, e.nativeEvent.clientY)

/**
 * The village: its shells, its roads and whichever building the player is in.
 *
 * Takes the clock, so it redraws once a sim-minute rather than 6.7 times a
 * second — see `hourOfDay` in `SimDriver`.
 */
const TownLayer = memo(function TownLayer() {
  const hourOfDay = useGameStore((s) => s.hourOfDay)
  const occupant = useGameStore((s) => s.playerPos)
  const buildMode = useGameStore((s) => s.buildMode)
  const cutaway = useGameStore((s) => s.cutaway)
  const interactive = useGameStore((s) => s.created && !s.buildMode && !s.buyMode)
  // Which windows are lit. `stable()` holds the array still between syncs, so
  // this subscription only fires when somebody actually enters or leaves a
  // building — the alternative was the renderer inventing a plausible pattern
  // out of a hash, which looks right and means nothing.
  const occupancy = useGameStore((s) => s.occupancy)

  return (
    <TownView
      town={TOWN}
      hourOfDay={hourOfDay}
      occupant={occupant}
      occupancy={occupancy}
      mode={buildMode ? 'cutaway' : cutaway}
      onVenuePointerOver={interactive ? venueHover : undefined}
      onVenueClick={interactive ? venueClick : undefined}
    />
  )
})

/**
 * The player's house — a hundred and thirteen meshes that change when a wall is
 * dragged, and never otherwise.
 *
 * Deliberately does **not** select `hourOfDay`: the lights that need it are
 * `HouseLights` below, and keeping them apart is the difference between the
 * house being reconciled once a sim-minute and once a build edit.
 */
const HouseLayer = memo(function HouseLayer() {
  const snapshot = useGameStore((s) => s.buildSnapshot)
  const buildMode = useGameStore((s) => s.buildMode)
  const cutaway = useGameStore((s) => s.cutaway)
  const activeFloor = useGameStore((s) => s.activeFloor)
  const roof = useGameStore((s) => s.roofStyle)

  if (!snapshot) return null
  return (
    <BuildView
      snapshot={snapshot}
      cutaway={buildMode ? 'cutaway' : cutaway}
      activeFloor={activeFloor}
      roof={roof}
      onWallClick={buildMode ? wallClicked : undefined}
      onStairClick={buildMode ? stairClicked : undefined}
      onSlabClick={buildMode ? undefined : slabClicked}
    />
  )
})

/** The windows of the player's house, which are the half that takes the clock. */
const HouseLights = memo(function HouseLights() {
  const snapshot = useGameStore((s) => s.buildSnapshot)
  const hourOfDay = useGameStore((s) => s.hourOfDay)
  if (!snapshot) return null
  return <InteriorLights snapshot={snapshot} hourOfDay={hourOfDay} />
})

/** Fires and injuries. Empty nearly always, and `stable` keeps it that way. */
const EmergencyScenes = memo(function EmergencyScenes() {
  const emergencies = useGameStore((s) => s.emergencies)
  return <Emergencies scenes={emergencies} />
})

/**
 * The objective marker for a police shift.
 *
 * It is a walk-here target as well as a marker, so a duty never stalls because
 * the destination was awkward to click.
 */
const DutyBeacon = memo(function DutyBeacon() {
  const target = useGameStore((s) => s.duty?.target ?? null)
  if (!target) return null
  return (
    <Beacon
      x={target.x}
      z={target.z}
      onPointerOver={() => useGameStore.getState().setCursor('walk')}
      onClick={(e) => {
        if (e.delta > 5) return
        e.stopPropagation()
        useGameStore
          .getState()
          .clickGround(target.x, target.z, 0, e.nativeEvent.clientX, e.nativeEvent.clientY)
      }}
    />
  )
})

/** Everything under the sky, and the sky. */
const World = memo(function World() {
  const hourOfDay = useGameStore((s) => s.hourOfDay)
  const season = useGameStore((s) => s.season)
  const weather = useGameStore((s) => s.weather)
  const created = useGameStore((s) => s.created)
  const buildMode = useGameStore((s) => s.buildMode)
  const placing = useGameStore((s) => s.buyMode && s.selectedBuyItem !== null)
  const runtime = rt()

  return (
    <LotScene
      hourOfDay={hourOfDay}
      treePoints={runtime.treePoints}
      season={season}
      weather={weather as Parameters<typeof LotScene>[0]['weather']}
      terrainSize={340}
    >
      <TownLayer />
      <HouseLayer />
      <HouseLights />
      <EmergencyScenes />
      <ObjectsView />
      <GroundClickCatcher />
      <DutyBeacon />
      {buildMode && <BuildController />}
      {placing && <BuyController />}
      {created && <SimsView />}
    </LotScene>
  )
})

/**
 * The camera, and the only thing in the scene that wants the player's position
 * every sync.
 *
 * `initialZoom` is read once with `getState()` rather than subscribed: the rig
 * consumes it in a lazy `useState` initialiser and never looks again (see
 * `CameraRig`), so a subscription here would only mean re-rendering the rig on
 * every notch of the wheel. Reading it at mount is what keeps the town-wide
 * view across a preset change, because a preset change *is* a remount.
 */
const Rig = memo(function Rig() {
  const mode = useGameStore((s) => s.cameraMode)
  const follow = useGameStore((s) => (s.cameraFollow ? s.playerPos : null))
  const command = useGameStore((s) => s.cameraCommand)
  const onZoomChange = useGameStore((s) => s.reportCameraZoom)
  // the creation screen owns the keyboard while the player types a name
  const keyboardEnabled = useGameStore((s) => s.created)
  const rotateEnabled = useGameStore(
    (s) => !s.buildMode || (s.buildTool !== 'wall' && s.buildTool !== 'floor'),
  )
  const [initialZoom] = useState(() => useGameStore.getState().cameraZoom)

  return (
    <CameraRig
      mode={mode}
      rotateEnabled={rotateEnabled}
      follow={follow}
      command={command}
      onZoomChange={onZoomChange}
      initialZoom={initialZoom}
      keyboardEnabled={keyboardEnabled}
    />
  )
})

/**
 * The `<Canvas>` and nothing else — memoised with no props on purpose.
 *
 * This is the wall between the HUD and the scene. `Game` re-rendering (a cursor
 * change, a language change) stops here, and the only store keys that can reach
 * past it are `graphics` and `artStyle` — both of which are the Canvas's own
 * `key` and therefore deliberate remounts, and both of which change on a click
 * in the settings panel and never otherwise.
 *
 * The art treatment needs the remount for the same reason the preset does, and
 * more so: half a look lives in vertices (`parts.ts` bakes the palette into the
 * furniture) and in shared materials, and the only way to rebuild those is to
 * rebuild the scene. What survives it is the view — `CameraRig`'s module-level
 * `lastView` re-asserts position, target and zoom over the first frames of the
 * next mount, so switching look town-wide does not move the camera.
 */
const GameCanvas = memo(function GameCanvas() {
  const [effectsOn, setEffectsOn] = useState(true)
  const graphics = useGameStore((s) => s.graphics)
  const artStyle = useGameStore((s) => s.artStyle)

  return (
    <Canvas
      key={`${graphics}|${artStyle}`}
      shadows={graphics === 'low' ? false : 'percentage'}
      dpr={GRAPHICS_DPR[graphics] ?? 1}
      onCreated={({ gl }) => {
        if (!isSoftwareRenderer(gl)) return
        setEffectsOn(false)
        // …and stop the automatic quality step-down dead. On software GL
        // the frame rate says nothing about the player's graphics card,
        // there is no card, and turning the preset down cannot help. What
        // it *can* do is remount the Canvas — twice, high → medium → low —
        // in the middle of whatever is happening, which is what it did to
        // twenty-one E2E specs the first time this shipped.
        useGameStore.getState().disableAdaptiveQuality()
      }}
    >
      <SimDriver />
      <Rig />
      <World />
      {/* The colour grade is not what costs: measured town-wide at a pinned
          dpr, the whole chain minus AO is 2-5 ms of a ~12 ms frame and the
          AO pass alone is another ~14. So `medium` gets the look and `high`
          gets the occlusion — which also means the automatic step-down no
          longer changes the game's palette out from under the player. */}
      {effectsOn && graphics !== 'low' && <LightingEffects ao={graphics === 'high'} />}
    </Canvas>
  )
})

/* ── the HUD ─────────────────────────────────────────────────────────────── */

/** Ticks and frames per second: the two numbers that change every single sync. */
const DebugBridge = memo(function DebugBridge() {
  const ticks = useGameStore((s) => s.ticks)
  const fps = useGameStore((s) => s.fps)
  const expanded = useGameStore((s) => s.hudExpanded)
  const onToggle = useGameStore((s) => s.toggleHud)
  return (
    <DebugHud
      ticks={ticks}
      entityCount={rt().simWorld.world.entityCount}
      fps={fps}
      expanded={expanded}
      onToggle={onToggle}
    />
  )
})

const QueueBridge = memo(function QueueBridge() {
  const actions = useGameStore((s) => s.queue)
  const onCancel = useGameStore((s) => s.cancelAction)
  return <ActionQueueBar actions={actions} onCancel={onCancel} />
})

const DutyBridge = memo(function DutyBridge() {
  const duty = useGameStore((s) => s.duty)
  if (!duty) return null
  return <DutyPanel taskLabel={duty.taskLabel} score={duty.score} />
})

const AlertsBridge = memo(function AlertsBridge() {
  const emergencies = useGameStore((s) => s.emergencies)
  const focusOn = useGameStore((s) => s.focusOn)
  const refusal = useGameStore((s) => s.refusal)
  const dismissRefusal = useGameStore((s) => s.dismissRefusal)
  const cancellation = useGameStore((s) => s.cancellation)
  const dismissCancellation = useGameStore((s) => s.dismissCancellation)
  const alerts = useMemo(
    () => emergencies.map((e) => ({ id: e.entity, kind: e.kind, progress: e.progress })),
    [emergencies],
  )
  return (
    <AlertBanner
      alerts={alerts}
      refusal={refusal}
      onDismissRefusal={dismissRefusal}
      cancellation={cancellation}
      onDismissCancellation={dismissCancellation}
      onFocus={(id) => {
        const scene = useGameStore.getState().emergencies.find((e) => e.entity === id)
        if (scene) focusOn(scene.x, scene.z)
      }}
    />
  )
})

/**
 * The zoom slider and the follow lock.
 *
 * `playerPos === null` and not `playerPos`: the button only cares *whether*
 * there is a sim to centre on, and subscribing to the position itself would
 * re-render this every sync for the whole time the player is walking.
 */
const CameraBarBridge = memo(function CameraBarBridge() {
  const zoom = useGameStore((s) => s.cameraZoom)
  const onZoom = useGameStore((s) => s.setCameraZoom)
  const onCenter = useGameStore((s) => s.centerOnPlayer)
  const follow = useGameStore((s) => s.cameraFollow)
  const onToggleFollow = useGameStore((s) => s.toggleCameraFollow)
  const disabled = useGameStore((s) => !s.created || s.playerPos === null)
  return (
    <CameraBar
      zoom={zoom}
      onZoom={onZoom}
      onCenter={onCenter}
      follow={follow}
      onToggleFollow={onToggleFollow}
      disabled={disabled}
    />
  )
})

const NeedsBridge = memo(function NeedsBridge() {
  const needs = useGameStore((s) => s.needs)
  const mood = useGameStore((s) => s.mood)
  const moodlets = useGameStore((s) => s.moodlets)
  const traits = useGameStore((s) => s.traits)
  return <NeedsPanel needs={needs} mood={mood} moodlets={moodlets} traits={traits} />
})

const ClockBridge = memo(function ClockBridge() {
  const speed = useGameStore((s) => s.speed)
  const onSpeedChange = useGameStore((s) => s.setSpeed)
  const timeLabel = useGameStore((s) => s.timeLabel)
  const day = useGameStore((s) => s.day)
  const today = useGameStore((s) => s.today)
  const season = useGameStore((s) => s.season)
  const created = useGameStore((s) => s.created)
  const funds = useGameStore((s) => s.funds)
  const billPending = useGameStore((s) => s.billPending)
  const jobLabel = useGameStore((s) => s.jobLabel)
  const weather = useGameStore((s) => s.weather)
  return (
    <TimeControls
      speed={speed}
      onSpeedChange={onSpeedChange}
      timeLabel={timeLabel}
      day={day}
      // already in the store since the agenda shipped; the clock just
      // never got handed it
      weekday={WEEKDAYS[today % WEEKDAYS.length]}
      season={season}
      funds={created ? funds : undefined}
      billPending={billPending}
      jobLabel={jobLabel}
      weatherLabel={`${WEATHER_ICONS[weather.kind] ?? '☀'} ${Math.round(weather.airTemp)}°`}
    />
  )
})

const BuildBarBridge = memo(function BuildBarBridge() {
  const buildMode = useGameStore((s) => s.buildMode)
  const tool = useGameStore((s) => s.buildTool)
  const activeFloor = useGameStore((s) => s.activeFloor)
  const cutaway = useGameStore((s) => s.cutaway)
  const roofStyle = useGameStore((s) => s.roofStyle)
  const wallCovering = useGameStore((s) => s.wallCovering)
  const floorFinish = useGameStore((s) => s.floorFinish)
  const onToggleBuild = useGameStore((s) => s.toggleBuildMode)
  const onSelectTool = useGameStore((s) => s.setBuildTool)
  const onFloor = useGameStore((s) => s.changeFloor)
  const onCycleCutaway = useGameStore((s) => s.cycleCutaway)
  const onCycleRoof = useGameStore((s) => s.cycleRoof)
  const onWallCovering = useGameStore((s) => s.setWallCovering)
  const onFloorFinish = useGameStore((s) => s.setFloorFinish)
  return (
    <BuildBar
      buildMode={buildMode}
      tool={tool}
      activeFloor={activeFloor}
      maxFloor={1}
      cutaway={cutaway}
      roofStyle={roofStyle}
      wallCovering={wallCovering}
      floorFinish={floorFinish}
      onToggleBuild={onToggleBuild}
      onSelectTool={onSelectTool}
      onFloor={onFloor}
      onCycleCutaway={onCycleCutaway}
      onCycleRoof={onCycleRoof}
      onWallCovering={onWallCovering}
      onFloorFinish={onFloorFinish}
    />
  )
})

const SettingsBridge = memo(function SettingsBridge() {
  const open = useGameStore((s) => s.rightPanel === 'settings')
  const graphics = useGameStore((s) => s.graphics)
  const artStyle = useGameStore((s) => s.artStyle)
  const onArtStyle = useGameStore((s) => s.setArtStyle)
  const uiTheme = useGameStore((s) => s.uiTheme)
  const onUiTheme = useGameStore((s) => s.setUiTheme)
  const volumes = useGameStore((s) => s.volumes)
  const cameraMode = useGameStore((s) => s.cameraMode)
  const cutaway = useGameStore((s) => s.cutaway)
  const locale = useGameStore((s) => s.locale)
  const onLocale = useGameStore((s) => s.setLocale)
  const onGraphics = useGameStore((s) => s.setGraphics)
  const onVolume = useGameStore((s) => s.setVolume)
  const onCameraToggle = useGameStore((s) => s.toggleCameraMode)
  const onCycleCutaway = useGameStore((s) => s.cycleCutaway)
  return (
    <SettingsPanel
      open={open}
      graphics={graphics}
      artStyle={artStyle}
      onArtStyle={onArtStyle}
      uiTheme={uiTheme}
      onUiTheme={onUiTheme}
      volumes={volumes}
      cameraMode={cameraMode}
      cutaway={cutaway}
      locale={locale}
      onLocale={onLocale}
      onGraphics={onGraphics}
      onVolume={onVolume}
      onCameraToggle={onCameraToggle}
      onCycleCutaway={onCycleCutaway}
    />
  )
})

const SaveMenuBridge = memo(function SaveMenuBridge() {
  const open = useGameStore((s) => s.rightPanel === 'saves')
  const slots = useGameStore((s) => s.slots)
  return (
    <SaveMenu
      open={open}
      slots={slots}
      onSave={(slotId) => void useGameStore.getState().saveGame(slotId)}
      onLoad={(slotId) => void useGameStore.getState().loadGame(slotId)}
      onDelete={(slotId) => void useGameStore.getState().deleteSave(slotId)}
    />
  )
})

/*
 * `CreationBridge` was here, and it is gone rather than moved.
 *
 * It rendered `CreationScreen` *inside the HUD*, i.e. as a scrim over a fully
 * rendered village — which is the thing the owner reported ("ya empieza el
 * renderizado en la pantalla de creación… da la sensación de que está mal") and
 * the reason every chrome button behind it had to be conditioned on `created`.
 * Creation is a phase of its own now (`CreateScreen`, above), the world does not
 * exist while it is up, and `startNewSim` routes a bereaved player back to it.
 */

const GameOverBridge = memo(function GameOverBridge() {
  const gameOver = useGameStore((s) => s.gameOver)
  const onNewSim = useGameStore((s) => s.startNewSim)
  if (!gameOver) return null
  return (
    <GameOverOverlay
      name={gameOver.name}
      cause={gameOver.cause}
      day={gameOver.day}
      onNewSim={onNewSim}
    />
  )
})

const NoticeBridge = memo(function NoticeBridge() {
  const notice = useGameStore((s) => s.notice)
  const onDismiss = useGameStore((s) => s.dismissNotice)
  return <NoticeBanner notice={notice} onDismiss={onDismiss} />
})

const BuyCatalogBridge = memo(function BuyCatalogBridge() {
  const open = useGameStore((s) => s.buyMode)
  const funds = useGameStore((s) => s.funds)
  const selectedId = useGameStore((s) => s.selectedBuyItem)
  const onSelect = useGameStore((s) => s.selectBuyItem)
  const runtime = rt()
  // What the shop may sell, and why the rest is kept out of it: `catalog.ts`.
  const items = useMemo(() => buyableCatalog(runtime.simWorld.listCatalog()), [runtime])
  return (
    <BuyCatalog open={open} items={items} funds={funds} selectedId={selectedId} onSelect={onSelect} />
  )
})

const RelationshipBridge = memo(function RelationshipBridge() {
  const open = useGameStore((s) => s.rightPanel === 'relationships')
  const rows = useGameStore((s) => s.relationships)
  const memories = useGameStore((s) => s.memories)
  return <RelationshipPanel open={open} rows={rows} memories={memories} />
})

const ScheduleBridge = memo(function ScheduleBridge() {
  const open = useGameStore((s) => s.rightPanel === 'schedule')
  const today = useGameStore((s) => s.today)
  const schedule = useGameStore((s) => s.schedule)
  const brigadeRole = useGameStore((s) => s.brigadeRole)
  const joinBrigade = useGameStore((s) => s.joinBrigade)
  return (
    <SchedulePanel
      open={open}
      dayNames={[...WEEKDAYS]}
      today={today}
      commitments={schedule.commitments}
      conflicts={schedule.conflicts}
      freeHoursToday={schedule.freeHoursToday}
      brigadeRole={brigadeRole}
      onJoinBrigade={() => joinBrigade('fire')}
    />
  )
})

/** The four click-anchored popups. All of them open on a click and on nothing else. */
const Popups = memo(function Popups() {
  const socialMenu = useGameStore((s) => s.socialMenu)
  const sellMenu = useGameStore((s) => s.sellMenu)
  const menu = useGameStore((s) => s.menu)
  const groundMenu = useGameStore((s) => s.groundMenu)
  const pickSocial = useGameStore((s) => s.pickSocial)
  const closeSocialMenu = useGameStore((s) => s.closeSocialMenu)
  const confirmSell = useGameStore((s) => s.confirmSell)
  const startMoving = useGameStore((s) => s.startMoving)
  const closeSellMenu = useGameStore((s) => s.closeSellMenu)
  const pickInteraction = useGameStore((s) => s.pickInteraction)
  const closeMenu = useGameStore((s) => s.closeMenu)
  const pickGroundOption = useGameStore((s) => s.pickGroundOption)
  const closeGroundMenu = useGameStore((s) => s.closeGroundMenu)

  return (
    <>
      {socialMenu && (
        <InteractionMenu
          title={socialMenu.title}
          options={socialMenu.options}
          x={socialMenu.x}
          y={socialMenu.y}
          onPick={pickSocial}
          onClose={closeSocialMenu}
        />
      )}
      {sellMenu && (
        <SellMenu
          name={sellMenu.name}
          resale={sellMenu.resale}
          x={sellMenu.x}
          y={sellMenu.y}
          onSell={confirmSell}
          onMove={startMoving}
          onClose={closeSellMenu}
        />
      )}
      {menu && (
        <InteractionMenu
          title={menu.title}
          options={menu.options}
          x={menu.x}
          y={menu.y}
          onPick={pickInteraction}
          onClose={closeMenu}
        />
      )}
      {groundMenu && (
        <InteractionMenu
          title="Spot"
          options={[
            { id: 'go-here', label: '🚶 Go here' },
            { id: 'look-here', label: '🎥 Look here' },
          ]}
          x={groundMenu.screenX}
          y={groundMenu.screenY}
          onPick={pickGroundOption}
          onClose={closeGroundMenu}
        />
      )}
    </>
  )
})

/**
 * Every piece of chrome, and not one thing under the `<Canvas>`.
 *
 * Memoised with no props, like `GameCanvas`, so the two halves are genuinely
 * independent: the clock cannot reach the village and a wall being dragged
 * cannot reach the needs bars.
 */
const Hud = memo(function Hud() {
  const created = useGameStore((s) => s.created)
  const docked = useGameStore((s) => s.rightPanel !== null || s.buyMode)

  return (
    <>
      <SettingsBridge />
      {created && <SaveMenuBridge />}
      <GameOverBridge />
      <NoticeBridge />
      {/* Every piece of chrome that used to pin itself to an edge now lives
          in one grid. Nothing here carries a coordinate: the frame owns the
          nine slots, and two widgets in different tracks of it cannot land on
          each other however long the words in them get. See HudFrame.
          The build bar was the last hold-out and it joined in stage I.

          **Nothing that does nothing is drawn.** The creation screen is a scrim
          over the whole viewport, so every control behind it is dead —
          `elementFromPoint` at the centre of `settings-toggle`, `build-toggle`,
          `speed-2` and `zoom-in` all answer `DIV.ui-scrim` (playtest §10). They
          were all drawn at full strength anyway: a toolbar, a zoom rail and a
          row of speed buttons that look enabled and swallow the click. Chrome
          that cannot be used is not rendered, and the one setting a player
          might genuinely need first — the language — lives on the modal itself.
          The debug readout stays, because it is the only thing here that is
          telling rather than asking, and it is how you can see the world is
          building. */}
      <HudFrame
        docked={docked}
        topLeft={<DebugBridge />}
        topCenter={created ? <QueueBridge /> : null}
        topRight={created ? <ChromeToolbar /> : null}
        midLeft={created ? <BuildBarBridge /> : null}
        midCenter={
          <>
            <DutyBridge />
            {created && <AlertsBridge />}
          </>
        }
        midRight={created ? <CameraBarBridge /> : null}
        bottomLeft={created ? <NeedsBridge /> : null}
        bottomCenter={created ? <ClockBridge /> : null}
      />
      {created && <BuyCatalogBridge />}
      {created && <RelationshipBridge />}
      {created && <ScheduleBridge />}
      <Popups />
    </>
  )
})

function Game() {
  const cursor = useGameStore((s) => s.cursor)
  // Build and placement own the pointer outright; otherwise whatever the last
  // hovered thing asked for stands, so the cursor never flickers back to arrow.
  const placing = useGameStore((s) => s.buildMode || (s.buyMode && s.selectedBuyItem !== null))
  const runtime = rt()

  // one-shot cues ride the sim's event bus, not the 0.15 s snapshot: a flush
  // is an instant, and polling would miss it or fire it twice
  useEffect(
    () => connectAudio(runtime.simWorld, (id) => ACTION_SOUNDS[id], () => rt().player),
    [runtime],
  )

  // …and the same bus carries the orders that will not happen. An instruction
  // the player gave and the game dropped used to reach nothing but a dev-only
  // ring buffer.
  useEffect(
    () =>
      connectRefusals(runtime.simWorld, () => rt().player, useGameStore.getState().reportRefusal),
    [runtime],
  )

  // …and the orders nothing was wrong with, that a shift, a call-out, an
  // injury or the end of a visit emptied out of the queue without a word.
  useEffect(
    () =>
      connectCancellations(
        runtime.simWorld,
        () => rt().player,
        useGameStore.getState().reportCancellation,
      ),
    [runtime],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const state = useGameStore.getState()
      if (!state.buyMode) return
      const turning = e.key === 'r' || e.key === 'R'
      // A piece lifted for repositioning takes the keys first: R turns it in
      // place and Escape puts it back, rather than clearing the catalogue
      // selection somewhere behind it.
      if (state.moveGhost) {
        if (turning) state.rotateMove()
        if (e.key === 'Escape') state.cancelMove()
        return
      }
      if (turning) state.rotateBuy()
      if (e.key === 'Escape') state.selectBuyItem(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /*
   * The provider, the stylesheet and `.simper-ui` are `App`'s now — the front
   * door needs all three. What stays here is the **cursor**, and only because
   * it changes on every hover: read up in `App` it would re-render the branch
   * on every mouse-move, which is the exact shape of the bug the map at the top
   * of this file exists to prevent.
   */
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        cursor: cursorFor(placing ? 'place' : cursor),
      }}
    >
      <GameCanvas />
      <Hud />
    </div>
  )
}
