import { describe, it, expect } from 'vitest'
import { createWorld, type Kart } from '../sim/world'
import { ANGLE_UNITS, angleDiff } from '../sim/trig'
import { initialChase, stepChase, toMode7Camera, CAMERA } from './camera'

const makeKart = (facing = 0): Kart =>
  createWorld(1, [{ pos: { x: 500, y: 500 }, facing, characterId: 'nova' }]).karts[0]!

describe('chase camera', () => {
  it('starts pointing where the kart points', () => {
    expect(initialChase(makeKart(700)).yaw).toBe(700)
  })

  it('converges on the kart facing when held straight', () => {
    const kart = makeKart(1000)
    let s = initialChase(makeKart(0))
    for (let i = 0; i < 200; i++) s = stepChase(s, kart)
    expect(Math.abs(angleDiff(s.yaw, 1000))).toBeLessThan(1)
  })

  it('lags behind a sharp turn instead of snapping to it', () => {
    const kart = makeKart(1024)
    const s = stepChase(initialChase(makeKart(0)), kart)
    expect(s.yaw).toBeGreaterThan(0)
    expect(s.yaw).toBeLessThan(1024)
  })

  it('takes the short way round the wrap, never the long way', () => {
    // kart at 10, camera at 4090: the gap is 16 units, not 4080
    const kart = makeKart(10)
    const s = stepChase({ yaw: 4090, focal: CAMERA.focal }, kart)
    const moved = angleDiff(s.yaw, 4090)
    expect(moved).toBeGreaterThan(0)
    expect(moved).toBeLessThan(16)
  })

  it('keeps yaw inside one turn', () => {
    let s = { yaw: 4095, focal: CAMERA.focal }
    for (let i = 0; i < 50; i++) s = stepChase(s, makeKart(100))
    expect(s.yaw).toBeGreaterThanOrEqual(0)
    expect(s.yaw).toBeLessThan(ANGLE_UNITS)
  })

  it('widens the view under boost', () => {
    const boosting = makeKart(0)
    boosting.boost = 0.4
    let s = initialChase(boosting)
    for (let i = 0; i < 40; i++) s = stepChase(s, boosting)
    expect(s.focal).toBeLessThan(CAMERA.focal)
  })
})

describe('toMode7Camera', () => {
  it('sits behind the kart, never in front of it', () => {
    const kart = makeKart(0) // facing +x
    const cam = toMode7Camera(initialChase(kart), kart)
    expect(cam.pos.x).toBeLessThan(kart.pos.x)
    expect(cam.pos.y).toBeCloseTo(kart.pos.y, 5)
  })

  it('trails by the configured distance', () => {
    const kart = makeKart(700)
    const cam = toMode7Camera(initialChase(kart), kart)
    expect(Math.hypot(cam.pos.x - kart.pos.x, cam.pos.y - kart.pos.y))
      .toBeCloseTo(CAMERA.trailDistance, 3)
  })
})
