import { describe, expect, it } from 'vitest'
import { World, defineComponent } from './ecs'
import type { System } from './ecs'

interface Position {
  x: number
  y: number
}
interface Velocity {
  dx: number
  dy: number
}

const Position = defineComponent<Position>('Position')
const Velocity = defineComponent<Velocity>('Velocity')

describe('World', () => {
  it('creates entities and stores components', () => {
    const world = new World()
    const e = world.createEntity()
    world.addComponent(e, Position, { x: 1, y: 2 })
    expect(world.getComponent(e, Position)).toEqual({ x: 1, y: 2 })
    expect(world.hasComponent(e, Velocity)).toBe(false)
    expect(world.entityCount).toBe(1)
  })

  it('queries entities that have all requested components', () => {
    const world = new World()
    const mover = world.createEntity()
    world.addComponent(mover, Position, { x: 0, y: 0 })
    world.addComponent(mover, Velocity, { dx: 1, dy: 0 })
    const rock = world.createEntity()
    world.addComponent(rock, Position, { x: 5, y: 5 })

    expect(world.query(Position)).toHaveLength(2)
    const movers = world.query(Position, Velocity)
    expect(movers).toHaveLength(1)
    expect(movers[0]?.[0]).toBe(mover)
  })

  it('destroyEntity removes all components', () => {
    const world = new World()
    const e = world.createEntity()
    world.addComponent(e, Position, { x: 0, y: 0 })
    world.destroyEntity(e)
    expect(world.isAlive(e)).toBe(false)
    expect(world.query(Position)).toHaveLength(0)
    expect(() => world.addComponent(e, Position, { x: 1, y: 1 })).toThrow()
  })

  it('ticks systems headlessly at a fixed dt', () => {
    const world = new World()
    const e = world.createEntity()
    world.addComponent(e, Position, { x: 0, y: 0 })
    world.addComponent(e, Velocity, { dx: 2, dy: 0 })
    const movement: System = {
      name: 'movement',
      update(w, dt) {
        for (const [, pos, vel] of w.query(Position, Velocity)) {
          pos.x += vel.dx * dt
          pos.y += vel.dy * dt
        }
      },
    }
    world.addSystem(movement)
    const dt = 1 / 20
    for (let i = 0; i < 200; i++) world.tick(dt)
    expect(world.tickCount).toBe(200)
    expect(world.getComponent(e, Position)?.x).toBeCloseTo(20)
  })

  it('runs systems in registration order', () => {
    const world = new World()
    const order: string[] = []
    world.addSystem({ name: 'a', update: () => order.push('a') })
    world.addSystem({ name: 'b', update: () => order.push('b') })
    world.tick(1 / 20)
    expect(order).toEqual(['a', 'b'])
  })
})
