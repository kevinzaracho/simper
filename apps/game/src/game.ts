import { SIM_DT, World, defineComponent } from '@simper/core'
import { useGameStore } from './store'

interface Landmark {
  label: string
}
const Landmark = defineComponent<Landmark>('Landmark')

/**
 * Boot the headless simulation and bridge its state into the Zustand store.
 * M0: a simple interval at the fixed timestep; the interpolated
 * accumulator loop with speed controls arrives in M1.
 */
export function startGame(): () => void {
  const world = new World()
  for (const label of ['coral-block', 'blue-block', 'sunshine-tower', 'lavender-cube']) {
    const e = world.createEntity()
    world.addComponent(e, Landmark, { label })
  }

  const interval = setInterval(() => {
    world.tick(SIM_DT)
    useGameStore.setState({ ticks: world.tickCount, entityCount: world.entityCount })
  }, SIM_DT * 1000)

  return () => clearInterval(interval)
}
