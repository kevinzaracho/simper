import type {
  BuildSnapshot,
  GameSpeed,
  SimAnimation,
  SimPose,
  StairData,
  WallData,
} from '@simper/core'
import { MAX_FLOOR, Position } from '@simper/core'
import {
  ART_STORAGE_KEY,
  HOME_DISTANCE,
  applyTreatment,
  currentTreatment,
  tForDistance,
} from '@simper/renderer'
import type {
  CameraCommand,
  CameraMode,
  CutawayMode,
  EmergencyView,
  RoofStyle,
} from '@simper/renderer'
import { deleteSlot, listSlots, readSlot, wasReplanned, writeSlot } from '@simper/save'
import type { SlotMeta } from '@simper/save'
import type {
  ArtStyle,
  BuildTool,
  ComposedName,
  CursorKind,
  Locale,
  GraphicsPreset,
  MemoryRow,
  MoodletInfo,
  NeedInfo,
  OrderCancellation,
  OrderRefusal,
  QueueChip,
  UiTheme,
} from '@simper/ui'
import { LOCALE_STORAGE_KEY, storedLocale, translate } from '@simper/ui'
import { create } from 'zustand'
import type { Schedule } from './schedule'
import { audio } from '@simper/audio'
import { bootScreen } from './bootScreen'
import { loadRuntime, rt } from './game'
import type { AppRuntime, SimLook } from './game'

const GRAPHICS_KEY = 'simper-graphics'
/**
 * Which enamel the HUD wears. Remembered the same way the language is, and
 * for the same reason: it is a preference about this machine and this player,
 * not part of the save, so it must survive starting a new sim.
 */
const UI_THEME_KEY = 'simper-ui-theme'

function loadUiTheme(): UiTheme {
  if (typeof localStorage === 'undefined') return 'night'
  const raw = localStorage.getItem(UI_THEME_KEY)
  return raw === 'day' || raw === 'auto' || raw === 'night' ? raw : 'night'
}

/** Nothing claims your time until you have a job or a bell to answer. */
const EMPTY_SCHEDULE: Schedule = { commitments: [], conflicts: [], freeHoursToday: 16 }

/**
 * What the loading bar says while the village is being built.
 *
 * Translated here rather than in the document, because `index.html` paints
 * before any script has run and cannot know the player's language — which is
 * why the boot screen's caption starts empty and is only ever written from
 * JavaScript. It goes through `translate(locale, …)` and not `t(…)`, so
 * `i18n.test.ts`'s source scan cannot see it; the key is an old one that has
 * been in the dictionary since the React loading screen this replaced.
 */
const BUILDING_CAPTION = 'building the neighborhood…'

/**
 * Let the browser draw the loading screen before the main thread is taken away.
 *
 * `set({ phase: 'loading' })` only *schedules* a React render; `buildRuntime`
 * then runs two synchronous WASM navmesh builds in the same task, so without
 * this the front door is still mounted — WebGL context and all — for the whole
 * six tenths of a second it is meant to be gone for. Measured before it went
 * in: 320 ms after the click, the preview canvas was still on the page.
 *
 * Two frames, because one only guarantees the next frame is scheduled. It is
 * ~32 ms against a build of 600, and it is what makes "at most one live
 * context" true at every instant rather than at every settled instant.
 */
const painted = (): Promise<void> =>
  typeof requestAnimationFrame === 'undefined'
    ? Promise.resolve()
    : new Promise((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => done()))
      })

/** The five panels that share the right-hand dock. One at a time. */
export type RightPanel = 'buy' | 'saves' | 'settings' | 'relationships' | 'schedule' | null

/**
 * Which screen the player is on. The village exists in exactly one of them.
 *
 * This used to be `ready` alone — "the runtime exists" — and the whole of the
 * app was `ready ? <Game/> : null`, so `loadRuntime()` ran from `App`'s mount
 * effect and the creation screen was a scrim *over a fully rendered village*.
 * Both halves of that were wrong: the front door waited 610-740 ms for a world
 * it does not need, and then showed it anyway behind itself.
 *
 * The five states, and who moves between them:
 *
 * | from → to | mover |
 * | --- | --- |
 * | `boot` → `menu` / `creating` | `openFrontDoor()`, from `App`'s one mount effect — the menu when there is something to continue, creation when there is not |
 * | `menu` → `creating` | `openCreation()`, the *Partida nueva* button |
 * | `creating` → `menu` | `openMainMenu()`, the *Volver* button — which only exists when there is a list to go back to |
 * | `menu` → `loading` → `playing` | `beginLoad()`, the big *Jugar* button |
 * | `creating` → `loading` → `playing` | `createSim()`, *Empezar a vivir* |
 * | `playing` → `creating` | `startNewSim()`, after a death |
 *
 * **`loading` renders nothing at all**, which is the point: `#boot` is back up
 * over the page, and the two synchronous WASM navmesh builds happen behind a
 * bar that keeps moving because it travels on the compositor. Nothing is
 * mounted during that transition, so the count of live WebGL contexts goes
 * 1 → 0 → 1 and never 2. That is not tidiness — `e2e/helpers.ts` waits on
 * `page.locator('canvas')`, and a second canvas alive for one frame is a
 * Playwright strict-mode violation that reads as "the page reloaded".
 *
 * `ready` survives beside this and still means only "the runtime exists". It is
 * what the two paths into `playing` await, and it is why `startNewSim` can go
 * straight back to `creating` without rebuilding a world.
 */
export type GamePhase = 'boot' | 'menu' | 'creating' | 'loading' | 'playing'

/**
 * Open a dock panel, or close it if it is the one already showing.
 *
 * Turning buy mode off alongside it is not tidiness: `buyMode` keeps the
 * placement cursor and `BuyController` alive, so leaving it on while its
 * catalogue is hidden behind the settings panel means a ghost the player is
 * still dropping furniture with and no list to pick from.
 */
function openDock(state: { rightPanel: RightPanel }, panel: Exclude<RightPanel, null | 'buy'>) {
  const open = state.rightPanel === panel
  return { rightPanel: open ? null : panel, buyMode: false } as const
}

/** Did the player ever choose a preset, or is this just the default? */
function hasStoredGraphics(): boolean {
  if (typeof localStorage === 'undefined') return false
  const raw = localStorage.getItem(GRAPHICS_KEY)
  return raw === 'low' || raw === 'medium' || raw === 'high'
}

/**
 * What a player who has never opened the settings panel gets.
 *
 * **`medium`, and the reason is startup.** The default was `high`, which meant
 * every new game began with the most expensive pass the renderer has switched
 * on for a card nobody had asked about — measured on the owner's RX 550,
 * `high` is 17 fps on the starter lot and 32-39 town-wide — and then
 * `adaptQuality` spent five seconds deciding, and stepped it down. The step is
 * a `<Canvas key>` change, so the *remedy* is tearing down and rebuilding every
 * geometry, material and shader in the village, several seconds into the first
 * thing the player ever sees. That is the whole of *"le cuesta arrancar"*: not
 * a slow build (the village assembles in 0.5 s) but a first quarter-minute
 * spent at a preset the machine could not hold, interrupted by a remount.
 *
 * It costs the player nothing to start here. Stage K measured the two presets
 * side by side at a pinned pixel ratio: the difference is the ambient-occlusion
 * pass, it is 14-20 ms of a ~13 ms frame, and town-wide it is very nearly
 * invisible — `docs/shots/g6-town-high.png` against `g6-town-medium.png` differ
 * by a vignette. `high` earns its price at an indoor zoom and nowhere else, so
 * it stays one click away in the settings panel and stops being the thing
 * everyone is handed unasked.
 */
