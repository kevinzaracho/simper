import { SIM_DT, World } from '@simper/core'

export { SIM_DT, TICKS_PER_SECOND } from '@simper/core'
export { createStarterScenario, runSimMinutes } from './scenario'
export type { ScenarioOptions, StarterScenario } from './scenario'
export { createTownScenario } from './townScenario'
export type { TownScenario, TownScenarioOptions } from './townScenario'

/** Advance a world by `ticks` fixed steps, headlessly, and return it. */
export function runTicks(world: World, ticks: number, dt: number = SIM_DT): World {
  for (let i = 0; i < ticks; i++) world.tick(dt)
  return world
}

export function makeWorld(): World {
  return new World()
}
