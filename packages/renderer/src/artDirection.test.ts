import { afterEach, describe, expect, it } from 'vitest'
import type * as THREE from 'three'

import {
  ART,
  DEFAULT_TREATMENT,
  TREATMENTS,
  applyTreatment,
  currentTreatment,
  isTreatment,
  treatment,
} from './artDirection'
import { patchedPlane } from './ground'
import { bx, solidGeometry } from './parts'
import { sharedMaterial, surfaceMaterial } from './surface'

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

/**
 * Stage S's rule, held: **a cached thing must have every variant in its key**,
 * and the treatment is a variant. These four caches are module-level and
 * survive the Canvas remount a style change rides on, so a key that forgets the
 * look hands the old one to whatever it covers — a village where the houses
 * changed and the sofas did not.
 */
describe('the caches turn over with the treatment', () => {
  const build = () => [bx('#c08a5a', [0, 0, 0], [1, 1, 1])]

  it('furniture geometry: same within a look, different across two', () => {
    applyTreatment('voxel')
    const voxelA = solidGeometry('test-piece', build)
    const voxelB = solidGeometry('test-piece', build)
    expect(voxelB).toBe(voxelA)
    applyTreatment('diorama')
    const diorama = solidGeometry('test-piece', build)
    expect(diorama).not.toBe(voxelA)
    // and the colour really is baked differently, which is the point of it
    const asVoxel = (voxelA.attributes.color as THREE.BufferAttribute).getX(0)
    const asDiorama = (diorama.attributes.color as THREE.BufferAttribute).getX(0)
    expect(asVoxel).not.toBeCloseTo(asDiorama, 4)
    applyTreatment('voxel')
    expect(solidGeometry('test-piece', build)).toBe(voxelA)
  })

  it('shared materials: same within a look, different across two', () => {
    applyTreatment('voxel')
    const voxel = sharedMaterial('test-surface', () => surfaceMaterial({ vertexColors: true }))
    expect(sharedMaterial('test-surface', () => surfaceMaterial({ vertexColors: true }))).toBe(voxel)
    applyTreatment('diorama')
    const diorama = sharedMaterial('test-surface', () => surfaceMaterial({ vertexColors: true }))
    expect(diorama).not.toBe(voxel)
    // voxel is Lambert and faceted, diorama is standard and smoothed: the
    // shading model is half of what a look is, and it lives in the material
    expect(voxel.type).toBe('MeshLambertMaterial')
    expect(diorama.type).toBe('MeshStandardMaterial')
  })

  it('ground planes: same within a look, different across two', () => {
    applyTreatment('voxel')
    const voxel = patchedPlane(12, 12, 4)
    expect(patchedPlane(12, 12, 4)).toBe(voxel)
    applyTreatment('diorama')
    expect(patchedPlane(12, 12, 4)).not.toBe(voxel)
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
