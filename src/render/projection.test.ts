import { describe, it, expect } from 'vitest'
import { screenToWorld, worldToScreen, type Mode7Camera } from './projection'

const VIEW = { width: 256, height: 144 }
const cam = (over: Partial<Mode7Camera> = {}): Mode7Camera => ({
  pos: { x: 500, y: 500 },
  yaw: 0,
  height: 20,
  horizon: 40,
  focal: 120,
  ...over,
})

describe('screenToWorld', () => {
  it('returns null at and above the horizon', () => {
    expect(screenToWorld(cam(), VIEW, 128, 40)).toBeNull()
    expect(screenToWorld(cam(), VIEW, 128, 10)).toBeNull()
  })

  it('gets closer to the camera as the pixel moves down the screen', () => {
    const near = screenToWorld(cam(), VIEW, 128, 140)!
    const far = screenToWorld(cam(), VIEW, 128, 50)!
    const d = (p: { x: number; y: number }) => Math.hypot(p.x - 500, p.y - 500)
    expect(d(near)).toBeLessThan(d(far))
  })

  it('puts the screen centre column straight ahead of the camera', () => {
    const p = screenToWorld(cam(), VIEW, 128, 100)!
    expect(p.y).toBeCloseTo(500, 6)   // yaw 0 looks along +x
    expect(p.x).toBeGreaterThan(500)
  })

  it('rotates the sampled point with the camera', () => {
    const ahead0 = screenToWorld(cam({ yaw: 0 }), VIEW, 128, 100)!
    const ahead90 = screenToWorld(cam({ yaw: Math.PI / 2 }), VIEW, 128, 100)!
    const r0 = Math.hypot(ahead0.x - 500, ahead0.y - 500)
    const r90 = Math.hypot(ahead90.x - 500, ahead90.y - 500)
    expect(r90).toBeCloseTo(r0, 6)
    expect(ahead90.x).toBeCloseTo(500, 6)
    expect(ahead90.y).toBeGreaterThan(500)
  })
})

describe('worldToScreen', () => {
  it('returns null for a point behind the camera', () => {
    expect(worldToScreen(cam(), VIEW, { x: 400, y: 500 })).toBeNull()
  })

  it('draws nearer things larger', () => {
    const near = worldToScreen(cam(), VIEW, { x: 560, y: 500 })!
    const far = worldToScreen(cam(), VIEW, { x: 900, y: 500 })!
    expect(near.scale).toBeGreaterThan(far.scale)
  })

  it('round-trips with screenToWorld across the whole viewport', () => {
    const c = cam({ yaw: 0.7 })
    for (let py = 45; py < 144; py += 11) {
      for (let px = 8; px < 256; px += 29) {
        const world = screenToWorld(c, VIEW, px, py)
        expect(world).not.toBeNull()
        const back = worldToScreen(c, VIEW, world!)
        expect(back).not.toBeNull()
        expect(back!.x).toBeCloseTo(px, 4)
        expect(back!.y).toBeCloseTo(py, 4)
      }
    }
  })
})
