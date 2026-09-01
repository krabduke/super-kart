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
