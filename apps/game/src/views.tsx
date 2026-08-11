import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { Position } from '@simper/core'
import type { SimAnimation } from '@simper/core'
import { Character, MoodHalo, ObjectMesh } from '@simper/renderer'
import { memo, useReducer, useRef } from 'react'
import * as THREE from 'three'
import { rt, simColors, simHairStyle } from './game'
import { composedName, useGameStore } from './store'

const damp = (a: number, b: number, dt: number, speed = 14) =>
  a + (b - a) * (1 - Math.exp(-speed * dt))

/** Shortest-arc angle interpolation so the sim doesn't spin the long way. */
const dampAngle = (a: number, b: number, dt: number) => {
  let diff = (b - a) % (Math.PI * 2)
  if (diff > Math.PI) diff -= Math.PI * 2
  if (diff < -Math.PI) diff += Math.PI * 2
  return a + diff * (1 - Math.exp(-12 * dt))
}

/**
 * How far a rider is lifted off the road to be sitting in the car.
 *
 * A hatchback's cabin floor is about here. Without it the driver stands on the
 * tarmac with the bonnet through their knees — which is what "the sim is drawn
 * as the car they are inside" used to mean in practice, and why nobody noticed
 * the renderer was hiding them instead.
 */
const SEAT_HEIGHT = 0.42

/**
 * A criminal's palette, as a module constant rather than a literal in the JSX.
 *
 * An object written inline is a new object on every render, and `SimView` is
 * memoised on its props — one literal in the wrong place re-renders a body and
 * its whole skeleton seven times a second for as long as somebody is wanted.
 */
const CRIMINAL_COLORS = { skin: '#d8a878', shirt: '#3a3f4a', pants: '#23262d', hair: '#1a1c20' }

/**
 * One sim, memoised on what the renderer can actually see of them.
 *
 * Every prop here is a primitive or a stable reference on purpose. The handlers
 * used to be closures built in `SimsView`'s map — new functions on every render,
 * which defeats `memo` outright — so they are built here and read the live store
 * at the moment of the click instead. A pose changing anywhere in the village
 * now re-renders the one sim it belongs to, not all fifty-two.
 */
