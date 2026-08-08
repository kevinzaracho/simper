import '@react-three/fiber'
import * as THREE from 'three'
import { PALETTE } from './palette'
import { VENUE_SIGNS } from './VenueSigns'
import { bx, cy, lcg, type Part, pick, shade, solidGeometry, sp, span, tor } from './parts'
import { sharedMaterial, surfaceMaterial } from './surface'

export interface ObjectMeshProps {
  /** Mesh key (def.meshId — variants share the base mesh). */
  defId: string
  /** Accent color override for palette-swap variants. */
  tint?: string
  /** Drives state animation: open fridge door, TV screen on, blanket, water. */
  inUse?: boolean
}

const M = ({ color }: { color: string }) => (
  <primitive object={surfaceMaterial({ color })} attach="material" />
)

/**
 * One material for every piece of furniture in the village.
 *
 * Colour lives in the vertices (see `parts.ts`), so a bookcase, a brick kiln
 * and a hatchback all draw with the same program and the same uniforms. The
 * settings match what `<M>` produced before the catalogue was merged, so
 * nothing about the lighting changed — only the number of calls it takes.
 *
 * One per treatment, through `sharedMaterial`: as a module constant this was
 * built at import and outlived the Canvas remount a style change rides on, so
 * six hundred and seventy-seven pieces of furniture would have kept the old
 * look while the village around them changed.
 */
const solid = () => sharedMaterial('furniture', () => surfaceMaterial({ vertexColors: true }))

/**
 * A piece of furniture: many boxes, one draw call.
 *
 * `id` must name everything that changes the shape — the mesh, whether it is in
 * use, an accent colour — because the geometry is built once under that key and
 * then handed to every copy of the piece in the world.
 */
function Solid({ id, build }: { id: string; build: () => Part[] }) {
  return <mesh geometry={solidGeometry(id, build)} material={solid()} castShadow receiveShadow />
}

// ── the wood, the metal and the porcelain of the place ─────────────────────

const WOOD = PALETTE.woodWarm
const WOOD_DARK = '#a8794f'
const WOOD_DEEP = '#8a5b46'
const WOOD_PALE = '#e3c793'
const STEEL = '#9aa3ad'
const IRON = '#4a5058'
const LINEN = '#f4efe4'
const PORCELAIN = '#f5f2ea'

/**
 * The back of something hung on a wall.
 *
 * Five pieces in the catalogue are boards — the notice board, the case board,
 * the blackboard, the hose rack and the kit locker — and every one of them was
 * modelled from the front only, so from behind, or from above with the walls
 * cut down, they were a flat coloured rectangle floating in the room. The
 * default view of this game is `cutaway`, which means *the back of a wall
 * fitting is on screen as often as the front is*.
 *
 * A batten frame, a hanging rail, and the heads of the screws that hold it up.
 * Nine boxes, no draw call: `parts.ts` merges the lot into the piece's own
 * geometry and the whole village shares it.
 */
function wallBack(
  color: string,
  w: number,
  h: number,
  y: number,
  z: number,
  depth = 0.035,
): Part[] {
  const back = shade(color, 0.62)
  const batten = shade(color, 0.78)
  const inset = Math.min(0.14, w * 0.12)
  const out: Part[] = [
    // the panel itself, a shade darker than the face, standing proud of nothing
    bx(back, [0, y, z - depth / 2], [w - 0.02, h - 0.02, depth]),
    // two vertical battens and a rail across the top, which is what it hangs on
    bx(batten, [-(w / 2 - inset), y, z - depth - 0.015], [inset * 0.7, h - 0.1, 0.03]),
    bx(batten, [w / 2 - inset, y, z - depth - 0.015], [inset * 0.7, h - 0.1, 0.03]),
    bx(batten, [0, y + h / 2 - 0.07, z - depth - 0.015], [w - inset, 0.06, 0.03]),
    bx(batten, [0, y - h / 2 + 0.07, z - depth - 0.02], [w - inset, 0.05, 0.02]),
  ]
  for (const x of [-(w / 2 - inset), w / 2 - inset]) {
    for (const dy of [h / 2 - 0.07, -(h / 2 - 0.07)]) {
      out.push(
        cy(IRON, [x, y + dy, z - depth - 0.032], [0.016, 0.016, 0.014, 6], {
          rot: [Math.PI / 2, 0, 0],
        }),
      )
    }
  }
  return out
}

/** Four legs under a rectangle. */
function legs(color: string, w: number, d: number, h: number, thick = 0.07): Part[] {
  const out: Part[] = []
  for (const x of [-w / 2, w / 2]) {
    for (const z of [-d / 2, d / 2]) out.push(bx(color, [x, h / 2, z], [thick, h, thick]))
  }
  return out
}

/**
 * A drawer front: a slab, a reveal round it, and something to pull it by.
 *
 * The dresser, the counter, the wardrobe and half the workshops are the same
 * shape — a carcass with fronts on it — and the owner's word for all of them
 * was "bloque macizo". A front is only a front if you can see where it ends.
 */
function drawer(
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  handle: 'bar' | 'knobs' = 'knobs',
): Part[] {
  const out: Part[] = [
    bx(shade(color, 0.72), [x, y, z - 0.012], [w + 0.02, h + 0.02, 0.02]),
    bx(shade(color, 1.07), [x, y, z], [w, h, 0.035]),
    bx(shade(color, 0.88), [x, y - h / 2 + 0.012, z + 0.01], [w, 0.02, 0.02]),
  ]
  if (handle === 'bar') {
    out.push(bx(IRON, [x, y, z + 0.04], [w * 0.42, 0.028, 0.03]))
  } else {
    for (const dx of [-w * 0.26, w * 0.26]) {
      out.push(sp(IRON, [x + dx, y, z + 0.035], [0.033, 8]))
    }
  }
  return out
}

/** A cupboard door: a slab with a moulded panel in it and a handle. */
function cupboard(
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  handleSide: -1 | 1,
): Part[] {
  return [
    bx(shade(color, 0.72), [x, y, z - 0.012], [w + 0.02, h + 0.02, 0.02]),
    bx(shade(color, 1.06), [x, y, z], [w, h, 0.035]),
    bx(shade(color, 0.9), [x, y, z + 0.012], [w - 0.11, h - 0.11, 0.02]),
    bx(shade(color, 1.1), [x, y, z + 0.022], [w - 0.16, h - 0.16, 0.015]),
    bx(IRON, [x + (handleSide * w) / 2 - handleSide * 0.05, y, z + 0.04], [0.03, 0.14, 0.03]),
  ]
}

// ── the house ──────────────────────────────────────────────────────────────

function bedParts(width: number, depth: number, quilt: string | null): Part[] {
  const head = -depth / 2 + 0.05
  const parts: Part[] = [
    // headboard, with a panel in it so it is not a plank
    bx(WOOD_DARK, [0, 0.62, head - 0.03], [width, 1.2, 0.08]),
    bx(shade(WOOD_DARK, 0.88), [0, 0.72, head + 0.02], [width - 0.28, 0.62, 0.03]),
    bx(WOOD_DEEP, [0, 1.2, head - 0.03], [width, 0.07, 0.11]),
    // the frame, and the rails you can see under the mattress
    bx(WOOD, [0, 0.3, 0.04], [width, 0.16, depth - 0.14]),
    bx(WOOD_DEEP, [0, 0.19, 0.04], [width - 0.06, 0.08, depth - 0.2]),
    ...legs(WOOD_DEEP, width - 0.16, depth - 0.32, 0.22, 0.09),
    // mattress and bedding
    bx(LINEN, [0, 0.47, 0.04], [width - 0.1, 0.2, depth - 0.2]),
    bx(shade(LINEN, 0.94), [0, 0.38, 0.04], [width - 0.06, 0.05, depth - 0.16]),
  ]
  const pillows = width > 1.7 ? [-width / 4, width / 4] : [0]
  for (const x of pillows) {
    parts.push(
      bx('#ffffff', [x, 0.61, head + 0.28], [Math.min(0.62, width / 2 - 0.05), 0.13, 0.34]),
    )
    parts.push(
      bx(
        shade('#ffffff', 0.93),
        [x, 0.6, head + 0.44],
        [Math.min(0.6, width / 2 - 0.07), 0.1, 0.04],
      ),
    )
  }
  if (quilt) {
    parts.push(bx(quilt, [0, 0.6, depth / 2 - 0.42], [width - 0.06, 0.16, depth - 0.78]))
    parts.push(bx(shade(quilt, 1.15), [0, 0.65, head + 0.62], [width - 0.06, 0.06, 0.2]))
  } else {
    // a folded blanket at the foot, so an empty bed still reads as made
    parts.push(bx(PALETTE.softBlue, [0, 0.59, depth / 2 - 0.28], [width - 0.14, 0.09, 0.36]))
  }
  return parts
}

function Bed({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`bed-basic:${inUse}`}
      build={() => bedParts(1.5, 2, inUse ? PALETTE.softBlue : null)}
    />
  )
}

function BedDouble({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`bed-double:${inUse}`}
      build={() => bedParts(2, 2.1, inUse ? PALETTE.lavender : null)}
    />
  )
}

/**
 * The fridge the owner opened and found nothing in.
 *
 * "la heladera lo mismo, cuando la abre es un bloque macizo." It was: a white
 * box, a thinner white box hinged to the front of it, and a stick for a handle.
 * A fridge with its door open has to have a fridge behind the door — shelves, a
 * freezer compartment, a crisper and something to eat — so the carcass is
 * hollow in the open variant and the shelves carry a seeded scatter of jars,
 * bottles and boxes.
 */
function fridgeParts(open: boolean): Part[] {
  const shell = '#dde6ea'
  const parts: Part[] = [bx(shade(shell, 0.82), [0, 0.03, -0.05], [0.72, 0.06, 0.54])]
  if (open) {
    parts.push(
      bx('#e7eef1', [0, 0.9, -0.31], [0.76, 1.74, 0.06]),
      bx(shell, [-0.35, 0.9, -0.03], [0.06, 1.74, 0.62]),
      bx(shell, [0.35, 0.9, -0.03], [0.06, 1.74, 0.62]),
      bx(shell, [0, 1.74, -0.03], [0.76, 0.1, 0.62]),
      bx(shell, [0, 0.09, -0.03], [0.76, 0.08, 0.62]),
      // the freezer floor, then the fridge shelves under it
      bx('#f2f7f9', [0, 1.26, -0.03], [0.64, 0.05, 0.56]),
      bx('#eef5f7', [0, 0.32, -0.02], [0.64, 0.025, 0.54]),
      bx('#eef5f7', [0, 0.66, -0.02], [0.64, 0.025, 0.54]),
      bx('#eef5f7', [0, 0.98, -0.02], [0.64, 0.025, 0.54]),
      // crisper drawer at the bottom, translucent-looking rather than clear
      bx('#cfe0e6', [0, 0.21, 0.02], [0.62, 0.2, 0.5]),
      bx(shade('#cfe0e6', 0.85), [0, 0.21, 0.27], [0.62, 0.2, 0.02]),
    )
    // …and the shopping. Seeded: every fridge in the village holds the same
    // groceries, and none of them twitch.
    const random = lcg(9187)
    const food = ['#e8d9a8', '#c9dfc0', '#e8b0a0', '#f0e2c0', '#cddcea', '#dfc9a0']
    for (const y of [0.34, 0.68, 1.0]) {
      let x = -0.27
      while (x < 0.28) {
        const roll = random()
        if (roll < 0.34) {
          const r = span(random, 0.045, 0.062)
          parts.push(
            cy(pick(random, food), [x + r, y + 0.11, span(random, -0.14, 0.06)], [r, r, 0.2, 8]),
          )
          parts.push(
            cy(
              '#b7563f',
              [x + r, y + 0.22, span(random, -0.14, 0.06)],
              [r * 0.5, r * 0.5, 0.04, 8],
            ),
          )
          x += r * 2 + 0.035
        } else {
          const w = span(random, 0.1, 0.17)
          const h = span(random, 0.08, 0.15)
          parts.push(
            bx(
              pick(random, food),
              [x + w / 2, y + h / 2 + 0.02, span(random, -0.12, 0.05)],
              [w, h, span(random, 0.14, 0.24)],
            ),
          )
          x += w + 0.03
        }
      }
    }
    parts.push(
      bx('#eae6d6', [0.1, 1.36, -0.05], [0.3, 0.14, 0.34]),
      bx('#cfd9de', [-0.16, 1.34, -0.05], [0.24, 0.1, 0.3]),
    )
  } else {
    parts.push(bx(shell, [0, 0.9, -0.05], [0.76, 1.74, 0.58]))
  }

  // the doors. The freezer's stays shut; the main one swings on its hinge,
  // which is the left edge — `about` is why it does not sweep through the
  // carcass on its way round.
  const face = '#eef4f6'
  const hinge: readonly [number, number, number] = [-0.38, 0.9, 0.235]
  const swing: readonly [number, number, number] = [0, open ? -1.15 : 0, 0]
  const door = (y: number, h: number, moving: boolean): Part[] => {
    const turn = moving ? { rot: swing, about: hinge } : {}
    return [
      bx(face, [0, y, 0.27], [0.76, h, 0.07], turn),
      bx(shade(face, 0.94), [0, y, 0.305], [0.62, h - 0.12, 0.015], turn),
      bx(shade(face, 1.02), [0, y, 0.313], [0.56, h - 0.18, 0.01], turn),
      // the handle: a bar on two stand-offs, not a stripe painted on a slab
      bx(STEEL, [0.29, y, 0.36], [0.05, h - 0.3, 0.045], turn),
      bx(STEEL, [0.29, y + (h - 0.3) / 2, 0.325], [0.045, 0.045, 0.06], turn),
      bx(STEEL, [0.29, y - (h - 0.3) / 2, 0.325], [0.045, 0.045, 0.06], turn),
      // and the shelf on the inside of it, which is the half of a fridge door
      // you only ever see when it is open
      ...(moving
        ? [
            bx(shade(face, 0.9), [0, y - h / 4, 0.225], [0.66, 0.03, 0.1], turn),
            bx(shade(face, 0.9), [0, y + h / 6, 0.225], [0.66, 0.03, 0.1], turn),
            cy('#e8d9a8', [-0.16, y - h / 4 + 0.11, 0.21], [0.05, 0.05, 0.2, 8], turn),
            cy('#cddcea', [0.02, y - h / 4 + 0.1, 0.21], [0.045, 0.045, 0.18, 8], turn),
          ]
        : []),
    ]
  }
  parts.push(...door(0.665, 1.19, true), ...door(1.53, 0.5, false))
  parts.push(
    bx(PALETTE.softBlue, [-0.18, 1.53, 0.313], [0.14, 0.04, 0.01]),
    bx(PALETTE.coral, [-0.22, 1.06, 0.313], [0.06, 0.06, 0.01], { rot: swing, about: hinge }),
    bx(PALETTE.sunshine, [0.06, 1.15, 0.313], [0.05, 0.05, 0.01], { rot: swing, about: hinge }),
  )
  return parts
}

function Fridge({ inUse }: { inUse: boolean }) {
  return <Solid id={`fridge-basic:${inUse}`} build={() => fridgeParts(inUse)} />
}