function loadGraphics(): GraphicsPreset {
  if (typeof localStorage === 'undefined') return 'medium'
  const raw = localStorage.getItem(GRAPHICS_KEY)
  return raw === 'low' || raw === 'medium' || raw === 'high' ? raw : 'medium'
}

/**
 * Pull the translatable name out of a catalogue definition.
 *
 * Passing `def.name` alone would hand the UI "Deluxe Cloudpuff Sofa" with no
 * way back to the parts it was built from, and no way to translate it.
 */
export const composedName = (def: {
  name: string
  nameTemplate?: string
  nameParams?: Record<string, string>
}): ComposedName => ({
  name: def.name,
  nameTemplate: def.nameTemplate,
  nameParams: def.nameParams,
})

export interface MenuState {
  objectEntity: number
  /** The object's catalogue name, kept composable so it can be translated. */
  title: ComposedName
  options: Array<{
    id: string
    label: string
    params?: Record<string, string>
    drive?: boolean
    /** What the player's own sim makes of it — `simWorld.tasteToward`. */
    taste?: 'like' | 'dislike'
  }>
  x: number
  y: number
}

export interface WallDraft {
  x1: number
  z1: number
  x2: number
  z2: number
}

export interface PlacedObjectView {
  entity: number
  defId: string
  meshId: string
  tint: string | undefined
  x: number
  y: number
  z: number
  rotation: number
  inUse: boolean
  /**
   * Half the footprint's diagonal, in metres.
   *
   * The renderer culls by how many pixels a piece covers, not by how far away
   * it is, and it cannot know how big a bed is without being told. See
   * `MIN_OBJECT_PIXELS` in `views.tsx`.
   */
  radius: number
}

export interface BuyGhost {
  x: number
  z: number
  rotation: number
  valid: boolean
}

/** A placed piece being carried to a new spot, with where it came from. */
export interface MoveGhost {
  entity: number
  defId: string
  /** Where it stands right now — restored on Escape. */
  fromX: number
  fromZ: number
  fromRotation: number
  x: number
  z: number
  rotation: number
  valid: boolean
}

export interface SellMenuState {
  entity: number
  name: ComposedName
  resale: number
  x: number
  y: number
}

export interface SimView {
  entity: number
  firstName: string
  name: string
  isPlayer: boolean
  criminal: boolean
  pose: SimPose
  /**
   * What to draw: legs from one action, hands from the other.
   *
   * `pose` is kept alongside because the debug API and the E2E specs read it,
   * and because one word is the right amount of detail for a test assertion
   * even when it is not enough to animate from.
   */
  anim: SimAnimation
  /**
   * Riding in a car. Drives the *pose*, and nothing else — never visibility.
   *
   * This flag used to remove the sim from the scene entirely, which is the
   * third time a game-state flag has done that here (see `SimDriver`). What it
   * is for now is that a rider sits rather than standing in the bonnet.
   */
  driving: boolean
}

export interface GroundMenuState {
  /** Snapped, already-verified-reachable world point. */
  x: number
  y: number
  z: number
  /** Screen anchor for the popup. */
  screenX: number
  screenY: number
}

export interface SocialMenuState {
  targetEntity: number
  title: string
  options: Array<{ id: string; label: string }>
  x: number
  y: number
}

/**
 * The only bridge between the simulation world and React. SimDriver pushes
 * snapshots in; UI reads state and dispatches intents back through actions.
 */
interface GameUiState {
  /** Which screen is up — see `GamePhase`, which carries the whole table. */
  phase: GamePhase
  ready: boolean
  created: boolean
  ticks: number
  fps: number
  speed: GameSpeed
  timeLabel: string
  day: number
  season: string
  hourOfDay: number
  cameraMode: CameraMode
  /** Zoom fraction, 0 = furthest out, 1 = closest in. Mirrors the rig. */
  cameraZoom: number
  cameraFollow: boolean
  /** One-shot order for the rig (zoom stop / recentre); seq-stamped. */
  cameraCommand: CameraCommand | null
  /** Player's ground position, refreshed on the 0.15 s sync. */
  playerPos: { x: number; z: number } | null
  cursor: CursorKind
  hudExpanded: boolean
  needs: NeedInfo[]
  mood: number
  moodlets: MoodletInfo[]
  /** The player's own traits — one taste, one temper. Dealt at spawn. */
  traits: string[]
  queue: QueueChip[]
  playerPose: SimPose
  menu: MenuState | null

  buildMode: boolean
  buildTool: BuildTool
  activeFloor: number
  cutaway: CutawayMode
  roofStyle: RoofStyle
  wallCovering: string
  floorFinish: string
  buildSnapshot: BuildSnapshot | null
  wallDraft: WallDraft | null

  buyMode: boolean
  funds: number
  placedObjects: PlacedObjectView[]
  selectedBuyItem: string | null
  buyRotation: number
  buyGhost: BuyGhost | null
  sellMenu: SellMenuState | null
  /**
   * A piece lifted for repositioning: it stays where it is until you click.
   *
   * Buy mode could only sell. Moving something meant selling it at a loss and
   * buying another, which is not what anybody means by "move the sofa".
   */
  moveGhost: MoveGhost | null

  sims: SimView[]
  socialMenu: SocialMenuState | null
  /**
   * Which of the five right-hand panels is showing. One at a time, always.
   *
   * They were five independent booleans and they all anchored to the same
   * corner, so opening the agenda drew it straight on top of the relationships
   * list and neither toggle closed the other. GOTCHAS had said "if you add
   * another top-right panel, extend the exclusivity" since the save and
   * settings panels first collided; three panels were added after that and
   * none of them did. A single value cannot be got wrong the same way.
   *
   * `buy` is a mirror, not the truth: `buyMode` also drives `BuyController`,
   * the placement cursor and the ghost, so it stays authoritative and this
   * follows it.
   */
  rightPanel: RightPanel
  relationships: Array<{ name: string; friendship: number; romance: number }>
  memories: MemoryRow[]
  billPending: number
  jobLabel: string | null
  /** The player's week, worked out from their career and their bedtime. */
  schedule: Schedule
  /** Which volunteer list the player is on, if any. */
  brigadeRole: 'fire' | 'medical' | null
  /** Weekday index today, matched against a career's `workDays`. */
  today: number
  /** Live incidents, for the scene markers and the alert banner. */
  emergencies: EmergencyView[]
  /**
   * The buildings somebody is standing in, by id — which windows are lit after
   * dark. Not a filter: a building nobody is in is still drawn, it is just
   * dark. See `occupancy.ts`.
   */
  occupancy: string[]
  weather: { kind: string; intensity: number; snowCover: number; wetness: number; airTemp: number }
  duty: { taskLabel: string; score: number; target: { x: number; z: number } | null } | null
  gameOver: { name: string; cause: string; day: number } | null
  slots: SlotMeta[]
  /**
   * Which saved life the menu's *Jugar* button would start.
   *
   * The store is the only thing that answers this. `MainMenu.onPlay` takes no
   * argument and the button is *disabled* while this is `null`, rather than the
   * menu falling back to drawing the first row as armed — a display-only
   * fallback is a second answer to a question this already answers, and the two
   * disagree the moment somebody deletes a slot. So this is seeded, and
   * re-seeded, in exactly one place: `refreshSlots`.
   */
  selectedSlot: string | null
  graphics: GraphicsPreset
  /** Which of the four art treatments the village is wearing. */
  artStyle: ArtStyle
  /** night / day / follow the operating system. */
  uiTheme: UiTheme
  locale: Locale
  volumes: { master: number; sfx: number; ambience: number }

