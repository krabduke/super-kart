import { describe, it, expect } from 'vitest'
import { fitScreen, FRAME_WIDTH, FRAME_HEIGHT, MINIMAP } from './screen'

describe('fitScreen', () => {
  it('never returns a fractional scale', () => {
    for (const [w, h] of [[1920, 1080], [1440, 900], [1000, 777], [3000, 1234]]) {
      expect(Number.isInteger(fitScreen(w!, h!).scale)).toBe(true)
    }
  })

  it('picks the largest whole scale that fits', () => {
    // min(1920/480, 1080/360) = min(4, 3) -> 3
    expect(fitScreen(1920, 1080).scale).toBe(3)
    expect(fitScreen(1000, 800).scale).toBe(2)
  })

  it('never drops below 1, even on a window smaller than the frame', () => {
    expect(fitScreen(320, 240).scale).toBe(1)
    expect(fitScreen(10, 10).scale).toBe(1)
  })

  it('centres the frame with whole-pixel offsets', () => {
    const f = fitScreen(1920, 1080)
    expect(Number.isInteger(f.offsetX)).toBe(true)
    expect(Number.isInteger(f.offsetY)).toBe(true)
  })

  it('reports a size that is the frame times the scale', () => {
    const f = fitScreen(1600, 1200)
    expect(f.width).toBe(FRAME_WIDTH * f.scale)
    expect(f.height).toBe(FRAME_HEIGHT * f.scale)
  })
})

describe('HUD layout', () => {
  it('keeps the minimap on screen', () => {
    expect(MINIMAP.x + MINIMAP.width).toBeLessThan(FRAME_WIDTH)
    expect(MINIMAP.y + MINIMAP.height).toBeLessThan(FRAME_HEIGHT)
  })
})
