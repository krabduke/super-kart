import { PALETTE } from '../palette'
import { createBitmap, setPixel, type Bitmap } from '../png'

const SIZE = 1024
const CX = 512
const CY = 512
const RX = 380
const RY = 300
const HALF_WIDTH = 60 // world units; track scale is 1, so also texels

const SURFACE_ROAD = 0xffffff
const SURFACE_VOID = 0x000000
const SURFACE_BOOST = 0x0000ff

/**
 * Signed distance from the oval's centreline, in texels, plus the angle around
 * it. Normalising by the gradient keeps the band an even width the whole way
 * round — without it the ends of the oval pinch, which reads as wrong instantly.
 */
function ovalBand(x: number, y: number): { dist: number; angle: number } {
  const nx = (x - CX) / RX
  const ny = (y - CY) / RY
  const r = Math.hypot(nx, ny)
  const gradient = Math.hypot(nx / RX, ny / RY) || 1e-6
  return { dist: (r - 1) / gradient, angle: Math.atan2(ny, nx) }
}

/** Deterministic hash-based starfield — never Math.random, so `npm run art` repeats. */
function scatterStars(b: Bitmap, stepX: number, stepY: number, mask: number): void {
  for (let y = 0; y < b.height; y += stepY) {
    for (let x = 0; x < b.width; x += stepX) {
      const h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0
      if ((h & mask) !== 0) continue
      const colour = (h >> 8) & 1 ? PALETTE.star : PALETTE.starDim
      setPixel(b, x + (h & 3), y + ((h >> 2) & 5), colour)
    }
  }
}

export function buildRainbowRoad(): { road: Bitmap; surface: Bitmap; sky: Bitmap } {
  const road = createBitmap(SIZE, SIZE, PALETTE.void)
  const surface = createBitmap(SIZE, SIZE, SURFACE_VOID)

  scatterStars(road, 11, 7, 7)

  const stripes = PALETTE.rainbow.length
  const boostAngles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]
  const TWO_PI = Math.PI * 2
  const wrapNear = (a: number, target: number) =>
    Math.abs(((a - target + Math.PI * 3) % TWO_PI) - Math.PI)

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const { dist, angle } = ovalBand(x, y)
      if (Math.abs(dist) > HALF_WIDTH) continue

      const edge = Math.abs(dist) > HALF_WIDTH - 5
      const t = (angle + Math.PI * 3) / TWO_PI // 0..1 round the loop, never negative

      // Stripes run ACROSS the direction of travel and cycle as you drive.
      const band = Math.floor(t * stripes * 24) % stripes
      const onBoost = boostAngles.some((a) => wrapNear(angle, a) < 0.05)
      const atLine = wrapNear(angle, Math.PI / 2) < 0.018

      let colour: number
      if (atLine) {
        colour =
          (Math.floor(dist / 8) + Math.floor(x / 8)) % 2 === 0 ? PALETTE.checkerA : PALETTE.checkerB
      } else if (edge) {
        colour = Math.floor(t * 240) % 2 === 0 ? PALETTE.edgeLight : PALETTE.edgeDark
      } else if (onBoost) {
        colour = PALETTE.edgeLight
      } else {
        colour = PALETTE.rainbow[band]!
      }

      setPixel(road, x, y, colour)
      setPixel(surface, x, y, onBoost && !edge ? SURFACE_BOOST : SURFACE_ROAD)
    }
  }

  // Sky: a wide strip of deep blue with stars, scrolled by camera yaw at runtime.
  const sky = createBitmap(512, 64, PALETTE.deepBlue)
  scatterStars(sky, 5, 3, 15)

  return { road, surface, sky }
}