  setReady: () => void
  toggleSettings: () => void
  setGraphics: (preset: GraphicsPreset) => void
  setArtStyle: (style: ArtStyle) => void
  /** Auto quality: drop one step. Returns false if it declined to. */
  downgradeGraphics: () => boolean
  /** Turn the automatic step-down off for good (software GL). */
  disableAdaptiveQuality: () => void
  /** Whether the frame rate is allowed to change the preset at all. */
  adaptiveQuality: boolean
  /** The player picked a preset themselves, so leave it alone. */
  graphicsChosen: boolean
  setLocale: (locale: Locale) => void
  setUiTheme: (theme: UiTheme) => void
  setVolume: (channel: 'master' | 'sfx' | 'ambience', value: number) => void
  /**
   * Read the saved lives and open whichever front-door screen fits.
   *
   * `App` calls this once, on mount, and it is the only thing that leaves
   * `boot`. It deliberately does **not** touch `loadRuntime()`: reading
   * IndexedDB is milliseconds, building the village is 610-740 ms, and the
   * whole point of this stage is that the menu does not pay for a world the
   * player may be about to load over anyway.
   */
  openFrontDoor: () => Promise<void>
  /**
   * Back to the list of saved lives.
   *
   * `openMainMenu` and not `openMenu` because `openMenu(menu: MenuState)` has
   * meant "pop up the interaction menu at these coordinates" since the first
   * right-click, and two things called the same name in one store is how a
   * screen ends up opening a context menu.
   */
  openMainMenu: () => void
  openCreation: () => void
  selectSlot: (slotId: string) => void
  /**
   * Build the world, then start a brand-new life in it.
   *
   * Asynchronous now, and that is the change: it used to call `rt()` outright,
   * which throws unless something else has already awaited `loadRuntime()`.
   * Nothing has, any more.
   */
  createSim: (firstName: string, lastName: string, look?: SimLook) => Promise<void>
  /** Build the world, then load `selectedSlot` into it. The *Jugar* button. */
  beginLoad: () => Promise<void>
  startNewSim: () => void
  toggleSaveMenu: () => void
  refreshSlots: () => Promise<void>
  saveGame: (slotId: string) => Promise<void>
  /** A one-off message after loading, e.g. the town was replanned. */
  notice: 'replanned' | null
  dismissNotice: () => void
  /**
   * The last order of the player's the game could not carry out.
   *
   * One at a time, newest wins: a refusal is a reply to something the player
   * just did, and a stack of them is a log nobody reads. It expires on its own
   * because it is a reply and not a task — see `reportRefusal`.
   */
  refusal: OrderRefusal | null
  /** Called from the sim's own `actionFailed`, for player-sourced actions. */
  reportRefusal: (what: string, name: string | undefined, reason: string) => void
  dismissRefusal: () => void
  /**
   * Orders of the player's that something else took away.
   *
   * Its own slot rather than sharing `refusal`: the two are different news and
   * can land in the same second — an ambulance call empties the queue *and*
   * the order you gave a moment later is refused — and one slot would drop
   * whichever arrived first.
   */
  cancellation: OrderCancellation | null
  /** Called from the sim's own `ordersCancelled`, for the played sim. */
  reportCancellation: (count: number, reason: string) => void
  dismissCancellation: () => void
  loadGame: (slotId: string) => Promise<boolean>
  deleteSave: (slotId: string) => Promise<void>
  toggleHud: () => void
  setSpeed: (speed: GameSpeed) => void
  toggleCameraMode: () => void
  /** Slider/buttons → rig. */
  setCameraZoom: (t: number) => void
  /** Rig → slider, after wheel or mode change. Never issues a command. */
  reportCameraZoom: (t: number) => void
  centerOnPlayer: () => void
  /** Point the camera at an arbitrary spot — an incident, usually. */
  focusOn: (x: number, z: number) => void
  toggleCameraFollow: () => void
  setCursor: (cursor: CursorKind) => void
  /** Ground hover: shows the go-here cursor, or not-allowed off the navmesh. */
  hoverGround: (x: number, z: number) => void
  openMenu: (menu: MenuState) => void
  openVenueMenu: (venueId: string, x: number, y: number) => void
  closeMenu: () => void
  pickInteraction: (interactionId: string) => void
  groceries: number
  cancelAction: (id: number) => void
  /**
   * A ground click no longer walks the sim outright — it opens a small menu,
   * so moving is confirmed like every other action instead of being the one
   * command that fires on a stray click.
   */
  clickGround: (x: number, z: number, y?: number, screenX?: number, screenY?: number) => void
  groundMenu: GroundMenuState | null
  closeGroundMenu: () => void
  pickGroundOption: (optionId: string) => void

  toggleBuildMode: () => void
  setBuildTool: (tool: BuildTool) => void
  changeFloor: (delta: 1 | -1) => void
  cycleCutaway: () => void
  cycleRoof: () => void
  setWallCovering: (id: string) => void
  setFloorFinish: (id: string) => void

  toggleBuyMode: () => void
  selectBuyItem: (id: string | null) => void
  rotateBuy: () => void
  moveBuyGhost: (x: number, z: number) => void
  placeBuy: () => void
  openSellMenu: (entity: number, x: number, y: number) => void
  closeSellMenu: () => void
  startMoving: () => void
  moveMoveGhost: (x: number, z: number) => void
  rotateMove: () => void
  confirmMove: () => void
  cancelMove: () => void
  confirmSell: () => void

  openSocialMenu: (targetEntity: number, x: number, y: number) => void
  closeSocialMenu: () => void
  pickSocial: (socialId: string) => void
  toggleRelPanel: () => void
  toggleSchedule: () => void
  /** Put the player on a volunteer list. Their day job is unaffected. */
  joinBrigade: (role: 'fire' | 'medical') => void
  setWallDraft: (draft: WallDraft | null) => void
  commitDraft: () => void
  buildClickAt: (x: number, z: number) => void
  wallClicked: (wall: WallData) => void
  stairClicked: (stair: StairData) => void
}

/** Monotonic stamp so the rig applies each camera order exactly once. */
let cameraSeq = 0

/** Monotonic stamp so a refusal only ever clears the message it wrote. */
let refusalSeq = 0

/** The same, for the cancellation slot. */
let cancellationSeq = 0

/**
 * How long a refusal stays on screen.
 *
 * Long enough to read a sentence twice at a glance, short enough that it is
 * gone before the player wonders whether it is waiting for them.
 */
const REFUSAL_SECONDS = 8

