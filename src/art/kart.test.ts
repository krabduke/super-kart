import { describe, it, expect } from 'vitest'
import { buildKartFrames, UNIQUE_DIRECTIONS, SPRITE_SIZE } from './kart'
import { CHARACTERS } from './characters'

describe('kart sprite generation', () => {
  it('defines eight characters with unique ids', () => {
    expect(CHARACTERS).toHaveLength(8)
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(8)
  })

  it('emits 13 frames per character', () => {
    expect(buildKartFrames(CHARACTERS[0]!)).toHaveLength(UNIQUE_DIRECTIONS + 4)
  })

  it('authors every frame at the sprite size, never downscaled from larger', () => {
    for (const f of buildKartFrames(CHARACTERS[0]!)) {
      expect(f.width).toBe(SPRITE_SIZE)
      expect(f.height).toBe(SPRITE_SIZE)
    }
  })

  // The SNES 15-colour rule is retired: the target is Mario Kart DS, and the
  // kart is drawn at 64px with a driver who reads as a separate figure. Flat
  // colour and binary alpha still hold; the palette cap does not.
  it('keeps each frame to a small flat palette', () => {
    for (const f of buildKartFrames(CHARACTERS[0]!)) {
      const colours = new Set<number>()
      for (let i = 0; i < f.data.length; i += 4) {
        if (f.data[i + 3] === 0) continue
        colours.add((f.data[i]! << 16) | (f.data[i + 1]! << 8) | f.data[i + 2]!)
      }
      expect(colours.size).toBeLessThanOrEqual(24)
    }
  })

  it('uses binary alpha — no anti-aliased edges', () => {
    for (const f of buildKartFrames(CHARACTERS[0]!)) {
      for (let i = 3; i < f.data.length; i += 4) {
        expect(f.data[i] === 0 || f.data[i] === 255).toBe(true)
      }
    }
  })

  it('draws visibly different silhouettes for rear, side and head-on', () => {
    const f = buildKartFrames(CHARACTERS[0]!)
    expect(f[0]!.data).not.toEqual(f[4]!.data)
    expect(f[4]!.data).not.toEqual(f[8]!.data)
  })

  it('re-tints per character rather than reusing one sprite', () => {
    expect(buildKartFrames(CHARACTERS[0]!)[0]!.data)
      .not.toEqual(buildKartFrames(CHARACTERS[1]!)[0]!.data)
  })

  it('draws the driver in a different colour from the kart shell', () => {
    const spec = CHARACTERS[4]!
    expect(spec.shirt).not.toBe(spec.body)
  })
})
