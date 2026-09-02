import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'
import { createKart3, stepKart3, headingFromVector } from './kart3d'
import { createAi, aiInput, rubberBand, curvatureAhead } from './ai'
import { seedRng } from './rng'

const track = new TrackModel(RAINBOW_ROAD)

describe('rubberBand', () => {
  it('does nothing when disabled', () => {
    expect(rubberBand(5000, false)).toBe(1)
  })

  it('speeds up a bot that is behind and slows one that is ahead', () => {
    expect(rubberBand(600, true)).toBeGreaterThan(1)
    expect(rubberBand(-600, true)).toBeLessThan(1)
  })

  it('stays within a few percent, so it never reads as cheating', () => {
    for (const d of [-99999, -800, 0, 800, 99999]) {
      const k = rubberBand(d, true)
      expect(k).toBeGreaterThanOrEqual(0.94)
      expect(k).toBeLessThanOrEqual(1.06)
    }
  })
})

describe('curvatureAhead', () => {
  it('is near zero on a straight and large in a corner', () => {
    const readings = Array.from({ length: 240 }, (_, i) =>
      Math.abs(curvatureAhead(track, (i / 240) * track.length, 30, 120)),
    )
    expect(Math.min(...readings)).toBeLessThan(40)
    expect(Math.max(...readings)).toBeGreaterThan(150)
  })
})

describe('the bot controller', () => {
  it('only ever emits a legal input', () => {
    const rng = seedRng(9)
    const kart = createKart3(track, 0, 0, 'zip')
    const ai = createAi(rng, 1, 0.8)
    for (let t = 0; t < 300; t++) {
      const input = aiInput(kart, ai, track, rng)
      expect([-1, 0, 1]).toContain(input.steer)
      expect(typeof input.accel).toBe('boolean')
      stepKart3(kart, input, track)
    }
  })

  it('drives a full lap without falling off', () => {
    const rng = seedRng(3)
    const kart = createKart3(track, 0, 0, 'zip')
    const ai = createAi(rng, 0, 0.9)
    let falls = 0
    let wasRespawning = false
    for (let t = 0; t < 60 * 60; t++) {
      stepKart3(kart, aiInput(kart, ai, track, rng), track)
      if (kart.respawn.active && !wasRespawning) falls++
      wasRespawning = kart.respawn.active
    }
    expect(falls).toBe(0)
    expect(kart.progress).toBeGreaterThan(0)
  })

  it('steers back toward the racing line when knocked off it', () => {
    // Measured on a STRAIGHT. In a corner the racing line legitimately runs
    // wide, so "did it move back to the middle" is not a well-defined claim
    // there — the first version of this test asserted it at a fixed arc length
    // that later became the entry to a hairpin.
    let straightAt = 0
    for (let s = 0; s < track.length; s += 20) {
      if (Math.abs(curvatureAhead(track, s, 0, 260)) < 12) {
        straightAt = s
        break
      }
    }

    const rng = seedRng(5)
    const halfWidth = track.frameAt(straightAt).halfWidth
    const kart = createKart3(track, straightAt, halfWidth * 0.8, 'zip')
    const ai = createAi(rng, 0, 1)
    ai.lateralBias = 0
    ai.wobble = 0
    ai.wobbleTicks = 9999
    const before = Math.abs(track.query(kart.pos, kart.sHint).lateral)
    for (let t = 0; t < 120; t++) stepKart3(kart, aiInput(kart, ai, track, rng), track)
    const after = Math.abs(track.query(kart.pos, kart.sHint).lateral)
    expect(after).toBeLessThan(before)
    expect(kart.respawn.active).toBe(false)
  })

  it('spreads the pack across the road rather than lining them up', () => {
    const rng = seedRng(11)
    const biases = Array.from({ length: 8 }, (_, i) => createAi(rng, i, 0.8).lateralBias)
    expect(Math.max(...biases) - Math.min(...biases)).toBeGreaterThan(20)
  })

  it('brakes for a tight corner rather than driving straight into it', () => {
    const rng = seedRng(7)
    let braked = false
    const kart = createKart3(track, 0, 0, 'zip')
    const ai = createAi(rng, 0, 0.9)
    for (let t = 0; t < 60 * 40; t++) {
      const input = aiInput(kart, ai, track, rng)
      if (input.brake) braked = true
      stepKart3(kart, input, track)
    }
    expect(braked).toBe(true)
  })
})