const SimView = memo(function SimView({
  entity,
  posture,
  activity,
  carrying,
  driving,
  criminal,
  talkable,
  mood,
}: {
  entity: number
  posture: SimAnimation['posture']
  activity: SimAnimation['activity']
  carrying: SimAnimation['carrying']
  /** Riding: sit them in the car rather than running them along beside it. */
  driving: boolean
  /** Wanted: drawn in the criminal's palette rather than their own. */
  criminal: boolean
  /** Somebody the player may strike up a conversation with. */
  talkable: boolean
  /** Set only for the player's sim — draws the mood halo above their head. */
  mood?: number
}) {
  const group = useRef<THREE.Group>(null)
  const openSocialMenu = useGameStore((s) => s.openSocialMenu)
  const setCursor = useGameStore((s) => s.setCursor)

  /**
   * A face is read off the sim rather than pushed through the store, and this
   * is what makes a *change* of face reach the picture.
   *
   * The colours cannot be props: a resolved object built in `SimsView`'s `map`
   * would be a new reference on every render and would kill the `memo` that
   * protects fifty-two skeletons (`views.tsx`'s header, GOTCHAS). Reading them
   * off the ECS instead is free and stable — but nothing then tells React that
   * anything happened, and a sim repainted mid-session kept the old face until
   * something unrelated re-rendered them. Measured, with the debug setter: the
   * component said cocoa-and-blonde and the frame stayed sand-and-chestnut.
   *
   * So the frame loop watches for it, by **reference**: `Identity.appearance`
   * is replaced wholesale when somebody is repainted, and comparing one
   * pointer per sim per frame costs nothing. **Repaint by replacing the
   * object, never by mutating a field of it** — an in-place edit is invisible
   * here, on purpose, because it is also invisible to `stable()` everywhere
   * else in this app.
   */
  const [, repaint] = useReducer((n: number) => n + 1, 0)
  const shownLook = useRef(rt().simWorld.getAppearance(entity))
  const colors = criminal ? CRIMINAL_COLORS : simColors(entity)

  /**
   * Whether this rig has ever been *given* a place.
   *
   * A fresh `<group>` is at the world origin and `damp` eases from wherever
   * the object already is — so without this every resident is born in the
   * middle of the player's own lot and travels to their address with a 71 ms
   * time constant: 0.33 s to close 99% of the gap, 0.49 s to close 99.9%, on
   * every boot and on **every `<Canvas key>` remount**, i.e. every graphics
   * preset and every art style. Measured: 52 of 52 sim groups at the origin
   * before their first `useFrame`, against 0 of 677 object groups, which write
   * their transform in the JSX.
   *
   * Two things made it worse than a slide. `dampAngle` is the same bug on the
   * other axis — everyone mounts at `rotation.y = 0` and pirouettes to their
   * facing — and the tail of the slide runs at about 2.5 m/s, under
   * `TELEPORT_SPEED` and over `FULL_SPEED`, so `Character.tsx` believes they
   * are walking and plays a full walk cycle over it. They marched.
   *
   * The blend exists to smooth a fixed-timestep sim against the render clock.
   * There is nothing to smooth on the frame a body first exists.
   *
   * Three fixes that look reasonable and are wrong: passing the position as a
   * **prop** puts a per-sync quantity into props and kills the `memo` that
   * stage O measured as the entire frame budget (17.5 fps against 60.1);
   * raising the damp speed is smoothing real walking and cannot reach zero
   * anyway; and seeding `position` on the `<group>` JSX is a second copy of a
   * fact the ECS already owns.
   */
  const placed = useRef(false)

  useFrame((_, dt) => {
    const g = group.current
    if (!g) return
    const pos = rt().simWorld.world.getComponent(entity, Position)
    if (!pos) return
    const look = rt().simWorld.getAppearance(entity)
    if (look !== shownLook.current) {
      shownLook.current = look
      repaint()
    }
    // the seat lift belongs in the snap too, or a sim who was in a car when
    // the canvas remounted lands on the tarmac and then rises 42 cm
    const y = pos.y + 0.1 + (driving ? SEAT_HEIGHT : 0)
    if (!placed.current) {
      placed.current = true
      g.position.set(pos.x, y, pos.z)
      g.rotation.y = pos.facing
      return
    }
    g.position.x = damp(g.position.x, pos.x, dt)
    g.position.y = damp(g.position.y, y, dt)
    g.position.z = damp(g.position.z, pos.z, dt)
    g.rotation.y = dampAngle(g.rotation.y, pos.facing, dt)
  })

  return (
    <group
      ref={group}
      onPointerOver={talkable ? () => setCursor('social') : undefined}
      onClick={
        talkable
          ? (e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation()
              if (e.delta > 5) return
              openSocialMenu(entity, e.nativeEvent.clientX, e.nativeEvent.clientY)
            }
          : undefined
      }
    >
      <Character
        posture={driving ? 'sitting' : posture}
        activity={activity}
        carrying={carrying}
        // the entity id is the seed: stable across a reload, and enough to
        // stop fifty-two neighbours breathing on the same beat
        seed={entity}
        colors={colors}
        hairStyle={simHairStyle(entity)}
      />
      {mood !== undefined && <MoodHalo mood={mood} />}
    </group>
  )
})