function Stove({ inUse }: { inUse: boolean }) {
  const body = '#c8ccd4'
  return (
    <Solid
      id={`stove-basic:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx(shade(body, 0.78), [0, 0.04, 0], [0.72, 0.08, 0.64]),
          bx(body, [0, 0.47, 0], [0.78, 0.78, 0.7]),
          // the oven: a door with a window in it and a rail to open it by
          bx(shade(body, 0.72), [0, 0.42, 0.34], [0.74, 0.66, 0.02]),
          bx(shade(body, 1.06), [0, 0.42, 0.36], [0.7, 0.62, 0.04]),
          bx('#2b3138', [0, 0.42, 0.39], [0.5, 0.34, 0.02]),
          bx('#4a5058', [0, 0.42, 0.395], [0.44, 0.28, 0.01]),
          bx(STEEL, [0, 0.76, 0.4], [0.66, 0.045, 0.045]),
          bx(STEEL, [-0.29, 0.76, 0.375], [0.04, 0.04, 0.05]),
          bx(STEEL, [0.29, 0.76, 0.375], [0.04, 0.04, 0.05]),
          // controls
          bx(shade(body, 0.9), [0, 0.86, 0.355], [0.78, 0.12, 0.03]),
          // the hob
          bx('#3a3f4a', [0, 0.93, 0], [0.78, 0.06, 0.7]),
          // a splashback, so it does not end in mid-air against the wall
          bx(body, [0, 1.06, -0.31], [0.78, 0.2, 0.06]),
          bx(shade(body, 0.9), [0, 1.15, -0.31], [0.78, 0.03, 0.08]),
        ]
        for (const x of [-0.28, -0.1, 0.1, 0.28]) {
          parts.push(
            cy(IRON, [x, 0.86, 0.385], [0.033, 0.033, 0.035, 8], { rot: [Math.PI / 2, 0, 0] }),
          )
          parts.push(bx('#d8dce1', [x, 0.895, 0.4], [0.008, 0.03, 0.008]))
        }
        for (const x of [-0.18, 0.18]) {
          for (const z of [-0.16, 0.16]) {
            parts.push(cy(inUse ? '#e86a3a' : '#22262e', [x, 0.965, z], [0.09, 0.09, 0.02, 12]))
            parts.push(cy('#2b3138', [x, 0.985, z], [0.115, 0.115, 0.015, 12]))
            parts.push(cy(inUse ? '#f5b06a' : '#31363f', [x, 0.985, z], [0.05, 0.05, 0.018, 10]))
          }
        }
        return parts
      }}
    />
  )
}

function Microwave() {
  const body = '#c8ccd4'
  return (
    <Solid
      id="microwave"
      build={() => [
        bx(body, [0, 0.17, 0], [0.5, 0.3, 0.38]),
        bx(shade(body, 0.85), [0, 0.325, 0], [0.5, 0.02, 0.38]),
        // the door, with a window you can see the turntable through
        bx(shade(body, 1.05), [-0.08, 0.17, 0.2], [0.33, 0.27, 0.03]),
        bx('#22262e', [-0.08, 0.17, 0.218], [0.25, 0.19, 0.012]),
        bx('#3c424b', [-0.08, 0.17, 0.225], [0.22, 0.16, 0.006]),
        cy('#585f69', [-0.08, 0.1, 0.222], [0.07, 0.07, 0.006, 10], { rot: [Math.PI / 2, 0, 0] }),
        bx(IRON, [0.12, 0.17, 0.225], [0.028, 0.23, 0.028]),
        // the panel
        bx(shade(body, 0.92), [0.19, 0.17, 0.2], [0.12, 0.27, 0.025]),
        bx('#2f4f3f', [0.19, 0.26, 0.215], [0.09, 0.05, 0.01]),
        bx('#7fd4a0', [0.19, 0.26, 0.221], [0.05, 0.02, 0.006]),
        bx('#8d939c', [0.185, 0.15, 0.215], [0.03, 0.03, 0.008]),
        bx('#8d939c', [0.185, 0.1, 0.215], [0.03, 0.03, 0.008]),
        bx(PALETTE.coral, [0.185, 0.05, 0.215], [0.03, 0.03, 0.008]),
        // feet
        ...legs(IRON, 0.42, 0.3, 0.03, 0.04),
      ]}
    />
  )
}

function Counter() {
  const body = PALETTE.wallSage
  return (
    <Solid
      id="counter"
      build={() => [
        bx(shade(body, 0.78), [0, 0.05, -0.02], [0.9, 0.1, 0.56]),
        bx(body, [0, 0.5, 0], [1, 0.8, 0.6]),
        ...drawer(body, 0, 0.82, 0.31, 0.94, 0.13, 'bar'),
        ...cupboard(body, -0.245, 0.44, 0.31, 0.46, 0.6, 1),
        ...cupboard(body, 0.245, 0.44, 0.31, 0.46, 0.6, -1),
        bx('#e8e2d4', [0, 0.93, 0], [1, 0.06, 0.65]),
        bx(shade('#e8e2d4', 0.88), [0, 0.895, 0.315], [1, 0.02, 0.02]),
      ]}
    />
  )
}

function Sink() {
  return (
    <Solid
      id="sink-basic"
      build={() => [
        cy(PORCELAIN, [0, 0.38, -0.02], [0.1, 0.14, 0.76, 10]),
        cy(shade(PORCELAIN, 0.86), [0, 0.03, -0.02], [0.16, 0.17, 0.06, 10]),
        // the basin: a block with a well cut into the top of it by four walls
        bx(PORCELAIN, [0, 0.83, 0], [0.56, 0.14, 0.5]),
        bx(shade(PORCELAIN, 0.82), [0, 0.9, 0], [0.44, 0.02, 0.36]),
        bx(PORCELAIN, [0, 0.92, 0.22], [0.56, 0.12, 0.06]),
        bx(PORCELAIN, [0, 0.92, -0.22], [0.56, 0.12, 0.06]),
        bx(PORCELAIN, [-0.25, 0.92, 0], [0.06, 0.12, 0.5]),
        bx(PORCELAIN, [0.25, 0.92, 0], [0.06, 0.12, 0.5]),
        cy('#b9bec4', [0, 0.905, 0], [0.035, 0.035, 0.012, 8]),
        // tap and two handles
        cy(STEEL, [0, 1.05, -0.19], [0.022, 0.026, 0.2, 8]),
        bx(STEEL, [0, 1.14, -0.13], [0.04, 0.04, 0.16]),
        cy(STEEL, [0, 1.11, -0.06], [0.018, 0.018, 0.05, 8]),
        sp(PALETTE.softBlue, [-0.11, 1, -0.19], [0.03, 8]),
        sp(PALETTE.coral, [0.11, 1, -0.19], [0.03, 8]),
        bx('#e8dfc8', [0.17, 0.965, 0.03], [0.09, 0.035, 0.06]),
      ]}
    />
  )
}

function Toilet() {
  return (
    <Solid
      id="toilet-basic"
      build={() => [
        // cistern, with a lid and a button
        bx(PORCELAIN, [0, 0.62, -0.3], [0.4, 0.5, 0.16]),
        bx(shade(PORCELAIN, 0.92), [0, 0.885, -0.3], [0.44, 0.03, 0.2]),
        cy('#c9ced4', [0, 0.91, -0.3], [0.045, 0.045, 0.02, 10]),
        cy(STEEL, [0.13, 0.4, -0.3], [0.018, 0.018, 0.2, 8]),
        // pedestal and bowl
        cy(PORCELAIN, [0, 0.16, 0.02], [0.15, 0.19, 0.32, 12]),
        cy(PORCELAIN, [0, 0.43, 0.04], [0.24, 0.16, 0.24, 14]),
        cy(shade(PORCELAIN, 0.8), [0, 0.53, 0.04], [0.19, 0.19, 0.05, 14]),
        // seat, and the lid standing up against the cistern
        tor('#ffffff', [0, 0.57, 0.04], [0.19, 0.045, 6, 16], { rot: [Math.PI / 2, 0, 0] }),
        bx('#ffffff', [0, 0.78, -0.19], [0.42, 0.3, 0.03], { rot: [0.16, 0, 0] }),
        bx(shade('#ffffff', 0.94), [0, 0.78, -0.16], [0.34, 0.22, 0.01], { rot: [0.16, 0, 0] }),
      ]}
    />
  )
}

function Shower({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <Solid
        id="shower-basic"
        build={() => [
          bx('#dfe8ea', [0, 0.05, 0], [0.9, 0.1, 0.9]),
          bx(shade('#dfe8ea', 0.88), [0, 0.1, 0], [0.76, 0.02, 0.76]),
          cy('#b9bec4', [0, 0.11, 0], [0.045, 0.045, 0.02, 8]),
          // two tiled walls behind the glass, in courses so it reads as tile
          ...[0, 1, 2, 3, 4, 5].map((row) =>
            bx(row % 2 ? '#cfd9dc' : '#c6d1d5', [0, 0.28 + row * 0.35, -0.44], [0.9, 0.33, 0.04]),
          ),
          ...[0, 1, 2, 3, 4, 5].map((row) =>
            bx(row % 2 ? '#c6d1d5' : '#cfd9dc', [-0.44, 0.28 + row * 0.35, 0], [0.04, 0.33, 0.9]),
          ),
          // riser rail, head and mixer
          cy(STEEL, [0, 1.4, -0.38], [0.018, 0.018, 1.1, 8]),
          bx(STEEL, [0, 2.0, -0.28], [0.06, 0.05, 0.22]),
          cy(STEEL, [0, 1.95, -0.16], [0.11, 0.09, 0.04, 12]),
          bx(STEEL, [0, 1.0, -0.38], [0.14, 0.07, 0.06]),
          sp(PALETTE.softBlue, [-0.08, 1.0, -0.33], [0.026, 8]),
          sp(PALETTE.coral, [0.08, 1.0, -0.33], [0.026, 8]),
          bx('#e8dfc8', [-0.36, 0.9, -0.32], [0.1, 0.04, 0.07]),
        ]}
      />
      <mesh position={[0, 1.1, 0.44]} castShadow>
        <boxGeometry args={[0.9, 2.1, 0.05]} />
        <meshStandardMaterial color="#bcd8e2" transparent opacity={0.4} roughness={0.25} />
      </mesh>
      <mesh position={[0.44, 1.1, 0]} castShadow>
        <boxGeometry args={[0.05, 2.1, 0.9]} />
        <meshStandardMaterial color="#bcd8e2" transparent opacity={0.4} roughness={0.25} />
      </mesh>
      {inUse && (
        <mesh position={[0, 1.05, -0.16]}>
          <cylinderGeometry args={[0.16, 0.28, 1.8, 8, 1, true]} />
          <meshStandardMaterial color={PALETTE.water} transparent opacity={0.35} />
        </mesh>
      )}
    </group>
  )
}

function Bathtub() {
  return (
    <Solid
      id="bathtub"
      build={() => [
        // four walls and a floor, so it holds water instead of being water-shaped
        bx(PORCELAIN, [0, 0.06, 0], [1.6, 0.12, 0.8]),
        bx(PORCELAIN, [0, 0.32, 0.36], [1.6, 0.64, 0.08]),
        bx(PORCELAIN, [0, 0.32, -0.36], [1.6, 0.64, 0.08]),
        bx(PORCELAIN, [-0.76, 0.32, 0], [0.08, 0.64, 0.8]),
        bx(PORCELAIN, [0.76, 0.32, 0], [0.08, 0.64, 0.8]),
        // the rim is four strips, not a lid: a box across the whole top makes a
        // bath into exactly the solid block this whole pass is about
        bx(shade(PORCELAIN, 1.04), [0, 0.645, 0.36], [1.6, 0.03, 0.1]),
        bx(shade(PORCELAIN, 1.04), [0, 0.645, -0.36], [1.6, 0.03, 0.1]),
        bx(shade(PORCELAIN, 1.04), [-0.75, 0.645, 0], [0.1, 0.03, 0.8]),
        bx(shade(PORCELAIN, 1.04), [0.75, 0.645, 0], [0.1, 0.03, 0.8]),
        bx(PALETTE.water, [0, 0.46, 0], [1.44, 0.04, 0.64]),
        bx(shade(PALETTE.water, 1.15), [0.4, 0.48, 0], [0.3, 0.02, 0.5]),
        // taps at one end, and a plughole
        bx(STEEL, [-0.66, 0.74, 0], [0.05, 0.16, 0.05]),
        bx(STEEL, [-0.6, 0.8, 0], [0.16, 0.05, 0.05]),
        sp(PALETTE.softBlue, [-0.66, 0.7, -0.16], [0.032, 8]),
        sp(PALETTE.coral, [-0.66, 0.7, 0.16], [0.032, 8]),
        cy('#b9bec4', [0.62, 0.475, 0], [0.035, 0.035, 0.02, 8]),
      ]}
    />
  )
}

function upholstered(body: string, arms: string, width: number): Part[] {
  const cushions = width > 1.5 ? [-width / 4.6, width / 4.6] : [0]
  const cushionWidth = width / cushions.length - 0.44
  const parts: Part[] = [
    bx(shade(body, 0.8), [0, 0.16, 0.05], [width - 0.1, 0.2, 0.74]),
    bx(shade(body, 0.86), [0, 0.62, -0.34], [width, 0.62, 0.14]),
  ]
  for (const x of cushions) {
    parts.push(bx(body, [x, 0.34, 0.08], [cushionWidth, 0.2, 0.62]))
    parts.push(bx(shade(body, 1.06), [x, 0.43, 0.08], [cushionWidth - 0.08, 0.05, 0.54]))
    parts.push(bx(body, [x, 0.63, -0.24], [cushionWidth, 0.48, 0.18]))
    parts.push(bx(shade(body, 1.05), [x, 0.63, -0.15], [cushionWidth - 0.08, 0.4, 0.04]))
  }
  for (const x of [-width / 2 + 0.11, width / 2 - 0.11]) {
    parts.push(bx(arms, [x, 0.4, 0.03], [0.2, 0.48, 0.8]))
    parts.push(
      cy(shade(arms, 1.06), [x, 0.64, 0.03], [0.1, 0.1, 0.8, 10], { rot: [Math.PI / 2, 0, 0] }),
    )
  }
  parts.push(...legs(WOOD_DEEP, width - 0.34, 0.56, 0.14, 0.08))
  return parts
}

function Sofa({ accent }: { accent?: string | undefined }) {
  const body = accent ?? PALETTE.salmon
  const arms = accent ? shade(accent, 0.92) : PALETTE.coral
  return <Solid id={`sofa-basic:${body}`} build={() => upholstered(body, arms, 1.9)} />
}

function Armchair({ accent }: { accent: string }) {
  return (
    <Solid id={`armchair:${accent}`} build={() => upholstered(accent, shade(accent, 0.92), 0.94)} />
  )
}

function ChairDining({ accent }: { accent: string }) {
  return (
    <Solid
      id={`chair-dining:${accent}`}
      build={() => {
        const parts: Part[] = [
          bx(accent, [0, 0.44, 0], [0.44, 0.06, 0.44]),
          bx(shade(accent, 0.88), [0, 0.4, 0], [0.4, 0.03, 0.4]),
          // back posts and slats — a chair back is not a plank
          bx(WOOD_DARK, [-0.19, 0.72, -0.19], [0.05, 0.62, 0.05]),
          bx(WOOD_DARK, [0.19, 0.72, -0.19], [0.05, 0.62, 0.05]),
          bx(accent, [0, 1.0, -0.19], [0.44, 0.08, 0.055]),
          bx(accent, [0, 0.85, -0.19], [0.36, 0.06, 0.04]),
          bx(accent, [0, 0.7, -0.19], [0.36, 0.06, 0.04]),
        ]
        for (const x of [-0.17, 0.17]) {
          for (const z of [-0.17, 0.17]) {
            parts.push(bx(WOOD_DARK, [x, 0.21, z], [0.05, 0.42, 0.05]))
          }
        }
        // stretchers, so the legs are a frame instead of four sticks
        parts.push(bx(WOOD_DEEP, [0, 0.14, -0.17], [0.32, 0.035, 0.035]))
        parts.push(bx(WOOD_DEEP, [0, 0.14, 0.17], [0.32, 0.035, 0.035]))
        parts.push(bx(WOOD_DEEP, [-0.17, 0.14, 0], [0.035, 0.035, 0.32]))
        parts.push(bx(WOOD_DEEP, [0.17, 0.14, 0], [0.035, 0.035, 0.32]))
        return parts
      }}
    />
  )
}

function TableDining() {
  return (
    <Solid
      id="table-dining"
      build={() => [
        bx(WOOD, [0, 0.72, 0], [1.4, 0.07, 0.9]),
        bx(shade(WOOD, 0.9), [0, 0.675, 0], [1.34, 0.03, 0.84]),
        // an apron, which is what stops a table looking like a floating plank
        bx(WOOD_DARK, [0, 0.62, 0.4], [1.26, 0.1, 0.05]),
        bx(WOOD_DARK, [0, 0.62, -0.4], [1.26, 0.1, 0.05]),
        bx(WOOD_DARK, [-0.62, 0.62, 0], [0.05, 0.1, 0.8]),
        bx(WOOD_DARK, [0.62, 0.62, 0], [0.05, 0.1, 0.8]),
        ...legs(WOOD_DARK, 1.24, 0.72, 0.6, 0.09),
        ...[-0.62, 0.62].flatMap((x) =>
          [-0.36, 0.36].map((z) => bx(WOOD_DEEP, [x, 0.03, z], [0.11, 0.06, 0.11])),
        ),
      ]}
    />
  )
}

function CoffeeTable() {
  return (
    <Solid
      id="coffee-table"
      build={() => [
        bx(WOOD, [0, 0.36, 0], [1, 0.06, 0.6]),
        bx(WOOD_DARK, [0, 0.31, 0.27], [0.9, 0.05, 0.04]),
        bx(WOOD_DARK, [0, 0.31, -0.27], [0.9, 0.05, 0.04]),
        // a lower shelf with something on it
        bx(shade(WOOD, 0.92), [0, 0.14, 0], [0.86, 0.04, 0.48]),
        bx(PALETTE.softBlue, [-0.2, 0.19, 0.02], [0.24, 0.06, 0.18]),
        bx(PALETTE.coral, [-0.2, 0.24, 0.02], [0.2, 0.04, 0.16]),
        bx('#e8dfc8', [0.28, 0.41, 0], [0.18, 0.04, 0.14]),
        ...legs(WOOD_DARK, 0.86, 0.46, 0.34, 0.07),
      ]}
    />
  )
}

function Desk() {
  return (
    <Solid
      id="desk"
      build={() => [
        bx(WOOD, [0, 0.74, 0], [1.2, 0.06, 0.65]),
        bx(shade(WOOD, 0.9), [0, 0.7, 0], [1.14, 0.03, 0.6]),
        // a pedestal of drawers on the left, a panel leg on the right
        bx(WOOD_DARK, [-0.4, 0.36, 0], [0.4, 0.7, 0.6]),
        ...drawer(WOOD_DARK, -0.4, 0.6, 0.31, 0.34, 0.16, 'bar'),
        ...drawer(WOOD_DARK, -0.4, 0.4, 0.31, 0.34, 0.16, 'bar'),
        ...drawer(WOOD_DARK, -0.4, 0.2, 0.31, 0.34, 0.16, 'bar'),
        bx(WOOD_DARK, [0.55, 0.36, 0], [0.08, 0.7, 0.56]),
        bx(WOOD_DEEP, [0.3, 0.62, -0.28], [0.6, 0.16, 0.04]),
        // a pen tray, because a desk with nothing on it is a table
        bx(shade(WOOD, 0.86), [0.3, 0.79, -0.22], [0.24, 0.03, 0.1]),
        cy(PALETTE.coral, [0.26, 0.81, -0.22], [0.01, 0.01, 0.14, 6], { rot: [0, 0, 1.3] }),
        cy(PALETTE.softBlue, [0.32, 0.81, -0.2], [0.01, 0.01, 0.14, 6], { rot: [0, 0, 1.2] }),
      ]}
    />
  )
}

function Tv({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <Solid
        id="tv-basic"
        build={() => [
          // the cabinet under it, with two doors and a shelf
          bx(shade(WOOD, 0.78), [0, 0.04, 0], [1, 0.08, 0.34]),
          bx(WOOD, [0, 0.28, 0], [1.1, 0.4, 0.35]),
          ...cupboard(WOOD, -0.27, 0.28, 0.18, 0.5, 0.32, 1),
          ...cupboard(WOOD, 0.27, 0.28, 0.18, 0.5, 0.32, -1),
          bx(shade(WOOD, 0.92), [0, 0.5, 0], [1.14, 0.04, 0.38]),
          // the set: a bezel, a stand, and a couple of buttons
          bx('#23262d', [0, 0.9, -0.02], [1.15, 0.68, 0.07]),
          bx('#31353d', [0, 0.9, 0.015], [1.09, 0.62, 0.01]),
          bx('#1a1d23', [0, 0.56, -0.02], [0.24, 0.06, 0.08]),
          bx('#2b3138', [0, 0.53, -0.02], [0.36, 0.03, 0.16]),
          bx(PALETTE.coral, [0.5, 0.6, 0.01], [0.02, 0.02, 0.01]),
        ]}
      />
      <mesh position={[0, 0.9, 0.025]}>
        <planeGeometry args={[1.02, 0.56]} />
        <meshStandardMaterial
          color={inUse ? '#9fe8ff' : '#111319'}
          emissive={inUse ? '#7fd4f5' : '#000000'}
          emissiveIntensity={inUse ? 1.4 : 0}
          roughness={0.4}
        />
      </mesh>
    </group>
  )
}

/**
 * The Wordsworth bookcase, which had no books in it.
 *
 * "la biblioteca wordsworth, es un rectángulo relleno, no se le ven libros."
 * It was a solid slab of wood with twelve identical blocks stuck to the front
 * of it, all the same width, all the same height, all at the same depth. A
 * shelf of books is none of those things, so the spines here vary in width,
 * height and depth, some lean, some are stacked flat, and every fourth or fifth
 * gap is left empty. Seeded, so the same bookcase appears in every house — and
 * merged, so all of it costs one draw call rather than forty.
 */
function Bookcase() {
  return (
    <Solid
      id="bookcase-basic"
      build={() => {
        const back = shade(WOOD, 0.72)
        const parts: Part[] = [
          bx(WOOD_DEEP, [0, 0.06, 0], [1, 0.12, 0.33]),
          bx(WOOD, [-0.465, 0.94, 0], [0.07, 1.64, 0.33]),
          bx(WOOD, [0.465, 0.94, 0], [0.07, 1.64, 0.33]),
          bx(back, [0, 0.94, -0.15], [0.93, 1.64, 0.03]),
          bx(WOOD_DEEP, [0, 1.79, 0], [1, 0.08, 0.35]),
        ]
        const spines = [
          '#8c4a3f',
          '#3f5d7d',
          '#2f6b4f',
          '#a8863a',
          '#6b4a7a',
          '#b5623c',
          '#3c5a6b',
          '#7a2f38',
          '#d9c9a3',
          '#4a6b3f',
        ]
        const random = lcg(4211)
        const shelves = [0.2, 0.58, 0.96, 1.34]
        for (const y of shelves) {
          parts.push(bx(WOOD_DARK, [0, y, 0], [0.93, 0.045, 0.31]))
          let x = -0.44
          while (x < 0.42) {
            const roll = random()
            if (roll < 0.12) {
              // a gap: a shelf packed edge to edge reads as a striped board
              x += span(random, 0.05, 0.11)
            } else if (roll < 0.24) {
              // a flat stack
              const w = span(random, 0.12, 0.17)
              let stack = y + 0.045
              const count = 2 + Math.floor(random() * 3)
              for (let i = 0; i < count; i++) {
                const t = span(random, 0.025, 0.042)
                parts.push(
                  bx(
                    pick(random, spines),
                    [x + w / 2, stack + t / 2, span(random, -0.02, 0.02)],
                    [w, t, span(random, 0.18, 0.22)],
                  ),
                )
                stack += t
              }
              x += w + 0.018
            } else {
              const w = span(random, 0.032, 0.072)
              const h = span(random, 0.2, 0.31)
              const lean = random() < 0.14 ? span(random, 0.14, 0.24) : 0
              parts.push(
                bx(
                  pick(random, spines),
                  [x + w / 2, y + 0.022 + h / 2, span(random, -0.03, 0.02)],
                  [w, h, span(random, 0.18, 0.25)],
                  lean ? { rot: [0, 0, lean], about: [x, y + 0.022, 0] } : {},
                ),
              )
              // the pale block of pages beside the spine
              parts.push(
                bx(
                  '#e8e0cd',
                  [x + w / 2, y + 0.022 + h / 2, 0.09],
                  [w * 0.55, h - 0.03, 0.02],
                  lean ? { rot: [0, 0, lean], about: [x, y + 0.022, 0] } : {},
                ),
              )
              x += w + (lean ? 0.03 : 0.006)
            }
          }
        }
        // and a couple of things that are not books
        parts.push(cy('#c9744f', [0.3, 1.66, 0.02], [0.05, 0.06, 0.1, 8]))
        parts.push(sp('#7cbb76', [0.3, 1.75, 0.02], [0.07, 8]))
        parts.push(bx(PALETTE.softBlue, [-0.28, 1.68, 0.02], [0.11, 0.14, 0.03]))
        return parts
      }}
    />
  )
}

function Car({ accent }: { accent: string }) {
  return (
    <Solid
      id={`car-hatchback:${accent}`}
      build={() => {
        const dark = shade(accent, 0.72)
        const glass = '#bcdcec'
        const parts: Part[] = [
          // body, sill and the two lids
          bx(accent, [0, 0.62, -0.1], [1.8, 0.46, 3.9]),
          bx(dark, [0, 0.36, -0.1], [1.84, 0.24, 3.7]),
          bx(accent, [0, 0.85, 1.35], [1.68, 0.14, 1.3]),
          bx(accent, [0, 0.88, -1.5], [1.68, 0.14, 0.95]),
          // the greenhouse: pillars, roof, and glass in between
          bx(accent, [0, 1.34, -0.4], [1.5, 0.1, 1.8]),
          bx(accent, [-0.76, 1.1, 0.5], [0.1, 0.42, 0.14], { rot: [0.42, 0, 0] }),
          bx(accent, [0.76, 1.1, 0.5], [0.1, 0.42, 0.14], { rot: [0.42, 0, 0] }),
          bx(accent, [-0.76, 1.1, -1.28], [0.1, 0.42, 0.14], { rot: [-0.38, 0, 0] }),
          bx(accent, [0.76, 1.1, -1.28], [0.1, 0.42, 0.14], { rot: [-0.38, 0, 0] }),
          bx(accent, [-0.76, 1.1, -0.42], [0.1, 0.42, 0.08]),
          bx(accent, [0.76, 1.1, -0.42], [0.1, 0.42, 0.08]),
          bx(glass, [0, 1.09, 0.5], [1.5, 0.44, 0.06], { rot: [0.42, 0, 0] }),
          bx(glass, [0, 1.09, -1.28], [1.5, 0.44, 0.06], { rot: [-0.38, 0, 0] }),
          bx(glass, [-0.75, 1.1, -0.03], [0.04, 0.38, 0.7]),
          bx(glass, [0.75, 1.1, -0.03], [0.04, 0.38, 0.7]),
          bx(glass, [-0.75, 1.1, -0.82], [0.04, 0.38, 0.7]),
          bx(glass, [0.75, 1.1, -0.82], [0.04, 0.38, 0.7]),
          // doors, so the flank is not one unbroken panel
          bx(dark, [-0.91, 0.62, -0.42], [0.02, 0.44, 0.03]),
          bx(dark, [0.91, 0.62, -0.42], [0.02, 0.44, 0.03]),
          bx(dark, [-0.91, 0.62, 0.86], [0.02, 0.44, 0.03]),
          bx(dark, [0.91, 0.62, 0.86], [0.02, 0.44, 0.03]),
          bx(STEEL, [-0.92, 0.68, -0.2], [0.03, 0.05, 0.18]),
          bx(STEEL, [0.92, 0.68, -0.2], [0.03, 0.05, 0.18]),
          bx(accent, [-0.88, 1.02, 0.62], [0.14, 0.08, 0.06]),
          bx(accent, [0.88, 1.02, 0.62], [0.14, 0.08, 0.06]),
          // face and tail
          bx('#3a4049', [0, 0.4, 1.97], [1.74, 0.2, 0.12]),
          bx('#3a4049', [0, 0.44, -2.03], [1.74, 0.2, 0.12]),
          bx(IRON, [0, 0.62, 1.99], [1.05, 0.14, 0.05]),
          bx('#fdf6d8', [-0.61, 0.66, 1.98], [0.34, 0.15, 0.06]),
          bx('#fdf6d8', [0.61, 0.66, 1.98], [0.34, 0.15, 0.06]),
          bx('#d4483c', [-0.61, 0.72, -2.02], [0.32, 0.16, 0.06]),
          bx('#d4483c', [0.61, 0.72, -2.02], [0.32, 0.16, 0.06]),
          bx('#f4a34a', [-0.61, 0.6, -2.02], [0.2, 0.08, 0.06]),
          bx('#f4a34a', [0.61, 0.6, -2.02], [0.2, 0.08, 0.06]),
          bx('#f0efe6', [0, 0.4, 2.02], [0.52, 0.12, 0.02]),
          bx('#f0efe6', [0, 0.44, -2.08], [0.52, 0.12, 0.02]),
        ]
        for (const x of [-0.8, 0.8]) {
          for (const z of [-1.3, 1.3]) {
            parts.push(
              cy('#2b3140', [x, 0.33, z], [0.33, 0.33, 0.22, 12], { rot: [0, 0, Math.PI / 2] }),
            )
            parts.push(
              cy(STEEL, [x * 1.03, 0.33, z], [0.16, 0.16, 0.06, 10], { rot: [0, 0, Math.PI / 2] }),
            )
            parts.push(bx(dark, [x, 0.62, z], [0.06, 0.34, 0.86]))
          }
        }
        return parts
      }}
    />
  )
}

/** Small signpost marking a venue's door interaction spot. */
function VenueAnchor() {
  return (
    <Solid
      id="venue-anchor"
      build={() => [
        cy(WOOD_DEEP, [0, 0.6, 0], [0.05, 0.06, 1.2, 6]),
        bx(WOOD_DEEP, [0, 1.2, 0], [0.74, 0.44, 0.04]),
        bx(PALETTE.sunshine, [0, 1.2, 0.03], [0.66, 0.36, 0.03]),
        bx(shade(PALETTE.sunshine, 0.75), [0, 1.26, 0.05], [0.44, 0.05, 0.01]),
        bx(shade(PALETTE.sunshine, 0.75), [-0.06, 1.15, 0.05], [0.32, 0.05, 0.01]),
      ]}
    />
  )
}

function Mailbox() {
  return (
    <Solid
      id="mailbox"
      build={() => [
        bx(WOOD_DEEP, [0, 0.5, 0], [0.08, 1, 0.08]),
        bx(shade(WOOD_DEEP, 0.85), [0, 0.02, 0], [0.16, 0.04, 0.16]),
        bx(PALETTE.softBlue, [0, 1.05, 0], [0.3, 0.2, 0.24]),
        cy(PALETTE.softBlue, [0, 1.15, 0], [0.15, 0.15, 0.3, 10], { rot: [0, 0, Math.PI / 2] }),
        bx(shade(PALETTE.softBlue, 0.8), [0, 1.06, 0.125], [0.26, 0.18, 0.02]),
        bx('#2b3140', [0, 1.1, 0.135], [0.16, 0.03, 0.01]),
        bx(IRON, [0.17, 1.1, 0], [0.025, 0.16, 0.025]),
        bx(PALETTE.coral, [0.17, 1.2, 0], [0.03, 0.1, 0.02]),
      ]}
    />
  )
}

function Gravestone() {
  return (
    <Solid
      id="gravestone"
      build={() => [
        bx('#8d9481', [0, 0.05, 0.1], [0.66, 0.1, 0.46]),
        bx('#aab0a4', [0, 0.42, -0.08], [0.5, 0.68, 0.12]),
        cy('#aab0a4', [0, 0.76, -0.08], [0.25, 0.25, 0.12, 16], { rot: [Math.PI / 2, 0, 0] }),
        bx('#8d9481', [0, 0.5, -0.01], [0.34, 0.3, 0.015]),
        bx('#7d846f', [0, 0.62, -0.015], [0.22, 0.03, 0.01]),
        bx('#7d846f', [0, 0.54, -0.015], [0.26, 0.03, 0.01]),
        bx('#7d846f', [0, 0.46, -0.015], [0.18, 0.03, 0.01]),
        sp('#d46a8e', [0.16, 0.14, 0.2], [0.055, 8]),
        sp('#e0c161', [-0.14, 0.13, 0.18], [0.045, 8]),
        cy('#5f7a4a', [0.02, 0.12, 0.19], [0.012, 0.012, 0.14, 6], { rot: [0, 0, 0.5] }),
      ]}
    />
  )
}

function TrashCan() {
  return (
    <Solid
      id="trash-can"
      build={() => [
        cy(PALETTE.roofSlate, [0, 0.28, 0], [0.16, 0.13, 0.55, 10]),
        cy(shade(PALETTE.roofSlate, 0.85), [0, 0.16, 0], [0.152, 0.142, 0.03, 10]),
        cy(shade(PALETTE.roofSlate, 0.85), [0, 0.4, 0], [0.168, 0.163, 0.03, 10]),
        cy('#6b7480', [0, 0.58, 0], [0.18, 0.18, 0.06, 10]),
        cy('#6b7480', [0, 0.62, 0], [0.06, 0.09, 0.04, 8]),
        // the pedal
        bx(IRON, [0, 0.04, 0.16], [0.14, 0.03, 0.09]),
        bx(IRON, [0.14, 0.3, 0.1], [0.02, 0.5, 0.02]),
      ]}
    />
  )
}

function Stereo({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`stereo:${inUse}`}
      build={() => [
        bx('#2b3140', [0, 0.35, 0], [0.55, 0.7, 0.35]),
        bx('#22262e', [0, 0.35, 0.18], [0.5, 0.66, 0.02]),
        bx(shade('#2b3140', 1.2), [0, 0.66, 0], [0.57, 0.03, 0.37]),
        // the deck, then two speaker cones with surrounds
        bx('#171a20', [0, 0.63, 0.185], [0.42, 0.05, 0.02]),
        bx(inUse ? '#7fd4f5' : '#3c424b', [-0.12, 0.63, 0.195], [0.14, 0.025, 0.01]),
        cy('#3c424b', [0, 0.5, 0.19], [0.115, 0.115, 0.02, 12]),
        cy(inUse ? '#7fd4f5' : '#4a5264', [0, 0.5, 0.2], [0.085, 0.085, 0.02, 12]),
        cy('#3c424b', [0, 0.2, 0.19], [0.135, 0.135, 0.02, 12]),
        cy(inUse ? '#7fd4f5' : '#4a5264', [0, 0.2, 0.2], [0.1, 0.1, 0.02, 12]),
        sp('#8d939c', [0.2, 0.35, 0.19], [0.03, 8]),
      ]}
    />
  )
}

function Computer({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <Solid
        id="computer"
        build={() => [
          bx('#22262e', [0, 0.24, -0.1], [0.5, 0.34, 0.04]),
          bx('#2f343d', [0, 0.24, -0.075], [0.46, 0.3, 0.01]),
          bx('#2b3138', [0, 0.06, -0.08], [0.14, 0.04, 0.1]),
          bx('#2b3138', [0, 0.03, -0.04], [0.24, 0.02, 0.16]),
          bx('#c8ccd4', [0, 0.035, 0.11], [0.36, 0.025, 0.15]),
          bx('#9aa3ad', [0, 0.05, 0.11], [0.33, 0.008, 0.12]),
          bx('#c8ccd4', [0.26, 0.03, 0.09], [0.07, 0.02, 0.1]),
        ]}
      />
      <mesh position={[0, 0.24, -0.068]}>
        <planeGeometry args={[0.44, 0.28]} />
        <meshStandardMaterial
          color={inUse ? '#9fe8ff' : '#111319'}
          emissive={inUse ? '#7fd4f5' : '#000000'}
          emissiveIntensity={inUse ? 1.2 : 0}
        />
      </mesh>
    </group>
  )
}

function GameConsole({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`game-console:${inUse}`}
      build={() => [
        bx('#f2efe8', [0, 0.05, 0], [0.35, 0.08, 0.25]),
        bx('#dcd8cf', [0, 0.09, 0], [0.3, 0.015, 0.2]),
        cy(inUse ? '#8fd18c' : '#4a5264', [0.12, 0.1, 0.08], [0.016, 0.016, 0.012, 8]),
        // a pad on the floor beside it
        bx('#3c424b', [-0.06, 0.02, 0.17], [0.17, 0.04, 0.09]),
        sp('#3c424b', [-0.14, 0.02, 0.19], [0.04, 8]),
        sp('#3c424b', [0.02, 0.02, 0.19], [0.04, 8]),
        cy('#2b3138', [-0.06, 0.05, 0.14], [0.012, 0.012, 0.14, 6], { rot: [1.4, 0, 0] }),
      ]}
    />
  )
}

function WallPhone() {
  return (
    <group position={[0, 1.35, 0]}>
      <Solid
        id="phone-wall"
        build={() => [
          bx(PALETTE.coral, [0, 0, 0], [0.22, 0.32, 0.08]),
          bx(shade(PALETTE.coral, 0.86), [0, -0.06, 0.045], [0.16, 0.16, 0.01]),
          bx('#2b3140', [0.06, 0.06, 0.05], [0.07, 0.2, 0.05]),
          bx('#2b3140', [0.06, 0.16, 0.06], [0.06, 0.05, 0.06]),
          bx('#2b3140', [0.06, -0.04, 0.06], [0.06, 0.05, 0.06]),
          // the dial, and a cord that hangs
          cy('#f4f1ea', [-0.05, 0.05, 0.045], [0.06, 0.06, 0.012, 12], {
            rot: [Math.PI / 2, 0, 0],
          }),
          cy('#2b3140', [-0.05, 0.05, 0.052], [0.02, 0.02, 0.012, 8], { rot: [Math.PI / 2, 0, 0] }),
          ...[0, 1, 2, 3].map((i) =>
            cy(shade(PALETTE.coral, 0.7), [0, -0.2 - i * 0.06, 0.02], [0.02, 0.02, 0.02, 6]),
          ),
        ]}
      />
    </group>
  )
}

function Aquarium({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <Solid
        id="aquarium"
        build={() => [
          bx(WOOD, [0, 0.5, 0], [1, 0.96, 0.45]),
          ...cupboard(WOOD, -0.24, 0.5, 0.23, 0.44, 0.7, 1),
          ...cupboard(WOOD, 0.24, 0.5, 0.23, 0.44, 0.7, -1),
          bx(WOOD_DEEP, [0, 1, 0], [1.04, 0.05, 0.48]),
          // the tank frame, gravel, plants and a light hood
          bx(IRON, [0, 1.42, 0], [1, 0.03, 0.42]),
          bx('#c9a178', [0, 1.06, 0], [0.94, 0.06, 0.38]),
          bx('#3f7a4a', [-0.28, 1.16, -0.05], [0.05, 0.2, 0.05]),
          bx('#4f8f57', [-0.2, 1.13, 0.03], [0.05, 0.14, 0.05]),
          bx('#3f7a4a', [0.3, 1.18, -0.02], [0.05, 0.24, 0.05]),
          sp('#8d939c', [0.06, 1.09, 0.06], [0.05, 8]),
          bx(IRON, [0, 1.46, 0], [1.02, 0.07, 0.44]),
        ]}
      />
      <mesh position={[0, 1.24, 0]}>
        <boxGeometry args={[0.96, 0.4, 0.4]} />
        <meshStandardMaterial color={PALETTE.water} transparent opacity={0.5} roughness={0.2} />
      </mesh>
      <mesh position={[inUse ? 0.2 : -0.2, 1.24, 0.06]}>
        <boxGeometry args={[0.12, 0.06, 0.04]} />
        <M color={PALETTE.sunshine} />
      </mesh>
    </group>
  )
}

function Dresser() {
  return (
    <Solid
      id="dresser"
      build={() => [
        bx(WOOD, [0, 0.5, 0], [1.1, 0.78, 0.5]),
        bx(WOOD_DARK, [0, 0.92, 0], [1.14, 0.06, 0.52]),
        ...drawer(WOOD, 0, 0.76, 0.26, 0.98, 0.22),
        ...drawer(WOOD, 0, 0.5, 0.26, 0.98, 0.22),
        ...drawer(WOOD, 0, 0.24, 0.26, 0.98, 0.22),
        ...legs(WOOD_DEEP, 0.94, 0.36, 0.12, 0.09),
        // things left on top of it
        bx(PALETTE.lavender, [-0.3, 0.99, -0.02], [0.16, 0.08, 0.12]),
        cy('#c9744f', [0.3, 1.0, -0.02], [0.06, 0.07, 0.1, 8]),
        sp('#7cbb76', [0.3, 1.09, -0.02], [0.08, 8]),
      ]}
    />
  )
}

function Wardrobe() {
  return (
    <Solid
      id="wardrobe"
      build={() => [
        bx(WOOD_DEEP, [0, 0.07, 0], [1.2, 0.14, 0.58]),
        bx(WOOD, [0, 1.0, -0.02], [1.18, 1.74, 0.54]),
        bx(WOOD_DEEP, [0, 1.94, 0], [1.2, 0.1, 0.6]),
        bx(shade(WOOD_DEEP, 1.1), [0, 1.88, 0.28], [1.2, 0.03, 0.03]),
        // a drawer along the bottom, then two panelled doors
        ...drawer(WOOD, 0, 0.28, 0.26, 1.1, 0.24, 'bar'),
        ...cupboard(WOOD, -0.29, 1.16, 0.26, 0.56, 1.4, 1),
        ...cupboard(WOOD, 0.29, 1.16, 0.26, 0.56, 1.4, -1),
        // the seam down the middle, and a keyhole plate
        bx(shade(WOOD, 0.6), [0, 1.16, 0.25], [0.02, 1.4, 0.02]),
        bx(shade(IRON, 1.3), [-0.05, 1.1, 0.29], [0.03, 0.05, 0.01]),
      ]}
    />
  )
}

function SpaceHeater({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`space-heater:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx('#d8d3c8', [0, 0.3, 0], [0.38, 0.52, 0.2]),
          bx(shade('#d8d3c8', 0.8), [0, 0.03, 0], [0.34, 0.06, 0.24]),
          bx(IRON, [0, 0.3, 0.1], [0.32, 0.44, 0.02]),
          cy(IRON, [0.14, 0.6, 0], [0.025, 0.025, 0.14, 8], { rot: [0, 0, Math.PI / 2] }),
          sp('#8d939c', [-0.13, 0.58, 0.06], [0.035, 8]),
        ]
        for (let i = 0; i < 6; i++) {
          parts.push(
            bx(inUse ? '#f0784f' : '#5c636b', [0, 0.14 + i * 0.07, 0.11], [0.28, 0.03, 0.02]),
          )
        }
        return parts
      }}
    />
  )
}

