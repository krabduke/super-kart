import { describe, it, expect } from 'vitest'
import { seedRng, nextU32, nextFloat, nextInt } from './rng'

describe('seeded rng', () => {
  it('produces an identical sequence for an identical seed', () => {
    const a = seedRng(12345)
    const b = seedRng(12345)
    expect(Array.from({ length: 50 }, () => nextU32(a)))
      .toEqual(Array.from({ length: 50 }, () => nextU32(b)))
  })

  it('diverges for different seeds', () => {
    const a = seedRng(1)
    const b = seedRng(2)
    expect(Array.from({ length: 50 }, () => nextU32(a)))
      .not.toEqual(Array.from({ length: 50 }, () => nextU32(b)))
  })

  it('keeps floats inside [0, 1)', () => {
    const s = seedRng(99)
    for (let i = 0; i < 1000; i++) {
      const v = nextFloat(s)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })

  it('keeps nextInt inside range and hits every bucket', () => {
    const s = seedRng(7)
    const seen = new Set<number>()
    for (let i = 0; i < 5000; i++) {
      const v = nextInt(s, 8)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(8)
      seen.add(v)
    }
    expect(seen.size).toBe(8)
  })

  it('is serializable — a cloned state resumes the same sequence', () => {
    const s = seedRng(42)
    for (let i = 0; i < 10; i++) nextU32(s)
    const clone = { ...s }
    expect(Array.from({ length: 20 }, () => nextU32(s)))
      .toEqual(Array.from({ length: 20 }, () => nextU32(clone)))
  })
})
