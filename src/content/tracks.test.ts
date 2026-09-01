import { describe, it, expect } from 'vitest'
import { TRACKS, trackById } from './tracks'
import { measureCircuit } from './track-builder'
import { TrackModel } from '../sim/track3d'
import { createKart3, stepKart3 } from '../sim/kart3d'
import { aiInput, createAi } from '../sim/ai'
import { seedRng } from '../sim/rng'

describe('the track roster', () => {
  it('offers several circuits with unique ids and names', () => {
    expect(TRACKS.length).toBeGreaterThanOrEqual(4)
    expect(new Set(TRACKS.map((t) => t.id)).size).toBe(TRACKS.length)
    expect(new Set(TRACKS.map((t) => t.name)).size).toBe(TRACKS.length)
  })

  it('looks a track up by id, and complains clearly when there is none', () => {
    expect(trackById('rainbow-road').name).toBe('RAINBOW ROAD')
    expect(() => trackById('nope')).toThrow(/no track with id/)
  })

  it('gives every track a distinct look', () => {
    const looks = TRACKS.map((t) => JSON.stringify(t.theme))
    expect(new Set(looks).size).toBe(TRACKS.length)
  })
})

describe.each(TRACKS)('$name geometry', (track) => {
  const stats = measureCircuit(track.controlPoints)

  it('is long enough to be a lap and short enough to finish', () => {
    expect(stats.length).toBeGreaterThan(2200)
    expect(stats.length).toBeLessThan(6000)
  })

  it('has no corner tighter than the road is wide, which would fold the inner edge', () => {
    expect(stats.minRadius).toBeGreaterThan(stats.minHalfWidth * 1.6)
  })

  it('has no gradient steep enough to be a wall', () => {
    expect(stats.maxGrade).toBeLessThan(0.34)
  })

  it('closes into a loop the model can build', () => {
    expect(() => new TrackModel(track.controlPoints)).not.toThrow()
  })

  it('can be driven a full lap by a bot without falling off', () => {
    const model = new TrackModel(track.controlPoints)
    const rng = seedRng(21)
    const kart = createKart3(model, 0, 0, 'zip')
    const ai = createAi(rng, 0, 0.9)
    let falls = 0
    let wasRespawning = false
    for (let t = 0; t < 60 * 70; t++) {
      stepKart3(kart, aiInput(kart, ai, model, rng), model)
      if (kart.respawn.active && !wasRespawning) falls++
      wasRespawning = kart.respawn.active
    }
    expect(falls).toBe(0)
  }, 30000)
})

describe.each(TRACKS)('$name layout', (track) => {
  it('has real straights, not just a wobbly circle', () => {
    // A straight shows up as a run of control points with almost no turn
    // between them. The old harmonic generator could not produce one.
    const points = track.controlPoints
    let longestRun = 0
    let run = 0
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!.pos
      const b = points[(i + 1) % points.length]!.pos
      const c = points[(i + 2) % points.length]!.pos
      const h1 = Math.atan2(b.z - a.z, b.x - a.x)
      const h2 = Math.atan2(c.z - b.z, c.x - b.x)
      let d = h2 - h1
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      if (Math.abs(d) < 0.03) run++
      else run = 0
      longestRun = Math.max(longestRun, run)
    }
    expect(longestRun, 'no straight found').toBeGreaterThanOrEqual(4)
  })

  it('has at least one genuinely tight corner to brake for', () => {
    const stats = measureCircuit(track.controlPoints)
    expect(stats.minRadius).toBeLessThan(320)
  })

  it('meets its own start line', () => {
    const points = track.controlPoints
    const first = points[0]!.pos
    const last = points[points.length - 1]!.pos
    expect(Math.hypot(last.x - first.x, last.y - first.y, last.z - first.z)).toBeLessThan(60)
  })

  it('varies the road width somewhere around the lap', () => {
    const widths = track.controlPoints.map((p) => p.halfWidth)
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(3)
  })

  it('banks into its corners rather than staying flat', () => {
    const banks = track.controlPoints.map((p) => Math.abs(p.bank))
    expect(Math.max(...banks)).toBeGreaterThan(0.15)
  })
})
