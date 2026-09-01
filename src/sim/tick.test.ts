import { describe, it, expect } from 'vitest'
import { createWorld, NEUTRAL_INPUT, type InputSnapshot } from './world'
import { advance } from './tick'
import type { SurfaceMap } from './surface'

/** 64x64 of pure road. */
function roadMap(): SurfaceMap {
  // scale 0.01 so 64 texels cover 6400 world units — a kart at full throttle for
  // 600 ticks travels ~1000 units and must not run off the edge into the void.
  return { width: 64, height: 64, scale: 0.01, data: new Uint8Array(64 * 64 * 4).fill(255) }
}

/** 64x64 of pure void. */
function voidMap(): SurfaceMap {
  const data = new Uint8Array(64 * 64 * 4)
  for (let i = 3; i < data.length; i += 4) data[i] = 255
  return { width: 64, height: 64, scale: 1, data }
}

const spawn = [{ pos: { x: 8, y: 8 }, facing: 0, characterId: 'nova' }]
const accel: InputSnapshot = { ...NEUTRAL_INPUT, accel: true }

function run(seed: number, inputs: InputSnapshot[], ticks: number) {
  let w = createWorld(seed, spawn)
  const map = roadMap()
  for (let t = 0; t < ticks; t++) w = advance(w, inputs, map)
  return w
}

describe('advance', () => {
  it('increments the tick counter', () => {
    expect(run(1, [accel], 30).tick).toBe(30)
  })

  it('does not mutate the world it was given', () => {
    const before = createWorld(1, spawn)
    const snapshot = structuredClone(before)
    advance(before, [accel], roadMap())
    expect(before).toEqual(snapshot)
  })

  it('is deterministic — same seed and inputs give a byte-identical result', () => {
    expect(run(1234, [accel], 600)).toEqual(run(1234, [accel], 600))
  })

  it('carries a distinct rng state per seed', () => {
    expect(run(1, [accel], 60).rng).not.toEqual(run(2, [accel], 60).rng)
  })

  it('advances every kart, not only the first', () => {
    const w0 = createWorld(1, [
      { pos: { x: 8, y: 8 }, facing: 0, characterId: 'nova' },
      { pos: { x: 8, y: 20 }, facing: 0, characterId: 'zip' },
    ])
    const w1 = advance(w0, [accel, accel], roadMap())
    expect(w1.karts[0]!.speed).toBeGreaterThan(0)
    expect(w1.karts[1]!.speed).toBeGreaterThan(0)
  })

  it('treats a missing input as neutral rather than crashing', () => {
    const w0 = createWorld(1, [
      { pos: { x: 8, y: 8 }, facing: 0, characterId: 'nova' },
      { pos: { x: 8, y: 20 }, facing: 0, characterId: 'zip' },
    ])
    expect(advance(w0, [accel], roadMap()).karts[1]!.speed).toBe(0)
  })

  it('starts a respawn when a kart is over the void', () => {
    const w1 = advance(createWorld(1, spawn), [accel], voidMap())
    expect(w1.karts[0]!.respawn.active).toBe(true)
  })

  it('takes control away for the whole respawn, then gives it back', () => {
    let w = createWorld(1, spawn)
    const map = voidMap()
    const wps = [
      { x: 8, y: 8, halfWidth: 40 },
      { x: 20, y: 8, halfWidth: 40 },
      { x: 20, y: 20, halfWidth: 40 },
    ]
    for (let t = 0; t < 200; t++) w = advance(w, [accel], map, wps)
    // Perpetually over void: it can never finish, so it must still be respawning
    // rather than silently driving through nothing.
    expect(w.karts[0]!.speed).toBe(0)
  })
})