/**
 * Every sim in the village: the player and the fifty-one neighbours.
 *
 * **`memo` is load-bearing, and so is the identity of `sims`.** `Game` in
 * `App.tsx` used to select `ticks`, `fps`, `timeLabel`, `hourOfDay`, `needs`
 * and eighty other things that change on every 0.15 s sync, *and* render the
 * whole scene — so without this, the clock ticking re-rendered fifty-two
 * `SimView`s and six hundred and seventy-seven objects nearly seven times a
 * second. Measured town-wide on the owner's card, the store sync was **the
 * entire frame budget** (17.5 fps with it, 60.1 with `setState` stubbed out).
 *
 * `App.tsx` is split now and this view's parent is `World`, which selects three
 * keys rather than ninety — but keep the `memo`. It is what makes the split
 * hold: `World` still redraws once a sim-minute for the sun, and fifty-two
 * skeletons must not come with it. `SimDriver` hands back the previous array
 * when nothing in it moved (`stable`); this stops a parent re-render reaching
 * in anyway.
 */
export const SimsView = memo(function SimsView() {
  const sims = useGameStore((s) => s.sims)
  const buildMode = useGameStore((s) => s.buildMode)
  const buyMode = useGameStore((s) => s.buyMode)
  const mood = useGameStore((s) => s.mood)

  return (
    <group name="sims">
      {sims.map((sim) => (
        <SimView
          key={sim.entity}
          entity={sim.entity}
          posture={sim.anim.posture}
          activity={sim.anim.activity}
          carrying={sim.anim.carrying}
          driving={sim.driving}
          talkable={!sim.isPlayer && !buildMode && !buyMode}
          mood={sim.isPlayer ? mood : undefined}
          // A face is read off the sim, not off a Map keyed on their first
          // name — which is what this used to be, and why the player's own sim
          // (who is in no roll) was passed `undefined` and every
          // player-created sim in this game's history looked the same.
          criminal={sim.criminal}
        />
      ))}
    </group>
  )
})

/**
 * All placed objects; click opens interaction or sell menus.
 *
 * Memoised for the reason `SimsView` above is, and it matters more here: this
 * is six hundred and seventy-seven `CulledObject`s, each with a mesh tree under
 * it, and furniture moves when somebody buys a sofa — not seven times a second.
 */
export const ObjectsView = memo(function ObjectsView() {
  const placedObjects = useGameStore((s) => s.placedObjects)

  return (
    <group name="objects">
      {placedObjects.map((obj) => (
        <PlacedObject
          key={obj.entity}
          entity={obj.entity}
          defId={obj.defId}
          meshId={obj.meshId}
          tint={obj.tint}
          x={obj.x}
          y={obj.y}
          z={obj.z}
          rotation={obj.rotation}
          inUse={obj.inUse}
          radius={obj.radius || DEFAULT_OBJECT_RADIUS}
        />
      ))}
    </group>
  )
})

/**
 * One placed piece: its mesh, its cull, and what happens when it is clicked.
 *
 * **Every prop is a primitive, and the handlers read the store at the moment of
 * the click rather than closing over it.** Both are the point. `ObjectsView`
 * used to build two closures per object per render, which makes `memo`
 * worthless, and it subscribed to `buyMode`, `created` and `selectedBuyItem`,
 * so entering buy mode rebuilt six hundred and seventy-seven mesh trees. Now a
 * chair being sat on re-renders the chair.
 */
