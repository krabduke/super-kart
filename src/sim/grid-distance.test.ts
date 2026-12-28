import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'
import { CHARACTERS } from '../art/characters'
import { advanceRace, createRace, updatePlaces } from './race'
import { arcDelta } from './items'
import { NEUTRAL_INPUT } from './world'

const track = new TrackModel(RAINBOW_ROAD)
const ids = CHARACTERS.map((c) => c.id)

describe('distance from the starting grid', () => {
  it('ranks a front-row kart ahead of the back row before anyone moves', () => {
    const w = createRace(track, 1, ids)
    w.racers.reverse()
    updatePlaces(w.racers)
    const front = w.racers.find((r) => r.index === 0)!
    const back = w.racers.find((r) => r.index === 7)!
    expect(front.place).toBeLessThan(back.place)
  })

  it('starts lap two at the line, whichever grid slot a kart came from', () => {
    const w = createRace(track, 1, ids)
    w.phase = 'racing'
    w.raceTick = 0
    const crossedAt = new Map<number, number>()
    for (let t = 0; t < 8000 && crossedAt.size < 7; t++) {
      advanceRace(w, NEUTRAL_INPUT, track)
      for (const r of w.racers) {
        if (r.lap === 2 && !crossedAt.has(r.index)) crossedAt.set(r.index, r.sHint)
      }
    }
    expect(crossedAt.size).toBe(7)
    for (const s of crossedAt.values()) {
      expect(Math.abs(arcDelta(s, 0, track.length))).toBeLessThan(6)
    }
  }, 40000)
})
