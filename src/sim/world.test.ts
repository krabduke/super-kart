import { describe, it, expect } from 'vitest'
import { NEUTRAL_INPUT } from './world'
import { TUNING } from './tuning'

describe('input', () => {
  it('has a neutral snapshot that does nothing', () => {
    expect(NEUTRAL_INPUT).toEqual({ steer: 0, accel: false, brake: false, hop: false, item: false })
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

  it('sets a drift threshold reachable below top speed', () => {
    expect(TUNING.driftMinSpeed).toBeLessThan(TUNING.maxSpeed)
  })
})
