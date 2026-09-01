import { describe, it, expect } from 'vitest'
import { quantizeAxis, DEADZONE } from './devices'

describe('quantizeAxis', () => {
  it('returns nothing inside the deadzone', () => {
    expect(quantizeAxis(0)).toBe(0)
    expect(quantizeAxis(0.2)).toBe(0)
    expect(quantizeAxis(-0.2)).toBe(0)
  })

  it('treats the deadzone boundary itself as neutral', () => {
    expect(quantizeAxis(DEADZONE)).toBe(0)
    expect(quantizeAxis(-DEADZONE)).toBe(0)
  })

  it('resolves to exactly -1, 0 or 1 and never a float', () => {
    for (let v = -1; v <= 1; v += 0.05) {
      expect([-1, 0, 1]).toContain(quantizeAxis(v))
    }
  })

  it('picks a direction past the deadzone', () => {
    expect(quantizeAxis(0.9)).toBe(1)
    expect(quantizeAxis(-0.9)).toBe(-1)
  })

  it('reads any non-finite axis as neutral rather than as a hard turn', () => {
    // A broken axis must not steer the kart. Neutral is the safe reading; the
    // alternative is a garbage value quietly driving you off Rainbow Road.
    expect(quantizeAxis(NaN)).toBe(0)
    expect(quantizeAxis(Infinity)).toBe(0)
    expect(quantizeAxis(-Infinity)).toBe(0)
  })
})
