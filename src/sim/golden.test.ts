import { describe, it, expect } from 'vitest'
import { createWorld, NEUTRAL_INPUT, type InputSnapshot, type World } from './world'
import { advance } from './tick'
import { parseTrack } from './track'
import type { SurfaceMap } from './surface'
import { buildRainbowRoad } from '../art/tracks/rainbow-road'
import rainbowRoad from '../../content/tracks/rainbow-road/track.json'

const track = parseTrack(rainbowRoad)
const built = buildRainbowRoad()
const surfaceMap: SurfaceMap = {
  width: built.surface.width,
  height: built.surface.height,
  scale: track.scale,
  data: built.surface.data,
}

/**
 * A scripted lap-ish run: hold throttle, steer right in bursts to follow the
 * oval, and take one drift. Deterministic by construction — no clock, no
 * randomness, nothing but the tick index.
 */
function scriptedInput(tick: number): InputSnapshot {
  const drifting = tick >= 300 && tick < 420
  return {
    ...NEUTRAL_INPUT,
    accel: true,
    steer: tick % 12 < 7 ? 1 : 0,
    hop: drifting,
  }
}

function run(ticks: number, seed = 4242): World {
  const spawn = track.spawn[0]!
  let world = createWorld(seed, [
    { pos: { x: spawn.x, y: spawn.y }, facing: spawn.facing, characterId: 'nova' },
  ])
  for (let t = 0; t < ticks; t++) {
    world = advance(world, [scriptedInput(t)], surfaceMap, track.waypoints)
  }
  return world
}

/**
 * The fingerprint is the whole path, not the finishing position. An endpoint
 * alone is a weak signal: this run ends in a respawn, and a respawn snaps the
 * kart onto an exact waypoint, so a real physics change could still land on
 * the same coordinates and slip past. Sampling the trajectory cannot.
 */
function trajectory(ticks: number, every = 50): string[] {
  const spawn = track.spawn[0]!
  let world = createWorld(4242, [
    { pos: { x: spawn.x, y: spawn.y }, facing: spawn.facing, characterId: 'nova' },
  ])
  const out: string[] = []
  for (let t = 0; t < ticks; t++) {
    world = advance(world, [scriptedInput(t)], surfaceMap, track.waypoints)
    if (t % every === 0) {
      const k = world.karts[0]!
      out.push(
        `t${String(t).padStart(4)} ` +
          `x${k.pos.x.toFixed(2)} y${k.pos.y.toFixed(2)} ` +
          `f${k.facing.toFixed(1)} v${k.speed.toFixed(4)} ${k.drift.phase}` +
          (k.respawn.active ? ' FALLING' : ''),
      )
    }
  }
  return out
}

describe('golden replay', () => {
  it('reproduces the same run exactly, twice', () => {
    expect(run(600)).toEqual(run(600))
  })

  it('traces the committed trajectory', () => {
    // Baked from a known-good run. If this fails the physics changed — either a
    // bug or an intentional tuning change. Decide which, then re-bake.
    expect(trajectory(900)).toMatchSnapshot()
  })

  it('exercises a fall and a recovery, not just clean driving', () => {
    const path = trajectory(900)
    expect(path.some((line) => line.includes('FALLING'))).toBe(true)
    expect(path.some((line) => line.includes('drift'))).toBe(true)
  })

  it('does not diverge when the run is split and resumed', () => {
    const spawn = track.spawn[0]!
    let a = createWorld(4242, [
      { pos: { x: spawn.x, y: spawn.y }, facing: spawn.facing, characterId: 'nova' },
    ])
    for (let t = 0; t < 250; t++) a = advance(a, [scriptedInput(t)], surfaceMap, track.waypoints)
    const resumed = structuredClone(a)
    for (let t = 250; t < 600; t++) {
      a = advance(a, [scriptedInput(t)], surfaceMap, track.waypoints)
    }
    let b = resumed
    for (let t = 250; t < 600; t++) {
      b = advance(b, [scriptedInput(t)], surfaceMap, track.waypoints)
    }
    expect(a).toEqual(b)
  })

  it('completes the run without leaving the simulation in a broken state', () => {
    const k = run(600).karts[0]!
    expect(Number.isFinite(k.pos.x)).toBe(true)
    expect(Number.isFinite(k.pos.y)).toBe(true)
    expect(Number.isFinite(k.speed)).toBe(true)
    expect(k.facing).toBeGreaterThanOrEqual(0)
    expect(k.facing).toBeLessThan(4096)
  })
})