function AcUnit({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`ac-unit:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx('#eef2f4', [0, 2.0, -0.02], [0.6, 0.3, 0.28]),
          bx(shade('#eef2f4', 0.9), [0, 2.0, 0.12], [0.56, 0.26, 0.03]),
          bx('#cfd6da', [0, 1.88, 0.06], [0.52, 0.05, 0.16]),
          bx(inUse ? PALETTE.softBlue : '#8d939c', [0.22, 2.09, 0.14], [0.04, 0.02, 0.01]),
        ]
        for (let i = 0; i < 4; i++) {
          parts.push(bx('#dbe2e6', [0, 2.1 - i * 0.05, 0.13], [0.5, 0.02, 0.02]))
        }
        return parts
      }}
    />
  )
}

function FloorLamp() {
  return (
    <group>
      <Solid
        id="lamp-floor"
        build={() => [
          cy(PALETTE.roofSlate, [0, 0.03, 0], [0.16, 0.18, 0.06, 12]),
          cy(shade(PALETTE.roofSlate, 1.15), [0, 0.07, 0], [0.1, 0.13, 0.03, 12]),
          cy(PALETTE.roofSlate, [0, 0.78, 0], [0.025, 0.025, 1.44, 8]),
          cy(PALETTE.roofSlate, [0, 1.44, 0], [0.05, 0.05, 0.05, 8]),
        ]}
      />
      <mesh position={[0, 1.6, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.22, 0.3, 12, 1, true]} />
        <meshStandardMaterial
          color={PALETTE.sunshine}
          emissive="#f5d98f"
          emissiveIntensity={0.5}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  )
}

function WallLamp() {
  return (
    <group position={[0, 1.9, 0]}>
      <Solid
        id="lamp-wall"
        build={() => [
          bx(PALETTE.roofSlate, [0, 0, -0.03], [0.16, 0.12, 0.05]),
          bx(PALETTE.roofSlate, [0, 0.04, 0.03], [0.05, 0.05, 0.1]),
        ]}
      />
      <mesh position={[0, 0.12, 0.04]}>
        <cylinderGeometry args={[0.08, 0.12, 0.16, 10, 1, true]} />
        <meshStandardMaterial
          color={PALETTE.sunshine}
          emissive="#f5d98f"
          emissiveIntensity={0.6}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  )
}

function Painting({ accent }: { accent: string }) {
  return (
    <group position={[0, 1.6, 0]}>
      <Solid
        id={`painting:${accent}`}
        build={() => [
          bx(WOOD_DEEP, [0, 0, 0], [0.9, 0.65, 0.05]),
          bx(shade(WOOD_DEEP, 1.2), [0, 0, 0.02], [0.82, 0.57, 0.02]),
          bx('#efe8d8', [0, 0, 0.032], [0.78, 0.53, 0.01]),
          bx(accent, [0, 0.02, 0.038], [0.66, 0.36, 0.008]),
          bx(shade(accent, 0.78), [-0.14, -0.06, 0.042], [0.3, 0.16, 0.006]),
          bx(shade(accent, 1.25), [0.16, 0.08, 0.042], [0.22, 0.12, 0.006]),
        ]}
      />
    </group>
  )
}

function Mirror() {
  return (
    <group position={[0, 1.6, 0]}>
      <Solid
        id="mirror"
        build={() => [
          bx(WOOD_DEEP, [0, 0, 0], [0.7, 0.9, 0.05]),
          bx(shade(WOOD_DEEP, 1.2), [0, 0, 0.022], [0.62, 0.82, 0.01]),
          // The glass is `FrontSide`, so from behind a mirror is its back and
          // nothing else — and its back was one flat brown rectangle hanging in
          // the air. Same treatment as the boards.
          ...wallBack(WOOD_DEEP, 0.7, 0.9, 0, -0.025, 0.025),
        ]}
      />
      <mesh position={[0, 0, 0.032]}>
        <planeGeometry args={[0.58, 0.78]} />
        <meshStandardMaterial color="#cfe4ec" roughness={0.1} metalness={0.6} />
      </mesh>
    </group>
  )
}

function PottedPlant({ accent }: { accent: string }) {
  return (
    <Solid
      id={`plant-potted:${accent}`}
      build={() => [
        cy('#c9744f', [0, 0.18, 0], [0.15, 0.19, 0.36, 10]),
        cy(shade('#c9744f', 0.85), [0, 0.35, 0], [0.16, 0.155, 0.05, 10]),
        cy('#5a4636', [0, 0.365, 0], [0.13, 0.13, 0.02, 10]),
        cy(shade(accent, 0.7), [0, 0.48, 0], [0.02, 0.03, 0.24, 6]),
        // three clusters rather than one blob, so it reads as leaves
        sp(accent, [0, 0.68, 0], [0.2, 10]),
        sp(shade(accent, 1.12), [-0.15, 0.56, 0.08], [0.13, 8]),
        sp(shade(accent, 0.88), [0.16, 0.6, -0.06], [0.12, 8]),
        sp(shade(accent, 1.06), [0.05, 0.82, 0.05], [0.1, 8]),
      ]}
    />
  )
}

function Rug({ accent }: { accent: string }) {
  return (
    <Solid
      id={`rug:${accent}`}
      build={() => [
        bx(accent, [0, 0.025, 0], [2, 0.03, 1.4]),
        bx(shade(accent, 0.82), [0, 0.032, 0], [1.84, 0.02, 1.24]),
        bx(shade(accent, 1.14), [0, 0.038, 0], [1.6, 0.015, 1.0]),
        bx(shade(accent, 0.82), [0, 0.044, 0], [0.9, 0.012, 0.5]),
        // fringe at the two short ends
        ...[-0.99, 0.99].flatMap((x) =>
          [0, 1, 2, 3, 4, 5, 6].map((i) =>
            bx(shade(accent, 1.3), [x, 0.02, -0.6 + i * 0.2], [0.06, 0.015, 0.09]),
          ),
        ),
      ]}
    />
  )
}

// ── The trades ─────────────────────────────────────────────────────────────
//
// Workplaces used to be furnished from the house catalogue, so the sawmill was
// a kitchen counter and two bookcases. These are the tools each trade actually
// works at. `inUse` matters more here than it does indoors: a kiln that is not
// lit and a saw that is not turning are what tell you, from across the street,
// whether anybody is on shift.

function SawBench({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`saw-bench:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx(WOOD, [0, 0.42, 0], [1.85, 0.12, 0.85]),
          bx(shade(WOOD, 0.82), [0, 0.35, 0], [1.75, 0.04, 0.75]),
          // a fence to run the timber against, and a chute for the sawdust
          bx(IRON, [0, 0.54, -0.3], [1.8, 0.12, 0.05]),
          bx(shade(IRON, 1.3), [0, 0.6, -0.3], [1.8, 0.03, 0.07]),
          bx(IRON, [0, 0.2, -0.34], [0.5, 0.3, 0.14]),
          // the blade, stood proud of the table and spun to a disc in use
          cy(
            inUse ? '#d9dde2' : STEEL,
            [0.1, 0.63, 0],
            [0.3, 0.3, inUse ? 0.05 : 0.02, inUse ? 24 : 12],
            {
              rot: [Math.PI / 2, 0, 0],
            },
          ),
          cy(IRON, [0.1, 0.63, 0], [0.08, 0.08, 0.07, 8], { rot: [Math.PI / 2, 0, 0] }),
          bx('#d8b98c', [-0.6, 0.52, 0.06], [0.62, 0.08, 0.42]),
          bx(shade('#d8b98c', 0.86), [-0.6, 0.475, 0.06], [0.62, 0.02, 0.42]),
          // off-cuts and sawdust on the floor at the near side
          bx('#d8b98c', [0.72, 0.05, 0.34], [0.4, 0.06, 0.12], { rot: [0, 0.4, 0] }),
          bx('#c9a178', [0.55, 0.04, 0.4], [0.34, 0.05, 0.1], { rot: [0, -0.2, 0] }),
        ]
        for (const x of [-0.8, 0.8]) {
          for (const z of [-0.32, 0.32]) parts.push(bx(IRON, [x, 0.18, z], [0.1, 0.36, 0.1]))
        }
        parts.push(bx(IRON, [0, 0.12, 0], [1.5, 0.05, 0.05]))
        if (inUse) parts.push(bx('#e8dcc0', [0.1, 0.09, 0.3], [0.5, 0.06, 0.3]))
        return parts
      }}
    />
  )
}

