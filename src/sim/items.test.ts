import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'
import { advanceRace, createRace, COUNTDOWN_TICKS, type World } from './race'
import { arcDelta, buildPickups, hitRacer, ITEM_KINDS, ITEM_RULES, rollItem, tableForPlace, useItem } from './items'
import { seedRng } from './rng'
import { NEUTRAL_INPUT, type InputSnapshot } from './world'
import { CHARACTERS } from '../art/characters'

const track = new TrackModel(RAINBOW_ROAD)
const ids = CHARACTERS.map((c) => c.id)
const accel: InputSnapshot = { ...NEUTRAL_INPUT, accel: true }

function started(laps = 3): World {
  const w = createRace(track, 55, ids, laps)
  for (let t = 0; t < COUNTDOWN_TICKS + 1; t++) advanceRace(w, NEUTRAL_INPUT, track)
  return w
}

describe('arcDelta', () => {
  it('takes the short way round the loop', () => {
    expect(arcDelta(10, 990, 1000)).toBe(20)
    expect(arcDelta(990, 10, 1000)).toBe(-20)
  })
})

describe('pickups', () => {
  it('lays out item boxes across the road and coins around the lap', () => {
    const { boxes, coins } = buildPickups(track)
    expect(boxes.length).toBe(20)
    expect(coins.length).toBeGreaterThan(50)
  })

  it('keeps every pickup on the road', () => {
    const { boxes, coins } = buildPickups(track)
    for (const p of [...boxes, ...coins]) {
      expect(Math.abs(p.lateral)).toBeLessThan(track.frameAt(p.s).halfWidth)
    }
  })
})

describe('the item table', () => {
  it('gives the leader defensive items, never a bolt or a star', () => {
    const front = tableForPlace(1).map(([k]) => k)
    expect(front).not.toContain('bolt')
    expect(front).not.toContain('star')
    expect(front).toContain('slick')
  })

  it('gives the back of the field the weapons', () => {
    const back = tableForPlace(8).map(([k]) => k)
    expect(back).toContain('bolt')
    expect(back).toContain('star')
  })

  it('only ever rolls a real item', () => {
    const rng = seedRng(4)
    for (let place = 1; place <= 8; place++) {
      for (let i = 0; i < 400; i++) expect(ITEM_KINDS).toContain(rollItem(place, rng))
    }
  })

  it('rolls every item in its own table given enough tries', () => {
    const rng = seedRng(8)
    const seen = new Set<string>()
    for (let i = 0; i < 3000; i++) seen.add(rollItem(8, rng))
    expect(seen.size).toBe(tableForPlace(8).length)
  })
})

describe('item effects', () => {
  it('a boost actually boosts', () => {
    const w = started()
    const r = w.racers[0]!
    r.item = 'boost'
    useItem(w, r, track)
    expect(r.boost).toBeGreaterThan(0)
    expect(r.item).toBeNull()
  })

  it('a star makes you invincible and a hit does nothing', () => {
    const w = started()
    const r = w.racers[0]!
    r.item = 'star'
    useItem(w, r, track)
    expect(r.invincible).toBeGreaterThan(0)
    r.spinOut = 0
    hitRacer(r, w)
    expect(r.spinOut).toBe(0)
  })

  it('a bolt shrinks everyone else and leaves the thrower alone', () => {
    const w = started()
    const r = w.racers[0]!
    r.item = 'bolt'
    useItem(w, r, track)
    expect(r.shrunk).toBe(0)
    expect(w.racers.slice(1).every((o) => o.shrunk > 0)).toBe(true)
  })

  it('a ghost steals from the kart directly ahead', () => {
    const w = started()
    const second = w.racers.find((r) => r.place === 2)!
    const first = w.racers.find((r) => r.place === 1)!
    first.item = 'shell'
    second.item = 'ghost'
    useItem(w, second, track)
    expect(first.item).toBeNull()
    expect(second.item).toBe('shell')
  })

  it('a shell becomes a projectile that travels', () => {
    const w = started()
    const r = w.racers[0]!
    r.item = 'shell'
    useItem(w, r, track)
    expect(w.projectiles).toHaveLength(1)
    const before = w.projectiles[0]!.s
    for (let t = 0; t < 20; t++) advanceRace(w, accel, track)
    const shell = w.projectiles[0]
    if (shell) expect(shell.s).not.toBe(before)
  })

  it('a slick is dropped behind, not in front', () => {
    const w = started()
    const r = w.racers[0]!
    r.item = 'slick'
    const at = r.sHint
    useItem(w, r, track)
    expect(arcDelta(w.projectiles[0]!.s, at, track.length)).toBeLessThan(0)
  })

  it('a hit costs you speed and coins', () => {
    const w = started()
    const r = w.racers[0]!
    r.coins = 8
    r.speed = 1.2
    hitRacer(r, w)
    expect(r.spinOut).toBeGreaterThan(0)
    expect(r.speed).toBeLessThan(1.2)
    expect(r.coins).toBe(8 - ITEM_RULES.coinsLostOnHit)
  })

  it('never lets coins go negative', () => {
    const w = started()
    const r = w.racers[0]!
    r.coins = 1
    hitRacer(r, w)
    expect(r.coins).toBe(0)
  })
})

describe('a race with items running', () => {
  it('hands out items and coins over a lap without breaking', () => {
    const w = started(1)
    for (let t = 0; t < 60 * 90 && w.phase !== 'finished'; t++) advanceRace(w, accel, track)
    const totalCoins = w.racers.reduce((a, r) => a + r.coins, 0)
    expect(totalCoins).toBeGreaterThan(0)
    expect(w.racers.every((r) => r.coins >= 0)).toBe(true)
  }, 40000)

  it('stays deterministic with items in play', () => {
    const run = () => {
      const w = createRace(track, 909, ids, 1)
      for (let t = 0; t < 60 * 80 && w.phase !== 'finished'; t++) advanceRace(w, accel, track)
      return w.racers.map((r) => `${r.place}:${r.coins}:${r.item ?? '-'}`)
    }
    expect(run()).toEqual(run())
  }, 40000)
})
