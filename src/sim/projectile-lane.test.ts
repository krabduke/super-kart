import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'
import { CHARACTERS } from '../art/characters'
import { advanceRace, createRace, COUNTDOWN_TICKS, type World } from './race'
import { useItem } from './items'
import { NEUTRAL_INPUT } from './world'

const track = new TrackModel(RAINBOW_ROAD)
const ids = CHARACTERS.map((c) => c.id)

function started(): World {
  const w = createRace(track, 55, ids)
  for (let t = 0; t < COUNTDOWN_TICKS + 1; t++) advanceRace(w, NEUTRAL_INPUT, track)
  return w
}

describe('where a projectile starts', () => {
  for (const kind of ['shell', 'homing', 'slick'] as const) {
    it(`puts a ${kind} in the lane of the kart that used it`, () => {
      const w = started()
      const r = w.racers[0]!
      r.sHint = 500
      r.pos = track.place(500, 30)
      r.item = kind
      useItem(w, r, track)
      expect(w.projectiles[0]!.lateral).toBeCloseTo(30, 0)
    })
  }

  it('keeps a shell fired from the verge on the road', () => {
    const w = started()
    const r = w.racers[0]!
    const { halfWidth } = track.frameAt(500)
    r.sHint = 500
    r.pos = track.place(500, halfWidth + 10)
    r.item = 'shell'
    useItem(w, r, track)
    expect(w.projectiles[0]!.lateral).toBeLessThanOrEqual(halfWidth + 0.5)
  })
})
