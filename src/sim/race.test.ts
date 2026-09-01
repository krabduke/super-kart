import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'
import {
  advanceDistance, advanceRace, coinSpeedBonus, createRace, gridPosition,
  updatePlaces, COUNTDOWN_TICKS, type Racer,
} from './race'
import { NEUTRAL_INPUT, type InputSnapshot } from './world'
import { CHARACTERS } from '../art/characters'

const track = new TrackModel(RAINBOW_ROAD)
const ids = CHARACTERS.map((c) => c.id)
const race = (laps = 3) => createRace(track, 1234, ids, laps)
const accel: InputSnapshot = { ...NEUTRAL_INPUT, accel: true }

describe('advanceDistance', () => {
  it('measures ordinary forward motion', () => {
    expect(advanceDistance(100, 140, 1000)).toBe(40)
  })

  it('resolves the wrap across the start line instead of reporting a huge jump', () => {
    expect(advanceDistance(990, 10, 1000)).toBe(20)
  })

  it('goes negative when driving backwards over the line', () => {
    expect(advanceDistance(10, 990, 1000)).toBe(-20)
  })

  it('reports reverse driving as lost ground, not as a lap', () => {
    expect(advanceDistance(500, 400, 1000)).toBe(-100)
  })
})

describe('the grid', () => {
  it('lines eight karts up two abreast behind the line', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 8; i++) {
      const g = gridPosition(i, track)
      seen.add(`${g.s.toFixed(1)}:${g.lateral}`)
      expect(Math.abs(g.lateral)).toBeLessThan(40)
    }
    expect(seen.size).toBe(8)
  })

  it('puts later starters further back', () => {
    const front = gridPosition(0, track)
    const back = gridPosition(6, track)
    // both are behind s=0, so "further back" means a smaller wrapped value
    expect(track.length - back.s).toBeGreaterThan(track.length - front.s)
  })
})

describe('coins', () => {
  it('are worth nothing at zero and about 12% at the cap', () => {
    expect(coinSpeedBonus(0)).toBe(1)
    expect(coinSpeedBonus(10)).toBeCloseTo(1.12, 5)
  })

  it('stop counting past the cap', () => {
    expect(coinSpeedBonus(40)).toBe(coinSpeedBonus(10))
  })
})

describe('places', () => {
  it('ranks by distance travelled', () => {
    const racers = [
      { totalDistance: 100, finished: false, place: 0 },
      { totalDistance: 900, finished: false, place: 0 },
      { totalDistance: 500, finished: false, place: 0 },
    ] as Racer[]
    updatePlaces(racers)
    expect(racers.map((r) => r.place)).toEqual([3, 1, 2])
  })

  it('puts anyone who has finished ahead of anyone still running', () => {
    const racers = [
      { totalDistance: 99999, finished: false, place: 0 },
      { totalDistance: 10, finished: true, finishTick: 500, place: 0 },
    ] as Racer[]
    updatePlaces(racers)
    expect(racers[1]!.place).toBe(1)
  })

  it('orders finishers by when they crossed', () => {
    const racers = [
      { totalDistance: 10, finished: true, finishTick: 900, place: 0 },
      { totalDistance: 10, finished: true, finishTick: 500, place: 0 },
    ] as Racer[]
    updatePlaces(racers)
    expect(racers[1]!.place).toBe(1)
  })
})

describe('the countdown', () => {
  it('starts in countdown with nobody moving', () => {
    const w = race()
    expect(w.phase).toBe('countdown')
    for (let t = 0; t < 60; t++) advanceRace(w, accel, track)
    expect(w.racers.every((r) => r.speed === 0)).toBe(true)
  })

  it('goes racing when it runs out', () => {
    const w = race()
    for (let t = 0; t < COUNTDOWN_TICKS + 1; t++) advanceRace(w, NEUTRAL_INPUT, track)
    expect(w.phase).toBe('racing')
  })

  it('rewards a throttle squeeze just before GO with a rocket start', () => {
    const w = race()
    for (let t = 0; t < COUNTDOWN_TICKS; t++) {
      const inWindow = w.countdown <= 20 && w.countdown > 4
      advanceRace(w, inWindow ? accel : NEUTRAL_INPUT, track)
    }
    expect(w.racers[0]!.boost).toBeGreaterThan(0)
  })

  it('gives nothing for holding the throttle the whole way down', () => {
    const w = race()
    for (let t = 0; t < COUNTDOWN_TICKS; t++) advanceRace(w, accel, track)
    expect(w.racers[0]!.boost).toBe(0)
  })
})

describe('a race', () => {
  it('runs eight karts and finishes them all', () => {
    const w = race(1)
    for (let t = 0; t < 60 * 200 && w.phase !== 'finished'; t++) advanceRace(w, accel, track)
    expect(w.phase).toBe('finished')
    expect(w.racers.every((r) => r.finished)).toBe(true)
  }, 30000)

  it('awards every place exactly once', () => {
    const w = race(1)
    for (let t = 0; t < 60 * 200 && w.phase !== 'finished'; t++) advanceRace(w, accel, track)
    expect([...w.racers.map((r) => r.place)].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  }, 30000)

  it('counts laps up to the limit and no further', () => {
    const w = race(2)
    for (let t = 0; t < 60 * 300 && w.phase !== 'finished'; t++) advanceRace(w, accel, track)
    for (const r of w.racers) {
      expect(r.lap).toBeLessThanOrEqual(2)
      expect(r.lap).toBeGreaterThanOrEqual(1)
    }
  }, 40000)

  it('is deterministic — the same seed and inputs give the same finish order', () => {
    const run = () => {
      const w = createRace(track, 77, ids, 1)
      for (let t = 0; t < 60 * 120 && w.phase !== 'finished'; t++) advanceRace(w, accel, track)
      return w.racers.map((r) => `${r.characterId}:${r.place}:${r.finishTick}`)
    }
    expect(run()).toEqual(run())
  }, 40000)
})
