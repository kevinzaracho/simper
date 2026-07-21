import { describe, expect, it } from 'vitest'
import { Rng } from './rng'

describe('Rng', () => {
  it('is deterministic for a given seed', () => {
    const a = new Rng(1234)
    const b = new Rng(1234)
    const seqA = Array.from({ length: 10 }, () => a.next())
    const seqB = Array.from({ length: 10 }, () => b.next())
    expect(seqA).toEqual(seqB)
  })

  it('different seeds diverge', () => {
    const a = new Rng(1)
    const b = new Rng(2)
    expect(a.next()).not.toBe(b.next())
  })

  it('respects bounds', () => {
    const rng = new Rng(42)
    for (let i = 0; i < 1000; i++) {
      const f = rng.float(-2, 2)
      expect(f).toBeGreaterThanOrEqual(-2)
      expect(f).toBeLessThan(2)
      const n = rng.int(1, 6)
      expect(n).toBeGreaterThanOrEqual(1)
      expect(n).toBeLessThanOrEqual(6)
      expect(Number.isInteger(n)).toBe(true)
    }
  })

  it('int covers the full inclusive range', () => {
    const rng = new Rng(7)
    const seen = new Set<number>()
    for (let i = 0; i < 500; i++) seen.add(rng.int(1, 6))
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('forks are deterministic and independent', () => {
    const makeDraws = () => {
      const root = new Rng(99)
      const weather = root.fork('weather')
      const traffic = root.fork('traffic')
      return { w: weather.next(), t: traffic.next() }
    }
    const first = makeDraws()
    const second = makeDraws()
    expect(first).toEqual(second)
    expect(first.w).not.toBe(first.t)
  })
})
