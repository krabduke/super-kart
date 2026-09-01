import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { PNG } from 'pngjs'

export type Bitmap = { width: number; height: number; data: Uint8Array }

export function createBitmap(width: number, height: number, fill = 0x000000, alpha = 255): Bitmap {
  const data = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = (fill >> 16) & 0xff
    data[i * 4 + 1] = (fill >> 8) & 0xff
    data[i * 4 + 2] = fill & 0xff
    data[i * 4 + 3] = alpha
  }
  return { width, height, data }
}

export function setPixel(b: Bitmap, x: number, y: number, rgb: number, a = 255): void {
  const xi = Math.round(x)
  const yi = Math.round(y)
  if (xi < 0 || yi < 0 || xi >= b.width || yi >= b.height) return
  const i = (yi * b.width + xi) * 4
  b.data[i] = (rgb >> 16) & 0xff
  b.data[i + 1] = (rgb >> 8) & 0xff
  b.data[i + 2] = rgb & 0xff
  b.data[i + 3] = a
}

export function writePng(path: string, bitmap: Bitmap): void {
  mkdirSync(dirname(path), { recursive: true })
  const png = new PNG({ width: bitmap.width, height: bitmap.height })
  png.data = Buffer.from(bitmap.data)
  writeFileSync(path, PNG.sync.write(png))
}
