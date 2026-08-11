import type { AppearanceData } from '@simper/core'

/**
 * What a sim can look like: four tables of pigment, and the ids that name them.
 *
 * **The sim stores ids; this file owns the hexes.** A second copy of a number
 * is a bug with a delay on it, and a colour written into an entity is a copy
 * that no amount of retuning can reach — change `#e8b48f` here and every sim
 * in every save changes with it, which is what a palette is supposed to mean.
 *
 * Two rules shaped the tables, and both are load-bearing:
 *
 * 1. **Every pigment the padrón already wears is in here.** The fifty-one
 *    neighbours were dealt seven hand-written colour sets long before anybody
 *    could choose one, and their look is not up for renegotiation — so these
 *    tables are a *superset* of what the village wears rather than a tidier
 *    list the village would have to be repainted to match. `padron.test.ts`
 *    holds it: every id on the roll must resolve, to the hex it always was.
 * 2. **`label` is not for display — it is the translation key.** It is English,
 *    and an English word on a screen is a word missing from the other language.
 *    `packages/ui` is lint-banned from importing this package at all, so a
 *    swatch reaches it as a prop from the composition root and the picker puts
 *    `t(option.label)` on the chip: this dictionary is keyed on the English
 *    source, gettext-style, which is the `ART_STYLES` precedent in
 *    `packages/ui/src/i18n.tsx` and is why an untranslated swatch degrades to a
 *    readable word rather than to a raw id. Adding a swatch here therefore
 *    means adding a word to `ES` — enforced by
 *    `apps/game/src/i18n-content.test.ts`, which reads these tables directly.
 *
 *    (An earlier draft of this comment said the UI translated **by `id`**. It
 *    never did, and the precedent it cited does not either.)
 */
export interface Swatch {
  id: string
  /** English, for tools and tests. The UI translates by `id`. */
  label: string
  hex: string
}

/** Lightest to darkest. Eight is a chooser; thirty is a colour picker. */
export const SKIN_TONES: readonly Swatch[] = [
  { id: 'porcelain', label: 'Porcelain', hex: '#efd0b4' },
  { id: 'cream', label: 'Cream', hex: '#f0c9a6' },
  { id: 'sand', label: 'Sand', hex: '#e8b48f' },
  { id: 'honey', label: 'Honey', hex: '#dda57c' },
  { id: 'amber', label: 'Amber', hex: '#c98d5f' },
  { id: 'clay', label: 'Clay', hex: '#b8825a' },
  { id: 'umber', label: 'Umber', hex: '#a9714a' },
  { id: 'cocoa', label: 'Cocoa', hex: '#7a4a2c' },
]

/**
 * Darkest to lightest, then the three the village does not have.
 *
 * The first three are near-blacks, which reads as redundant in a list and is
 * not: they are three different neighbours' hair, and dropping one would
 * change a face somebody already has.
 */
export const HAIR_COLORS: readonly Swatch[] = [
  { id: 'jet', label: 'Jet', hex: '#1f1a16' },
  { id: 'black', label: 'Black', hex: '#241d18' },
  { id: 'coal', label: 'Coal', hex: '#2f2a26' },
  { id: 'espresso', label: 'Espresso', hex: '#3f3128' },
  { id: 'chestnut', label: 'Chestnut', hex: '#5b4632' },
  { id: 'auburn', label: 'Auburn', hex: '#7a4b2a' },
  { id: 'caramel', label: 'Caramel', hex: '#8a6a3f' },
  { id: 'ginger', label: 'Ginger', hex: '#a8502c' },
  { id: 'blonde', label: 'Blonde', hex: '#d9b877' },
  { id: 'grey', label: 'Grey', hex: '#b6b0a6' },
]

/**
 * The wardrobe.
 *
 * Not offered on the creation screen — the owner asked for skin, hair and sex
 * and said plainly that nothing else needs to change. They are tables anyway,
 * because the padrón's seven sets carry a shirt and a pair of trousers each,
 * and a refactor that stored only the two chosen colours would have repainted
 * fifty-one people in the same breath as it let one person choose.
 */
