import { describe, it, expect } from 'vitest'
import { parseTrack } from './track'
import rainbowRoad from '../../content/tracks/rainbow-road/track.json'

const valid = () => ({
  name: 'Test',
  laps: 5,
  size: [1024, 1024],
  scale: 1,
  spawn: [[512, 900, 0]],
  waypoints: [[512, 880, 60], [400, 700, 60], [300, 500, 60]],
  horizon: { sky: 'sky.png', fog: '#000010' },
})

describe('parseTrack', () => {
  it('accepts a well-formed track', () => {
    const t = parseTrack(valid())
    expect(t.name).toBe('Test')
    expect(t.laps).toBe(5)
    expect(t.waypoints[0]).toEqual({ x: 512, y: 880, halfWidth: 60 })
  })

  it('names the missing field rather than failing vaguely', () => {
    const t = valid() as Record<string, unknown>
    delete t.laps
    expect(() => parseTrack(t)).toThrow(/laps/)
  })

  it('rejects a track with too few waypoints to form a circuit', () => {
    expect(() => parseTrack({ ...valid(), waypoints: [[0, 0, 10]] })).toThrow(/waypoints/)
  })

  it('rejects a malformed waypoint tuple', () => {
    expect(() => parseTrack({ ...valid(), waypoints: [[0, 0], [1, 1, 1], [2, 2, 2]] }))
      .toThrow(/waypoint at index 0/)
  })

  it('rejects a non-positive lap count', () => {
    expect(() => parseTrack({ ...valid(), laps: 0 })).toThrow(/laps/)
  })
})

describe('the real Rainbow Road', () => {
  it('parses', () => {
    expect(() => parseTrack(rainbowRoad)).not.toThrow()
  })

  it('runs five laps, as the original did', () => {
    expect(parseTrack(rainbowRoad).laps).toBe(5)
  })

  it('has a closed racing line of real length', () => {
    expect(parseTrack(rainbowRoad).waypoints.length).toBeGreaterThanOrEqual(24)
  })

  it('spawns a full grid of eight', () => {
    expect(parseTrack(rainbowRoad).spawn.length).toBe(8)
  })
})