function LogStack() {
  return (
    <Solid
      id="log-stack"
      build={() => {
        const parts: Part[] = []
        const random = lcg(3307)
        // A log lies along x — `rotation-z` tips a cylinder onto that axis, and
        // the old stack put five of them at five *x* offsets, so all five were
        // the same 1.9 m log sitting inside itself. It is a pyramid across the
        // depth of the stack instead: three, then two, then one.
        const rows: Array<[number, number]> = [
          [-0.3, 0.24],
          [0, 0.24],
          [0.3, 0.24],
          [-0.15, 0.6],
          [0.15, 0.6],
          [0, 0.95],
        ]
        for (const [z, y] of rows) {
          const r = span(random, 0.175, 0.2)
          const half = span(random, 0.9, 0.95)
          parts.push(cy(WOOD, [0, y, z], [r, r, half * 2, 10], { rot: [0, 0, Math.PI / 2] }))
          // the cut ends, which is what tells you it is a log and not a pipe
          for (const side of [-1, 1]) {
            parts.push(
              cy('#e0c9a4', [side * (half + 0.005), y, z], [r * 0.96, r * 0.96, 0.02, 10], {
                rot: [0, 0, Math.PI / 2],
              }),
            )
            parts.push(
              cy('#c9b089', [side * (half + 0.016), y, z], [r * 0.45, r * 0.45, 0.01, 10], {
                rot: [0, 0, Math.PI / 2],
              }),
            )
          }
        }
        // uprights, so the bottom row is held rather than floating
        for (const x of [-0.92, 0.92]) {
          parts.push(bx(WOOD_DEEP, [x, 0.5, -0.48], [0.09, 1, 0.09]))
          parts.push(bx(WOOD_DEEP, [x, 0.5, 0.48], [0.09, 1, 0.09]))
          parts.push(bx(WOOD_DEEP, [x, 0.03, 0], [0.12, 0.06, 1]))
        }
        return parts
      }}
    />
  )
}

function LumberRack() {
  return (
    <Solid
      id="lumber-rack"
      build={() => {
        const parts: Part[] = [
          bx(IRON, [-0.7, 0.6, 0], [0.12, 1.2, 0.5]),
          bx(IRON, [0.7, 0.6, 0], [0.12, 1.2, 0.5]),
          bx(IRON, [0, 0.06, 0], [1.6, 0.12, 0.5]),
          bx(IRON, [-0.7, 0.7, 0], [0.3, 0.05, 0.05], { rot: [0, 0, -0.7] }),
          bx(IRON, [0.7, 0.7, 0], [0.3, 0.05, 0.05], { rot: [0, 0, 0.7] }),
        ]
        // boards of different lengths and tones, not three identical planks
        const random = lcg(8123)
        const tones = ['#d8b98c', '#e0c9a4', '#c9a178', '#d0ab7c']
        for (const y of [0.32, 0.72, 1.12]) {
          let stack = y
          const count = 3 + Math.floor(random() * 3)
          for (let i = 0; i < count; i++) {
            const t = span(random, 0.03, 0.05)
            parts.push(
              bx(
                pick(random, tones),
                [span(random, -0.1, 0.1), stack + t / 2, span(random, -0.05, 0.05)],
                [span(random, 1.3, 1.5), t, span(random, 0.28, 0.4)],
              ),
            )
            stack += t + 0.005
          }
          parts.push(bx(IRON, [0, y - 0.03, 0], [1.5, 0.05, 0.45]))
        }
        return parts
      }}
    />
  )
}

function BrickKiln({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`brick-kiln:${inUse}`}
      build={() => {
        const parts: Part[] = [bx('#8f4634', [0, 0.05, 0], [2, 0.1, 1.6])]
        // brick courses, alternating tone, rather than one red block
        for (let row = 0; row < 8; row++) {
          const y = 0.16 + row * 0.21
          parts.push(
            bx(row % 2 ? '#a8563f' : '#9d4f3a', [0, y, 0], [1.92 - (row % 2) * 0.03, 0.2, 1.5]),
          )
        }
        parts.push(
          bx('#7d3d2d', [0, 1.78, 0], [2, 0.12, 1.6]),
          // chimney with a cap
          bx('#8f4634', [0.6, 2.2, -0.4], [0.4, 0.9, 0.4]),
          bx('#6f3325', [0.6, 2.68, -0.4], [0.5, 0.08, 0.5]),
          bx('#4a4a4a', [0.6, 2.78, -0.4], [0.22, 0.16, 0.22]),
          // the mouth: an arch of iron, dark when cold and glowing when fired
          bx(IRON, [0, 0.58, 0.78], [0.92, 1.0, 0.06]),
          bx(inUse ? '#ff8534' : '#241a16', [0, 0.55, 0.81], [0.72, 0.82, 0.03]),
          bx(IRON, [0, 1.06, 0.82], [0.86, 0.1, 0.05]),
          bx(IRON, [-0.44, 0.58, 0.82], [0.06, 0.9, 0.05]),
          bx(IRON, [0.44, 0.58, 0.82], [0.06, 0.9, 0.05]),
          bx(STEEL, [0.3, 0.55, 0.86], [0.05, 0.18, 0.05]),
          // a stack of fired bricks beside it
          bx('#b45f43', [-0.72, 0.12, 0.72], [0.42, 0.22, 0.28]),
          bx('#b45f43', [-0.72, 0.34, 0.72], [0.42, 0.2, 0.26], { rot: [0, 0.3, 0] }),
        )
        if (inUse) {
          parts.push(bx('#ffb066', [0, 0.2, 0.84], [0.6, 0.16, 0.02]))
        }
        return parts
      }}
    />
  )
}

