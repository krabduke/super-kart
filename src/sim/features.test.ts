import { describe, it, expect } from 'vitest'
import { buildFeatureStrip, featureAt, featureProgress, STRIP_WIDTH, type TrackFeature } from './features'

const L = 1000
const features: TrackFeature[] = [
  { kind: 'boost', s: 100, length: 60 },
  { kind: 'ramp', s: 400, length: 40 },
  { kind: 'glide', s: 440, length: 120 },
  { kind: 'boost', s: 960, length: 80 }, // wraps past the start line
]

describe('featureAt', () => {
  it('finds a feature you are standing on', () => {
    expect(featureAt(features, 120, L)?.kind).toBe('boost')
    expect(featureAt(features, 410, L)?.kind).toBe('ramp')
  })

  it('returns nothing on open road', () => {
    expect(featureAt(features, 250, L)).toBeNull()
  })

  it('includes both ends of a feature', () => {
    expect(featureAt(features, 100, L)).not.toBeNull()
    expect(featureAt(features, 160, L)).not.toBeNull()
    expect(featureAt(features, 161, L)).toBeNull()
  })

  it('handles a feature that wraps across the start line', () => {
    expect(featureAt(features, 970, L)?.kind).toBe('boost')
    expect(featureAt(features, 20, L)?.kind).toBe('boost')
    expect(featureAt(features, 50, L)).toBeNull()
  })

  it('can be asked for one kind only', () => {
    expect(featureAt(features, 410, L, 'boost')).toBeNull()
    expect(featureAt(features, 410, L, 'ramp')?.kind).toBe('ramp')
  })
})

describe('featureProgress', () => {
  it('runs 0 to 1 across the feature', () => {
    const ramp = features[1]!
    expect(featureProgress(ramp, 400, L)).toBeCloseTo(0, 5)
    expect(featureProgress(ramp, 420, L)).toBeCloseTo(0.5, 5)
    expect(featureProgress(ramp, 440, L)).toBeCloseTo(1, 5)
  })

  it('clamps rather than running past either end', () => {
    const ramp = features[1]!
    expect(featureProgress(ramp, 300, L)).toBe(0)
    expect(featureProgress(ramp, 600, L)).toBe(1)
  })
})

describe('the feature strip', () => {
  const strip = buildFeatureStrip(features, L)

  it('is the declared size and fully opaque', () => {
    expect(strip.length).toBe(STRIP_WIDTH * 4)
    for (let i = 3; i < strip.length; i += 4) expect(strip[i]).toBe(255)
  })

  it('marks the slots a feature covers and leaves the rest clear', () => {
    const slot = (s: number) => strip[Math.floor((s / L) * STRIP_WIDTH) * 4]!
    expect(slot(120)).toBeGreaterThan(0)
    expect(slot(410)).toBeGreaterThan(0)
    expect(slot(250)).toBe(0)
  })

  it('gives each kind a distinct value, so the shader can tell them apart', () => {
    const slot = (s: number) => strip[Math.floor((s / L) * STRIP_WIDTH) * 4]!
    expect(new Set([slot(120), slot(410), slot(500)]).size).toBe(3)
  })
})
