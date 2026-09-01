import { describe, it, expect } from 'vitest'
import { createWorld, NEUTRAL_INPUT } from './world'
import { TUNING } from './tuning'

describe('world factory', () => {
  it('starts at tick zero with karts at their spawns and no speed', () => {
    const w = createWorld(1, [{ pos: { x: 10, y: 20 }, facing: 512, characterId: 'nova' }])
    expect(w.tick).toBe(0)
    expect(w.karts).toHaveLength(1)
    expect(w.karts[0]!.pos).toEqual({ x: 10, y: 20 })
    expect(w.karts[0]!.facing).toBe(512)
    expect(w.karts[0]!.speed).toBe(0)
    expect(w.karts[0]!.drift.phase).toBe('grounded')
    expect(w.karts[0]!.hopHeight).toBe(0)
  })

  it('gives identical worlds for an identical seed', () => {
    const spawn = [{ pos: { x: 0, y: 0 }, facing: 0, characterId: 'nova' }]
    expect(createWorld(7, spawn)).toEqual(createWorld(7, spawn))
  })

  it('exposes a neutral input that does nothing', () => {
    expect(NEUTRAL_INPUT).toEqual({
      steer: 0, accel: false, brake: false, hop: false, item: false,
    })
  })
})

describe('tuning', () => {
  it('holds every feel constant as a finite number', () => {
    for (const [k, v] of Object.entries(TUNING)) {
      expect(Number.isFinite(v), `TUNING.${k} must be a finite number`).toBe(true)
    }
  })

  it('keeps steering sharper at low speed than at high speed', () => {
    expect(TUNING.steerRateLow).toBeGreaterThan(TUNING.steerRateHigh)
  })
})