function ClayPress({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`clay-press:${inUse}`}
      build={() => [
        bx(IRON, [0, 0.35, 0], [1.3, 0.7, 0.85]),
        bx(shade(IRON, 1.3), [0, 0.4, 0.43], [1.1, 0.34, 0.03]),
        bx(shade(IRON, 0.7), [0, 0.04, 0], [1.36, 0.08, 0.9]),
        bx('#8a6a52', [0, 0.75, 0], [1.1, 0.12, 0.7]),
        // a hopper for the clay
        bx('#6f4b39', [-0.36, 0.92, -0.12], [0.4, 0.24, 0.4]),
        bx('#5a3f30', [-0.36, 1.03, -0.12], [0.44, 0.03, 0.44]),
        // the ram, down while it is pressing
        bx(STEEL, [0, inUse ? 0.95 : 1.2, 0], [0.5, 0.34, 0.5]),
        bx(shade(STEEL, 0.82), [0, inUse ? 0.79 : 1.04, 0], [0.44, 0.04, 0.44]),
        bx(IRON, [0, 1.45, 0], [0.9, 0.14, 0.6]),
        bx(STEEL, [-0.4, 1.15, 0], [0.09, 0.6, 0.09]),
        bx(STEEL, [0.4, 1.15, 0], [0.09, 0.6, 0.09]),
        // the lever you pull it down with
        bx(IRON, [0.55, 1.42, 0.2], [0.5, 0.05, 0.05], { rot: [0, 0, inUse ? -0.5 : 0.3] }),
        sp(PALETTE.coral, [0.78, 1.5, 0.2], [0.05, 8]),
        // pressed blocks coming off the far end
        bx('#a8563f', [0.5, 0.85, 0.16], [0.24, 0.1, 0.16]),
        bx('#a8563f', [0.5, 0.95, 0.16], [0.24, 0.1, 0.16], { rot: [0, 0.2, 0] }),
      ]}
    />
  )
}

function MilkingStall() {
  return (
    <Solid
      id="milking-stall"
      build={() => {
        const parts: Part[] = [
          bx('#b9bfc4', [0, 0.06, 0], [1.75, 0.12, 1.15]),
          bx(shade('#b9bfc4', 0.85), [0, 0.13, 0], [1.5, 0.02, 0.9]),
        ]
        for (const x of [-0.85, 0.85]) {
          parts.push(bx(WOOD, [x, 0.6, 0], [0.1, 1.2, 0.1]))
          parts.push(bx(WOOD, [x, 0.6, -0.5], [0.1, 1.2, 0.1]))
          parts.push(bx(WOOD, [x, 0.5, -0.25], [0.08, 0.08, 0.5]))
          parts.push(bx(WOOD, [x, 0.95, -0.25], [0.08, 0.08, 0.5]))
        }
        parts.push(bx(WOOD, [0, 0.5, -0.5], [1.7, 0.09, 0.09]))
        parts.push(bx(WOOD, [0, 0.95, -0.5], [1.7, 0.09, 0.09]))
        // a feed trough at the head, a pail and a stool
        parts.push(bx(WOOD_DEEP, [0, 0.3, -0.48], [1.1, 0.22, 0.28]))
        parts.push(bx('#d8c46a', [0, 0.42, -0.48], [0.98, 0.08, 0.2]))
        parts.push(cy(STEEL, [0.35, 0.28, 0.3], [0.19, 0.15, 0.32, 12]))
        parts.push(tor(STEEL, [0.35, 0.44, 0.3], [0.19, 0.02, 5, 12], { rot: [Math.PI / 2, 0, 0] }))
        parts.push(cy(WOOD_DARK, [-0.4, 0.24, 0.34], [0.16, 0.16, 0.04, 10]))
        for (const [sx, sz] of [
          [-0.5, 0.26],
          [-0.3, 0.26],
          [-0.4, 0.44],
        ]) {
          parts.push(bx(WOOD_DARK, [sx!, 0.11, sz!], [0.04, 0.22, 0.04]))
        }
        return parts
      }}
    />
  )
}

function MilkChurn() {
  return (
    <Solid
      id="milk-churn"
      build={() => [
        cy(STEEL, [0, 0.5, 0], [0.34, 0.4, 1, 14]),
        cy(IRON, [0, 1.04, 0], [0.28, 0.34, 0.12, 14]),
        cy(shade(STEEL, 1.15), [0, 1.12, 0], [0.26, 0.28, 0.06, 14]),
        bx(WOOD, [0, 1.22, 0], [0.07, 0.24, 0.07]),
        cy(IRON, [0, 0.35, 0], [0.395, 0.395, 0.05, 14]),
        cy(IRON, [0, 0.7, 0], [0.36, 0.36, 0.05, 14]),
        cy(shade(STEEL, 0.86), [0, 0.03, 0], [0.41, 0.41, 0.06, 14]),
        // handles, and a painted band with the dairy's mark on it
        tor(IRON, [0.32, 0.95, 0], [0.07, 0.018, 5, 10], { rot: [Math.PI / 2, 0.4, 0] }),
        tor(IRON, [-0.32, 0.95, 0], [0.07, 0.018, 5, 10], { rot: [Math.PI / 2, -0.4, 0] }),
        bx(PALETTE.softBlue, [0, 0.55, 0.37], [0.22, 0.14, 0.02]),
      ]}
    />
  )
}

function ShopShelf() {
  return (
    <Solid
      id="shop-shelf"
      build={() => {
        const parts: Part[] = [
          bx('#d5d9dd', [0, 0.9, -0.2], [1.75, 1.8, 0.1]),
          bx(shade('#d5d9dd', 0.88), [0, 0.06, -0.02], [1.75, 0.12, 0.4]),
          bx('#c4c9ce', [-0.87, 0.9, -0.05], [0.05, 1.8, 0.4]),
          bx('#c4c9ce', [0.87, 0.9, -0.05], [0.05, 1.8, 0.4]),
        ]
        const random = lcg(5501)
        const goods = [
          PALETTE.salmon,
          PALETTE.sunshine,
          PALETTE.softBlue,
          PALETTE.grass,
          '#e0b48a',
          '#d8d2c0',
        ]
        for (const y of [0.35, 0.8, 1.25, 1.65]) {
          parts.push(bx('#e6eaee', [0, y, 0], [1.75, 0.07, 0.42]))
          parts.push(bx('#b6bcc2', [0, y + 0.045, 0.2], [1.75, 0.05, 0.02]))
          // stock: tins, boxes and packets of different sizes
          let x = -0.8
          while (x < 0.78) {
            const roll = random()
            const colour = pick(random, goods)
            if (roll < 0.4) {
              const r = span(random, 0.05, 0.075)
              parts.push(cy(colour, [x + r, y + 0.15, 0], [r, r, 0.22, 10]))
              parts.push(
                cy(shade(colour, 0.75), [x + r, y + 0.2, 0], [r * 1.02, r * 1.02, 0.06, 10]),
              )
              x += r * 2 + 0.03
            } else {
              const w = span(random, 0.14, 0.24)
              const h = span(random, 0.16, 0.28)
              parts.push(
                bx(colour, [x + w / 2, y + 0.035 + h / 2, 0], [w, h, span(random, 0.16, 0.26)]),
              )
              parts.push(
                bx(
                  shade(colour, 1.25),
                  [x + w / 2, y + 0.035 + h * 0.7, 0.13],
                  [w * 0.7, h * 0.3, 0.01],
                ),
              )
              x += w + 0.025
            }
          }
        }
        return parts
      }}
    />
  )
}

function ShopTill({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`shop-till:${inUse}`}
      build={() => [
        bx(WOOD, [0, 0.5, 0], [1.2, 1, 0.68]),
        bx(shade(WOOD, 0.78), [0, 0.05, 0], [1.14, 0.1, 0.62]),
        ...cupboard(WOOD, -0.3, 0.55, 0.35, 0.5, 0.72, 1),
        ...drawer(WOOD, 0.3, 0.86, 0.35, 0.5, 0.16, 'bar'),
        bx(shade(WOOD, 0.92), [0.3, 0.5, 0.35], [0.5, 0.5, 0.03]),
        bx('#e8e0d0', [0, 1.02, 0], [1.28, 0.06, 0.74]),
        bx(shade('#e8e0d0', 0.85), [0, 0.985, 0.36], [1.28, 0.02, 0.02]),
        // the register, with its drawer out while somebody is being served
        bx(IRON, [0.28, 1.17, -0.05], [0.42, 0.24, 0.36]),
        bx(shade(IRON, 1.4), [0.28, 1.3, -0.05], [0.36, 0.03, 0.3]),
        bx('#2f4f3f', [0.28, 1.28, 0.1], [0.24, 0.08, 0.02], { rot: [-0.4, 0, 0] }),
        bx(STEEL, [0.28, 1.1, inUse ? 0.3 : 0.13], [0.38, 0.1, 0.3]),
        bx(
          inUse ? PALETTE.grass : shade(STEEL, 0.85),
          [0.28, 1.16, inUse ? 0.44 : 0.27],
          [0.3, 0.02, 0.02],
        ),
        // goods waiting to be rung up
        bx(PALETTE.salmon, [-0.35, 1.11, 0.04], [0.16, 0.12, 0.14]),
        cy(PALETTE.sunshine, [-0.12, 1.13, -0.08], [0.05, 0.05, 0.16, 10]),
        bx('#d8d2c0', [-0.3, 1.09, -0.16], [0.2, 0.08, 0.14]),
      ]}
    />
  )
}

function RepairBay({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`repair-bay:${inUse}`}
      build={() => [
        bx(IRON, [0, 0.16, -0.62], [2.15, 0.32, 0.5]),
        bx(IRON, [0, 0.16, 0.62], [2.15, 0.32, 0.5]),
        bx(shade(IRON, 1.25), [0, 0.33, -0.62], [2.15, 0.03, 0.44]),
        bx(shade(IRON, 1.25), [0, 0.33, 0.62], [2.15, 0.03, 0.44]),
        bx('#3b3f45', [0, 0.04, 0], [2.15, 0.08, 1.35]),
        bx('#2b2f34', [0, 0.09, 0], [1.9, 0.02, 0.6]),
        // the hoist
        bx(PALETTE.coral, [-0.8, 1.1, 0], [0.14, 2.2, 0.14]),
        bx(shade(PALETTE.coral, 0.8), [-0.8, 0.06, 0], [0.4, 0.12, 0.4]),
        bx(PALETTE.coral, [-0.1, 2.1, 0], [1.5, 0.14, 0.14]),
        bx(shade(PALETTE.coral, 0.8), [-0.55, 1.9, 0], [0.5, 0.05, 0.05], { rot: [0, 0, 0.7] }),
        cy(IRON, [0.5, inUse ? 1.35 : 1.85, 0], [0.012, 0.012, 0.5, 6]),
        bx(STEEL, [0.5, inUse ? 0.95 : 1.55, 0], [0.42, 0.42, 0.42]),
        bx(shade(STEEL, 0.8), [0.5, inUse ? 1.17 : 1.77, 0], [0.2, 0.04, 0.2]),
        // a toolbox and a drip tray
        bx('#c94a3c', [0.85, 0.14, -0.55], [0.42, 0.2, 0.24]),
        bx(shade('#c94a3c', 0.8), [0.85, 0.25, -0.55], [0.42, 0.03, 0.24]),
        bx(IRON, [0.85, 0.3, -0.55], [0.14, 0.04, 0.04]),
        bx('#4f545b', [0, 0.1, 0], [0.6, 0.03, 0.4]),
      ]}
    />
  )
}

function ToolBoard() {
  return (
    <Solid
      id="tool-board"
      build={() => {
        const parts: Part[] = [
          bx('#b98b5e', [0, 0.95, -0.12], [1.4, 1.1, 0.06]),
          bx(shade('#b98b5e', 0.78), [0, 0.95, -0.09], [1.32, 1.02, 0.01]),
          bx('#6f4b39', [0, 1.51, -0.12], [1.44, 0.06, 0.08]),
          bx('#6f4b39', [0, 0.39, -0.12], [1.44, 0.06, 0.1]),
        ]
        // a hammer, a saw, a spanner and a mallet — not four identical sticks
        parts.push(bx(WOOD_DARK, [-0.52, 0.9, -0.05], [0.045, 0.4, 0.045]))
        parts.push(bx(IRON, [-0.52, 1.12, -0.05], [0.2, 0.07, 0.07]))
        parts.push(bx(STEEL, [-0.15, 0.98, -0.05], [0.08, 0.5, 0.02]))
        parts.push(bx(STEEL, [-0.15, 0.98, -0.05], [0.26, 0.36, 0.015], { rot: [0, 0, 0.3] }))
        parts.push(bx(WOOD_DEEP, [-0.15, 1.22, -0.05], [0.14, 0.09, 0.05]))
        parts.push(bx(STEEL, [0.2, 0.95, -0.05], [0.05, 0.42, 0.02]))
        parts.push(bx(STEEL, [0.2, 1.17, -0.05], [0.13, 0.09, 0.025]))
        parts.push(bx(STEEL, [0.2, 0.75, -0.05], [0.11, 0.08, 0.025]))
        parts.push(bx(WOOD_DARK, [0.55, 0.88, -0.05], [0.04, 0.44, 0.04]))
        parts.push(
          cy(WOOD_DEEP, [0.55, 1.15, -0.05], [0.07, 0.07, 0.18, 8], { rot: [0, 0, Math.PI / 2] }),
        )
        // nails and screws in a tray on the bottom rail
        parts.push(bx('#8a5b46', [-0.3, 0.46, -0.06], [0.24, 0.08, 0.1]))
        parts.push(bx(STEEL, [-0.3, 0.5, -0.06], [0.2, 0.02, 0.07]))
        return parts
      }}
    />
  )
}

