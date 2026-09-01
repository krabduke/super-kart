import { describe, it, expect } from 'vitest'
import { buildRainbowRoad } from './tracks/rainbow-road'
import { buildKartFrames, UNIQUE_DIRECTIONS } from './kart'
import { CHARACTERS } from './characters'
import { parseTrack } from '../sim/track'
import { sampleSurface } from '../sim/surface'
import rainbowRoad from '../../content/tracks/rainbow-road/track.json'

const built = buildRainbowRoad()
const track = parseTrack(rainbowRoad)
const LEGAL = new Set([0xffffff, 0x00ff00, 0x0000ff, 0xffff00, 0xff0000, 0x000000])

const surfaceMap = {
  width: built.surface.width,
  height: built.surface.height,
  scale: track.scale,
  data: built.surface.data,
}

describe('generated Rainbow Road', () => {
  it('produces road and surface maps of the declared size', () => {
    expect(built.road.width).toBe(track.size[0])
    expect(built.road.height).toBe(track.size[1])
    expect(built.surface.width).toBe(built.road.width)
    expect(built.surface.height).toBe(built.road.height)
  })

  it('uses ONLY the six legal surface colours in the surface map', () => {
    const d = built.surface.data
    const illegal = new Set<number>()
    for (let i = 0; i < d.length; i += 4) {
      const rgb = (d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!
      if (!LEGAL.has(rgb)) illegal.add(rgb)
    }
    expect([...illegal].map((c) => '#' + c.toString(16).padStart(6, '0'))).toEqual([])
  })

  it('has binary alpha only — no semi-transparent pixels', () => {
    const d = built.surface.data
    for (let i = 3; i < d.length; i += 4) expect(d[i] === 0 || d[i] === 255).toBe(true)
  })

  // The test that actually matters: a track whose racing line sits over void is
  // unplayable, and this catches it instantly instead of after you drive into a hole.
  it('places every waypoint on drivable ground', () => {
    const off = track.waypoints.filter((w) => sampleSurface(surfaceMap, w).kind === 'void')
    expect(off).toEqual([])
  })

  it('places every spawn position on drivable ground', () => {
    const bad = track.spawn.filter((s) => sampleSurface(surfaceMap, s).kind === 'void')
    expect(bad).toEqual([])
  })

  it('surrounds the road with void, because that is the whole track', () => {
    expect(sampleSurface(surfaceMap, { x: 512, y: 512 }).kind).toBe('void')
    expect(sampleSurface(surfaceMap, { x: 4, y: 4 }).kind).toBe('void')
  })

  it('lays down boost panels that a kart can actually reach', () => {
    let boost = 0
    const d = built.surface.data
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 255) boost++
    }
    expect(boost).toBeGreaterThan(500)
  })
})

describe('kart sprite generation', () => {
  it('defines eight characters with unique ids', () => {
    expect(CHARACTERS).toHaveLength(8)
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(8)
  })

  it('emits 13 frames per character', () => {
    expect(buildKartFrames(CHARACTERS[0]!)).toHaveLength(UNIQUE_DIRECTIONS + 4)
  })

  it('authors every frame at exactly 32x32', () => {
    for (const f of buildKartFrames(CHARACTERS[0]!)) {
      expect(f.width).toBe(32)
      expect(f.height).toBe(32)
    }
  })

  it('keeps each frame within 15 colours plus transparency', () => {
    for (const f of buildKartFrames(CHARACTERS[0]!)) {
      const colours = new Set<number>()
      for (let i = 0; i < f.data.length; i += 4) {
        if (f.data[i + 3] === 0) continue
        colours.add((f.data[i]! << 16) | (f.data[i + 1]! << 8) | f.data[i + 2]!)
      }
      expect(colours.size).toBeLessThanOrEqual(15)
    }
  })

  it('uses binary alpha — no anti-aliased edges', () => {
    for (const f of buildKartFrames(CHARACTERS[0]!)) {
      for (let i = 3; i < f.data.length; i += 4) {
        expect(f.data[i] === 0 || f.data[i] === 255).toBe(true)
      }
    }
  })

  it('draws visibly different silhouettes for the extreme turn frames', () => {
    const f = buildKartFrames(CHARACTERS[0]!)
    expect(f[0]!.data).not.toEqual(f[UNIQUE_DIRECTIONS - 1]!.data)
  })

  it('re-tints per character rather than reusing one sprite', () => {
    expect(buildKartFrames(CHARACTERS[0]!)[0]!.data)
      .not.toEqual(buildKartFrames(CHARACTERS[1]!)[0]!.data)
  })
})
