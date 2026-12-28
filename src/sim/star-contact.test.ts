import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'
import { CHARACTERS } from '../art/characters'
import { advanceRace, createRace, COUNTDOWN_TICKS, type World } from './race'
import { stepItems } from './items'
import { NEUTRAL_INPUT } from './world'

const track = new TrackModel(RAINBOW_ROAD)
const ids = CHARACTERS.map((c) => c.id)

function started(): World {
  const w = createRace(track, 55, ids)
  for (let t = 0; t < COUNTDOWN_TICKS + 1; t++) advanceRace(w, NEUTRAL_INPUT, track)
  return w
}

describe('star contact', () => {
  function sideBySide(gap: number) {
    const w = started()
    const [star, other] = [w.racers[0]!, w.racers[1]!]
    star.sHint = other.sHint = 500
    star.pos = track.place(500, -gap / 2)
    other.pos = track.place(500, gap / 2)
    star.invincible = 100
    stepItems(w, track)
    return other
  }

  it('spins a kart it is touching', () => {
    expect(sideBySide(18).spinOut).toBeGreaterThan(0)
  })

  it('leaves a kart on the other side of the road alone', () => {
    expect(sideBySide(70).spinOut).toBe(0)
  })
})