function Blackboard({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`blackboard:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx(WOOD_DEEP, [0, 1.25, -0.03], [2.3, 1.4, 0.06]),
          bx('#2f3a33', [0, 1.25, 0.02], [2.16, 1.26, 0.05]),
          ...wallBack(WOOD_DEEP, 2.3, 1.4, 1.25, -0.06),
          bx(WOOD, [0, 0.56, 0.03], [2.3, 0.12, 0.16]),
          bx(shade(WOOD, 0.85), [0, 0.62, 0.09], [2.3, 0.02, 0.04]),
          // chalk and a duster on the tray
          bx('#f4f1ea', [-0.7, 0.64, 0.05], [0.09, 0.02, 0.02]),
          bx('#f4f1ea', [-0.58, 0.64, 0.06], [0.09, 0.02, 0.02]),
          bx(PALETTE.sunshine, [-0.45, 0.64, 0.05], [0.09, 0.02, 0.02]),
          bx('#6f4b39', [0.75, 0.66, 0.05], [0.18, 0.07, 0.08]),
        ]
        if (inUse) {
          const random = lcg(2027)
          for (let row = 0; row < 5; row++) {
            let x = -0.9
            const y = 1.75 - row * 0.22
            while (x < 0.85) {
              const w = span(random, 0.12, 0.34)
              parts.push(bx('#e8eae0', [x + w / 2, y, 0.05], [w, 0.028, 0.008]))
              x += w + span(random, 0.06, 0.16)
            }
          }
        }
        return parts
      }}
    />
  )
}

function ExamCouch() {
  return (
    <Solid
      id="exam-couch"
      build={() => {
        const parts: Part[] = [
          bx(IRON, [0, 0.3, 0], [1.85, 0.14, 0.75]),
          bx('#8fb8de', [0, 0.48, 0], [1.85, 0.22, 0.75]),
          bx(shade('#8fb8de', 1.12), [0, 0.59, 0], [1.75, 0.02, 0.65]),
          bx('#8fb8de', [-0.62, 0.63, 0], [0.6, 0.2, 0.73], { rot: [0, 0, -0.32] }),
          // the paper roll every examination couch has on it
          cy('#f4f1ea', [-0.86, 0.78, 0], [0.06, 0.06, 0.72, 10], { rot: [Math.PI / 2, 0, 0] }),
          bx('#f7f5ee', [0.1, 0.6, 0], [1.4, 0.01, 0.5]),
          // a drawer under the head end
          bx(shade(IRON, 1.3), [-0.5, 0.22, 0.3], [0.5, 0.12, 0.06]),
          bx(STEEL, [-0.5, 0.22, 0.34], [0.18, 0.03, 0.03]),
        ]
        for (const x of [-0.8, 0.8]) {
          for (const z of [-0.28, 0.28]) parts.push(bx(STEEL, [x, 0.12, z], [0.07, 0.24, 0.07]))
        }
        parts.push(bx(STEEL, [0, 0.06, 0], [1.6, 0.05, 0.05]))
        return parts
      }}
    />
  )
}

function MedicineCabinet({ inUse }: { inUse: boolean }) {
  return (
    <group>
      <Solid
        id={`medicine-cabinet:${inUse}`}
        build={() => {
          const parts: Part[] = [
            bx('#e2e8ea', [0, 1.15, -0.16], [0.95, 1, 0.06]),
            bx('#eef2f4', [-0.46, 1.15, -0.02], [0.05, 1, 0.32]),
            bx('#eef2f4', [0.46, 1.15, -0.02], [0.05, 1, 0.32]),
            bx('#eef2f4', [0, 1.63, -0.02], [0.95, 0.06, 0.32]),
            bx('#eef2f4', [0, 0.67, -0.02], [0.95, 0.06, 0.32]),
            bx('#c8d2d8', [0, 0.95, -0.03], [0.86, 0.03, 0.28]),
            bx('#c8d2d8', [0, 1.32, -0.03], [0.86, 0.03, 0.28]),
            // bottles and boxes behind the glass — the point of a glass door
            bx('#f4f1ea', [-0.28, 0.83, -0.04], [0.14, 0.2, 0.12]),
            bx(PALETTE.coral, [-0.28, 0.9, 0.02], [0.1, 0.06, 0.01]),
            cy('#cfe0d0', [-0.06, 0.85, -0.04], [0.05, 0.05, 0.2, 10]),
            cy('#e8d9a8', [0.08, 0.83, -0.04], [0.045, 0.045, 0.16, 10]),
            bx('#dfe6ea', [0.28, 0.82, -0.04], [0.16, 0.14, 0.12]),
            cy('#cddcea', [-0.24, 1.22, -0.04], [0.05, 0.05, 0.18, 10]),
            bx('#f4f1ea', [0, 1.2, -0.04], [0.2, 0.14, 0.12]),
            cy('#e8b0a0', [0.26, 1.21, -0.04], [0.045, 0.045, 0.16, 10]),
            // the cross, so it reads as a clinic and not a kitchen cupboard
            bx(PALETTE.coral, [0, 1.75, 0.02], [0.28, 0.08, 0.02]),
            bx(PALETTE.coral, [0, 1.75, 0.02], [0.08, 0.28, 0.02]),
          ]
          return parts
        }}
      />
      <group position={[-0.46, 1.15, 0.13]} rotation-y={inUse ? -1.1 : 0}>
        <mesh position={[0.46, 0, 0]}>
          <boxGeometry args={[0.92, 0.96, 0.04]} />
          <meshStandardMaterial color="#cfe6ef" transparent opacity={0.5} roughness={0.2} />
        </mesh>
        <mesh position={[0.86, 0, 0.03]}>
          <boxGeometry args={[0.03, 0.16, 0.03]} />
          <M color={STEEL} />
        </mesh>
      </group>
    </group>
  )
}

function PrepStation({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`prep-station:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx(STEEL, [0, 0.5, 0], [1.55, 0.82, 0.78]),
          bx(shade(STEEL, 0.78), [0, 0.06, 0], [1.5, 0.12, 0.72]),
          bx(shade(STEEL, 1.12), [0, 0.95, 0], [1.62, 0.07, 0.84]),
          bx(shade(STEEL, 0.85), [0, 0.91, 0.42], [1.62, 0.03, 0.03]),
          // an undershelf with pans on it
          bx(shade(STEEL, 0.9), [0, 0.3, 0], [1.45, 0.04, 0.66]),
          cy('#b0b7bf', [-0.45, 0.4, 0], [0.16, 0.13, 0.16, 12]),
          cy('#b0b7bf', [0, 0.38, 0.06], [0.13, 0.11, 0.12, 12]),
          bx('#c9a178', [0.45, 0.36, 0], [0.3, 0.08, 0.3]),
          // board, knife and a bowl
          bx(WOOD, [-0.3, 1.01, 0.05], [0.5, 0.05, 0.36]),
          bx(shade(WOOD, 0.85), [-0.3, 0.995, 0.05], [0.5, 0.02, 0.36]),
          bx(STEEL, [0.02, 1.0, 0.14], [0.22, 0.02, 0.05]),
          bx(WOOD_DEEP, [0.16, 1.0, 0.14], [0.1, 0.03, 0.04]),
          cy('#e8e0d0', [0.45, 1.03, 0], [0.18, 0.13, 0.1, 12]),
          cy(shade('#e8e0d0', 0.85), [0.45, 1.07, 0], [0.16, 0.16, 0.02, 12]),
        ]
        if (inUse) {
          for (const x of [-0.42, -0.3, -0.18]) {
            parts.push(bx(PALETTE.grass, [x, 1.06, 0.05], [0.06, 0.05, 0.2]))
            parts.push(bx(shade(PALETTE.grass, 0.8), [x, 1.09, 0.05], [0.05, 0.02, 0.18]))
          }
        }
        return parts
      }}
    />
  )
}

function ServicePass({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`service-pass:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx('#c8ccd4', [0, 0.5, 0], [1.55, 0.94, 0.55]),
          bx(shade('#c8ccd4', 0.78), [0, 0.04, 0], [1.5, 0.08, 0.5]),
          bx(shade('#c8ccd4', 0.9), [0, 0.5, 0.28], [1.45, 0.8, 0.02]),
          bx(STEEL, [0, 1.04, 0], [1.62, 0.08, 0.62]),
          bx(shade(STEEL, 1.15), [0, 1.0, 0.32], [1.62, 0.03, 0.03]),
          // the gantry and its heat lamp
          bx(IRON, [-0.7, 1.35, -0.2], [0.06, 0.6, 0.06]),
          bx(IRON, [0.7, 1.35, -0.2], [0.06, 0.6, 0.06]),
          bx(IRON, [0, 1.62, -0.1], [1.4, 0.1, 0.22], { rot: [0.2, 0, 0] }),
          bx(inUse ? '#ffb066' : '#5a5148', [0, 1.54, 0], [1.1, 0.05, 0.12]),
          // a shelf of tickets and a bell
          bx(STEEL, [0.6, 1.2, -0.16], [0.3, 0.02, 0.2]),
          cy(STEEL, [0.6, 1.26, -0.16], [0.07, 0.09, 0.1, 12]),
        ]
        if (inUse) {
          for (const x of [-0.4, 0.1]) {
            parts.push(cy('#f4f1ea', [x, 1.12, 0], [0.19, 0.19, 0.06, 14]))
            parts.push(cy('#e8c88a', [x, 1.16, 0], [0.13, 0.13, 0.04, 12]))
          }
        }
        return parts
      }}
    />
  )
}

function FilingCabinet({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`filing-cabinet:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx('#9fa8ae', [0, 0.68, -0.05], [0.85, 1.36, 0.5]),
          bx(shade('#9fa8ae', 0.78), [0, 0.03, -0.05], [0.8, 0.06, 0.46]),
          bx(shade('#9fa8ae', 1.15), [0, 1.37, -0.05], [0.87, 0.03, 0.52]),
          bx('#f4f1ea', [0.2, 1.42, -0.05], [0.24, 0.06, 0.3]),
          cy('#7cbb76', [-0.22, 1.46, -0.05], [0.07, 0.09, 0.14, 10]),
        ]
        for (const [i, y] of [0.28, 0.68, 1.08].entries()) {
          const out = i === 1 && inUse
          const z = out ? 0.42 : 0.24
          parts.push(bx('#b6bec4', [0, y, z], [0.78, 0.34, 0.06]))
          parts.push(bx(shade('#b6bec4', 0.82), [0, y, z + 0.03], [0.7, 0.26, 0.01]))
          parts.push(bx(IRON, [0, y - 0.06, z + 0.04], [0.24, 0.04, 0.04]))
          parts.push(bx('#f4f1ea', [0, y + 0.09, z + 0.032], [0.16, 0.05, 0.005]))
          if (out) {
            for (const [j, x] of [-0.24, -0.08, 0.08, 0.24].entries()) {
              parts.push(bx(j % 2 ? '#e8dcc0' : '#f4f1ea', [x, y + 0.12, 0.28], [0.12, 0.22, 0.24]))
            }
          }
        }
        return parts
      }}
    />
  )
}

function CaseBoard() {
  return (
    <Solid
      id="case-board"
      build={() => {
        const parts: Part[] = [
          bx('#6f4b39', [0, 1.2, -0.06], [1.66, 1.16, 0.05]),
          bx('#c9a178', [0, 1.2, -0.03], [1.56, 1.06, 0.03]),
          ...wallBack('#6f4b39', 1.66, 1.16, 1.2, -0.085),
        ]
        const pins: Array<[number, number, string]> = [
          [-0.5, 1.35, PALETTE.sunshine],
          [-0.1, 1.15, '#f4f1ea'],
          [0.35, 1.4, PALETTE.softBlue],
          [0.55, 1.05, '#f4f1ea'],
          [-0.25, 0.85, PALETTE.salmon],
          [0.15, 0.82, '#f4f1ea'],
        ]
        for (const [x, y, colour] of pins) {
          parts.push(
            bx(colour, [x, y, -0.005], [0.22, 0.28, 0.008], { rot: [0, 0, (x + y) * 0.06] }),
          )
          parts.push(bx(shade(colour, 0.75), [x, y - 0.06, 0.0], [0.14, 0.02, 0.004]))
          parts.push(sp(PALETTE.coral, [x, y + 0.12, 0.006], [0.016, 6]))
        }
        // string between the pins, which is what makes it a case board
        parts.push(bx('#d4483c', [-0.3, 1.26, 0.008], [0.44, 0.008, 0.004], { rot: [0, 0, -0.42] }))
        parts.push(bx('#d4483c', [0.13, 1.28, 0.008], [0.5, 0.008, 0.004], { rot: [0, 0, 0.48] }))
        parts.push(bx('#d4483c', [-0.18, 1.0, 0.008], [0.6, 0.008, 0.004], { rot: [0, 0, 0.5] }))
        return parts
      }}
    />
  )
}

function HoseRack() {
  return (
    <Solid
      id="hose-rack"
      build={() => {
        const parts: Part[] = [
          bx('#8a5b46', [0, 1, -0.18], [1.35, 1.5, 0.06]),
          bx(shade('#8a5b46', 0.8), [0, 1, -0.14], [1.25, 1.4, 0.02]),
          bx('#6f4b39', [0, 1.77, -0.18], [1.4, 0.07, 0.1]),
          ...wallBack('#8a5b46', 1.35, 1.5, 1, -0.21),
        ]
        for (const x of [-0.32, 0.32]) {
          for (const y of [0.65, 1.25]) {
            parts.push(cy(IRON, [x, y, -0.06], [0.05, 0.05, 0.16, 8], { rot: [Math.PI / 2, 0, 0] }))
            parts.push(
              tor(PALETTE.coral, [x, y, 0.04], [0.22, 0.07, 6, 16], { rot: [Math.PI / 2, 0, 0] }),
            )
            parts.push(
              tor(shade(PALETTE.coral, 0.8), [x, y, 0.04], [0.13, 0.05, 6, 14], {
                rot: [Math.PI / 2, 0, 0],
              }),
            )
            parts.push(
              cy(STEEL, [x + 0.2, y - 0.2, 0.06], [0.03, 0.04, 0.14, 8], { rot: [0, 0, 0.6] }),
            )
          }
        }
        // a standpipe key and a nozzle hung between the coils
        parts.push(bx(STEEL, [0, 1.5, 0.0], [0.05, 0.34, 0.05]))
        parts.push(bx(STEEL, [0, 1.66, 0.0], [0.18, 0.05, 0.05]))
        return parts
      }}
    />
  )
}

function KitLocker({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`kit-locker:${inUse}`}
      build={() => {
        const body = '#b8352c'
        const parts: Part[] = [
          bx(body, [0, 0.95, -0.16], [1.15, 1.9, 0.4]),
          bx(shade(body, 0.72), [0, 0.05, -0.14], [1.1, 0.1, 0.42]),
          bx(shade(body, 1.2), [0, 1.92, -0.14], [1.18, 0.06, 0.46]),
          // the shelf, the helmet, and a coat on a hook
          bx(shade(body, 0.8), [0, 1.42, -0.16], [1.05, 0.04, 0.36]),
          sp(PALETTE.sunshine, [-0.28, 1.52, -0.12], [0.17, 12]),
          bx(shade(PALETTE.sunshine, 0.8), [-0.28, 1.46, -0.02], [0.3, 0.05, 0.12]),
          bx('#2f3a44', [0.26, 1.05, -0.14], [0.34, 0.66, 0.14]),
          bx(PALETTE.sunshine, [0.26, 1.16, -0.06], [0.34, 0.06, 0.02]),
          bx('#2f3a44', [-0.2, 0.5, -0.14], [0.3, 0.6, 0.14]),
          bx('#3a3f45', [0.3, 0.3, -0.1], [0.28, 0.5, 0.22]),
          // The back of it: a pressed panel with stiffening ribs and a vent.
          // A locker seen from behind used to be one flat red rectangle, which
          // is what you get looking down into a fire station with the walls cut.
          bx(shade(body, 0.6), [0, 0.95, -0.375], [1.14, 1.88, 0.03]),
          bx(shade(body, 0.74), [-0.44, 0.95, -0.4], [0.08, 1.78, 0.03]),
          bx(shade(body, 0.74), [0.44, 0.95, -0.4], [0.08, 1.78, 0.03]),
          bx(shade(body, 0.74), [0, 1.83, -0.4], [0.94, 0.08, 0.03]),
          bx(shade(body, 0.74), [0, 0.17, -0.4], [0.94, 0.08, 0.03]),
          bx(IRON, [0, 1.58, -0.405], [0.34, 0.22, 0.02]),
          ...[0, 1, 2, 3].map((i) =>
            bx('#20242a', [0, 1.66 - i * 0.055, -0.418], [0.3, 0.02, 0.01]),
          ),
        ]
        for (const side of [-1, 1]) {
          const turn =
            side < 0 && inUse
              ? { rot: [0, 1.15, 0] as const, about: [-0.56, 0.95, 0.06] as const }
              : {}
          parts.push(bx('#c94a3c', [side * 0.28, 0.95, 0.07], [0.55, 1.86, 0.05], turn))
          parts.push(
            bx(shade('#c94a3c', 0.85), [side * 0.28, 0.95, 0.095], [0.44, 1.72, 0.015], turn),
          )
          parts.push(bx(IRON, [side * 0.045, 0.95, 0.11], [0.03, 0.2, 0.03], turn))
          parts.push(bx('#f4f1ea', [side * 0.28, 1.55, 0.1], [0.2, 0.14, 0.01], turn))
        }
        return parts
      }}
    />
  )
}

/**
 * Desk and bench, with the bench *behind*.
 *
 * +z is the way a piece looks, and a pupil looks at the blackboard, so the
 * desktop goes in front of the child and the seat goes behind them. Drawn the
 * other way round the whole class had its back to the teacher and its knees
 * in the aisle.
 */
function PupilDesk() {
  return (
    <Solid
      id="pupil-desk"
      build={() => {
        const parts: Part[] = [
          bx(WOOD_PALE, [0, 0.66, 0.28], [0.95, 0.06, 0.5]),
          bx(shade(WOOD_PALE, 0.85), [0, 0.625, 0.28], [0.9, 0.02, 0.44]),
          bx(WOOD, [0, 0.62, 0.5], [0.95, 0.09, 0.08]),
          // an inkwell and a book, so the lid is not bare
          cy('#2b3140', [0.36, 0.7, 0.12], [0.035, 0.035, 0.03, 8]),
          bx(PALETTE.softBlue, [-0.1, 0.7, 0.26], [0.22, 0.03, 0.16]),
          bx('#f4f1ea', [-0.1, 0.72, 0.26], [0.2, 0.015, 0.15]),
          cy(PALETTE.coral, [0.14, 0.7, 0.32], [0.008, 0.008, 0.16, 6], { rot: [0, 0.4, 1.5] }),
          bx(WOOD_PALE, [0, 0.42, -0.32], [0.9, 0.06, 0.3]),
          bx(WOOD, [0, 0.56, -0.44], [0.9, 0.22, 0.04]),
        ]
        for (const x of [-0.4, 0.4]) {
          for (const z of [0.1, 0.46]) parts.push(bx(IRON, [x, 0.32, z], [0.06, 0.62, 0.06]))
          parts.push(bx(IRON, [x, 0.2, -0.32], [0.05, 0.4, 0.05]))
          parts.push(bx(IRON, [x, 0.02, 0.28], [0.06, 0.04, 0.44]))
        }
        return parts
      }}
    />
  )
}

// ── the rest of a working day ─────────────────────────────────────────────
//
// A trade used to own two tools, so a shift was two things done over and over
// for nine hours. These are the other two, per trade, and the point of drawing
// each one differently is the owner's complaint that every workplace looked
// the same.

/** A public counter: hatch, worktop, and a little queue rail. */
function ServiceCounter({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`service-counter:${inUse}`}
      build={() => [
        bx(WOOD, [0, 0.5, 0], [1.55, 0.94, 0.55]),
        bx(shade(WOOD, 0.75), [0, 0.04, 0], [1.5, 0.08, 0.5]),
        ...cupboard(WOOD, -0.38, 0.52, 0.28, 0.6, 0.7, 1),
        ...cupboard(WOOD, 0.38, 0.52, 0.28, 0.6, 0.7, -1),
        bx('#e8ddc6', [0, 1.03, 0.05], [1.65, 0.07, 0.72]),
        bx(shade('#e8ddc6', 0.85), [0, 0.99, 0.4], [1.65, 0.02, 0.02]),
        // the glass screen, with the gap you are served through
        bx(inUse ? '#dff0f7' : '#cfe4ee', [-0.55, 1.35, 0.05], [0.5, 0.55, 0.03]),
        bx(inUse ? '#dff0f7' : '#cfe4ee', [0.55, 1.35, 0.05], [0.5, 0.55, 0.03]),
        bx(STEEL, [-0.55, 1.35, 0.05], [0.52, 0.57, 0.015]),
        bx(STEEL, [0.55, 1.35, 0.05], [0.52, 0.57, 0.015]),
        bx(STEEL, [0, 1.6, 0.05], [1.6, 0.06, 0.05]),
        bx(STEEL, [-0.8, 1.35, 0.05], [0.05, 0.56, 0.05]),
        bx(STEEL, [0.8, 1.35, 0.05], [0.05, 0.56, 0.05]),
        // paperwork on the counter, and a bell
        bx('#f4f1ea', [0, 1.07, 0.16], [0.28, 0.02, 0.2]),
        cy(STEEL, [0.68, 1.11, 0.16], [0.07, 0.09, 0.09, 12]),
      ]}
    />
  )
}

