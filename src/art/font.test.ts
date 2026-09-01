import { describe, it, expect } from 'vitest'
import { buildFontAtlas, CHARSET, CELL_W, CELL_H, COLUMNS, glyphIndex } from './font'

const atlas = buildFontAtlas()

describe('font atlas', () => {
  it('covers digits, the alphabet and the symbols the HUD needs', () => {
    for (const ch of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ/:.-') {
      expect(CHARSET).toContain(ch)
    }
  })

  it('is exactly as wide as the grid it lays out', () => {
    expect(atlas.width).toBe(COLUMNS * CELL_W)
    expect(atlas.height).toBe(Math.ceil(CHARSET.length / COLUMNS) * CELL_H)
  })

  it('draws ink for a glyph and nothing for a space', () => {
    const inkAt = (index: number) => {
      const ox = (index % COLUMNS) * CELL_W
      const oy = Math.floor(index / COLUMNS) * CELL_H
      let lit = 0
      for (let y = 0; y < CELL_H; y++) {
        for (let x = 0; x < CELL_W; x++) {
          if (atlas.data[((oy + y) * atlas.width + ox + x) * 4 + 3] !== 0) lit++
        }
      }
      return lit
    }
    expect(inkAt(glyphIndex('A'))).toBeGreaterThan(20)
    expect(inkAt(glyphIndex(' '))).toBe(0)
  })

  it('outlines every glyph, so text stays legible over a rainbow', () => {
    // An outlined glyph has dark pixels as well as white ones.
    let dark = 0
    let white = 0
    for (let i = 0; i < atlas.data.length; i += 4) {
      if (atlas.data[i + 3] === 0) continue
      if (atlas.data[i]! > 200) white++
      else dark++
    }
    expect(white).toBeGreaterThan(0)
    expect(dark).toBeGreaterThan(white * 0.5)
  })

  it('falls back to a space for anything it cannot draw', () => {
    expect(glyphIndex('~')).toBe(CHARSET.indexOf(' '))
  })

  it('uses binary alpha', () => {
    for (let i = 3; i < atlas.data.length; i += 4) {
      expect(atlas.data[i] === 0 || atlas.data[i] === 255).toBe(true)
    }
  })
})
