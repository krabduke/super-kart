import { describe, it, expect } from 'vitest'
import { createWorld, type Kart } from './world'
import { TUNING } from './tuning'
import { beginRespawn, stepRespawn, nearestWaypointIndex, type Waypoint } from './respawn'

const WAYPOINTS: Waypoint[] = [
  { x: 0, y: 0, halfWidth: 40 },
  { x: 100, y: 0, halfWidth: 40 },
  { x: 100, y: 100, halfWidth: 40 },
  { x: 0, y: 100, halfWidth: 40 },
]

const makeKart = (): Kart => {
  const k = createWorld(1, [{ pos: { x: 0, y: 0 }, facing: 0, characterId: 'nova' }]).karts[0]!
  k.speed = 1.4
  return k
}

const TOTAL = TUNING.respawnFallTicks + TUNING.respawnHoldTicks

describe('nearestWaypointIndex', () => {
  it('finds the closest waypoint', () => {
    expect(nearestWaypointIndex(WAYPOINTS, { x: 95, y: 5 })).toBe(1)
    expect(nearestWaypointIndex(WAYPOINTS, { x: 5, y: 95 })).toBe(3)
  })
})

describe('the fall', () => {
  it('takes all speed away immediately', () => {
    const k = makeKart()
    beginRespawn(k)
    expect(k.respawn.active).toBe(true)
    expect(k.speed).toBe(0)
    expect(k.boost).toBe(0)
  })

  it('cancels any drift in progress', () => {
    const k = makeKart()
    k.drift.phase = 'drift'
    k.drift.charge = 30
    beginRespawn(k)
    expect(k.drift.phase).toBe('grounded')
    expect(k.drift.charge).toBe(0)
  })

  it('holds control away for exactly the specified number of ticks', () => {
    const k = makeKart()
    beginRespawn(k)
    for (let t = 0; t < TOTAL - 1; t++) expect(stepRespawn(k, WAYPOINTS)).toBe(true)
    expect(stepRespawn(k, WAYPOINTS)).toBe(false)
    expect(k.respawn.active).toBe(false)
  })

  it('puts the kart back on the racing line, not where it fell', () => {
    const k = makeKart()
    k.pos = { x: 400, y: 400 }
    beginRespawn(k)
    for (let t = 0; t < TOTAL; t++) stepRespawn(k, WAYPOINTS)
    expect(WAYPOINTS.some((w) => Math.hypot(w.x - k.pos.x, w.y - k.pos.y) < 1)).toBe(true)
  })

  it('faces the kart along the track, not back the way it came', () => {
    const k = makeKart()
    k.pos = { x: 0, y: 0 }
    k.facing = 2048
    beginRespawn(k)
    for (let t = 0; t < TOTAL; t++) stepRespawn(k, WAYPOINTS)
    expect(k.facing).toBeCloseTo(0, 0)
  })

  it('is deterministic — two identical falls land identically', () => {
    const run = () => {
      const k = makeKart()
      k.pos = { x: 400, y: 400 }
      beginRespawn(k)
      for (let t = 0; t < TOTAL; t++) stepRespawn(k, WAYPOINTS)
      return k
    }
    expect(run()).toEqual(run())
  })
})