const PlacedObject = memo(function PlacedObject({
  entity,
  defId,
  meshId,
  tint,
  x,
  y,
  z,
  rotation,
  inUse,
  radius,
}: {
  entity: number
  defId: string
  meshId: string
  tint: string | undefined
  x: number
  y: number
  z: number
  rotation: number
  inUse: boolean
  radius: number
}) {
  /** Only objects that actually offer something get the cog cursor. */
  const hoverCursor = () => {
    const { created, buildMode, buyMode, selectedBuyItem, setCursor } = useGameStore.getState()
    if (!created || buildMode) return
    if (buyMode) {
      setCursor(selectedBuyItem ? 'place' : 'action')
      return
    }
    const def = rt().simWorld.getDefinition(defId)
    setCursor(def && def.interactions.length > 0 ? 'action' : 'default')
  }

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    const { created, buildMode, buyMode, selectedBuyItem, openMenu, openSellMenu } =
      useGameStore.getState()
    if (!created || buildMode || e.delta > 5) return
    // while placing, clicks pass through to the placement plane behind
    if (buyMode && selectedBuyItem) return
    e.stopPropagation()
    if (buyMode) {
      openSellMenu(entity, e.nativeEvent.clientX, e.nativeEvent.clientY)
      return
    }
    const runtime = rt()
    const def = runtime.simWorld.getDefinition(defId)
    if (!def || def.interactions.length === 0) return
    const player = runtime.player
    openMenu({
      objectEntity: entity,
      title: composedName(def),
      // What your own sim makes of each one. A couch potato's television and a
      // bookish sim's bookcase have been worth `traitLike` to the scorer since
      // traits landed, and the menu said the same thing to everybody.
      options: def.interactions.map((i) => ({
        id: i.id,
        label: i.label,
        taste: (player !== null ? runtime.simWorld.tasteToward(player, i.id) : null) ?? undefined,
      })),
      x: e.nativeEvent.clientX,
      y: e.nativeEvent.clientY,
    })
  }

  return (
    <CulledObject
      x={x}
      y={y}
      z={z}
      rotation={rotation}
      radius={radius}
      onClick={handleClick}
      onPointerOver={hoverCursor}
    >
      <ObjectMesh defId={meshId} tint={tint} inUse={inUse} />
    </CulledObject>
  )
})

/**
 * How small a placed object may get on screen before it stops being drawn.
 *
 * **A cull is a level of detail, not a delete.** This was a flat radius from
 * the camera — 46 m, then 95 — and HANDOFF's F4 recorded "object meshes
 * town-wide: 733 → 0" as a victory. It is not a victory. A play-test put it
 * plainly: the postcard view of the village, the one view the owner uses to
 * look at his town, had **no cars and no furniture in it** and read as
 * abandoned. Emptying the world is a cheap way to draw it.
 *
 * A metre is not a size, which the sim stand-in already knows (`MIN_PIXELS` in
 * `Character.tsx`). What matters is how many pixels a thing covers, and that
 * depends on the object, the distance, the field of view and the window. At
 * the far zoom stop — camera 190 m out, a 900 px tall window — a parked car is
 * about 23 px across and a dining chair about 4.
 *
 * Measured town-wide, camera checked at (117.6, 92.4, 117.6), headless — and
 * beside it, how much of a furnished building survives when you stand in it,
 * counted over the four biggest ones at a 40 m focus:
 *
 * | threshold | object meshes | draw calls | frame | indoors at 40 m |
 * | --- | --- | --- | --- | --- |
 * | (the old radius) | 0 | 490 | 166 ms | everything |
 * | 16 px | 257 | 750 | 177 ms | **28/51, 36/48** |
 * | 10 px | 590 | 1,150 | 188 ms | 47/51, 46/48, 30/32, 27/28 |
 * | 6 px | 1,813 | 2,967 | 221 ms | everything |
 *
 * Sixteen was the first answer and it was wrong in the old direction: it
 * emptied half of a big room at an ordinary indoor zoom, which is the very
 * complaint that started this. Ten costs 13% of the headless frame and loses
 * nothing anyone could point at — the pieces it drops at 40 m are plates and
 * books under 40 cm across. Six buys those back for a third of the frame, at
 * a distance where a teacup is four pixels.
 */
const MIN_OBJECT_PIXELS = 10

/**
 * The radius assumed for a piece whose footprint the bridge did not carry.
 *
 * Deliberately generous: erring large means an unknown object is drawn when it
 * might not have needed to be, and the failure mode this constant guards
 * against is things disappearing.
 */
const DEFAULT_OBJECT_RADIUS = 0.6

/**
 * One vector, reused by every object's visibility test.
 *
 * Five hundred `new Vector3()` a frame is five hundred allocations a frame.
 */
