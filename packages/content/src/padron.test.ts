import { describe, expect, it } from 'vitest'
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
})
