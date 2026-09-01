import { describe, it, expect } from 'vitest'
import { ANGLE_UNITS, sin, cos, angleDiff, angleFromRadians, angleFromVector } from './trig'

describe('trig table', () => {
  it('has known values at the quarter turns', () => {
    expect(sin(0)).toBeCloseTo(0, 3)
    expect(cos(0)).toBeCloseTo(1, 3)
    expect(sin(ANGLE_UNITS / 4)).toBeCloseTo(1, 3)
    expect(cos(ANGLE_UNITS / 2)).toBeCloseTo(-1, 3)
  })

  it('wraps out-of-range angles instead of returning undefined', () => {
    expect(sin(ANGLE_UNITS + 7)).toBeCloseTo(sin(7), 6)
    expect(sin(-1)).toBeCloseTo(sin(ANGLE_UNITS - 1), 6)
  })

  it('satisfies the pythagorean identity everywhere', () => {
    for (let a = 0; a < ANGLE_UNITS; a += 37) {
      expect(sin(a) ** 2 + cos(a) ** 2).toBeCloseTo(1, 6)
    }
  })

  it('returns the SHORTEST signed difference across the wrap point', () => {
    expect(angleDiff(10, 0)).toBe(10)
    expect(angleDiff(0, 10)).toBe(-10)
    expect(angleDiff(10, ANGLE_UNITS - 10)).toBe(20)
    expect(angleDiff(ANGLE_UNITS - 10, 10)).toBe(-20)
  })

  it('converts from radians', () => {
    expect(angleFromRadians(Math.PI)).toBe(ANGLE_UNITS / 2)
  })
})

describe('angleFromVector', () => {
  it('agrees with the engine atan2 to within a fraction of an angle unit', () => {
    for (let a = 0; a < ANGLE_UNITS; a += 13) {
      const rad = (a / ANGLE_UNITS) * Math.PI * 2
      const got = angleFromVector(Math.cos(rad), Math.sin(rad))
      const diff = Math.abs(angleDiff(got, a))
      expect(diff, `at ${a} units`).toBeLessThanOrEqual(3)
    }
  })

  it('lands exactly on the axes', () => {
    expect(angleFromVector(1, 0)).toBe(0)
    expect(angleFromVector(0, 1)).toBe(ANGLE_UNITS / 4)
    expect(angleFromVector(-1, 0)).toBe(ANGLE_UNITS / 2)
    expect(angleFromVector(0, -1)).toBe((ANGLE_UNITS * 3) / 4)
  })

  it('returns something rather than NaN at the origin', () => {
    expect(angleFromVector(0, 0)).toBe(0)
  })

  it('is scale-invariant', () => {
    expect(angleFromVector(300, 400)).toBe(angleFromVector(3, 4))
  })
})
