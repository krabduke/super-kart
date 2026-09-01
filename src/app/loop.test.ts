import { describe, it, expect } from 'vitest'
import { stepAccumulator, TICK_MS, MAX_CATCHUP_MS } from './loop'

describe('stepAccumulator', () => {
  it('runs one tick for one frame at 60Hz', () => {
    expect(stepAccumulator(0, TICK_MS).ticks).toBe(1)
  })

  it('runs two ticks for a 30Hz frame', () => {
    expect(stepAccumulator(0, 33.4).ticks).toBe(2)
  })

  it('runs no tick for a short frame, and carries the remainder', () => {
    const r = stepAccumulator(0, 5)
    expect(r.ticks).toBe(0)
    expect(r.remainder).toBeCloseTo(5, 6)
  })

  it('always leaves a remainder below one tick', () => {
    for (const dt of [0, 1, 8, 16.67, 33, 99, 1000]) {
      const r = stepAccumulator(3, dt)
      expect(r.remainder).toBeGreaterThanOrEqual(0)
      expect(r.remainder).toBeLessThan(TICK_MS)
    }
  })

  it('clamps a long stall instead of spiralling to catch up', () => {
    const r = stepAccumulator(0, 5000)
    expect(r.ticks).toBeLessThanOrEqual(Math.ceil(MAX_CATCHUP_MS / TICK_MS))
  })

  it('ignores a negative elapsed time rather than running time backwards', () => {
    const r = stepAccumulator(4, -100)
    expect(r.ticks).toBe(0)
    expect(r.remainder).toBeCloseTo(4, 6)
  })
})
