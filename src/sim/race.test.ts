import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'
import {
  advanceDistance, advanceRace, coinSpeedBonus, createRace, gridPosition,
  updatePlaces, resolveCollisions, bestLap, isFinalLap, COUNTDOWN_TICKS, type Racer,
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

describe('collisions', () => {
  const twoKarts = (aId: string, bId: string) => {
    const w = createRace(track, 5, [aId, bId], 1)
    const [a, b] = w.racers as [Racer, Racer]
    a.pos = { x: 0, y: 0, z: 0 }
    b.pos = { x: 6, y: 0, z: 0 }
    a.speed = b.speed = 1
    return { w, a, b }
  }

  it('pushes overlapping karts apart', () => {
    const { w, a, b } = twoKarts('nova', 'wisp')
    resolveCollisions(w.racers)
    expect(Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y, b.pos.z - a.pos.z))
      .toBeGreaterThan(6)
  })

  it('leaves karts that are not touching alone', () => {
    const { w, a, b } = twoKarts('nova', 'wisp')
    b.pos = { x: 200, y: 0, z: 0 }
    const before = { ...b.pos }
    resolveCollisions(w.racers)
    expect(b.pos).toEqual(before)
  })

  it('moves the light kart further than the heavy one', () => {
    const { w, a, b } = twoKarts('zip', 'rhino')   // lightest vs heaviest
    const startA = { ...a.pos }
    const startB = { ...b.pos }
    resolveCollisions(w.racers)
    const movedLight = Math.abs(a.pos.x - startA.x)
    const movedHeavy = Math.abs(b.pos.x - startB.x)
    expect(movedLight).toBeGreaterThan(movedHeavy * 1.5)
  })

  it('costs the lighter kart more speed than the heavier one', () => {
    const { w, a, b } = twoKarts('zip', 'rhino')
    resolveCollisions(w.racers)
    expect(a.speed).toBeLessThan(b.speed)
  })

  it('never resolves a kart against itself', () => {
    const w = createRace(track, 5, ['nova'], 1)
    const before = { ...w.racers[0]!.pos }
    resolveCollisions(w.racers)
    expect(w.racers[0]!.pos).toEqual(before)
  })
})

describe('character stats', () => {
  it('gives a heavy kart a higher top speed than a light one', () => {
    const w = createRace(track, 5, ['zip', 'rhino'], 1)
    expect(w.racers[1]!.stats.topSpeed).toBeGreaterThan(w.racers[0]!.stats.topSpeed)
  })

  it('gives a light kart better acceleration and handling', () => {
    const w = createRace(track, 5, ['zip', 'rhino'], 1)
    expect(w.racers[0]!.stats.accel).toBeGreaterThan(w.racers[1]!.stats.accel)
    expect(w.racers[0]!.stats.handling).toBeGreaterThan(w.racers[1]!.stats.handling)
  })

  it('actually reaches a higher speed on a heavy kart over a long run', () => {
    const light = createRace(track, 5, ['zip'], 1)
    const heavy = createRace(track, 5, ['rhino'], 1)
    for (const w of [light, heavy]) {
      for (let t = 0; t < COUNTDOWN_TICKS + 60 * 30; t++) advanceRace(w, accel, track)
    }
    expect(heavy.racers[0]!.speed).toBeGreaterThan(light.racers[0]!.speed)
  }, 30000)
})

describe('lap timing', () => {
  it('records a time each time a lap is completed', () => {
    const w = race(3)
    for (let t = 0; t < 60 * 400 && !w.racers[0]!.finished; t++) advanceRace(w, accel, track)
    const player = w.racers[0]!
    // Three laps means two crossings plus the finish.
    expect(player.lapTimes.length).toBeGreaterThanOrEqual(2)
    expect(player.lapTimes.every((t) => t > 0)).toBe(true)
  }, 60000)

  it('times a lap from crossing to crossing, not from the start', () => {
    const w = race(3)
    for (let t = 0; t < 60 * 400 && w.racers[0]!.lapTimes.length < 2; t++) advanceRace(w, accel, track)
    const [first, second] = w.racers[0]!.lapTimes
    if (first !== undefined && second !== undefined) {
      // A cumulative timer would make every lap longer than the last by
      // construction; these should be in the same ballpark.
      expect(second).toBeLessThan(first * 3)
    }
  }, 60000)

  it('reports the best lap only once one is complete', () => {
    const w = race(3)
    expect(bestLap(w.racers[0]!)).toBeNull()
    for (let t = 0; t < 60 * 400 && w.racers[0]!.lapTimes.length < 1; t++) advanceRace(w, accel, track)
    const best = bestLap(w.racers[0]!)
    expect(best).not.toBeNull()
    expect(best).toBe(Math.min(...w.racers[0]!.lapTimes))
  }, 60000)
})

describe('final lap', () => {
  it('is not the final lap on lap one of three', () => {
    const w = race(3)
    expect(isFinalLap(w.racers[0]!, 3)).toBe(false)
  })

  it('is the final lap once the last one begins', () => {
    const racer = { lap: 3, finished: false } as Racer
    expect(isFinalLap(racer, 3)).toBe(true)
  })

  it('stops being the final lap once you have finished', () => {
    const racer = { lap: 3, finished: true } as Racer
    expect(isFinalLap(racer, 3)).toBe(false)
  })
})

describe('place changes', () => {
  it('remembers last tick’s place, so a change can be announced', () => {
    const w = race(1)
    for (let t = 0; t < COUNTDOWN_TICKS + 600; t++) advanceRace(w, accel, track)
    for (const racer of w.racers) {
      expect(racer.previousPlace).toBeGreaterThanOrEqual(1)
      expect(racer.previousPlace).toBeLessThanOrEqual(8)
    }
  }, 30000)
})
