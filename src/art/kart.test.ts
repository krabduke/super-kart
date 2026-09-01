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

  // The kart is now a 3D model rasterised at build time, so each box face
  // carries its own flat shade — that shading IS the form, and a 24-colour cap
  // would forbid it. What still holds is that the palette stays bounded (no
  // gradients, no dithering) and the alpha stays binary.
  it('keeps each frame to a bounded palette of flat shades', () => {
    for (const f of buildKartFrames(CHARACTERS[0]!)) {
      const colours = new Set<number>()
      for (let i = 0; i < f.data.length; i += 4) {
        if (f.data[i + 3] === 0) continue
        colours.add((f.data[i]! << 16) | (f.data[i + 1]! << 8) | f.data[i + 2]!)
      }
      expect(colours.size).toBeLessThanOrEqual(56)
    }
  })

  it('uses binary alpha — no anti-aliased edges', () => {
    for (const f of buildKartFrames(CHARACTERS[0]!)) {
      for (let i = 3; i < f.data.length; i += 4) {
        expect(f.data[i] === 0 || f.data[i] === 255).toBe(true)
      }
    }
  })

  it('shades faces rather than blending them — every colour is fully opaque', () => {
    for (const f of buildKartFrames(CHARACTERS[0]!)) {
      let translucent = 0
      for (let i = 3; i < f.data.length; i += 4) {
        if (f.data[i] !== 0 && f.data[i] !== 255) translucent++
      }
      expect(translucent).toBe(0)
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
