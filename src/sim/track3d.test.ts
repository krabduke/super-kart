import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import type { ControlPoint } from './spline'
import { dot, length, sub, v3 } from './vec'

/** A flat 400-unit square loop, so every expectation is checkable by hand. */
const square: ControlPoint[] = [
  { pos: v3(-200, 0, -200), halfWidth: 40, bank: 0 },
  { pos: v3(200, 0, -200), halfWidth: 40, bank: 0 },
  { pos: v3(200, 0, 200), halfWidth: 40, bank: 0 },
  { pos: v3(-200, 0, 200), halfWidth: 40, bank: 0 },
]

/** A loop that climbs to 100 units and comes back down. */
const hilly: ControlPoint[] = [
  { pos: v3(-200, 0, -200), halfWidth: 40, bank: 0 },
  { pos: v3(200, 50, -200), halfWidth: 40, bank: 0 },
  { pos: v3(200, 100, 200), halfWidth: 40, bank: 0 },
  { pos: v3(-200, 50, 200), halfWidth: 40, bank: 0 },
]

describe('spline basics', () => {
  it('rejects a loop too short to close', () => {
    expect(() => new TrackModel(square.slice(0, 3))).toThrow(/at least 4/)
  })

  it('measures a length in the right ballpark for the shape', () => {
    const t = new TrackModel(square)
    // a 400x400 square is 1600 round; Catmull-Rom rounds the corners off a bit
    expect(t.length).toBeGreaterThan(1300)
    expect(t.length).toBeLessThan(1700)
  })

  it('returns to the start after one full lap of arc length', () => {
    const t = new TrackModel(square)
    expect(length(sub(t.frameAt(0).pos, t.frameAt(t.length).pos))).toBeLessThan(0.5)
  })
})

describe('frames', () => {
  it('builds an orthonormal basis everywhere', () => {
    const t = new TrackModel(hilly)
    for (let s = 0; s < t.length; s += 37) {
      const f = t.frameAt(s)
      expect(length(f.forward)).toBeCloseTo(1, 5)
      expect(length(f.right)).toBeCloseTo(1, 5)
      expect(length(f.up)).toBeCloseTo(1, 5)
      expect(dot(f.forward, f.right)).toBeCloseTo(0, 5)
      expect(dot(f.forward, f.up)).toBeCloseTo(0, 5)
      expect(dot(f.right, f.up)).toBeCloseTo(0, 5)
    }
  })

  it('keeps the surface pointing upward on an unbanked track', () => {
    const t = new TrackModel(hilly)
    for (let s = 0; s < t.length; s += 41) {
      expect(t.frameAt(s).up.y).toBeGreaterThan(0.5)
    }
  })

  it('rolls the road when a control point is banked', () => {
    const banked = square.map((c, i) => ({ ...c, bank: i === 1 ? 0.6 : 0 }))
    const t = new TrackModel(banked)
    const worst = Math.min(...Array.from({ length: 200 }, (_, i) => t.frameAt((i / 200) * t.length).up.y))
    expect(worst).toBeLessThan(0.95) // something actually banked
    expect(worst).toBeGreaterThan(0)  // but nothing turned upside down
  })
})

describe('surface queries', () => {
  it('reports zero lateral offset on the centreline', () => {
    const t = new TrackModel(square)
    const p = t.frameAt(300).pos
    expect(Math.abs(t.query(p, 300).lateral)).toBeLessThan(0.5)
  })

  it('measures how far off-centre a point is', () => {
    const t = new TrackModel(square)
    const p = t.place(300, 25)
    const q = t.query(p, 300)
    expect(q.lateral).toBeCloseTo(25, 1)
    expect(q.onRoad).toBe(true)
  })

  it('knows when a kart is past the edge', () => {
    const t = new TrackModel(square)
    expect(t.query(t.place(300, 80), 300).onRoad).toBe(false)
  })

  it('measures altitude above the road, not above the world', () => {
    const t = new TrackModel(hilly)
    const q = t.query(t.place(500, 10, 30), 500)
    expect(q.altitude).toBeCloseTo(30, 1)
  })

  it('follows the track uphill instead of reporting a constant height', () => {
    const t = new TrackModel(hilly)
    const heights = [0, 0.25, 0.5, 0.75].map((f) => t.frameAt(f * t.length).pos.y)
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(40)
  })

  it('round-trips place() through query()', () => {
    const t = new TrackModel(hilly)
    for (const s of [0, 250, 700, 1200]) {
      const q = t.query(t.place(s, -18), s)
      expect(Math.abs(q.s - s)).toBeLessThan(3)
      expect(q.lateral).toBeCloseTo(-18, 0)
    }
  })
})
