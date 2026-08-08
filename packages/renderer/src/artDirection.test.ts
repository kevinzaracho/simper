import { afterEach, describe, expect, it } from 'vitest'

import {
  ART,
  DEFAULT_TREATMENT,
  TREATMENTS,
  applyTreatment,
  currentTreatment,
  isTreatment,
  treatment,
} from './artDirection'

/**
 * `ART` is module-global state and a leak into another test file's
 * expectations is exactly the class of bug this feature is about.
 */
afterEach(() => applyTreatment(DEFAULT_TREATMENT))

describe('the treatment can be swapped at runtime', () => {
  it('starts on the default', () => {
    expect(currentTreatment()).toBe(DEFAULT_TREATMENT)
  })

  it('changes what a colour comes out as', () => {
    const wall = '#f4e9d4'
    applyTreatment('voxel')
    const asVoxel = ART.color(wall)
    applyTreatment('diorama')
    const asDiorama = ART.color(wall)
    expect(asVoxel).not.toBe(asDiorama)
    expect(currentTreatment()).toBe('diorama')
  })

  it('changes the material response, which is half of what a look is', () => {
    applyTreatment('diorama')
    expect(ART.material.lit).toBe('standard')
    expect(ART.material.flatShading).toBe(false)
    applyTreatment('voxel')
    expect(ART.material.lit).toBe('lambert')
    expect(ART.material.flatShading).toBe(true)
  })

  it('leaves the table itself pristine — nothing may mutate a look', () => {
    const beforeName = treatment('voxel').name
    const beforeSun = treatment('voxel').light.sunScale
    applyTreatment('flat')
    applyTreatment('voxel')
    applyTreatment('base')
    expect(treatment('voxel').name).toBe(beforeName)
    expect(treatment('voxel').light.sunScale).toBe(beforeSun)
    // and `ART` is a copy, not the entry: overwriting it must not reach `ALL`
    expect(ART).not.toBe(treatment('base'))
  })

  it('round-trips every treatment there is', () => {
    for (const name of TREATMENTS) {
      applyTreatment(name)
      expect(currentTreatment()).toBe(name)
      expect(ART.post.toneMapping).toBe(treatment(name).post.toneMapping)
    }
  })
})

describe('isTreatment', () => {
  it('accepts every name in the table and nothing else', () => {
    for (const name of TREATMENTS) expect(isTreatment(name)).toBe(true)
    expect(isTreatment('painterly')).toBe(false)
    expect(isTreatment(null)).toBe(false)
    expect(isTreatment(undefined)).toBe(false)
    expect(isTreatment(3)).toBe(false)
  })
})
