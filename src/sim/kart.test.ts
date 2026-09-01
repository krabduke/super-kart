import { describe, it, expect } from 'vitest'
import { createWorld, NEUTRAL_INPUT, type Kart, type InputSnapshot } from './world'
import { SURFACE_BY_KIND } from './surface'
import { TUNING } from './tuning'
import { stepKart, steerRateAt } from './kart'

const makeKart = (): Kart =>
  createWorld(1, [{ pos: { x: 0, y: 0 }, facing: 0, characterId: 'nova' }]).karts[0]!

const input = (p: Partial<InputSnapshot> = {}): InputSnapshot => ({ ...NEUTRAL_INPUT, ...p })

const drive = (k: Kart, i: InputSnapshot, ticks: number, s = SURFACE_BY_KIND.road) => {
  for (let t = 0; t < ticks; t++) stepKart(k, i, s)
}

describe('acceleration', () => {
  it('speeds the kart up from rest', () => {
    const k = makeKart()
    drive(k, input({ accel: true }), 10)
    expect(k.speed).toBeGreaterThan(0)
  })

  it('approaches top speed without ever exceeding it', () => {
    const k = makeKart()
    drive(k, input({ accel: true }), 3000)
    expect(k.speed).toBeGreaterThan(TUNING.maxSpeed * 0.95)
    expect(k.speed).toBeLessThanOrEqual(TUNING.maxSpeed)
  })

  it('gains less per tick when already fast than when slow', () => {
    const slow = makeKart()
    const fast = makeKart()
    fast.speed = TUNING.maxSpeed * 0.9
    const before = { slow: slow.speed, fast: fast.speed }
    stepKart(slow, input({ accel: true }), SURFACE_BY_KIND.road)
    stepKart(fast, input({ accel: true }), SURFACE_BY_KIND.road)
    expect(slow.speed - before.slow).toBeGreaterThan(fast.speed - before.fast)
  })
})

describe('friction and braking', () => {
  it('bleeds speed off while coasting', () => {
    const k = makeKart()
    k.speed = 1
    drive(k, input(), 30)
    expect(k.speed).toBeLessThan(1)
    expect(k.speed).toBeGreaterThan(0)
  })

  it('brakes faster than it coasts', () => {
    const coast = makeKart()
    const brake = makeKart()
    coast.speed = brake.speed = 1
    drive(coast, input(), 20)
    drive(brake, input({ brake: true }), 20)
    expect(brake.speed).toBeLessThan(coast.speed)
  })

  it('never drives backwards', () => {
    const k = makeKart()
    k.speed = 0.1
    drive(k, input({ brake: true }), 200)
    expect(k.speed).toBe(0)
  })
})

describe('steering', () => {
  it('does not turn much on the very first tick of input', () => {
    const k = makeKart()
    k.speed = 1
    const facing = k.facing
    stepKart(k, input({ steer: 1 }), SURFACE_BY_KIND.road)
    expect(Math.abs(k.facing - facing)).toBeLessThan(steerRateAt(1))
  })

  it('ramps steering authority to full over steerAuthorityRamp ticks', () => {
    const k = makeKart()
    k.speed = 1
    drive(k, input({ steer: 1 }), TUNING.steerAuthorityRamp + 1)
    expect(k.steerAuthority).toBeCloseTo(1, 5)
  })

  it('drops authority back to zero when the stick is released', () => {
    const k = makeKart()
    k.speed = 1
    drive(k, input({ steer: 1 }), 20)
    drive(k, input({ steer: 0 }), 20)
    expect(k.steerAuthority).toBe(0)
  })

  it('turns the two directions symmetrically', () => {
    const l = makeKart()
    const r = makeKart()
    l.speed = r.speed = 1
    drive(l, input({ steer: -1 }), 30)
    drive(r, input({ steer: 1 }), 30)
    expect(4096 - l.facing).toBeCloseTo(r.facing, 5)
  })

  it('steers more sharply at low speed than at high speed', () => {
    expect(steerRateAt(0)).toBeGreaterThan(steerRateAt(TUNING.maxSpeed))
  })
})

describe('surface effects', () => {
  it('caps top speed lower on rough ground', () => {
    const road = makeKart()
    const rough = makeKart()
    drive(road, input({ accel: true }), 3000, SURFACE_BY_KIND.road)
    drive(rough, input({ accel: true }), 3000, SURFACE_BY_KIND.rough)
    expect(rough.speed).toBeLessThan(road.speed)
  })
})

describe('movement', () => {
  it('moves along its heading, not sideways', () => {
    const k = makeKart()
    k.speed = 1
    stepKart(k, input(), SURFACE_BY_KIND.road)
    expect(k.pos.x).toBeGreaterThan(0)
    expect(k.pos.y).toBeCloseTo(0, 6)
  })
})
