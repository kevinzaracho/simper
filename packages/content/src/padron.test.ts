import { describe, expect, it } from 'vitest'
import {
  HAIR_COLORS,
  PANTS_COLORS,
  SHIRT_COLORS,
  SKIN_TONES,
  appearanceColors,
} from './appearance'
import { CAREERS } from './careers'
import { HOUSEHOLDS, VILLAGE_POPULATION } from './households'
import { furnitureIn } from './interiors'
import { PADRON, STUDENTS, WORKERS } from './padron'
import { TOWN } from './town'

describe('the village roll', () => {
  it('has one person per bed', () => {
    expect(PADRON.length).toBe(VILLAGE_POPULATION)
    for (const house of HOUSEHOLDS) {
      const family = PADRON.filter((r) => r.household === house.lotId)
      expect(family.length, `${house.lotId} was dealt the wrong family`).toBe(house.size)
      const beds = furnitureIn(house.lotId).filter((i) => i.defId.startsWith('bed-')).length
      expect(beds, `${house.lotId} sleeps ${family.length} in ${beds} beds`).toBeGreaterThanOrEqual(
        family.length,
      )
    }
  })

  it('lives in a house that exists', () => {
    for (const person of PADRON) {
      expect(person.homeIndex, `${person.firstName} lives nowhere`).toBeGreaterThanOrEqual(0)
      expect(TOWN.npcHomes[person.homeIndex]!.id).toBe(person.household)
    }
  })

  it('staffs the school and the institutions', () => {
    for (const careerId of ['education', 'medicine', 'law-enforcement', 'culinary']) {
      expect(
        WORKERS.some((w) => w.careerId === careerId),
        `nobody works in ${careerId}`,
      ).toBe(true)
    }
    // a class worth teaching
    expect(STUDENTS.length).toBeGreaterThanOrEqual(6)
  })

  it('sends every career to a building the town has', () => {
    const venues = new Set(TOWN.venues.map((v) => v.id))
    for (const career of CAREERS) {
      expect(venues.has(career.workplaceId ?? ''), `${career.id} reports to nowhere`).toBe(true)
    }
  })

  it('has believable ages', () => {
    for (const person of PADRON) {
      expect(person.age, `${person.firstName} is ${person.age}`).toBeGreaterThanOrEqual(6)
      expect(person.age).toBeLessThanOrEqual(80)
      if (person.role === 'student') expect(person.age).toBeLessThan(18)
      if (person.role === 'worker') expect(person.age).toBeGreaterThanOrEqual(18)
    }
  })

  it('gives everybody a name of their own within the household', () => {
    for (const house of HOUSEHOLDS) {
      const names = PADRON.filter((r) => r.household === house.lotId).map((r) => r.firstName)
      expect(new Set(names).size, `two people share a name in ${house.lotId}`).toBe(names.length)
    }
  })

  it('records which pool each name was dealt from', () => {
    for (const person of PADRON) {
      expect(person.sex, `${person.firstName} ${person.lastName} has no sex`).toMatch(
        /^(male|female)$/,
      )
    }
    // Every household's two adults are a man and a woman, in that order —
    // which is what `buildRoll` has always done and never written down.
    for (const house of HOUSEHOLDS) {
      const adults = PADRON.filter((r) => r.household === house.lotId && r.role !== 'student')
      const sexes = adults.map((a) => a.sex)
      expect(sexes.slice(0, 2), `the adults of ${house.lotId} are ${sexes.join('+')}`).toEqual(
        adults.length >= 2 ? ['male', 'female'] : sexes.slice(0, 2),
      )
    }
    // …and the children carry the sex their own name carries. Named, because
    // a boy called Ornella is the failure this table exists to prevent.
    const expected: Record<string, 'male' | 'female'> = {
      Ailén: 'female', Bruno: 'male', Camila: 'female', Dante: 'male',
      Emilia: 'female', Facundo: 'male', Guada: 'female', Iván: 'male',
      Jazmín: 'female', Kevin: 'male', Lucía: 'female', Matías: 'male',
      Nahuel: 'male', Ornella: 'female', Priscila: 'female',
    }
    for (const child of STUDENTS) {
      expect(child.sex, `${child.firstName} was dealt the wrong sex`).toBe(
        expected[child.firstName],
      )
    }
  })
})

/**
 * The village's own face, pinned.
 *
 * Appearance became a property of the sim rather than a Map keyed on a first
 * name, and the one thing that refactor was not allowed to do is repaint
 * anybody. These are the colours the fifty-one have always had; if one of them
 * moves, this fails before a screenshot has to notice.
 */
describe('the village keeps the face it had', () => {
  const CYCLE = [
    { skin: '#e8b48f', shirt: '#8fb8de', pants: '#4a5264', hair: '#2f2a26' },
    { skin: '#c98d5f', shirt: '#a8c9a0', pants: '#5a7ea6', hair: '#5b4632' },
    { skin: '#f0c9a6', shirt: '#e0a3a3', pants: '#3f4a5c', hair: '#7a4b2a' },
    { skin: '#a9714a', shirt: '#d8c98f', pants: '#556070', hair: '#241d18' },
    { skin: '#dda57c', shirt: '#9fb5a4', pants: '#6b5a4a', hair: '#3f3128' },
    { skin: '#efd0b4', shirt: '#c2a8d4', pants: '#404a54', hair: '#8a6a3f' },
    { skin: '#b8825a', shirt: '#8fa9c4', pants: '#4d4438', hair: '#1f1a16' },
  ]

  it('deals the same seven sets, in the same order, to the same people', () => {
    // Resolved to pigment, which is the thing anybody can actually see. The
    // ids are free to be renamed; these hexes are not.
    for (const [i, person] of PADRON.entries()) {
      expect(
        appearanceColors(person.appearance),
        `${person.firstName} ${person.lastName} (#${i}) changed colour`,
      ).toEqual(CYCLE[i % CYCLE.length])
    }
  })

  it('spot-checks three neighbours by name, independently of the cycle', () => {
    const of = (first: string) =>
      appearanceColors(PADRON.find((r) => r.firstName === first)!.appearance)
    expect(of('Ramón').skin).toBe('#e8b48f')
    expect(of('Ramón').hair).toBe('#2f2a26')
    expect(of('Nélida').skin).toBe('#c98d5f')
    expect(of('Susana').hair).toBe('#1f1a16')
  })

  it('names a swatch that exists, for every field of every resident', () => {
    // `swatchHex` warns and falls back rather than throwing, because it is on
    // a render path — so a typo in the roll would be a stranger's hair and a
    // line in a console nobody is reading. This is what notices instead.
    const ids = {
      skin: new Set(SKIN_TONES.map((s) => s.id)),
      hair: new Set(HAIR_COLORS.map((s) => s.id)),
      shirt: new Set(SHIRT_COLORS.map((s) => s.id)),
      pants: new Set(PANTS_COLORS.map((s) => s.id)),
    }
    for (const person of PADRON) {
      for (const kind of ['skin', 'hair', 'shirt', 'pants'] as const) {
        const id = person.appearance[kind]
        expect(ids[kind].has(id), `${person.firstName}'s ${kind} "${id}" is in no table`).toBe(true)
      }
    }
  })
})
