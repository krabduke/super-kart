import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'
import { CHARACTERS } from '../art/characters'
import { advanceRace, createRace, COUNTDOWN_TICKS, type World } from './race'
import { NEUTRAL_INPUT } from './world'

const track = new TrackModel(RAINBOW_ROAD)
const ids = CHARACTERS.map((c) => c.id)

function started(): World {
  const w = createRace(track, 55, ids)
  for (let t = 0; t < COUNTDOWN_TICKS + 1; t++) advanceRace(w, NEUTRAL_INPUT, track)
  return w
}

describe('effects on a finished kart', () => {
  it('still wear off', () => {
    const w = started()
    const r = w.racers[1]!
    r.finished = true
    r.finishTick = 1
    r.invincible = r.shrunk = r.spinOut = 20
    for (let t = 0; t < 20; t++) advanceRace(w, NEUTRAL_INPUT, track)
    expect([r.invincible, r.shrunk, r.spinOut]).toEqual([0, 0, 0])
  })
})
