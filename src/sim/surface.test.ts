import { describe, it, expect } from 'vitest'
import { sampleSurface, type SurfaceMap } from './surface'

/** 2x2 map: road, rough / boost, void */
function fixture(): SurfaceMap {
  const px = [
    [255, 255, 255], [0, 255, 0],
    [0, 0, 255],     [0, 0, 0],
  ]
  const data = new Uint8Array(2 * 2 * 4)
  px.forEach(([r, g, b], i) => {
    data[i * 4] = r!
    data[i * 4 + 1] = g!
    data[i * 4 + 2] = b!
    data[i * 4 + 3] = 255
  })
  return { width: 2, height: 2, scale: 1, data }
}

describe('sampleSurface', () => {
  it('maps each legal colour to its surface kind', () => {
    const m = fixture()
    expect(sampleSurface(m, { x: 0.5, y: 0.5 }).kind).toBe('road')
    expect(sampleSurface(m, { x: 1.5, y: 0.5 }).kind).toBe('rough')
    expect(sampleSurface(m, { x: 0.5, y: 1.5 }).kind).toBe('boost')
    expect(sampleSurface(m, { x: 1.5, y: 1.5 }).kind).toBe('void')
  })

  it('slows the kart on rough ground but not on road', () => {
    const m = fixture()
    expect(sampleSurface(m, { x: 0.5, y: 0.5 }).speedMul).toBe(1)
    expect(sampleSurface(m, { x: 1.5, y: 0.5 }).speedMul).toBeLessThan(1)
  })

  it('treats everything outside the map as void, not as a crash', () => {
    const m = fixture()
    expect(sampleSurface(m, { x: -100, y: -100 }).kind).toBe('void')
    expect(sampleSurface(m, { x: 9999, y: 9999 }).kind).toBe('void')
  })

  it('samples nearest-neighbour, never blending two surfaces', () => {
    const m = fixture()
    expect(sampleSurface(m, { x: 1.01, y: 0.99 }).kind).toBe('rough')
  })

  it('throws naming the pixel when the map holds an illegal colour', () => {
    const m = fixture()
    m.data[0] = 123
    m.data[1] = 45
    m.data[2] = 67
    expect(() => sampleSurface(m, { x: 0.5, y: 0.5 })).toThrow(/\(0, ?0\).*123.*45.*67/)
  })

  it('honours scale when converting world units to texels', () => {
    const m = { ...fixture(), scale: 0.5 }
    expect(sampleSurface(m, { x: 3, y: 1 }).kind).toBe('rough')
  })
})
