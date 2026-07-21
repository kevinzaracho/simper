import { FixedLoop, Rng, SimClock, World, createClockSystem, defineComponent } from '@simper/core'
import type { GameSpeed } from '@simper/core'
import { CALENDAR } from '@simper/content'
import { scatterPoints } from '@simper/procgen'
import type { ScatterPoint } from '@simper/procgen'

const WORLD_SEED = 20260721

interface Landmark {
  label: string
}
const Landmark = defineComponent<Landmark>('Landmark')

export interface GameRuntime {
  world: World
  clock: SimClock
  loop: FixedLoop
  rng: Rng
  treePoints: ScatterPoint[]
}

function createGameRuntime(seed: number): GameRuntime {
  const world = new World()
  const clock = new SimClock(CALENDAR)
  world.addSystem(createClockSystem(clock))
  const loop = new FixedLoop(world)
  const rng = new Rng(seed)

  for (const label of ['coral-block', 'blue-block', 'sunshine-tower', 'lavender-cube']) {
    const e = world.createEntity()
    world.addComponent(e, Landmark, { label })
  }

  const treePoints = scatterPoints({
    seed,
    count: 42,
    halfExtent: 40,
    minDistance: 2.4,
    exclusions: [
      { x: -5, z: -4, w: 10, d: 8 }, // house pad
      { x: -1.5, z: 2.5, w: 3, d: 9 }, // front path
    ],
  })

  return { world, clock, loop, rng, treePoints }
}

export const runtime = createGameRuntime(WORLD_SEED)

declare global {
  interface Window {
    __simper?: {
      setTimeOfDay: (hour: number) => void
      setSpeed: (speed: GameSpeed) => void
      getTicks: () => number
    }
  }
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  window.__simper = {
    setTimeOfDay: (hour: number) => {
      const { clock } = runtime
      const dayStart = Math.floor(clock.totalMinutes / CALENDAR.minutesPerDay) * CALENDAR.minutesPerDay
      clock.totalMinutes = dayStart + hour * 60
    },
    setSpeed: (speed) => {
      runtime.loop.speed = speed
    },
    getTicks: () => runtime.world.tickCount,
  }
}