const ndc = new THREE.Vector3()

/**
 * Pixels a one-metre object one metre from the camera would cover.
 *
 * Divide by distance to get the size on screen. It depends only on the window
 * height and the field of view, so it is the same answer for every one of the
 * six hundred placed objects on any given frame — memoised on those two rather
 * than costing six hundred tangents.
 */
let scaleKey = ''
let scaleValue = 900
function screenScale(state: { size: { height: number }; camera: THREE.Camera }): number {
  const fov = (state.camera as THREE.PerspectiveCamera).fov ?? 50
  const key = `${state.size.height}|${fov}`
  if (key !== scaleKey) {
    scaleValue = state.size.height / (2 * Math.tan((fov * Math.PI) / 360))
    scaleKey = key
  }
  return scaleValue
}

/**
 * One placed object, drawn only when it is close enough to make out.
 *
 * Visibility rather than unmounting, and one shared frame callback rather than
 * React state: re-rendering five hundred groups as the camera moves would cost
 * more than the draw calls it saved.
 */
function CulledObject({
  x,
  y,
  z,
  rotation,
  radius,
  onClick,
  onPointerOver,
  children,
}: {
  x: number
  y: number
  z: number
  rotation: number
  /** Half the piece's own footprint diagonal — how big it is, in metres. */
  radius: number
  onClick: (e: ThreeEvent<MouseEvent>) => void
  onPointerOver: () => void
  children: React.ReactNode
}) {
  const group = useRef<THREE.Group>(null)

  useFrame((state) => {
    const g = group.current
    if (!g) return
    const cam = state.camera.position
    const dx = cam.x - x
    const dy = cam.y - (0.1 + y)
    const dz = cam.z - z
    const distanceSq = dx * dx + dy * dy + dz * dz
    // How many pixels across this piece is from here. `pixelsPerMetre` is the
    // same answer for every object on any given frame, so it is computed once
    // per frame rather than five hundred times — see `screenScale`.
    const across = (2 * radius * screenScale(state)) / Math.sqrt(distanceSq)
    if (across < MIN_OBJECT_PIXELS) {
      if (g.visible) g.visible = false
      return
    }
    // …and then, off-screen. Size alone is the wrong shape for the job: the
    // camera sits back from what it is looking at, so at a normal indoor zoom
    // it is already ~39 m away and most of what is big enough to draw at close
    // quarters is behind you. Projecting is exact at every zoom.
    ndc.set(x, 0.1 + y, z).project(state.camera)
    const onScreen = Math.abs(ndc.x) < 1.2 && Math.abs(ndc.y) < 1.25 && ndc.z < 1
    if (g.visible !== onScreen) g.visible = onScreen
  })

  return (
    <group
      ref={group}
      position={[x, 0.1 + y, z]}
      rotation-y={(rotation * Math.PI) / 2}
      onClick={onClick}
      onPointerOver={onPointerOver}
    >
      {children}
    </group>
  )
}