/** A standing desk with a ledger open on it. */
function LedgerDesk({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`ledger-desk:${inUse}`}
      build={() => [
        bx('#8a5b46', [0, 0.74, 0], [1.25, 0.07, 0.65]),
        bx(shade('#8a5b46', 0.85), [0, 0.7, 0], [1.19, 0.03, 0.6]),
        bx('#8a5b46', [-0.53, 0.36, 0], [0.12, 0.72, 0.55]),
        bx('#8a5b46', [0.53, 0.36, 0], [0.12, 0.72, 0.55]),
        bx(shade('#8a5b46', 0.85), [0, 0.55, -0.25], [1.05, 0.14, 0.04]),
        bx(shade('#8a5b46', 0.9), [0, 0.2, 0], [1.0, 0.04, 0.4]),
        // the ledger, open while somebody is writing in it
        bx('#6f4b39', [0, 0.785, 0.02], [inUse ? 0.66 : 0.38, 0.04, 0.46], {
          rot: [inUse ? -0.1 : 0, 0, 0],
        }),
        bx('#f4f1ea', [0, 0.81, 0.02], [inUse ? 0.62 : 0.34, 0.02, 0.42], {
          rot: [inUse ? -0.1 : 0, 0, 0],
        }),
        ...(inUse
          ? [0, 1, 2, 3].map((i) =>
              bx('#a8a49a', [0.14, 0.825, -0.1 + i * 0.07], [0.34, 0.006, 0.008]),
            )
          : []),
        bx(PALETTE.softBlue, [0.42, 0.8, -0.16], [0.22, 0.09, 0.28]),
        cy('#2b3140', [-0.44, 0.79, -0.08], [0.04, 0.04, 0.05, 10]),
        cy(PALETTE.coral, [-0.44, 0.84, -0.08], [0.008, 0.008, 0.16, 6], { rot: [0.3, 0, 0.4] }),
      ]}
    />
  )
}

/** Cork, a frame and a scatter of paper. */
function NoticeBoard() {
  return (
    <Solid
      id="notice-board"
      build={() => {
        const parts: Part[] = [
          bx('#6f4b39', [0, 1.28, -0.05], [1.5, 1.05, 0.05]),
          bx('#c9a178', [0, 1.28, -0.02], [1.4, 0.95, 0.03]),
          ...wallBack('#6f4b39', 1.5, 1.05, 1.28, -0.075),
        ]
        const notes: Array<[number, number, string]> = [
          [-0.45, 1.42, '#f4f1ea'],
          [-0.05, 1.18, PALETTE.sunshine],
          [0.38, 1.45, '#f4f1ea'],
          [0.45, 1.1, PALETTE.softBlue],
          [-0.5, 1.03, '#f4f1ea'],
        ]
        for (const [x, y, colour] of notes) {
          parts.push(bx(colour, [x, y, 0.0], [0.24, 0.3, 0.008], { rot: [0, 0, (x - y) * 0.08] }))
          parts.push(bx(shade(colour, 0.7), [x, y + 0.08, 0.005], [0.16, 0.015, 0.004]))
          parts.push(bx(shade(colour, 0.7), [x, y + 0.02, 0.005], [0.18, 0.012, 0.004]))
          parts.push(sp(PALETTE.coral, [x, y + 0.13, 0.01], [0.014, 6]))
        }
        return parts
      }}
    />
  )
}

/** A commercial range: six burners and a rail. */
function KitchenRange({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`kitchen-range:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx(STEEL, [0, 0.5, 0], [1.35, 0.84, 0.75]),
          bx(shade(STEEL, 0.72), [0, 0.05, 0], [1.3, 0.1, 0.7]),
          bx(shade(STEEL, 1.1), [0, 0.46, 0.38], [0.62, 0.66, 0.03]),
          bx('#2b3138', [-0.31, 0.5, 0.4], [0.44, 0.34, 0.015]),
          bx(shade(STEEL, 1.1), [0.35, 0.46, 0.38], [0.6, 0.66, 0.03]),
          bx('#2b3138', [0.35, 0.5, 0.4], [0.42, 0.34, 0.015]),
          bx(IRON, [-0.31, 0.78, 0.42], [0.5, 0.04, 0.04]),
          bx(IRON, [0.35, 0.78, 0.42], [0.5, 0.04, 0.04]),
          bx('#6d747d', [0, 0.94, 0], [1.4, 0.06, 0.8]),
          // the pot rail across the back
          bx(IRON, [0, 1.5, -0.32], [0.05, 1.1, 0.05], { rot: [0, 0, Math.PI / 2] }),
          bx(IRON, [-0.6, 1.22, -0.32], [0.05, 0.6, 0.05]),
          bx(IRON, [0.6, 1.22, -0.32], [0.05, 0.6, 0.05]),
          cy('#b0b7bf', [-0.3, 1.3, -0.32], [0.14, 0.11, 0.22, 12]),
          cy('#b0b7bf', [0.05, 1.34, -0.32], [0.11, 0.09, 0.16, 12]),
          bx('#b0b7bf', [0.34, 1.34, -0.32], [0.22, 0.16, 0.03]),
        ]
        for (const x of [-0.42, 0, 0.42]) {
          for (const z of [-0.18, 0.18]) {
            parts.push(
              tor(inUse ? '#f0784f' : IRON, [x, 0.98, z], [0.13, 0.03, 5, 12], {
                rot: [Math.PI / 2, 0, 0],
              }),
            )
            parts.push(bx(IRON, [x, 0.99, z], [0.3, 0.02, 0.03]))
            parts.push(bx(IRON, [x, 0.99, z], [0.03, 0.02, 0.3]))
          }
        }
        return parts
      }}
    />
  )
}

/** A double catering sink with a draining board. */
function WashUpSink({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`wash-up-sink:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx(STEEL, [0, 0.46, 0], [1.15, 0.84, 0.65]),
          bx(shade(STEEL, 0.9), [0, 0.24, 0], [1.05, 0.03, 0.58]),
          ...legs(shade(STEEL, 0.75), 1.02, 0.5, 0.08, 0.06),
          bx(shade(STEEL, 1.12), [0, 0.9, 0], [1.18, 0.06, 0.68]),
        ]
        // two bowls, cut into the top by a rim rather than sat on it
        for (const x of [-0.28, 0.28]) {
          parts.push(bx(shade(STEEL, 0.72), [x, 0.87, 0], [0.42, 0.04, 0.46]))
          parts.push(bx(shade(STEEL, 1.15), [x, 0.94, 0.25], [0.5, 0.08, 0.06]))
          parts.push(bx(shade(STEEL, 1.15), [x, 0.94, -0.25], [0.5, 0.08, 0.06]))
          parts.push(bx(shade(STEEL, 1.15), [x - 0.25, 0.94, 0], [0.06, 0.08, 0.5]))
          parts.push(bx(shade(STEEL, 1.15), [x + 0.25, 0.94, 0], [0.06, 0.08, 0.5]))
          parts.push(cy('#8d939c', [x, 0.885, 0], [0.03, 0.03, 0.015, 8]))
        }
        parts.push(cy('#c9ced4', [0, 1.1, -0.24], [0.032, 0.032, 0.42, 8]))
        parts.push(bx('#c9ced4', [0, 1.3, -0.14], [0.04, 0.04, 0.22]))
        parts.push(bx('#c9ced4', [0, 1.24, -0.04], [0.03, 0.14, 0.03]))
        if (inUse) {
          parts.push(bx('#dff0f7', [-0.28, 0.95, 0], [0.36, 0.1, 0.4]))
          parts.push(sp('#ffffff', [-0.2, 1.02, 0.08], [0.05, 8]))
          parts.push(sp('#ffffff', [-0.35, 1.03, -0.06], [0.04, 8]))
          parts.push(cy('#e8e0d0', [0.28, 1.0, 0], [0.14, 0.14, 0.03, 12], { rot: [0, 0, 0.5] }))
        }
        return parts
      }}
    />
  )
}

/** A set with a handset, a mast and a couple of lamps. */
function RadioDesk({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`radio-desk:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx('#6f4b39', [0, 0.76, 0], [1.15, 0.07, 0.65]),
          bx(shade('#6f4b39', 0.85), [0, 0.72, 0], [1.09, 0.03, 0.6]),
          bx('#6f4b39', [-0.48, 0.37, 0], [0.1, 0.74, 0.55]),
          bx('#6f4b39', [0.48, 0.37, 0], [0.1, 0.74, 0.55]),
          bx(shade('#6f4b39', 0.9), [0, 0.2, 0], [0.9, 0.04, 0.45]),
          // the set itself
          bx(IRON, [0, 0.94, -0.1], [0.62, 0.3, 0.32]),
          bx(shade(IRON, 1.35), [0, 1.1, -0.1], [0.58, 0.03, 0.28]),
          bx('#2b3138', [0, 0.96, 0.05], [0.5, 0.2, 0.02]),
          bx(inUse ? '#7fd4a0' : '#3c424b', [-0.16, 1.02, 0.06], [0.16, 0.05, 0.01]),
          cy(STEEL, [0.26, 1.35, -0.1], [0.012, 0.015, 0.55, 6]),
          sp(PALETTE.coral, [0.26, 1.63, -0.1], [0.022, 6]),
          // the handset on its cradle
          bx('#2b3138', [-0.36, 0.82, 0.14], [0.24, 0.06, 0.12]),
          bx('#2b3138', [-0.36, 0.87, 0.09], [0.07, 0.06, 0.07]),
          bx('#2b3138', [-0.36, 0.87, 0.19], [0.07, 0.06, 0.07]),
          bx(PALETTE.softBlue, [0.34, 0.8, 0.1], [0.2, 0.03, 0.28]),
        ]
        for (const x of [-0.16, 0.02, 0.2]) {
          parts.push(cy(inUse ? PALETTE.coral : '#5c636b', [x, 0.85, -0.1], [0.03, 0.03, 0.05, 8]))
        }
        return parts
      }}
    />
  )
}

/** A cage locker with numbered boxes in it. */
function EvidenceLocker() {
  return (
    <Solid
      id="evidence-locker"
      build={() => {
        const parts: Part[] = [
          bx('#4f5864', [0, 0.95, -0.2], [0.95, 1.9, 0.06]),
          bx('#5d6774', [-0.46, 0.95, -0.02], [0.05, 1.9, 0.42]),
          bx('#5d6774', [0.46, 0.95, -0.02], [0.05, 1.9, 0.42]),
          bx('#5d6774', [0, 1.88, -0.02], [0.95, 0.06, 0.42]),
          bx(shade('#5d6774', 0.75), [0, 0.03, -0.02], [0.95, 0.06, 0.42]),
        ]
        for (const y of [0.4, 0.85, 1.3, 1.7]) {
          parts.push(bx(shade('#5d6774', 1.2), [0, y, -0.02], [0.86, 0.04, 0.4]))
          parts.push(bx(STEEL, [0, y + 0.02, 0.17], [0.86, 0.03, 0.04]))
        }
        // the cage front: bars, not a solid face
        for (let i = 0; i < 7; i++) {
          parts.push(bx(STEEL, [-0.42 + i * 0.14, 0.95, 0.18], [0.02, 1.86, 0.02]))
        }
        const boxes: Array<[number, number, string]> = [
          [-0.2, 0.55, '#d8c9a8'],
          [0.22, 1.0, '#d8c9a8'],
          [-0.18, 1.45, '#c9b98f'],
          [0.2, 0.52, '#c9b98f'],
        ]
        for (const [x, y, colour] of boxes) {
          parts.push(bx(colour, [x, y, -0.02], [0.32, 0.22, 0.24]))
          parts.push(bx('#f4f1ea', [x, y + 0.02, 0.105], [0.16, 0.09, 0.01]))
          parts.push(bx('#c94a3c', [x, y + 0.11, -0.02], [0.32, 0.02, 0.24]))
        }
        return parts
      }}
    />
  )
}

/** A bench of glassware and a centrifuge. */
function LabBench({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`lab-bench:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx('#e4e7ea', [0, 0.46, 0], [1.55, 0.84, 0.6]),
          bx(shade('#e4e7ea', 0.78), [0, 0.05, 0], [1.5, 0.1, 0.55]),
          ...drawer('#e4e7ea', -0.38, 0.75, 0.31, 0.66, 0.16, 'bar'),
          ...cupboard('#e4e7ea', 0.38, 0.5, 0.31, 0.66, 0.6, -1),
          bx('#4f5a63', [0, 0.92, 0], [1.6, 0.06, 0.68]),
          bx(shade('#4f5a63', 1.2), [0, 0.89, 0.35], [1.6, 0.02, 0.02]),
          // a shelf of reagents behind it
          bx('#dfe4e8', [0, 1.32, -0.28], [1.5, 0.04, 0.18]),
          bx('#c3ccd4', [-0.72, 1.15, -0.28], [0.05, 0.4, 0.16]),
          bx('#c3ccd4', [0.72, 1.15, -0.28], [0.05, 0.4, 0.16]),
          cy('#cddcea', [-0.5, 1.4, -0.28], [0.045, 0.045, 0.14, 8]),
          cy('#e8b0a0', [-0.3, 1.4, -0.28], [0.045, 0.045, 0.14, 8]),
          cy('#c9dfc0', [0.4, 1.4, -0.28], [0.045, 0.045, 0.14, 8]),
          // the centrifuge, a rack of tubes and a burner
          cy(inUse ? '#dff0f7' : STEEL, [-0.5, 1.06, -0.06], [0.16, 0.16, 0.22, 12]),
          cy(shade(STEEL, 1.2), [-0.5, 1.18, -0.06], [0.14, 0.14, 0.03, 12]),
          bx('#c3ccd4', [0.58, 1.09, -0.08], [0.3, 0.28, 0.28]),
          bx('#2b3138', [0.58, 1.12, 0.06], [0.2, 0.1, 0.02]),
          bx(WOOD_DEEP, [0.14, 0.98, 0.04], [0.28, 0.06, 0.12]),
        ]
        for (const x of [-0.02, 0.14, 0.3]) {
          parts.push(cy(PALETTE.softBlue, [x, 1.04, 0.04], [0.045, 0.045, 0.16, 8]))
          parts.push(cy(shade(PALETTE.softBlue, 0.7), [x, 0.99, 0.04], [0.04, 0.04, 0.05, 8]))
        }
        return parts
      }}
    />
  )
}

/** A screw press with a round of cheese under it. */
function CheesePress({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`cheese-press:${inUse}`}
      build={() => [
        bx(WOOD, [0, 0.4, 0], [1.05, 0.8, 0.85]),
        bx(shade(WOOD, 0.78), [0, 0.04, 0], [1, 0.08, 0.8]),
        bx(shade(WOOD, 0.88), [0, 0.5, 0.43], [0.9, 0.6, 0.02]),
        bx(shade(WOOD, 1.1), [0, 0.81, 0], [1.09, 0.03, 0.89]),
        // the frame, screw and follower
        bx(IRON, [-0.42, 1.05, 0], [0.1, 0.6, 0.1]),
        bx(IRON, [0.42, 1.05, 0], [0.1, 0.6, 0.1]),
        bx(IRON, [0, 1.35, 0], [0.95, 0.1, 0.35]),
        cy(STEEL, [0, inUse ? 1.05 : 1.18, 0], [0.05, 0.05, 0.4, 8]),
        bx(IRON, [0, 1.42, 0], [0.4, 0.04, 0.04], { rot: [0, inUse ? 0.9 : 0, 0] }),
        cy(WOOD_DEEP, [0, inUse ? 0.9 : 1.03, 0], [0.26, 0.26, 0.07, 14]),
        // the round of cheese, in a hoop, on a draining board
        cy('#f0dfa8', [0, 0.88, 0], [0.28, 0.28, 0.14, 16]),
        cy(shade('#f0dfa8', 0.85), [0, 0.88, 0], [0.285, 0.285, 0.04, 16]),
        cy(STEEL, [0, 0.83, 0], [0.3, 0.3, 0.03, 16]),
        bx(shade(WOOD, 0.8), [0.36, 0.85, 0.2], [0.24, 0.05, 0.24]),
      ]}
    />
  )
}

/** A trough with hay in it. */
function FeedBin() {
  return (
    <Solid
      id="feed-bin"
      build={() => {
        const parts: Part[] = [
          bx('#8a5b46', [0, 0.3, 0.29], [1.55, 0.6, 0.06]),
          bx('#8a5b46', [0, 0.3, -0.29], [1.55, 0.6, 0.06]),
          bx('#8a5b46', [0, 0.06, 0], [1.55, 0.12, 0.62]),
          bx('#6f4b39', [-0.78, 0.4, 0], [0.09, 0.8, 0.62]),
          bx('#6f4b39', [0.78, 0.4, 0], [0.09, 0.8, 0.62]),
          bx('#6f4b39', [0, 0.63, 0.29], [1.55, 0.05, 0.09]),
          bx('#6f4b39', [0, 0.63, -0.29], [1.55, 0.05, 0.09]),
        ]
        // hay, in wisps rather than a yellow slab
        const random = lcg(6611)
        for (let i = 0; i < 22; i++) {
          parts.push(
            bx(
              i % 3 ? '#d8c46a' : '#e0d189',
              [span(random, -0.66, 0.66), span(random, 0.5, 0.66), span(random, -0.18, 0.18)],
              [span(random, 0.1, 0.28), span(random, 0.03, 0.06), span(random, 0.03, 0.08)],
              { rot: [span(random, -0.4, 0.4), span(random, -1, 1), span(random, -0.3, 0.3)] },
            ),
          )
        }
        return parts
      }}
    />
  )
}

