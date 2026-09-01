import { describe, it, expect } from 'vitest'
import { fitScreen, FRAME_WIDTH, FRAME_HEIGHT, RACE_VIEW_1P, PANEL_1P } from './screen'

describe('fitScreen', () => {
  it('never returns a fractional scale', () => {
    for (const [w, h] of [[1920, 1080], [1440, 900], [1000, 777], [3000, 1234]]) {
      expect(Number.isInteger(fitScreen(w!, h!).scale)).toBe(true)
    }
  })

  it('picks the largest whole scale that fits', () => {
    // min(1920/256, 1080/224) = min(7.5, 4.82) -> 4
    expect(fitScreen(1920, 1080).scale).toBe(4)
  })

  it('never drops below 2, even on a tiny window', () => {
    expect(fitScreen(320, 240).scale).toBe(2)
    expect(fitScreen(100, 100).scale).toBe(2)
  })

  it('centres the frame with whole-pixel offsets', () => {
    const f = fitScreen(1920, 1080)
    expect(Number.isInteger(f.offsetX)).toBe(true)
    expect(Number.isInteger(f.offsetY)).toBe(true)
    expect(f.offsetX * 2 + f.width).toBeGreaterThanOrEqual(1919)
  })

  it('reports a size that is the frame times the scale', () => {
    const f = fitScreen(1600, 1200)
    expect(f.width).toBe(FRAME_WIDTH * f.scale)
    expect(f.height).toBe(FRAME_HEIGHT * f.scale)
  })
})

describe('1P layout', () => {
  it('fills the frame exactly, with no gap between race view and panel', () => {
    expect(RACE_VIEW_1P.height + PANEL_1P.height).toBe(FRAME_HEIGHT)
    expect(PANEL_1P.y).toBe(RACE_VIEW_1P.height)
  })
})
