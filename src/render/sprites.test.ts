import { describe, it, expect } from 'vitest'
import { directionFrame, DIRECTION_BUCKETS, UNIQUE_DIRECTIONS } from './sprites'
import { ANGLE_UNITS } from '../sim/trig'

describe('directionFrame', () => {
  it('is total over every angle and never returns a frame that does not exist', () => {
    for (let a = 0; a < ANGLE_UNITS; a++) {
      const { frame } = directionFrame(a, 0)
      expect(frame).toBeGreaterThanOrEqual(0)
      expect(frame).toBeLessThan(UNIQUE_DIRECTIONS)
    }
  })

  it('shows the rear view, unmirrored, when the kart points the same way as the camera', () => {
    expect(directionFrame(0, 0)).toEqual({ frame: 0, mirror: false })
    expect(directionFrame(1000, 1000)).toEqual({ frame: 0, mirror: false })
  })

  it('shows the head-on view at half a turn', () => {
    expect(directionFrame(ANGLE_UNITS / 2, 0)).toEqual({ frame: 8, mirror: false })
  })

  it('shows side-on at a quarter turn, mirrored on the other side', () => {
    expect(directionFrame(ANGLE_UNITS / 4, 0)).toEqual({ frame: 4, mirror: false })
    expect(directionFrame((ANGLE_UNITS * 3) / 4, 0)).toEqual({ frame: 4, mirror: true })
  })

  it('is symmetric — equal and opposite turns give the same frame, mirrored', () => {
    for (let b = 1; b < DIRECTION_BUCKETS / 2; b++) {
      const step = ANGLE_UNITS / DIRECTION_BUCKETS
      const right = directionFrame(b * step, 0)
      const left = directionFrame(-b * step, 0)
      expect(left.frame).toBe(right.frame)
      expect(left.mirror).toBe(!right.mirror)
    }
  })

  it('wraps rather than exploding on angles outside one turn', () => {
    expect(directionFrame(ANGLE_UNITS * 3 + 5, 5)).toEqual({ frame: 0, mirror: false })
    expect(directionFrame(-ANGLE_UNITS * 2, 0)).toEqual({ frame: 0, mirror: false })
  })
})