/** Cheap rate limit for the hover reachability query. */
const HOVER_QUERY_MS = 55
let lastHoverQuery = 0

/**
 * How far a click may sit from the navmesh and still count as "there".
 * Beyond this the point is off-limits: recast would otherwise snap a click on
 * the far riverbank to the nearest pavement and send the sim somewhere else.
 */
const REACHABLE_SNAP = 3

/**
 * How much floor a body needs around it to be standing on floor at all.
 *
 * The same number the idle wander rejects a destination at
 * (`SimWorld.WANDER_CLEARANCE`), and for the same reason: recast erodes one
 * cell around every obstacle, so a point this close to a footprint has no
 * polygon under it even when the roof of the furniture does.
 */
const FURNITURE_CLEARANCE = 0.35

/** Where to look for real floor when a click lands on a bed: rings, then angles. */
const SLIDE_RINGS = [0.6, 1.1, 1.6, 2.2]
const SLIDE_ANGLES = 12

/**
 * Nearest walkable point to (x, z), or null when the sim genuinely can't get
 * there.
 *
 * Proximity alone is not enough, and this is the *second* thing that fact
 * broke. Nav obstacles are built as solid boxes, so recast happily generates
 * walkable polygons on TOP of them — the surface of the lake, the river, every
 * roof in town, **and the roof of every bed, table and saw bench in the
 * village**. `closestPoint` snaps onto those islands with ~0 lateral error and
 * `findPath` routes to them happily, so nothing in the navmesh's answer is
 * wrong; the question is.
 *
 * The lake half was fixed by asking `findPath` — the water is an island, so
 * there is no route to it. The furniture half is not: a bed stands in a room
 * with a door, so the path is perfectly real and it ends with the sim standing
 * on the mattress. That is what the owner reported, in those words: *"se para
 * donde está la cama, fue solo con Ir acá y quedó parado atravesando la cama"*.
 * Measured on the furnished town mesh over 900 sim-minutes, one in eighteen
 * autonomy destinations landed within a body's width of a footprint, so a
 * player aiming a click by eye finds it in one session.
 *
 * `SimWorld.insideFurniture` is the question, against `liveNavObstacles`' own
 * rule, because those are the boxes recast is given. A click that lands on
 * furniture slides to the nearest floor around it rather than being refused:
 * the player aimed at a place, and "a step to the side of the bed" is what they
 * meant. Only when there is no floor within about two metres is it refused, and
 * then the cursor has already said so.
 */
function reachablePoint(x: number, z: number, y = 0): { x: number; y?: number; z: number } | null {
  const runtime = rt()
  const snapped = runtime.nav.closestPoint({ x, z, y })
  if (!snapped) return null
  if (Math.hypot(snapped.x - x, snapped.z - z) > REACHABLE_SNAP) return null
  const standing = clearOfFurniture(snapped, y)
  if (!standing) return null
  if (runtime.player === null) return standing
  const pos = runtime.simWorld.world.getComponent(runtime.player, Position)
  if (!pos) return standing
  return runtime.nav.findPath({ x: pos.x, y: pos.y, z: pos.z }, standing) ? standing : null
}

/** `point` itself if it is real floor, else the nearest floor around it. */
function clearOfFurniture(
  point: { x: number; y?: number; z: number },
  y: number,
): { x: number; y?: number; z: number } | null {
  const runtime = rt()
  if (!runtime.simWorld.insideFurniture(point, FURNITURE_CLEARANCE)) return point
  for (const radius of SLIDE_RINGS) {
    for (let i = 0; i < SLIDE_ANGLES; i++) {
      const angle = (i / SLIDE_ANGLES) * Math.PI * 2
      const candidate = {
        x: point.x + Math.cos(angle) * radius,
        z: point.z + Math.sin(angle) * radius,
        y: point.y ?? y,
      }
      if (runtime.simWorld.insideFurniture(candidate, FURNITURE_CLEARANCE)) continue
      // …and it has to be on the mesh, not merely off the furniture: the far
      // side of a wall is beautifully clear of every bed in the room
      const onMesh = runtime.nav.closestPoint(candidate)
      if (!onMesh) continue
      if (Math.hypot(onMesh.x - candidate.x, onMesh.z - candidate.z) > 0.5) continue
      if (runtime.simWorld.insideFurniture(onMesh, FURNITURE_CLEARANCE)) continue
      return onMesh
    }
  }
  return null
}

function afterBuildEdit(set: (partial: Partial<GameUiState>) => void, buildMode: boolean): void {
  const runtime = rt()
  // While build mode is open the sim is paused, so the navmesh can wait: the
  // synchronous WASM rebuild would freeze the main thread mid-drag otherwise.
  if (!buildMode) runtime.scheduleNavRebuild()
  set({ buildSnapshot: runtime.build.snapshot() })
}

/**
 * The village, built if it is not built yet, and the store told about it.
 *
 * Both ways into `playing` go through here, because both used to call `rt()`
 * synchronously and `rt()` throws before the runtime exists. It is idempotent:
 * `loadRuntime` memoises, so a second caller awaits the same promise, and the
 * `ready` guard means the build snapshot is taken once rather than on every
 * load.
 */
async function ensureRuntime(
  set: (partial: Partial<GameUiState>) => void,
  ready: boolean,
): Promise<AppRuntime> {
  const runtime = await loadRuntime()
  if (!ready) set({ ready: true, buildSnapshot: runtime.build.snapshot() })
  return runtime
}

