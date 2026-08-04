import type { InteractionDefinition, NeedId, ObjectDefinition } from '@simper/core'

/**
 * Bulk-authoring pipeline: a base object expands into quality tiers
 * (budget/standard/deluxe — price and effectiveness scale together) plus
 * optional palette-swap variants. Adding content means adding data here;
 * no new systems, meshes are shared via meshId.
 */

export type TierKey = 'cheap' | 'standard' | 'lux'

export interface TierSpec {
  priceFactor: number
  effectFactor: number
  prefix: string
  tier: number
}

export const TIERS: Record<TierKey, TierSpec> = {
  cheap: { priceFactor: 0.5, effectFactor: 0.7, prefix: 'Budget', tier: 1 },
  standard: { priceFactor: 1, effectFactor: 1, prefix: '', tier: 2 },
  lux: { priceFactor: 2.4, effectFactor: 1.4, prefix: 'Deluxe', tier: 3 },
}

/**
 * Name templates, one per way of composing a variant's name.
 *
 * Spanish puts the adjective after the noun ("Cama económica", not "Económica
 * cama"), so the word order has to belong to the translation rather than to
 * this concatenation.
 */
const TIER_NAME: Record<TierKey, string> = {
  cheap: 'Budget {base}',
  standard: '{base}',
  lux: 'Deluxe {base}',
}

const TINT_NAME = '{base} ({tint})'

export interface TintSpec {
  suffix: string
  label: string
  tint: string
}

export interface BaseObjectSpec {
  id: string
  name: string
  price: number
  category: string
  footprint: { w: number; d: number }
  interactions: InteractionDefinition[]
  slot?: ObjectDefinition['slot']
  providesSurface?: boolean
  surfaceHeight?: number
  walkable?: boolean
  providesWarmth?: boolean
  providesCooling?: boolean
  meshId?: string
  /** Tiers to generate; defaults to all three. */
  tiers?: TierKey[]
  /** Extra palette variants generated from the standard tier. */
  tints?: TintSpec[]
}

const round2 = (v: number) => Math.round(v * 100) / 100

function scaleNeedMap(
  map: Partial<Record<NeedId, number>> | undefined,
  factor: number,
): Partial<Record<NeedId, number>> | undefined {
  if (!map) return undefined
  return Object.fromEntries(
    Object.entries(map).map(([need, value]) => [need, round2((value as number) * factor)]),
  ) as Partial<Record<NeedId, number>>
}

function scaleInteraction(i: InteractionDefinition, factor: number): InteractionDefinition {
  return {
    ...i,
    perMinute: scaleNeedMap(i.perMinute, factor),
    onComplete: scaleNeedMap(i.onComplete, factor),
    advertised: scaleNeedMap(i.advertised, factor) ?? {},
  }
}

export function expandBase(base: BaseObjectSpec): ObjectDefinition[] {
  const out: ObjectDefinition[] = []
  const meshId = base.meshId ?? base.id
  const shared = {
    category: base.category,
    footprint: base.footprint,
    slot: base.slot ?? 'floor',
    providesSurface: base.providesSurface,
    surfaceHeight: base.surfaceHeight,
    walkable: base.walkable,
    providesWarmth: base.providesWarmth,
    providesCooling: base.providesCooling,
    meshId,
  }
  for (const key of base.tiers ?? (['cheap', 'standard', 'lux'] as TierKey[])) {
    const spec = TIERS[key]
    out.push({
      ...shared,
      id: key === 'standard' ? base.id : `${base.id}-${key}`,
      name: spec.prefix ? `${spec.prefix} ${base.name}` : base.name,
      nameTemplate: TIER_NAME[key],
      nameParams: { base: base.name },
      price: Math.round(base.price * spec.priceFactor),
      qualityTier: spec.tier,
      interactions: base.interactions.map((i) => scaleInteraction(i, spec.effectFactor)),
    })
  }
  for (const tint of base.tints ?? []) {
    out.push({
      ...shared,
      id: `${base.id}-${tint.suffix}`,
      name: `${base.name} (${tint.label})`,
      nameTemplate: TINT_NAME,
      nameParams: { base: base.name, tint: tint.label },
      price: base.price,
      qualityTier: 2,
      tint: tint.tint,
      interactions: base.interactions.map((i) => scaleInteraction(i, 1)),
    })
  }
  return out
}

export function expandCatalog(bases: BaseObjectSpec[]): ObjectDefinition[] {
  const out = bases.flatMap(expandBase)
  const seen = new Set<string>()
  for (const def of out) {
    if (seen.has(def.id)) throw new Error(`duplicate catalog id: ${def.id}`)
    seen.add(def.id)
  }
  return out
}