export const SHIRT_COLORS: readonly Swatch[] = [
  { id: 'coral', label: 'Coral', hex: '#f08a75' },
  { id: 'sky', label: 'Sky', hex: '#8fb8de' },
  { id: 'sage', label: 'Sage', hex: '#a8c9a0' },
  { id: 'rose', label: 'Rose', hex: '#e0a3a3' },
  { id: 'wheat', label: 'Wheat', hex: '#d8c98f' },
  { id: 'eucalyptus', label: 'Eucalyptus', hex: '#9fb5a4' },
  { id: 'lilac', label: 'Lilac', hex: '#c2a8d4' },
  { id: 'chambray', label: 'Chambray', hex: '#8fa9c4' },
]

export const PANTS_COLORS: readonly Swatch[] = [
  { id: 'denim', label: 'Denim', hex: '#5a7ea6' },
  { id: 'graphite', label: 'Graphite', hex: '#4a5264' },
  { id: 'navy', label: 'Navy', hex: '#3f4a5c' },
  { id: 'steel', label: 'Steel', hex: '#556070' },
  { id: 'bark', label: 'Bark', hex: '#6b5a4a' },
  { id: 'slate', label: 'Slate', hex: '#404a54' },
  { id: 'olive', label: 'Olive', hex: '#4d4438' },
]

const TABLES = {
  skin: SKIN_TONES,
  hair: HAIR_COLORS,
  shirt: SHIRT_COLORS,
  pants: PANTS_COLORS,
} as const

/**
 * What the player's sim wore before anybody could choose anything.
 *
 * `sand` / `chestnut` / `coral` / `denim` are, hex for hex, `Character.tsx`'s
 * own `DEFAULT_COLORS` — the look every player-created sim in this game's
 * history has had, because the player used to pass no colours at all and get
 * the renderer's fallback. Keeping it as the default is what makes "choose
 * nothing" identical to the game as it shipped.
 */
export const DEFAULT_APPEARANCE: AppearanceData = {
  skin: 'sand',
  hair: 'chestnut',
  shirt: 'coral',
  pants: 'denim',
}

const warned = new Set<string>()

/**
 * A swatch's hex, and a loud complaint when there is no such swatch.
 *
 * **Deliberately not `??`.** A default that hides a failed lookup hides it for
 * months (GOTCHAS): if a swatch id is ever retired, a sim wearing it must not
 * quietly acquire a stranger's hair — somebody has to be told. It does not
 * throw, because the caller is a render path and a white screen is a worse
 * answer than the wrong brown; the warning fires once per bad id so a bad
 * frame does not become a bad console.
 */
export function swatchHex(kind: keyof typeof TABLES, id: string): string {
  const hit = TABLES[kind].find((s) => s.id === id)
  if (hit) return hit.hex
  if (!warned.has(`${kind}:${id}`)) {
    warned.add(`${kind}:${id}`)
    // `globalThis.console` rather than `console`: this package's tsconfig has
    // no DOM lib and no node types, on purpose — it is data, not a program.
    const out = (globalThis as { console?: { warn(message: string): void } }).console
    out?.warn(`appearance: no ${kind} swatch called "${id}" — falling back to the default`)
  }
  return TABLES[kind].find((s) => s.id === DEFAULT_APPEARANCE[kind])!.hex
}

export const skinHex = (id: string) => swatchHex('skin', id)
export const hairHex = (id: string) => swatchHex('hair', id)

/** The four hexes a renderer needs, from the four ids a sim carries. */
export function appearanceColors(appearance: AppearanceData): {
  skin: string
  shirt: string
  pants: string
  hair: string
} {
  return {
    skin: swatchHex('skin', appearance.skin),
    shirt: swatchHex('shirt', appearance.shirt),
    pants: swatchHex('pants', appearance.pants),
    hair: swatchHex('hair', appearance.hair),
  }
}

/**
 * An appearance from what the player chose, and the default for the rest.
 *
 * Takes ids, because ids are what a sim stores; the swatch the player clicked
 * knows its own id and its own hex, so nothing has to be looked up backwards.
 */
export function appearanceFrom(look: { skin?: string; hair?: string } = {}): AppearanceData {
  return {
    ...DEFAULT_APPEARANCE,
    ...(look.skin ? { skin: look.skin } : {}),
    ...(look.hair ? { hair: look.hair } : {}),
  }
}
