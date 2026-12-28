import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'
import { CHARACTERS } from '../art/characters'
import { advanceRace, createRace, COUNTDOWN_TICKS, type World } from './race'
import { hitRacer, ITEM_RULES } from './items'
import { NEUTRAL_INPUT } from './world'

const track = new TrackModel(RAINBOW_ROAD)
const ids = CHARACTERS.map((c) => c.id)

function started(): World {
  const w = createRace(track, 55, ids)
  for (let t = 0; t < COUNTDOWN_TICKS + 1; t++) advanceRace(w, NEUTRAL_INPUT, track)
  return w
}

describe('spinning out', () => {
  it('leaves the kart facing the way it was going', () => {
    const w = started()
    const r = w.racers[0]!
    const before = r.facing
    hitRacer(r, w)
    for (let t = 0; t < ITEM_RULES.spinOutTicks; t++) advanceRace(w, NEUTRAL_INPUT, track)
    expect(r.spinOut).toBe(0)
    expect(r.facing).toBe(before)
  })
})
