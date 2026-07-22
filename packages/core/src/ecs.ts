export type Entity = number

/**
 * A typed handle for a component kind. The `T` parameter is phantom — it only
 * exists so `World` methods can infer the component's data shape.
 */
export interface ComponentType<T> {
  readonly id: number
  readonly name: string
  readonly __phantom?: T
}

let nextComponentTypeId = 0

/** Name → type, so saves can be rehydrated by component name. */
export const componentRegistry = new Map<string, ComponentType<unknown>>()

export function defineComponent<T>(name: string): ComponentType<T> {
  const type = { id: nextComponentTypeId++, name }
  componentRegistry.set(name, type as ComponentType<unknown>)
  return type
}

export interface System {
  readonly name: string
  update(world: World, dt: number): void
}

export class World {
  private nextEntity: Entity = 1
  private readonly alive = new Set<Entity>()
  private readonly stores = new Map<number, Map<Entity, unknown>>()
  private readonly systems: System[] = []
  private ticks = 0

  get tickCount(): number {
    return this.ticks
  }

  get entityCount(): number {
    return this.alive.size
  }

  createEntity(): Entity {
    const e = this.nextEntity++
    this.alive.add(e)
    return e
  }

  isAlive(e: Entity): boolean {
    return this.alive.has(e)
  }

  destroyEntity(e: Entity): void {
    this.alive.delete(e)
    for (const store of this.stores.values()) store.delete(e)
  }

  addComponent<T>(e: Entity, type: ComponentType<T>, value: T): void {
    if (!this.alive.has(e)) throw new Error(`addComponent on dead entity ${e} (${type.name})`)
    let store = this.stores.get(type.id)
    if (!store) {
      store = new Map()
      this.stores.set(type.id, store)
    }
    store.set(e, value)
  }

  getComponent<T>(e: Entity, type: ComponentType<T>): T | undefined {
    return this.stores.get(type.id)?.get(e) as T | undefined
  }

  hasComponent<T>(e: Entity, type: ComponentType<T>): boolean {
    return this.stores.get(type.id)?.has(e) ?? false
  }

  removeComponent<T>(e: Entity, type: ComponentType<T>): void {
    this.stores.get(type.id)?.delete(e)
  }

  query<A>(a: ComponentType<A>): [Entity, A][]
  query<A, B>(a: ComponentType<A>, b: ComponentType<B>): [Entity, A, B][]
  query<A, B, C>(a: ComponentType<A>, b: ComponentType<B>, c: ComponentType<C>): [Entity, A, B, C][]
  query<A, B, C, D>(
    a: ComponentType<A>,
    b: ComponentType<B>,
    c: ComponentType<C>,
    d: ComponentType<D>,
  ): [Entity, A, B, C, D][]
  query(...types: ComponentType<unknown>[]): [Entity, ...unknown[]][] {
    const first = types[0]
    if (!first) return []
    const base = this.stores.get(first.id)
    if (!base) return []
    const rest = types.slice(1)
    const results: [Entity, ...unknown[]][] = []
    for (const [e, value] of base) {
      const row: [Entity, ...unknown[]] = [e, value]
      let matches = true
      for (const t of rest) {
        const other = this.stores.get(t.id)?.get(e)
        if (other === undefined) {
          matches = false
          break
        }
        row.push(other)
      }
      if (matches) results.push(row)
    }
    return results
  }

  addSystem(system: System): void {
    this.systems.push(system)
  }

  /** Advance the simulation by one fixed step. `dt` is in seconds. */
  tick(dt: number): void {
    for (const system of this.systems) system.update(this, dt)
    this.ticks++
  }

  /** Snapshot every entity and component (values must be plain data). */
  serialize(): WorldSnapshot {
    const idToName = new Map<number, string>()
    for (const [name, type] of componentRegistry) idToName.set(type.id, name)
    const stores: Record<string, Array<[Entity, unknown]>> = {}
    for (const [typeId, store] of this.stores) {
      const name = idToName.get(typeId)
      if (!name || store.size === 0) continue
      stores[name] = [...store.entries()]
    }
    return { nextEntity: this.nextEntity, ticks: this.ticks, alive: [...this.alive], stores }
  }

  /** Replace all entities/components with a snapshot's contents. */
  hydrate(snapshot: WorldSnapshot): void {
    this.alive.clear()
    this.stores.clear()
    this.nextEntity = snapshot.nextEntity
    this.ticks = snapshot.ticks
    for (const e of snapshot.alive) this.alive.add(e)
    for (const [name, entries] of Object.entries(snapshot.stores)) {
      const type = componentRegistry.get(name)
      if (!type) continue
      this.stores.set(type.id, new Map(entries))
    }
  }
}

export interface WorldSnapshot {
  nextEntity: number
  ticks: number
  alive: Entity[]
  stores: Record<string, Array<[Entity, unknown]>>
}