/** A thicknesser, with a board half fed through it. */
function PlanerBench({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`planer-bench:${inUse}`}
      build={() => [
        bx(STEEL, [0, 0.4, 0], [1.6, 0.12, 0.75]),
        bx(shade(STEEL, 0.85), [0, 0.34, 0], [1.5, 0.03, 0.65]),
        bx(IRON, [-0.68, 0.18, 0], [0.14, 0.36, 0.55]),
        bx(IRON, [0.68, 0.18, 0], [0.14, 0.36, 0.55]),
        bx(IRON, [0, 0.06, 0], [1.5, 0.08, 0.5]),
        // the cutter head, hooded, with a dust port and a crank
        bx('#5a6068', [0, 0.66, -0.05], [0.75, 0.4, 0.5]),
        bx(shade('#5a6068', 1.25), [0, 0.86, -0.05], [0.78, 0.04, 0.52]),
        cy('#3f444a', [0, 0.72, -0.32], [0.11, 0.11, 0.2, 10], { rot: [Math.PI / 2, 0, 0] }),
        cy(IRON, [0.44, 0.66, 0.22], [0.02, 0.02, 0.16, 6], { rot: [Math.PI / 2, 0, 0] }),
        cy(IRON, [0.44, 0.66, 0.3], [0.11, 0.11, 0.03, 10], { rot: [Math.PI / 2, 0, 0] }),
        bx(PALETTE.coral, [0.44, 0.75, 0.32], [0.03, 0.1, 0.03]),
        // a board part-way through, and shavings under it
        bx('#d8b98c', [0.55, 0.49, 0.12], [inUse ? 0.9 : 0.6, 0.05, 0.28]),
        bx(shade('#d8b98c', 1.1), [0.55, 0.515, 0.12], [inUse ? 0.9 : 0.6, 0.01, 0.24]),
        ...(inUse
          ? [
              bx('#e8dcc0', [0.7, 0.05, 0.3], [0.18, 0.03, 0.1], { rot: [0, 0.5, 0] }),
              bx('#e8dcc0', [0.5, 0.04, 0.36], [0.14, 0.03, 0.09], { rot: [0, -0.3, 0] }),
            ]
          : []),
      ]}
    />
  )
}

/** Open shelving with bricks laid out to dry. */
function DryingRack() {
  return (
    <Solid
      id="drying-rack"
      build={() => {
        const parts: Part[] = [
          bx('#6f4b39', [-0.8, 0.65, 0], [0.1, 1.3, 0.5]),
          bx('#6f4b39', [0.8, 0.65, 0], [0.1, 1.3, 0.5]),
          bx('#6f4b39', [0, 0.05, 0], [1.7, 0.1, 0.5]),
          bx('#5a3f30', [0, 1.34, 0], [1.72, 0.06, 0.54]),
        ]
        const random = lcg(4409)
        for (const y of [0.4, 0.85, 1.25]) {
          parts.push(bx('#8a5b46', [0, y, 0], [1.7, 0.07, 0.5]))
          parts.push(bx(shade('#8a5b46', 0.8), [0, y - 0.045, 0], [1.6, 0.02, 0.44]))
          for (let i = 0; i < 4; i++) {
            const x = -0.55 + i * 0.37
            const rows = 1 + Math.floor(random() * 2)
            for (let r = 0; r < rows; r++) {
              parts.push(
                bx(
                  r % 2 ? '#b45f43' : '#a8563f',
                  [x + span(random, -0.02, 0.02), y + 0.09 + r * 0.11, span(random, -0.04, 0.04)],
                  [0.3, 0.1, 0.4],
                  { rot: [0, span(random, -0.08, 0.08), 0] },
                ),
              )
            }
          }
        }
        return parts
      }}
    />
  )
}

/**
 * A pallet with a load strapped to it.
 *
 * The previous version read as one brown lump the moment you got close, for two
 * reasons that are worth writing down because they are the same reason.
 * **Adjacent boxes with no gap between them are one box** — the crates sat at
 * ±0.24 and ±0.20 while measuring 0.44 × 0.42, so they touched on one axis and
 * *overlapped by two centimetres* on the other, and flat shading gives two
 * coplanar faces the same normal and therefore the same light. And a pallet
 * whose deck is a solid slab is a plinth: a pallet is legible precisely because
 * you can see daylight through it.
 *
 * So: real gaps, a deck with slots in it, corner posts and a lid rim on every
 * crate, one crate turned and one missing off the top course. All merged, so it
 * is still one draw call.
 */
function PalletStack() {
  return (
    <Solid
      id="pallet-stack"
      build={() => {
        const parts: Part[] = []
        const random = lcg(7717)
        // three bearers, and the bottom boards between them rather than a slab
        for (const z of [-0.34, 0, 0.34]) {
          parts.push(bx('#c9a178', [0, 0.07, z], [1.1, 0.13, 0.15]))
          parts.push(bx(shade('#c9a178', 0.82), [0, 0.02, z], [1.1, 0.04, 0.19]))
        }
        for (const x of [-0.47, -0.155, 0.155, 0.47]) {
          parts.push(bx('#d8b98c', [x, 0.165, 0], [0.19, 0.04, 0.9]))
          // the shadow line under each deck board, which is what makes a deck
          parts.push(bx(shade('#d8b98c', 0.6), [x, 0.14, 0], [0.19, 0.012, 0.9]))
        }

        // the load: eight crates with air between them, and one gone
        const crate = (x: number, y: number, z: number, turn: number) => {
          const body = random() < 0.5 ? '#b45f43' : '#a8563f'
          const rot = { rot: [0, turn, 0] as const }
          parts.push(bx(body, [x, y, z], [0.4, 0.22, 0.38], rot))
          // corner posts and a rim, so a crate is a crate and not a brick
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              parts.push(
                bx(shade(body, 0.72), [x + sx * 0.185, y, z + sz * 0.175], [0.05, 0.23, 0.05], {
                  rot: [0, turn, 0],
                  about: [x, y, z],
                }),
              )
            }
          }
          parts.push(bx(shade(body, 1.18), [x, y + 0.115, z], [0.41, 0.025, 0.39], rot))
          parts.push(bx(shade(body, 0.55), [x, y + 0.098, z], [0.36, 0.012, 0.34], rot))
        }
        const spots: Array<[number, number]> = [
          [-0.27, -0.23],
          [0.27, -0.23],
          [-0.27, 0.23],
          [0.27, 0.23],
        ]
        for (const [dx, dz] of spots) crate(dx, 0.31, dz, span(random, -0.04, 0.04))
        // the top course is short one, and one of the rest is off square
        for (const [i, [dx, dz]] of spots.entries()) {
          if (i === 1) continue
          crate(dx, 0.56, dz, span(random, -0.09, 0.09) + (i === 2 ? 0.22 : 0))
        }

        // the strap, over the top and down both sides, and the docket
        parts.push(bx(PALETTE.sunshine, [0, 0.685, 0.23], [0.98, 0.035, 0.03]))
        parts.push(bx(PALETTE.sunshine, [-0.49, 0.44, 0.23], [0.03, 0.52, 0.03]))
        parts.push(bx(PALETTE.sunshine, [0.49, 0.44, 0.23], [0.03, 0.52, 0.03]))
        parts.push(bx(shade(PALETTE.sunshine, 0.7), [0.2, 0.685, 0.23], [0.09, 0.05, 0.045]))
        parts.push(bx('#f4f1ea', [-0.27, 0.31, 0.196], [0.17, 0.12, 0.008]))
        parts.push(bx('#8f9aa6', [-0.27, 0.345, 0.201], [0.12, 0.014, 0.004]))
        parts.push(bx('#8f9aa6', [-0.27, 0.31, 0.201], [0.13, 0.012, 0.004]))
        return parts
      }}
    />
  )
}

/** Bin shelving full of small parts. */
function PartsShelf() {
  return (
    <Solid
      id="parts-shelf"
      build={() => {
        const parts: Part[] = [
          bx('#4f5864', [0, 0.75, -0.2], [1.55, 1.5, 0.06]),
          bx('#5d6774', [-0.76, 0.75, -0.05], [0.06, 1.5, 0.36]),
          bx('#5d6774', [0.76, 0.75, -0.05], [0.06, 1.5, 0.36]),
          bx('#5d6774', [0, 1.5, -0.05], [1.55, 0.05, 0.36]),
          bx(shade('#5d6774', 0.75), [0, 0.03, -0.05], [1.55, 0.06, 0.36]),
        ]
        const random = lcg(3931)
        const colours = [PALETTE.softBlue, PALETTE.coral, PALETTE.sunshine, '#9fc98f', '#c9b98f']
        for (const y of [0.38, 0.83, 1.28]) {
          parts.push(bx(STEEL, [0, y, 0.02], [1.5, 0.05, 0.4]))
          for (let i = 0; i < 4; i++) {
            const x = -0.55 + i * 0.37
            const colour = pick(random, colours)
            // a bin, open at the front, with parts poking out of it
            parts.push(bx(colour, [x, y + 0.11, -0.08], [0.31, 0.18, 0.02]))
            parts.push(bx(colour, [x - 0.155, y + 0.11, 0.04], [0.02, 0.18, 0.26]))
            parts.push(bx(colour, [x + 0.155, y + 0.11, 0.04], [0.02, 0.18, 0.26]))
            parts.push(bx(colour, [x, y + 0.03, 0.04], [0.31, 0.02, 0.26]))
            parts.push(bx(shade(colour, 0.78), [x, y + 0.08, 0.16], [0.31, 0.1, 0.02]))
            parts.push(bx('#f4f1ea', [x, y + 0.15, 0.155], [0.14, 0.05, 0.01]))
            for (let j = 0; j < 3; j++) {
              parts.push(
                sp(
                  STEEL,
                  [x + span(random, -0.1, 0.1), y + 0.08, span(random, -0.04, 0.06)],
                  [0.035, 6],
                ),
              )
            }
          }
        }
        return parts
      }}
    />
  )
}

/** A teacher's desk: pedestal, blotter and a stack of exercise books. */
function MarkingDesk({ inUse }: { inUse: boolean }) {
  return (
    <Solid
      id={`marking-desk:${inUse}`}
      build={() => {
        const parts: Part[] = [
          bx(WOOD, [0, 0.74, 0], [1.35, 0.08, 0.65]),
          bx(shade(WOOD, 0.88), [0, 0.69, 0], [1.29, 0.03, 0.6]),
          bx('#8a5b46', [-0.42, 0.35, 0], [0.46, 0.7, 0.6]),
          ...drawer('#8a5b46', -0.42, 0.58, 0.31, 0.4, 0.18, 'bar'),
          ...drawer('#8a5b46', -0.42, 0.36, 0.31, 0.4, 0.18, 'bar'),
          ...drawer('#8a5b46', -0.42, 0.14, 0.31, 0.4, 0.18, 'bar'),
          bx('#8a5b46', [0.58, 0.35, 0], [0.1, 0.7, 0.55]),
          bx('#8a5b46', [0.25, 0.62, -0.28], [0.56, 0.16, 0.04]),
          bx('#3f6d55', [0.1, 0.79, 0.02], [0.5, 0.02, 0.38]),
          bx(shade('#3f6d55', 0.7), [0.1, 0.795, 0.21], [0.5, 0.015, 0.02]),
          // the marking pile, shorter while it is being got through
          ...[0, 1, 2, 3].slice(0, inUse ? 2 : 4).map((i) =>
            bx(
              i % 2 ? '#f4f1ea' : '#e8dcc0',
              [0.42 + i * 0.006, 0.79 + i * 0.035, -0.14],
              [0.28, 0.035, 0.34],
              {
                rot: [0, (i - 1.5) * 0.05, 0],
              },
            ),
          ),
          cy('#2b3140', [-0.12, 0.8, -0.18], [0.045, 0.05, 0.06, 10]),
          cy(PALETTE.coral, [-0.12, 0.87, -0.18], [0.008, 0.008, 0.16, 6], { rot: [0.2, 0, 0.3] }),
          bx(PALETTE.sunshine, [-0.12, 0.79, 0.14], [0.18, 0.02, 0.12]),
        ]
        return parts
      }}
    />
  )
}

/** Renders the right procedural mesh for a catalog mesh id. */
export function ObjectMesh({ defId, tint, inUse = false }: ObjectMeshProps) {
  // Venue anchors are keyed `sign-<trade>` so each place is identified by its
  // own sign rather than by a blank board they all shared.
  const sign = VENUE_SIGNS[defId]
  if (sign) return sign()

  switch (defId) {
    case 'bed-basic':
      return <Bed inUse={inUse} />
    case 'bed-double':
      return <BedDouble inUse={inUse} />
    case 'fridge-basic':
      return <Fridge inUse={inUse} />
    case 'stove-basic':
      return <Stove inUse={inUse} />
    case 'microwave':
      return <Microwave />
    case 'counter':
      return <Counter />
    case 'sink-basic':
      return <Sink />
    case 'toilet-basic':
      return <Toilet />
    case 'shower-basic':
      return <Shower inUse={inUse} />
    case 'bathtub':
      return <Bathtub />
    case 'sofa-basic':
      return <Sofa accent={tint} />
    case 'armchair':
      return <Armchair accent={tint ?? PALETTE.salmon} />
    case 'chair-dining':
      return <ChairDining accent={tint ?? PALETTE.salmon} />
    case 'table-dining':
      return <TableDining />
    case 'coffee-table':
      return <CoffeeTable />
    case 'desk':
      return <Desk />
    case 'tv-basic':
      return <Tv inUse={inUse} />
    case 'stereo':
      return <Stereo inUse={inUse} />
    case 'computer':
      return <Computer inUse={inUse} />
    case 'game-console':
      return <GameConsole inUse={inUse} />
    case 'phone-wall':
      return <WallPhone />
    case 'bookcase-basic':
      return <Bookcase />
    case 'aquarium':
      return <Aquarium inUse={inUse} />
    case 'trash-can':
      return <TrashCan />
    case 'mailbox':
      return <Mailbox />
    case 'gravestone':
      return <Gravestone />
    case 'car-hatchback':
      return <Car accent={tint ?? PALETTE.softBlue} />
    /**
     * Unreachable in the village as it stands, and measured rather than
     * assumed: every venue the plan places gets `meshId: sign-<kind>` from
     * `venues.ts` and is drawn by `VENUE_SIGNS` above. A census of a booted
     * game — 677 placed objects — lists fourteen anchors (`venue-brickworks`
     * … `venue-store`) and **neither of these two**, which are leftovers of
     * the pre-E1 town in `content/src/town.ts`. Kept because a def with no
     * mesh case draws the deliberately-ugly purple box, and a def nobody uses
     * today is not a def nobody will use tomorrow.
     */
    case 'venue-supermarket':
    case 'venue-park':
      return <VenueAnchor />
    case 'dresser':
      return <Dresser />
    case 'wardrobe':
      return <Wardrobe />
    case 'space-heater':
      return <SpaceHeater inUse={inUse} />
    case 'ac-unit':
      return <AcUnit inUse={inUse} />
    case 'lamp-floor':
      return <FloorLamp />
    case 'lamp-wall':
      return <WallLamp />
    case 'painting':
      return <Painting accent={tint ?? PALETTE.lavender} />
    case 'mirror':
      return <Mirror />
    case 'plant-potted':
      return <PottedPlant accent={tint ?? '#7cbb76'} />
    case 'rug':
      return <Rug accent={tint ?? PALETTE.salmon} />
    // ── the trades ──
    case 'saw-bench':
      return <SawBench inUse={inUse} />
    case 'log-stack':
      return <LogStack />
    case 'lumber-rack':
      return <LumberRack />
    case 'brick-kiln':
      return <BrickKiln inUse={inUse} />
    case 'clay-press':
      return <ClayPress inUse={inUse} />
    case 'milking-stall':
      return <MilkingStall />
    case 'milk-churn':
      return <MilkChurn />
    case 'shop-shelf':
      return <ShopShelf />
    case 'shop-till':
      return <ShopTill inUse={inUse} />
    case 'repair-bay':
      return <RepairBay inUse={inUse} />
    case 'tool-board':
      return <ToolBoard />
    case 'blackboard':
      return <Blackboard inUse={inUse} />
    case 'exam-couch':
      return <ExamCouch />
    case 'medicine-cabinet':
      return <MedicineCabinet inUse={inUse} />
    case 'prep-station':
      return <PrepStation inUse={inUse} />
    case 'service-pass':
      return <ServicePass inUse={inUse} />
    case 'filing-cabinet':
      return <FilingCabinet inUse={inUse} />
    case 'case-board':
      return <CaseBoard />
    case 'hose-rack':
      return <HoseRack />
    case 'kit-locker':
      return <KitLocker inUse={inUse} />
    case 'pupil-desk':
      return <PupilDesk />
    case 'service-counter':
      return <ServiceCounter inUse={inUse} />
    case 'ledger-desk':
      return <LedgerDesk inUse={inUse} />
    case 'notice-board':
      return <NoticeBoard />
    case 'kitchen-range':
      return <KitchenRange inUse={inUse} />
    case 'wash-up-sink':
      return <WashUpSink inUse={inUse} />
    case 'radio-desk':
      return <RadioDesk inUse={inUse} />
    case 'evidence-locker':
      return <EvidenceLocker />
    case 'lab-bench':
      return <LabBench inUse={inUse} />
    case 'cheese-press':
      return <CheesePress inUse={inUse} />
    case 'feed-bin':
      return <FeedBin />
    case 'planer-bench':
      return <PlanerBench inUse={inUse} />
    case 'drying-rack':
      return <DryingRack />
    case 'pallet-stack':
      return <PalletStack />
    case 'parts-shelf':
      return <PartsShelf />
    case 'marking-desk':
      return <MarkingDesk inUse={inUse} />
    default:
      return (
        <mesh position={[0, 0.4, 0]} castShadow>
          <boxGeometry args={[0.6, 0.8, 0.6]} />
          <M color="#c06bd4" />
        </mesh>
      )
  }
}