/** Buy-mode ghost: follows the pointer, green/red validity ring, click places. */
export const BuyController = memo(function BuyController() {
  const selectedBuyItem = useGameStore((s) => s.selectedBuyItem)
  const buyGhost = useGameStore((s) => s.buyGhost)
  const moveBuyGhost = useGameStore((s) => s.moveBuyGhost)
  const placeBuy = useGameStore((s) => s.placeBuy)
  const moveGhost = useGameStore((s) => s.moveGhost)
  const moveMoveGhost = useGameStore((s) => s.moveMoveGhost)
  const confirmMove = useGameStore((s) => s.confirmMove)
  const def = selectedBuyItem ? rt().simWorld.getDefinition(selectedBuyItem) : null
  const movingDef = moveGhost ? rt().simWorld.getDefinition(moveGhost.defId) : null

  return (
    <>
      <mesh
        name="buy-plane"
        rotation-x={-Math.PI / 2}
        position={[0, 0.04, 0]}
        onPointerMove={(e) =>
          moveGhost ? moveMoveGhost(e.point.x, e.point.z) : moveBuyGhost(e.point.x, e.point.z)
        }
        onClick={(e) => {
          if (e.delta > 5) return
          e.stopPropagation()
          // a lifted piece is set down first; buying comes second
          if (moveGhost) confirmMove()
          else placeBuy()
        }}
      >
        <planeGeometry args={[60, 60]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {movingDef && moveGhost && (
        <group
          name="buy-ghost"
          position={[moveGhost.x, 0.1, moveGhost.z]}
          rotation-y={(moveGhost.rotation * Math.PI) / 2}
        >
          <ObjectMesh defId={movingDef.meshId ?? movingDef.id} tint={movingDef.tint} />
          <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.5, 0.75, 24]} />
            <meshBasicMaterial
              color={moveGhost.valid ? '#8fb8de' : '#f08a75'}
              transparent
              opacity={0.85}
            />
          </mesh>
        </group>
      )}
      {def && buyGhost && (
        <group
          name="buy-ghost"
          position={[buyGhost.x, 0.1, buyGhost.z]}
          rotation-y={(buyGhost.rotation * Math.PI) / 2}
        >
          <ObjectMesh defId={def.meshId ?? def.id} tint={def.tint} />
          <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.5, 0.75, 24]} />
            <meshBasicMaterial
              color={buyGhost.valid ? '#8fd18c' : '#f08a75'}
              transparent
              opacity={0.85}
            />
          </mesh>
        </group>
      )}
    </>
  )
})

/**
 * Invisible plane that turns ground clicks into go-here commands.
 *
 * It has to span the whole town (±150 m), not just the home lot: at 90×90 every
 * click past the neighbourhood — police duty markers included — hit nothing at
 * all and silently did nothing.
 */
const GROUND_CATCHER_SIZE = 400
/** Re-testing the navmesh on every pointer pixel is wasteful; 0.4 m is plenty. */
const HOVER_EPSILON = 0.4

export const GroundClickCatcher = memo(function GroundClickCatcher() {
  const clickGround = useGameStore((s) => s.clickGround)
  const hoverGround = useGameStore((s) => s.hoverGround)
  const setCursor = useGameStore((s) => s.setCursor)
  const buildMode = useGameStore((s) => s.buildMode)
  const lastHover = useRef({ x: Infinity, z: Infinity })

  if (buildMode) return null
  return (
    <mesh
      name="ground-catcher"
      rotation-x={-Math.PI / 2}
      // above the terrain AND its decals (dirt path at 0.012) so every ground
      // click lands here first
      position={[0, 0.03, 0]}
      onClick={(e) => {
        if (e.delta > 5) return
        clickGround(e.point.x, e.point.z, 0, e.nativeEvent.clientX, e.nativeEvent.clientY)
      }}
      onPointerMove={(e) => {
        const { x, z } = e.point
        if (Math.abs(x - lastHover.current.x) + Math.abs(z - lastHover.current.z) < HOVER_EPSILON) {
          return
        }
        lastHover.current = { x, z }
        hoverGround(x, z)
      }}
      onPointerOut={() => {
        lastHover.current = { x: Infinity, z: Infinity }
        setCursor('default')
      }}
    >
      <planeGeometry args={[GROUND_CATCHER_SIZE, GROUND_CATCHER_SIZE]} />
      {/*
        opacity 0 (not visible=false): raycasting skips invisible materials.

        `colorWrite={false}` is the measured half of it. This plane is 400 m
        square and sits above the ground, so it covers the whole screen at every
        zoom, and it was being blended into the framebuffer every frame to
        change nothing: hiding it outright saved 23–32 ms of a ~450 ms software
        frame. A draw that writes no colour and no depth still raycasts, which
        is the only thing this mesh is for.
      */}
      <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
    </mesh>
  )
})
