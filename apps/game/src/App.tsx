import { Canvas } from '@react-three/fiber'
import { TOWN, WEEKDAYS } from '@simper/content'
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
  translate,
  useT,
} from '@simper/ui'
import { memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { UiTheme } from '@simper/ui'
import { audio } from '@simper/audio'
import { BuildController } from './BuildController'
import { buyableCatalog } from './catalog'
import { connectAudio } from './audioBridge'
import { ACTION_SOUNDS, SimDriver } from './SimDriver'
import { loadRuntime, rt } from './game'
import { isSoftwareRenderer } from './softwareGl'
import { useGameStore } from './store'
import { BuyController, GroundClickCatcher, ObjectsView, SimsView } from './views'

/**
 * The player's house, drawn only when the player's house changes.
 *
 * `Game` selects the clock, the frame rate and the needs bars, so it re-renders
 * on every 0.15 s sync — and it is also the component that renders the whole
 * scene. That reconciled the house's hundred and thirteen meshes nearly seven
 * times a second for a snapshot that changes when a wall is dragged. Its props
 * are all stable references (store actions and the snapshot itself), so `memo`
 * is enough; the one closure it took is a `useCallback` below.
 */
const MemoBuildView = memo(BuildView)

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

export function App() {
  const ready = useGameStore((s) => s.ready)
  const setReady = useGameStore((s) => s.setReady)
  // the loading screen renders before <I18nProvider> exists, so it translates
  // against the stored locale directly rather than through the context
  const locale = useGameStore((s) => s.locale)

  useEffect(() => {
    let cancelled = false
    void loadRuntime().then(() => {
      if (!cancelled) setReady()
    })
    return () => {
      cancelled = true
    }
  }, [setReady])

  if (!ready) {
    return (
      <div
        data-testid="loading-screen"
        style={{
          position: 'fixed',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(160deg, #1b2440, #2b3140)',
          color: '#f4f2ec',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        }}
      >
        <style>{'@keyframes simper-pulse { 0%,100% { opacity: 0.4 } 50% { opacity: 1 } }'}</style>
        <div style={{ fontSize: 40, fontWeight: 700, color: '#f08a75', letterSpacing: 4 }}>
          SIMPER
        </div>
        <div style={{ fontSize: 13, animation: 'simper-pulse 1.4s ease-in-out infinite' }}>
          {translate(locale, 'building the neighborhood…')}
        </div>
      </div>
    )
  }

  return <Game />
}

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
function ChromeToolbar() {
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
}

function Game() {
  const [effectsOn, setEffectsOn] = useState(true)
  const created = useGameStore((s) => s.created)
  const ticks = useGameStore((s) => s.ticks)
  const fps = useGameStore((s) => s.fps)
  const speed = useGameStore((s) => s.speed)
  const timeLabel = useGameStore((s) => s.timeLabel)
  const day = useGameStore((s) => s.day)
  const season = useGameStore((s) => s.season)
  const hourOfDay = useGameStore((s) => s.hourOfDay)
  const cameraMode = useGameStore((s) => s.cameraMode)
  const cameraZoom = useGameStore((s) => s.cameraZoom)
  const cameraFollow = useGameStore((s) => s.cameraFollow)
  const cameraCommand = useGameStore((s) => s.cameraCommand)
  const playerPos = useGameStore((s) => s.playerPos)
  const cursor = useGameStore((s) => s.cursor)
  const setCameraZoom = useGameStore((s) => s.setCameraZoom)
  const reportCameraZoom = useGameStore((s) => s.reportCameraZoom)
  const centerOnPlayer = useGameStore((s) => s.centerOnPlayer)
  const focusOn = useGameStore((s) => s.focusOn)
  const toggleCameraFollow = useGameStore((s) => s.toggleCameraFollow)
  const setCursor = useGameStore((s) => s.setCursor)
  const hudExpanded = useGameStore((s) => s.hudExpanded)
  const needs = useGameStore((s) => s.needs)
  const mood = useGameStore((s) => s.mood)
  const moodlets = useGameStore((s) => s.moodlets)
  const queue = useGameStore((s) => s.queue)
  const menu = useGameStore((s) => s.menu)
  const createSim = useGameStore((s) => s.createSim)
  const toggleHud = useGameStore((s) => s.toggleHud)
  const setSpeed = useGameStore((s) => s.setSpeed)
  const toggleCameraMode = useGameStore((s) => s.toggleCameraMode)
  const pickInteraction = useGameStore((s) => s.pickInteraction)
  const cancelAction = useGameStore((s) => s.cancelAction)
  const closeMenu = useGameStore((s) => s.closeMenu)
  const groundMenu = useGameStore((s) => s.groundMenu)
  const closeGroundMenu = useGameStore((s) => s.closeGroundMenu)
  const pickGroundOption = useGameStore((s) => s.pickGroundOption)
  const openVenueMenu = useGameStore((s) => s.openVenueMenu)

  const buildMode = useGameStore((s) => s.buildMode)
  const buildTool = useGameStore((s) => s.buildTool)
  const activeFloor = useGameStore((s) => s.activeFloor)
  const cutaway = useGameStore((s) => s.cutaway)
  const roofStyle = useGameStore((s) => s.roofStyle)
  const wallCovering = useGameStore((s) => s.wallCovering)
  const floorFinish = useGameStore((s) => s.floorFinish)
  const buildSnapshot = useGameStore((s) => s.buildSnapshot)
  const toggleBuildMode = useGameStore((s) => s.toggleBuildMode)
  const setBuildTool = useGameStore((s) => s.setBuildTool)
  const changeFloor = useGameStore((s) => s.changeFloor)
  const cycleCutaway = useGameStore((s) => s.cycleCutaway)
  const cycleRoof = useGameStore((s) => s.cycleRoof)
  const setWallCovering = useGameStore((s) => s.setWallCovering)
  const setFloorFinish = useGameStore((s) => s.setFloorFinish)
  const wallClicked = useGameStore((s) => s.wallClicked)
  const stairClicked = useGameStore((s) => s.stairClicked)
  const clickGround = useGameStore((s) => s.clickGround)

  const gameOver = useGameStore((s) => s.gameOver)
  const startNewSim = useGameStore((s) => s.startNewSim)
  const settingsOpen = useGameStore((s) => s.rightPanel === 'settings')
  const graphics = useGameStore((s) => s.graphics)
  const uiTheme = useGameStore((s) => s.uiTheme)
  const setUiTheme = useGameStore((s) => s.setUiTheme)
  const locale = useGameStore((s) => s.locale)
  const setLocale = useGameStore((s) => s.setLocale)
  const volumes = useGameStore((s) => s.volumes)
  const setGraphics = useGameStore((s) => s.setGraphics)
  const setVolume = useGameStore((s) => s.setVolume)
  const saveMenuOpen = useGameStore((s) => s.rightPanel === 'saves')
  const slots = useGameStore((s) => s.slots)
  const refreshSlots = useGameStore((s) => s.refreshSlots)
  const saveGame = useGameStore((s) => s.saveGame)
  const loadGame = useGameStore((s) => s.loadGame)
  const deleteSave = useGameStore((s) => s.deleteSave)
  const socialMenu = useGameStore((s) => s.socialMenu)
  const relPanelOpen = useGameStore((s) => s.rightPanel === 'relationships')
  const relationships = useGameStore((s) => s.relationships)
  const memories = useGameStore((s) => s.memories)
  const closeSocialMenu = useGameStore((s) => s.closeSocialMenu)
  const pickSocial = useGameStore((s) => s.pickSocial)
  const scheduleOpen = useGameStore((s) => s.rightPanel === 'schedule')
  const schedule = useGameStore((s) => s.schedule)
  const brigadeRole = useGameStore((s) => s.brigadeRole)
  const today = useGameStore((s) => s.today)
  const joinBrigade = useGameStore((s) => s.joinBrigade)

  const buyMode = useGameStore((s) => s.buyMode)
  const funds = useGameStore((s) => s.funds)
  const billPending = useGameStore((s) => s.billPending)
  const jobLabel = useGameStore((s) => s.jobLabel)
  const weather = useGameStore((s) => s.weather)
  const duty = useGameStore((s) => s.duty)
  const emergencies = useGameStore((s) => s.emergencies)
  const notice = useGameStore((s) => s.notice)
  const dismissNotice = useGameStore((s) => s.dismissNotice)
  const selectedBuyItem = useGameStore((s) => s.selectedBuyItem)
  const sellMenu = useGameStore((s) => s.sellMenu)
  const selectBuyItem = useGameStore((s) => s.selectBuyItem)
  const rotateBuy = useGameStore((s) => s.rotateBuy)
  const closeSellMenu = useGameStore((s) => s.closeSellMenu)
  const confirmSell = useGameStore((s) => s.confirmSell)
  const startMoving = useGameStore((s) => s.startMoving)

  /**
   * Walking to a spot on an upper-floor slab.
   *
   * A `useCallback` and not an inline arrow because `MemoBuildView` compares its
   * props: one closure rebuilt per render puts the whole house back into the
   * reconciliation it was just taken out of.
   */
  const slabClicked = useCallback(
    (point: { x: number; y: number; z: number }, e: { nativeEvent: MouseEvent }) =>
      clickGround(point.x, point.z, point.y, e.nativeEvent.clientX, e.nativeEvent.clientY),
    [clickGround],
  )

  const dockOpen = useGameStore((s) => s.rightPanel !== null) || buyMode
  const resolvedTheme = useResolvedTheme(uiTheme)
  const runtime = rt()
  const rotateEnabled = !buildMode || (buildTool !== 'wall' && buildTool !== 'floor')
  // Build and placement own the pointer outright; otherwise whatever the last
  // hovered thing asked for stands, so the cursor never flickers back to arrow.
  const activeCursor = buildMode || (buyMode && selectedBuyItem) ? 'place' : cursor

  // What the shop may sell, and why the rest is kept out of it: `catalog.ts`.
  const catalogItems = useMemo(
    () => buyableCatalog(runtime.simWorld.listCatalog()),
    [runtime],
  )

  useEffect(() => {
    void refreshSlots()
  }, [refreshSlots])

  useEffect(() => {
    const unlock = () => audio.unlock()
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  // one-shot cues ride the sim's event bus, not the 0.15 s snapshot: a flush
  // is an instant, and polling would miss it or fire it twice
  useEffect(
    () => connectAudio(runtime.simWorld, (id) => ACTION_SOUNDS[id], () => rt().player),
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
      if (turning) rotateBuy()
      if (e.key === 'Escape') selectBuyItem(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rotateBuy, selectBuyItem])

  return (
    <I18nProvider locale={locale}>
      {/* one <style> element for the whole design system; every token and
          every prefers-* query is scoped to `.simper-ui` below, so nothing
          leaks onto the canvas */}
      <UiStyles />
      <div
        className="simper-ui"
        data-ui-theme={resolvedTheme}
        style={{ position: 'fixed', inset: 0, cursor: cursorFor(activeCursor) }}
      >
        <Canvas
          key={graphics}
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
          <CameraRig
            mode={cameraMode}
            rotateEnabled={rotateEnabled}
            follow={cameraFollow ? playerPos : null}
            command={cameraCommand}
            onZoomChange={reportCameraZoom}
            // The store owns how far out we are, not a literal in the rig's
            // JSX. Read once per mount — and a mount happens whenever the
            // graphics preset changes, which is precisely when the player is
            // zoomed out looking at the village.
            initialZoom={cameraZoom}
            // the creation screen owns the keyboard while the player types a name
            keyboardEnabled={created}
          />
          <LotScene
            hourOfDay={hourOfDay}
            treePoints={runtime.treePoints}
            season={season}
            weather={weather as Parameters<typeof LotScene>[0]['weather']}
            terrainSize={340}
          >
            <TownView
              town={TOWN}
              hourOfDay={hourOfDay}
              occupant={playerPos}
              mode={buildMode ? 'cutaway' : cutaway}
              onVenuePointerOver={
                created && !buildMode && !buyMode ? () => setCursor('action') : undefined
              }
              onVenueClick={
                created && !buildMode && !buyMode
                  ? (venue, e) => {
                      e.stopPropagation()
                      if (e.delta > 5) return
                      openVenueMenu(venue.id, e.nativeEvent.clientX, e.nativeEvent.clientY)
                    }
                  : undefined
              }
            />
            {buildSnapshot && (
              <MemoBuildView
                snapshot={buildSnapshot}
                cutaway={buildMode ? 'cutaway' : cutaway}
                activeFloor={activeFloor}
                roof={roofStyle}
                onWallClick={buildMode ? wallClicked : undefined}
                onStairClick={buildMode ? stairClicked : undefined}
                onSlabClick={buildMode ? undefined : slabClicked}
              />
            )}
            {buildSnapshot && <InteriorLights snapshot={buildSnapshot} hourOfDay={hourOfDay} />}
            <Emergencies scenes={emergencies} />
            <ObjectsView />
            <GroundClickCatcher />
            {duty?.target && (
              <Beacon
                x={duty.target.x}
                z={duty.target.z}
                // the objective marker is itself a walk-here target, so a shift
                // never stalls because the destination was awkward to click
                onPointerOver={() => setCursor('walk')}
                onClick={(e) => {
                  if (e.delta > 5) return
                  e.stopPropagation()
                  clickGround(
                    duty.target!.x,
                    duty.target!.z,
                    0,
                    e.nativeEvent.clientX,
                    e.nativeEvent.clientY,
                  )
                }}
              />
            )}
            {buildMode && <BuildController />}
            {buyMode && selectedBuyItem && <BuyController />}
            {created && <SimsView />}
          </LotScene>
          {/* The colour grade is not what costs: measured town-wide at a pinned
              dpr, the whole chain minus AO is 2-5 ms of a ~12 ms frame and the
              AO pass alone is another ~14. So `medium` gets the look and `high`
              gets the occlusion — which also means the automatic step-down no
              longer changes the game's palette out from under the player. */}
          {effectsOn && graphics !== 'low' && <LightingEffects ao={graphics === 'high'} />}
        </Canvas>
        <BuildBar
          buildMode={buildMode}
          tool={buildTool}
          activeFloor={activeFloor}
          maxFloor={1}
          cutaway={cutaway}
          roofStyle={roofStyle}
          wallCovering={wallCovering}
          floorFinish={floorFinish}
          onToggleBuild={toggleBuildMode}
          onSelectTool={setBuildTool}
          onFloor={changeFloor}
          onCycleCutaway={cycleCutaway}
          onCycleRoof={cycleRoof}
          onWallCovering={setWallCovering}
          onFloorFinish={setFloorFinish}
        />

        {!created && (
          <CreationScreen
            onCreate={createSim}
            slots={slots}
            onLoadSlot={(slotId) => void loadGame(slotId)}
            // the scrim owns the screen, so the one setting you might need
            // before naming a sim has to be on the scrim
            locale={locale}
            onLocale={setLocale}
          />
        )}
        <SettingsPanel
          open={settingsOpen}
          graphics={graphics}
          uiTheme={uiTheme}
          onUiTheme={setUiTheme}
          volumes={volumes}
          cameraMode={cameraMode}
          cutaway={cutaway}
          locale={locale}
          onLocale={setLocale}
          onGraphics={setGraphics}
          onVolume={setVolume}
          onCameraToggle={toggleCameraMode}
          onCycleCutaway={cycleCutaway}
        />
        {created && (
          <SaveMenu
            open={saveMenuOpen}
            slots={slots}
            onSave={(slotId) => void saveGame(slotId)}
            onLoad={(slotId) => void loadGame(slotId)}
            onDelete={(slotId) => void deleteSave(slotId)}
          />
        )}
        {gameOver && (
          <GameOverOverlay
            name={gameOver.name}
            cause={gameOver.cause}
            day={gameOver.day}
            onNewSim={startNewSim}
          />
        )}

        <NoticeBanner notice={notice} onDismiss={dismissNotice} />
        {/* Every piece of chrome that used to pin itself to an edge now lives
            in one grid. Nothing here carries a coordinate: the frame owns the
            nine slots, and two widgets in different tracks of it cannot land on
            each other however long the words in them get. See HudFrame. */}
        <HudFrame
          docked={dockOpen}
          topLeft={
            <DebugHud
              ticks={ticks}
              entityCount={runtime.simWorld.world.entityCount}
              fps={fps}
              expanded={hudExpanded}
              onToggle={toggleHud}
            />
          }
          topCenter={created ? <ActionQueueBar actions={queue} onCancel={cancelAction} /> : null}
          topRight={<ChromeToolbar />}
          midCenter={
            <>
              {duty && <DutyPanel taskLabel={duty.taskLabel} score={duty.score} />}
              {created && (
                <AlertBanner
                  alerts={emergencies.map((e) => ({
                    id: e.entity,
                    kind: e.kind,
                    progress: e.progress,
                  }))}
                  onFocus={(id) => {
                    const scene = emergencies.find((e) => e.entity === id)
                    if (scene) focusOn(scene.x, scene.z)
                  }}
                />
              )}
            </>
          }
          midRight={
            <CameraBar
              zoom={cameraZoom}
              onZoom={setCameraZoom}
              onCenter={centerOnPlayer}
              follow={cameraFollow}
              onToggleFollow={toggleCameraFollow}
              disabled={!created || playerPos === null}
            />
          }
          bottomLeft={created ? <NeedsPanel needs={needs} mood={mood} moodlets={moodlets} /> : null}
          bottomCenter={
            <TimeControls
              speed={speed}
              onSpeedChange={setSpeed}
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
          }
        />
        {created && (
          <BuyCatalog
            open={buyMode}
            items={catalogItems}
            funds={funds}
            selectedId={selectedBuyItem}
            onSelect={selectBuyItem}
          />
        )}
        {created && (
          <RelationshipPanel
            open={relPanelOpen}
            rows={relationships}
            memories={memories}
          />
        )}
        {created && (
          <SchedulePanel
            open={scheduleOpen}
            dayNames={[...WEEKDAYS]}
            today={today}
            commitments={schedule.commitments}
            conflicts={schedule.conflicts}
            freeHoursToday={schedule.freeHoursToday}
            brigadeRole={brigadeRole}
            onJoinBrigade={() => joinBrigade('fire')}
          />
        )}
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
      </div>
    </I18nProvider>
  )
}