export const useGameStore = create<GameUiState>()((set, get) => ({
  phase: 'boot',
  ready: false,
  created: false,
  ticks: 0,
  fps: 0,
  speed: 1,
  timeLabel: '08:00',
  day: 1,
  season: 'spring',
  hourOfDay: 8,
  cameraMode: 'perspective',
  // The rig's own default distance, not a second copy of it. This used to read
  // `Math.hypot(16, 13, 16)` — the old `<PerspectiveCamera position>` literal,
  // measured from the origin rather than from the orbit target, so the store
  // and the camera disagreed by 26 cm from the first frame of every session.
  cameraZoom: tForDistance(HOME_DISTANCE),
  cameraFollow: false,
  cameraCommand: null,
  playerPos: null,
  cursor: 'default',
  hudExpanded: false,
  needs: [],
  mood: 50,
  moodlets: [],
  traits: [],
  queue: [],
  playerPose: 'idle',
  menu: null,

  buildMode: false,
  buildTool: 'wall',
  activeFloor: 0,
  cutaway: 'cutaway',
  roofStyle: 'gable',
  wallCovering: 'plaster',
  floorFinish: 'wood',
  buildSnapshot: null,
  wallDraft: null,

  buyMode: false,
  funds: 0,
  placedObjects: [],
  selectedBuyItem: null,
  buyRotation: 0,
  buyGhost: null,
  moveGhost: null,
  sellMenu: null,

  sims: [],
  groundMenu: null,
  socialMenu: null,
  rightPanel: null,
  relationships: [],
  memories: [],
  billPending: 0,
  jobLabel: null,
  schedule: EMPTY_SCHEDULE,
  brigadeRole: null,
  today: 0,
  gameOver: null,
  slots: [],
  selectedSlot: null,
  graphics: loadGraphics(),
  // Not a second read of localStorage: the renderer resolved this at import
  // (`?art=` beats the stored choice beats the default) and a second reader
  // would be a second copy of the fact, free to disagree with the picture.
  artStyle: currentTreatment(),
  uiTheme: loadUiTheme(),
  graphicsChosen: hasStoredGraphics(),
  adaptiveQuality: true,
  locale: storedLocale(),
  volumes: audio.settings,
  emergencies: [],
  occupancy: [],
  notice: null,
  refusal: null,
  cancellation: null,
  weather: { kind: 'clear', intensity: 0, snowCover: 0, wetness: 0, airTemp: 18 },
  groceries: 0,
  duty: null,

  setReady: () => set({ ready: true, buildSnapshot: rt().build.snapshot() }),
  openFrontDoor: async () => {
    await get().refreshSlots()
    // A first-ever boot has nothing to continue, so it goes where the owner
    // asked: *"solamente crear si no hay ninguno"*. Everybody else lands on the
    // list. There is always something to continue after one session, because
    // `SimDriver` writes an `autosave` on its first sync.
    set({ phase: get().slots.length > 0 ? 'menu' : 'creating' })
  },
  openMainMenu: () => set({ phase: 'menu' }),
  openCreation: () => set({ phase: 'creating' }),
  selectSlot: (slotId) => set({ selectedSlot: slotId }),
  createSim: async (firstName, lastName, look) => {
    if (get().phase === 'loading') return
    set({ phase: 'loading' })
    // The bar comes back, and this is the moment it was kept alive for: what
    // follows is the 610-740 ms world build and then the ~0.7-1.0 s first
    // Canvas mount. `SimDriver` takes it away on the first frame it has
    // actually drawn — see the comment there for why not on the React commit.
    bootScreen.show(translate(get().locale, BUILDING_CAPTION))
    await painted()
    const runtime = await ensureRuntime(set, get().ready)
    runtime.startSim(firstName, lastName, look)
    set({ created: true, phase: 'playing' })
  },
  beginLoad: async () => {
    const slotId = get().selectedSlot
    if (slotId === null || get().phase === 'loading') return
    set({ phase: 'loading' })
    bootScreen.show(translate(get().locale, BUILDING_CAPTION))
    await painted()
    const ok = await get().loadGame(slotId)
    // A slot that has gone missing between the list being drawn and the button
    // being pressed puts the player back on the list, with the bar taken away
    // — never on a loading screen that will never end.
    if (!ok) {
      bootScreen.hide()
      set({ phase: 'menu' })
      return
    }
    set({ phase: 'playing' })
  },
  // The town persists — only the household starts over with a fresh sim.
  startNewSim: () => {
    const runtime = rt()
    runtime.player = null
    runtime.simWorld.clearGameOver()
    set({
      gameOver: null,
      created: false,
      // Straight back to the creation screen rather than out to the menu: the
      // player has just watched somebody die and is making their replacement,
      // and offering them a list of other lives at that moment is answering a
      // question they did not ask. The world is already built, so this costs
      // nothing but a Canvas unmount.
      phase: 'creating',
      needs: [],
      queue: [],
      moodlets: [],
      traits: [],
      menu: null,
      groundMenu: null,
      socialMenu: null,
      duty: null,
      jobLabel: null,
      schedule: EMPTY_SCHEDULE,
      brigadeRole: null,
    })
  },
  toggleSettings: () => set((s) => openDock(s, 'settings')),
  setGraphics: (preset) => {
    try {
      localStorage.setItem(GRAPHICS_KEY, preset)
    } catch {
      /* private mode */
    }
    set({ graphics: preset, graphicsChosen: true })
  },
  /**
   * Repaint the whole village in another look.
   *
   * Like the graphics preset, this rides the `<Canvas key>`: the scene is torn
   * down and rebuilt, so every material and every merged geometry is made
   * again — which is the only way half a treatment that lives in *vertices*
   * can change at all. Stage H's `lastView` snapshot is what keeps the camera
   * exactly where the player left it across that remount.
   *
   * **The ordering is load-bearing.** `applyTreatment` has to run before
   * `set()`, because `set()` is what schedules the remount and the remount's
   * render must already see the new tokens. Reversed, the village would be
   * rebuilt in the old look and then never rebuilt again.
   *
   * A reload would have sidestepped the cache work entirely and was rejected
   * for one reason: a reload puts the player back on the character-creation
   * screen and costs them up to four sim-hours of autosave. That is not a
   * price to charge for a cosmetic setting.
   */
  setArtStyle: (style) => {
    if (get().artStyle === style) return
    try {
      localStorage.setItem(ART_STORAGE_KEY, style)
    } catch {
      /* private mode */
    }
    applyTreatment(style)
    set({ artStyle: style })
  },
  /**
   * Step the quality down one notch because the machine cannot hold a frame
   * rate — see `useAdaptiveQuality`.
   *
   * Deliberately *not* remembered in localStorage and deliberately refused
   * once the player has picked a preset themselves: an automatic downgrade is
   * this session's opinion about this machine, not a setting, and silently
   * overwriting somebody's explicit choice is worse than a slow frame.
   */
  disableAdaptiveQuality: () => set({ adaptiveQuality: false }),
  downgradeGraphics: () => {
    const { graphics, graphicsChosen, adaptiveQuality } = get()
    if (!adaptiveQuality || graphicsChosen || graphics === 'low') return false
    set({ graphics: graphics === 'high' ? 'medium' : 'low' })
    return true
  },
  setUiTheme: (theme) => {
    try {
      localStorage.setItem(UI_THEME_KEY, theme)
    } catch {
      /* private mode */
    }
    set({ uiTheme: theme })
  },
  setLocale: (locale) => {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale)
    } catch {
      /* private mode */
    }
    set({ locale })
  },
  setVolume: (channel, value) => {
    audio.setVolume(channel, value)
    set({ volumes: audio.settings })
  },
  toggleSaveMenu: () => set((s) => openDock(s, 'saves')),
  /**
   * Re-read the saved lives, and keep the menu's armed row honest.
   *
   * The selection is reconciled **here and nowhere else**, so there is one
   * answer to "which life does Jugar start". Keep the current row if it still
   * exists; otherwise arm the first one, or nothing when the list is empty.
   * That is what seeds the button on the very first read — without it the big
   * button the owner asked for would be disabled the moment the menu opened —
   * and it is what stops it pointing at a slot the player has just deleted.
   */
  refreshSlots: async () => {
    const slots = await listSlots()
    const current = get().selectedSlot
    const kept = slots.some((s) => s.slotId === current) ? current : (slots[0]?.slotId ?? null)
    set({ slots, selectedSlot: kept })
  },
  saveGame: async (slotId) => {
    await writeSlot(rt().captureSlot(slotId))
    await get().refreshSlots()
  },
  loadGame: async (slotId) => {
    // `beginLoad` reaches this with no runtime at all; the in-game save panel
    // reaches it with one. Awaiting the build covers both, and costs the second
    // caller nothing — `loadRuntime` hands back the promise it already kept.
    const runtime = await ensureRuntime(set, get().ready)
    const record = await readSlot(slotId)
    if (!record) return false
    // A save from before the town was replanned brings the sim across and
    // leaves the old geometry behind. Say so: a world that quietly rearranges
    // itself under a returning player is worse than one that explains itself.
    const replanned = wasReplanned(record.save)
    runtime.applySlot(record)
    set({
      created: runtime.player !== null,
      gameOver: null,
      rightPanel: null,
      buyMode: false,
      menu: null,
      groundMenu: null,
      socialMenu: null,
      sellMenu: null,
      buildSnapshot: runtime.build.snapshot(),
      notice: replanned ? 'replanned' : null,
    })
    return true
  },
  dismissNotice: () => set({ notice: null }),
  /**
   * Say it out loud, once, and take it away again.
   *
   * `actionFailed` has existed since the first action queue and the only thing
   * that ever listened to it was a dev-only ring buffer. So an order the player
   * gave — accepted by the interface, drawn as a chip — could be discarded by
   * `startAction` on `no-path` or `in-use` and the whole game's answer was to
   * log a line into `window.__simperEvents`. An autonomous sim changing its
   * mind is the game working; a player's instruction evaporating is the game
   * lying about what it accepted.
   *
   * It clears itself after `REFUSAL_SECONDS` because it is a reply, not a task:
   * a banner that has to be dismissed turns every refusal into a second chore.
   * The ✕ is there for anyone who wants it gone sooner.
   */
  reportRefusal: (what, name, reason) => {
    const id = ++refusalSeq
    audio.play('deny')
    set({ refusal: { id, what, ...(name === undefined ? {} : { name }), reason } })
    setTimeout(() => {
      if (get().refusal?.id === id) set({ refusal: null })
    }, REFUSAL_SECONDS * 1000)
  },
  dismissRefusal: () => set({ refusal: null }),
  /**
   * Orders taken away rather than refused — see `connectCancellations`.
   *
   * Same shape and same lifetime as a refusal, and deliberately **no `deny`
   * cue**: the sound is the answer to something the player just did, and a
   * shift starting is not. A chime for every workday morning is how a cue
   * stops meaning anything.
   */
  reportCancellation: (count, reason) => {
    const id = ++cancellationSeq
    set({ cancellation: { id, count, reason } })
    setTimeout(() => {
      if (get().cancellation?.id === id) set({ cancellation: null })
    }, REFUSAL_SECONDS * 1000)
  },
  dismissCancellation: () => set({ cancellation: null }),
  deleteSave: async (slotId) => {
    await deleteSlot(slotId)
    await get().refreshSlots()
  },
  toggleHud: () => set((s) => ({ hudExpanded: !s.hudExpanded })),
  setSpeed: (speed) => {
    rt().loop.speed = speed
    set({ speed })
  },
  toggleCameraMode: () =>
    set((s) => ({ cameraMode: s.cameraMode === 'perspective' ? 'orthographic' : 'perspective' })),
  setCameraZoom: (t) => {
    const clamped = t < 0 ? 0 : t > 1 ? 1 : t
    set({ cameraZoom: clamped, cameraCommand: { seq: ++cameraSeq, kind: 'zoom', t: clamped } })
  },
  reportCameraZoom: (t) => set({ cameraZoom: t }),
  centerOnPlayer: () => {
    const pos = get().playerPos
    if (!pos) return
    set({ cameraCommand: { seq: ++cameraSeq, kind: 'center', x: pos.x, z: pos.z } })
  },
  focusOn: (x, z) => {
    // jumping to an incident means leaving the sim, so the follow lock has to
    // let go — otherwise the camera snaps straight back on the next sync
    set({ cameraFollow: false, cameraCommand: { seq: ++cameraSeq, kind: 'center', x, z } })
  },
  toggleCameraFollow: () =>
    set((s) => {
      const cameraFollow = !s.cameraFollow
      // turning it on should snap to the sim immediately, not creep over
      if (!cameraFollow || !s.playerPos) return { cameraFollow }
      return {
        cameraFollow,
        cameraCommand: {
          seq: ++cameraSeq,
          kind: 'center' as const,
          x: s.playerPos.x,
          z: s.playerPos.z,
        },
      }
    }),
  setCursor: (cursor) => set((s) => (s.cursor === cursor ? {} : { cursor })),
  hoverGround: (x, z) => {
    const { created, buildMode, buyMode } = get()
    if (!created || buildMode || buyMode) return
    // reachability runs a real path query, so rate-limit it on top of the
    // caller's distance throttle: a fast mouse sweep would otherwise fire
    // dozens of recast queries a second
    const now = performance.now()
    if (now - lastHoverQuery < HOVER_QUERY_MS) return
    lastHoverQuery = now
    const next: CursorKind = reachablePoint(x, z) ? 'walk' : 'blocked'
    set((s) => (s.cursor === next ? {} : { cursor: next }))
  },
  openMenu: (menu) => set({ menu }),
  closeMenu: () => set({ menu: null }),
  pickInteraction: (interactionId) => {
    const { menu } = get()
    const runtime = rt()
    if (!menu || runtime.player === null) return
    const option = menu.options.find((o) => o.id === interactionId)
    runtime.simWorld.queueInteraction(
      runtime.player,
      menu.objectEntity,
      interactionId.replace(/^drive:/, ''),
      'player',
      {
        drive: option?.drive ?? false,
      },
    )
    audio.uiClick()
    set({ menu: null })
  },
  openVenueMenu: (venueId, x, y) => {
    const runtime = rt()
    if (runtime.player === null) return
    const entity = runtime.venueEntities.get(venueId)
    const def = runtime.simWorld.getDefinition(venueId)
    if (entity === undefined || !def) return
    const hasCar = runtime.simWorld.findCar() !== null
    const player = runtime.player
    const options = def.interactions.flatMap((i) => {
      // Only on the walking row: the taste is about the thing you go and do,
      // not about how you get there, and marking both would double every hint.
      const taste = runtime.simWorld.tasteToward(player, i.id) ?? undefined
      const walk = { id: i.id, label: i.label, taste }
      return hasCar
        ? [
            walk,
            {
              id: `drive:${i.id}`,
              label: '🚗 Drive: {what}',
              params: { what: i.label },
              drive: true,
            },
          ]
        : [walk]
    })
    set({
      menu: { objectEntity: entity, title: composedName(def), options, x, y },
      socialMenu: null,
    })
  },
  cancelAction: (id) => {
    const runtime = rt()
    if (runtime.player === null) return
    runtime.simWorld.cancelAction(runtime.player, id)
  },
  clickGround: (x, z, y = 0, screenX = 0, screenY = 0) => {
    const runtime = rt()
    // any open popup: this click is "dismiss", not "open another"
    if (get().menu || get().groundMenu || get().socialMenu || get().sellMenu) {
      set({ menu: null, groundMenu: null, socialMenu: null, sellMenu: null })
      return
    }
    if (get().buildMode || runtime.player === null) return
    // out-of-bounds clicks are refused outright rather than snapped halfway
    // across town — the cursor already told the player this spot was off-limits
    const snapped = reachablePoint(x, z, y)
    if (!snapped) {
      // The cursor already said `blocked`, but a click that opens nothing and
      // makes no sound is indistinguishable from a click the game missed.
      audio.play('deny')
      return
    }
    set({
      groundMenu: { x: snapped.x, y: snapped.y ?? y, z: snapped.z, screenX, screenY },
    })
  },
  closeGroundMenu: () => set({ groundMenu: null }),
  pickGroundOption: (optionId) => {
    const target = get().groundMenu
    const runtime = rt()
    if (!target) return
    if (optionId === 'go-here' && runtime.player !== null) {
      runtime.simWorld.queueGoHere(runtime.player, { x: target.x, y: target.y, z: target.z })
      audio.uiClick()
    } else if (optionId === 'look-here') {
      set({ cameraCommand: { seq: ++cameraSeq, kind: 'center', x: target.x, z: target.z } })
      audio.uiClick()
    }
    set({ groundMenu: null })
  },

  toggleBuildMode: () => {
    // entering build pauses the sim, Sims-style; leaving resumes x1
    const entering = !get().buildMode
    rt().loop.speed = entering ? 0 : 1
    if (!entering) rt().scheduleNavRebuild() // apply all build edits to routing
    set({
      buildMode: entering,
      wallDraft: null,
      menu: null,
      groundMenu: null,
      speed: entering ? 0 : 1,
    })
  },
  setBuildTool: (tool) => set({ buildTool: tool, wallDraft: null }),
  changeFloor: (delta) =>
    set((s) => ({
      activeFloor: Math.max(0, Math.min(MAX_FLOOR, s.activeFloor + delta)),
      wallDraft: null,
    })),
  cycleCutaway: () =>
    set((s) => ({
      cutaway: s.cutaway === 'full' ? 'cutaway' : s.cutaway === 'cutaway' ? 'down' : 'full',
    })),
  cycleRoof: () =>
    set((s) => ({
      roofStyle: s.roofStyle === 'gable' ? 'flat' : s.roofStyle === 'flat' ? 'none' : 'gable',
    })),
  setWallCovering: (id) => set({ wallCovering: id }),
  setFloorFinish: (id) => set({ floorFinish: id }),
  setWallDraft: (draft) => set({ wallDraft: draft }),
  commitDraft: () => {
    const { wallDraft, buildTool, activeFloor, wallCovering } = get()
    if (!wallDraft) return
    const runtime = rt()
    if (buildTool === 'wall') {
      runtime.build.addWallRun(
        wallDraft.x1,
        wallDraft.z1,
        wallDraft.x2,
        wallDraft.z2,
        activeFloor,
        wallCovering,
      )
    } else if (buildTool === 'floor') {
      const [xa, xb] =
        wallDraft.x1 <= wallDraft.x2 ? [wallDraft.x1, wallDraft.x2] : [wallDraft.x2, wallDraft.x1]
      const [za, zb] =
        wallDraft.z1 <= wallDraft.z2 ? [wallDraft.z1, wallDraft.z2] : [wallDraft.z2, wallDraft.z1]
      for (let x = xa; x < Math.max(xb, xa + 1); x++) {
        for (let z = za; z < Math.max(zb, za + 1); z++) {
          runtime.build.setTile(activeFloor, x, z, get().floorFinish)
        }
      }
    }
    set({ wallDraft: null })
    afterBuildEdit(set, get().buildMode)
  },
  buildClickAt: (x, z) => {
    const { buildTool, activeFloor } = get()
    const runtime = rt()
    const tx = Math.floor(x)
    const tz = Math.floor(z)
    if (buildTool === 'stairs') {
      runtime.build.addStairs(tx, tz, 0, activeFloor)
      afterBuildEdit(set, get().buildMode)
    } else if (buildTool === 'delete') {
      if (runtime.build.clearTile(activeFloor, tx, tz)) afterBuildEdit(set, get().buildMode)
    }
  },
  wallClicked: (wall) => {
    const { buildMode, buildTool, wallCovering } = get()
    if (!buildMode) return
    const runtime = rt()
    if (buildTool === 'door' || buildTool === 'window') {
      if (runtime.build.setOpening(wall.edge, buildTool)) afterBuildEdit(set, get().buildMode)
    } else if (buildTool === 'delete') {
      if (runtime.build.removeWall(wall.edge)) afterBuildEdit(set, get().buildMode)
    } else if (buildTool === 'wall') {
      // repaint: clicking an existing wall with the wall tool applies the covering
      if (runtime.build.setCovering(wall.edge, wallCovering)) afterBuildEdit(set, get().buildMode)
    }
  },
  stairClicked: (stair) => {
    const { buildMode, buildTool } = get()
    if (!buildMode || buildTool !== 'delete') return
    if (rt().build.removeStairs(stair.id)) afterBuildEdit(set, get().buildMode)
  },

  toggleBuyMode: () =>
    set((s) => ({
      buyMode: !s.buyMode,
      // the catalogue is a dock panel like the other four, so opening it
      // closes whatever was there — and closing buy mode empties the dock
      rightPanel: s.buyMode ? null : 'buy',
      buildMode: false,
      selectedBuyItem: null,
      buyGhost: null,
  moveGhost: null,
      sellMenu: null,
      menu: null,
      groundMenu: null,
    })),
  selectBuyItem: (id) => set({ selectedBuyItem: id, buyGhost: null }),
  // R turns the ghost there and then. It used to bump a number the ghost only
  // read on the next mouse move, so you pressed R, saw nothing, nudged the
  // mouse into the next grid cell, and only then found out how it would sit.
  rotateBuy: () =>
    set((s) => {
      const buyRotation = (s.buyRotation + 1) % 4
      if (!s.selectedBuyItem || !s.buyGhost) return { buyRotation }
      const runtime = rt()
      // a wall item takes its rotation from the wall it is snapped to
      const wallMounted = runtime.simWorld.getDefinition(s.selectedBuyItem)?.slot === 'wall'
      const rotation = wallMounted ? s.buyGhost.rotation : buyRotation
      const valid = runtime.simWorld.checkPlacement(
        s.selectedBuyItem,
        { x: s.buyGhost.x, z: s.buyGhost.z },
        rotation,
      ).ok
      return { buyRotation, buyGhost: { ...s.buyGhost, rotation, valid } }
    }),
  moveBuyGhost: (x, z) => {
    const { selectedBuyItem, buyRotation } = get()
    if (!selectedBuyItem) return
    const runtime = rt()
    const def = runtime.simWorld.getDefinition(selectedBuyItem)
    if (!def) return
    let px = Math.round(x * 2) / 2
    let pz = Math.round(z * 2) / 2
    let rotation = buyRotation
    if (def.slot === 'wall') {
      // wall items snap onto the nearest wall edge
      const zLine = Math.round(z)
      const xLine = Math.round(x)
      if (Math.abs(z - zLine) <= Math.abs(x - xLine)) {
        px = Math.floor(x) + 0.5
        pz = zLine
        rotation = 0
      } else {
        px = xLine
        pz = Math.floor(z) + 0.5
        rotation = 1
      }
    }
    const valid = runtime.simWorld.checkPlacement(selectedBuyItem, { x: px, z: pz }, rotation).ok
    set({ buyGhost: { x: px, z: pz, rotation, valid } })
  },
  placeBuy: () => {
    const { selectedBuyItem, buyGhost } = get()
    if (!selectedBuyItem || !buyGhost || !buyGhost.valid) return
    const runtime = rt()
    const result = runtime.simWorld.buyObject(
      selectedBuyItem,
      { x: buyGhost.x, z: buyGhost.z },
      buyGhost.rotation,
    )
    if (result.ok) {
      runtime.scheduleNavRebuild()
      audio.cash()
      // the till *and* the thud of the thing landing: paying and placing are
      // two events, and a purchase that only chinks never feels put down
      audio.play('place')
      set({ funds: runtime.simWorld.funds })
    } else {
      audio.play('deny')
    }
  },
  openSellMenu: (entity, x, y) => {
    // While something is in the air, a click sets it down — even a click that
    // lands on another piece. Opening a second sell popup mid-move would strand
    // the one being carried.
    if (get().moveGhost) {
      get().confirmMove()
      return
    }
    const runtime = rt()
    const data = runtime.simWorld.listObjects().find((o) => o.entity === entity)
    if (!data) return
    set({
      sellMenu: {
        entity,
        name: composedName(data.def),
        resale: runtime.simWorld.resaleFor(entity),
        x,
        y,
      },
    })
  },
  closeSellMenu: () => set({ sellMenu: null }),
  startMoving: () => {
    const { sellMenu } = get()
    if (!sellMenu) return
    const runtime = rt()
    const data = runtime.simWorld.listObjects().find((o) => o.entity === sellMenu.entity)
    if (!data) return
    set({
      sellMenu: null,
      moveGhost: {
        entity: sellMenu.entity,
        defId: data.def.id,
        fromX: data.data.position.x,
        fromZ: data.data.position.z,
        fromRotation: data.data.rotation,
        x: data.data.position.x,
        z: data.data.position.z,
        rotation: data.data.rotation,
        valid: true,
      },
    })
  },
  moveMoveGhost: (x, z) => {
    const { moveGhost } = get()
    if (!moveGhost) return
    const runtime = rt()
    let px = Math.round(x * 2) / 2
    let pz = Math.round(z * 2) / 2
    let rotation = moveGhost.rotation
    // a painting is moved along walls, the same way it was hung in the first
    // place — free-floating it half a metre off the plaster is not a move
    if (runtime.simWorld.getDefinition(moveGhost.defId)?.slot === 'wall') {
      const zLine = Math.round(z)
      const xLine = Math.round(x)
      if (Math.abs(z - zLine) <= Math.abs(x - xLine)) {
        px = Math.floor(x) + 0.5
        pz = zLine
        rotation = 0
      } else {
        px = xLine
        pz = Math.floor(z) + 0.5
        rotation = 1
      }
    }
    // itself excluded, or every piece would collide with where it already is
    const valid = runtime.simWorld.checkPlacement(
      moveGhost.defId,
      { x: px, z: pz },
      rotation,
      moveGhost.entity,
    ).ok
    set({ moveGhost: { ...moveGhost, x: px, z: pz, rotation, valid } })
  },
  rotateMove: () => {
    const { moveGhost } = get()
    if (!moveGhost) return
    // a wall item's rotation belongs to the wall, not to the player
    if (rt().simWorld.getDefinition(moveGhost.defId)?.slot === 'wall') return
    const rotation = (moveGhost.rotation + 1) % 4
    const valid = rt().simWorld.checkPlacement(
      moveGhost.defId,
      { x: moveGhost.x, z: moveGhost.z },
      rotation,
      moveGhost.entity,
    ).ok
    set({ moveGhost: { ...moveGhost, rotation, valid } })
  },
  confirmMove: () => {
    const { moveGhost } = get()
    if (!moveGhost || !moveGhost.valid) return
    const runtime = rt()
    const result = runtime.simWorld.moveObject(
      moveGhost.entity,
      { x: moveGhost.x, z: moveGhost.z },
      moveGhost.rotation,
    )
    if (result.ok) {
      runtime.scheduleNavRebuild()
      audio.play('place')
      set({ moveGhost: null })
    } else {
      // the piece stays in the air, so the sound has to be the refusal —
      // a click that does nothing and says nothing reads as a broken control
      audio.play('deny')
    }
  },
  // Escape puts it back: nothing was ever moved, so there is nothing to undo
  cancelMove: () => set({ moveGhost: null }),
  confirmSell: () => {
    const { sellMenu } = get()
    if (!sellMenu) return
    const runtime = rt()
    const result = runtime.simWorld.sellObject(sellMenu.entity)
    if (result.ok) {
      runtime.scheduleNavRebuild()
      audio.cash()
      set({ sellMenu: null, funds: runtime.simWorld.funds })
    } else {
      set({ sellMenu: null })
    }
  },

  openSocialMenu: (targetEntity, x, y) => {
    const runtime = rt()
    if (runtime.player === null) return
    const isCriminal = runtime.simWorld
      .listSims()
      .some((s) => s.entity === targetEntity && s.criminal)
    const onMyLot = (() => {
      const pos = runtime.simWorld.world.getComponent(targetEntity, Position)
      return pos !== undefined && Math.abs(pos.x) < 16 && Math.abs(pos.z) < 16
    })()
    const options = isCriminal
      ? [{ id: 'arrest', label: '🚨 Arrest!' }]
      : [
          ...runtime.simWorld
            .listSocials(runtime.player, targetEntity)
            .map((s) => ({ id: s.id, label: s.label })),
          // Who gets to use your home is your call: without an invitation a
          // neighbour can stand on the lawn but not raid the fridge or the bed.
          runtime.simWorld.isGuest(targetEntity)
            ? { id: '__show-out', label: '🚪 Ask to leave' }
            : { id: '__invite-in', label: '🏠 Invite in' },
          ...(onMyLot && !runtime.simWorld.isGuest(targetEntity)
            ? [{ id: '__shoo', label: '🙅 Off my lawn' }]
            : []),
        ]
    set({
      socialMenu: {
        targetEntity,
        title: runtime.simWorld.simName(targetEntity),
        options,
        x,
        y,
      },
      menu: null,
    })
  },
  closeSocialMenu: () => set({ socialMenu: null }),
  pickSocial: (socialId) => {
    const { socialMenu } = get()
    const runtime = rt()
    if (!socialMenu || runtime.player === null) return
    // household options are not social interactions — they change permissions
    if (socialId === '__invite-in') {
      runtime.simWorld.inviteGuest(socialMenu.targetEntity)
    } else if (socialId === '__show-out' || socialId === '__shoo') {
      runtime.simWorld.showGuestOut(socialMenu.targetEntity)
    } else {
      runtime.simWorld.queueSocial(runtime.player, socialMenu.targetEntity, socialId)
    }
    audio.uiClick()
    set({ socialMenu: null })
  },
  toggleRelPanel: () => set((s) => openDock(s, 'relationships')),
  toggleSchedule: () => set((s) => openDock(s, 'schedule')),
  joinBrigade: (role) => {
    const runtime = rt()
    if (runtime.player === null) return
    runtime.simWorld.enlistVolunteer(runtime.player, role)
    // the panel reads this on the next 0.15 s sync anyway; setting it here
    // means the button stops offering itself the moment it is pressed
    set({ brigadeRole: role })
  },
}))

/**
 * The store, reachable from a browser test.
 *
 * Buy-mode state never had a debug hook, so "R turns the ghost immediately"
 * could only be judged by eye. The E2E suite can now read the ghost's rotation
 * before and after the keypress without moving the mouse.
 */
declare global {
  interface Window {
    __simperUi?: typeof useGameStore
  }
}
if (typeof window !== 'undefined') window.__simperUi = useGameStore
