import { describe, it, expect } from 'vitest'
import { NEUTRAL_INPUT, type InputSnapshot } from './world'
import type { DriftSubject } from './drift'
import { TUNING } from './tuning'
import { stepDrift } from './drift'

const makeKart = (speed = 1): DriftSubject => ({
  speed,
  facing: 0,
  hopHeight: 0,
  boost: 0,
  boostDecay: TUNING.boostDecayTicks,
  grounded: true,
  drift: { phase: 'grounded', timer: 0, direction: 0, charge: 0, hopWasDown: false, tier: 0 },
})
const input = (p: Partial<InputSnapshot> = {}): InputSnapshot => ({ ...NEUTRAL_INPUT, ...p })
const feed = (k: DriftSubject, i: InputSnapshot, ticks: number) => {
  for (let t = 0; t < ticks; t++) stepDrift(k, i)
}

describe('hop', () => {
  it('enters the hop phase when hop is pressed', () => {
    const k = makeKart()
    stepDrift(k, input({ hop: true }))
    expect(k.drift.phase).toBe('hop')
  })

  it('leaves the ground and comes back down', () => {
    const k = makeKart()
    stepDrift(k, input({ hop: true }))
    feed(k, input({ hop: true }), 5)
    expect(k.hopHeight).toBeGreaterThan(0)
    feed(k, input({ hop: true }), TUNING.hopTicks)
    expect(k.hopHeight).toBe(0)
  })

  it('refuses to hop below the minimum drift speed', () => {
    const k = makeKart(TUNING.driftMinSpeed - 0.01)
    stepDrift(k, input({ hop: true }))
    expect(k.drift.phase).toBe('grounded')
  })
})

describe('entering the drift', () => {
  it('drifts when it lands with a direction held', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + 2)
    expect(k.drift.phase).toBe('drift')
    expect(k.drift.direction).toBe(1)
  })

  it('returns to grounded when it lands with no direction held', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 0 }), TUNING.hopTicks + 2)
    expect(k.drift.phase).toBe('grounded')
  })

  it('locks the drift direction at landing — later counter-steer does not flip it', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + 2)
    feed(k, input({ hop: true, steer: -1 }), 20)
    expect(k.drift.direction).toBe(1)
  })
})

describe('mini-turbo', () => {
  it('accumulates charge while the drift is held', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + 2)
    const early = k.drift.charge
    feed(k, input({ hop: true, steer: 1 }), 20)
    expect(k.drift.charge).toBeGreaterThan(early)
  })

  it('pays out a boost when released above the threshold', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + TUNING.miniTurboTicks + 6)
    stepDrift(k, input({ steer: 1 }))
    expect(k.boost).toBeCloseTo(TUNING.boostImpulse, 5)
    expect(k.drift.phase).toBe('boost')
  })

  it('pays out NOTHING when released early', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + 2)
    feed(k, input({ hop: true, steer: 1 }), 5)
    stepDrift(k, input({ steer: 1 }))
    expect(k.boost).toBe(0)
    expect(k.drift.phase).toBe('grounded')
  })

  it('resets charge after a payout so one drift cannot boost twice', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + TUNING.miniTurboTicks + 10)
    stepDrift(k, input({ steer: 1 }))
    expect(k.drift.charge).toBe(0)
  })
})

describe('the slide itself', () => {
  it('rotates the body while the drift is held', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + 2)
    const atEntry = k.facing
    feed(k, input({ hop: true, steer: 1 }), 15)
    // The body turns faster than the direction of travel; that gap is the slide.
    // kart3d holds the travel heading, so here we only assert the body moved.
    expect(k.facing).not.toBe(atEntry)
  })
})
