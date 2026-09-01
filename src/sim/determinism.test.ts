import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import { createKart3, stepKart3 } from './kart3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'
import { NEUTRAL_INPUT } from './world'

describe('simulation determinism', () => {
  it('never calls the engine trig during a tick', () => {
    // The wall test allows Math.sin/cos to be NAMED in trig.ts and vec.ts,
    // because both run at load. This is the rule that actually matters: no
    // engine trig on the per-tick path, so two browsers cannot disagree about
    // where a kart is halfway through a recorded lap.
    const track = new TrackModel(RAINBOW_ROAD)
    const kart = createKart3(track, 0, 0, 'nova')
    const input = { ...NEUTRAL_INPUT, accel: true, steer: 1 as const }

    const real = { sin: Math.sin, cos: Math.cos, tan: Math.tan, atan2: Math.atan2 }
    const called: string[] = []
    Math.sin = (x: number) => { called.push('sin'); return real.sin(x) }
    Math.cos = (x: number) => { called.push('cos'); return real.cos(x) }
    Math.tan = (x: number) => { called.push('tan'); return real.tan(x) }
    Math.atan2 = (y: number, x: number) => { called.push('atan2'); return real.atan2(y, x) }
    try {
      for (let t = 0; t < 90; t++) stepKart3(kart, input, track)
    } finally {
      Object.assign(Math, real)
    }
    expect(called).toEqual([])
  })

  it('produces an identical run from identical inputs', () => {
    const run = () => {
      const track = new TrackModel(RAINBOW_ROAD)
      const kart = createKart3(track, 0, 0, 'nova')
      for (let t = 0; t < 400; t++) {
        stepKart3(kart, { ...NEUTRAL_INPUT, accel: true, steer: t % 40 < 22 ? 1 : 0, hop: t > 200 && t < 320 }, track)
      }
      return kart
    }
    expect(run()).toEqual(run())
  })

  it('drives forward along the track rather than standing still', () => {
    const track = new TrackModel(RAINBOW_ROAD)
    const kart = createKart3(track, 0, 0, 'nova')
    for (let t = 0; t < 240; t++) {
      stepKart3(kart, { ...NEUTRAL_INPUT, accel: true, steer: t % 40 < 22 ? 1 : 0 }, track)
    }
    expect(kart.progress).toBeGreaterThan(60)
    expect(kart.respawn.active).toBe(false)
  })

  it('stays in contact with the road on the flat and the hills alike', () => {
    const track = new TrackModel(RAINBOW_ROAD)
    const kart = createKart3(track, 0, 0, 'nova')
    let airborneTicks = 0
    for (let t = 0; t < 400; t++) {
      stepKart3(kart, { ...NEUTRAL_INPUT, accel: true, steer: t % 40 < 22 ? 1 : 0 }, track)
      if (!kart.grounded) airborneTicks++
    }
    // A hill crest may launch it briefly; it must not be flying the whole lap.
    expect(airborneTicks).toBeLessThan(120)
  })
})
