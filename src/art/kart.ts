import { createBitmap, setPixel, type Bitmap } from './png'
import { scaleRgb } from './colour'
import type { KartSpec } from './characters'

export const UNIQUE_DIRECTIONS = 9
export const DIRECTION_BUCKETS = 16
export const SPRITE_SIZE = 64

const OUTLINE = 0x0d0d14
const TYRE = 0x22222c
const TYRE_RIM = 0x5a5a68
const METAL = 0x9aa0b0
const GLASS = 0x8fd8ff

export const FRAME_NAMES = [
  'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8',
  'hop', 'spin0', 'spin1', 'squash',
]

const S = SPRITE_SIZE

function transparent(): Bitmap {
  return createBitmap(S, S, 0x000000, 0)
}

function box(b: Bitmap, x0: number, y0: number, x1: number, y1: number, c: number): void {
  for (let y = Math.round(y0); y <= Math.round(y1); y++) {
    for (let x = Math.round(x0); x <= Math.round(x1); x++) setPixel(b, x, y, c)
  }
}

/** Filled box with a one-pixel dark border — the outline is what makes it read. */
function panel(b: Bitmap, x0: number, y0: number, x1: number, y1: number, c: number): void {
  box(b, x0 - 1, y0 - 1, x1 + 1, y1 + 1, OUTLINE)
  box(b, x0, y0, x1, y1, c)
}

function ellipse(b: Bitmap, cx: number, cy: number, rx: number, ry: number, c: number): void {
  for (let y = Math.round(cy - ry); y <= Math.round(cy + ry); y++) {
    const dy = (y - cy) / ry
    const half = rx * Math.sqrt(Math.max(0, 1 - dy * dy))
    box(b, cx - half, y, cx + half, y, c)
  }
}

function wheel(b: Bitmap, cx: number, cy: number, w: number, h: number): void {
  panel(b, cx - w, cy - h, cx + w, cy + h, TYRE)
  box(b, cx - w, cy - h, cx + w, cy - h + 1, TYRE_RIM)
  box(b, cx - w + 1, cy - 2, cx + w - 1, cy, TYRE_RIM)
}

/**
 * Frames 0..8 span a half turn: 0 is directly behind, 4 is side-on, 8 is
 * head-on. The renderer mirrors these for the other seven of sixteen buckets.
 *
 * Authored at 64px rather than the SNES 32: the kart is the one thing on screen
 * you look at continuously, and at 32 it could only ever be a coloured block.
 * The driver is drawn as a separate figure from the kart — head, shirt, arms —
 * because that separation is what makes a racer read as a character.
 */
function drawBody(b: Bitmap, spec: KartSpec, dirIndex: number): void {
  const theta = (dirIndex / (UNIQUE_DIRECTIONS - 1)) * Math.PI
  const side = Math.abs(Math.sin(theta))
  const facingUs = (1 - Math.cos(theta)) / 2
  const cx = 32
  const lean = side * 4 * (dirIndex > 4 ? -1 : 1)

  // A kart is longer than it is wide, so it covers more screen side-on.
  const halfW = 15 + side * 7

  // No contact shadow baked in: the renderer lays a real one on the road, so a
  // painted-on ellipse would double it and would rise with the kart on a hop.

  // Rear wheels, set outside the shell so the kart has a stance.
  wheel(b, cx - halfW - 2, 47, 4, 8 - side * 2)
  wheel(b, cx + halfW + 2, 47, 4, 8 - side * 2)

  // Shell, with a darker skirt along the bottom.
  panel(b, cx - halfW, 36, cx + halfW, 52, spec.body)
  box(b, cx - halfW, 47, cx + halfW, 52, spec.trim)
  box(b, cx - halfW, 36, cx + halfW, 38, scaleRgb(spec.body, 1.25))

  if (facingUs < 0.45) {
    // Engine block and exhausts, visible only from behind.
    panel(b, cx - halfW + 6, 30, cx + halfW - 6, 40, spec.trim)
    box(b, cx - halfW + 2, 30, cx - halfW + 6, 37, METAL)
    box(b, cx + halfW - 6, 30, cx + halfW - 2, 37, METAL)
  }

  // Seat back.
  panel(b, cx - 10 + lean, 26, cx + 10 + lean, 40, spec.trim)

  // Driver: shirt, then arms out to the wheel, then head.
  panel(b, cx - 9 + lean, 20, cx + 9 + lean, 34, spec.shirt)
  panel(b, cx - 13 + lean, 24, cx - 8 + lean, 31, spec.shirt)
  panel(b, cx + 8 + lean, 24, cx + 13 + lean, 31, spec.shirt)
  box(b, cx - 13 + lean, 29, cx - 9 + lean, 31, spec.driver)
  box(b, cx + 9 + lean, 29, cx + 13 + lean, 31, spec.driver)

  panel(b, cx - 8 + lean, 8, cx + 8 + lean, 22, spec.driver)

  // Helmet, with a peak that reads as a silhouette at any size.
  panel(b, cx - 9 + lean, 4, cx + 9 + lean, 14, spec.body)
  box(b, cx - 9 + lean, 4, cx + 9 + lean, 6, scaleRgb(spec.body, 1.3))

  if (facingUs > 0.55) {
    box(b, cx - 10 + lean, 13, cx + 10 + lean, 15, spec.trim)   // peak, seen head-on
    box(b, cx - 6 + lean, 16, cx + 6 + lean, 19, GLASS)          // goggles
    box(b, cx - 3 + lean, 20, cx + 3 + lean, 21, scaleRgb(spec.driver, 0.7))
  } else if (facingUs > 0.2) {
    box(b, cx + 1 + lean, 16, cx + 7 + lean, 19, GLASS)
  }
}

function frameFor(spec: KartSpec, dirIndex: number): Bitmap {
  const b = transparent()
  drawBody(b, spec, dirIndex)
  return b
}

function shiftUp(b: Bitmap, by: number): void {
  const row = b.width * 4
  b.data.copyWithin(0, by * row)
  b.data.fill(0, b.data.length - by * row)
}

export function buildKartFrames(spec: KartSpec): Bitmap[] {
  const frames: Bitmap[] = []
  for (let i = 0; i < UNIQUE_DIRECTIONS; i++) frames.push(frameFor(spec, i))

  // Hop: the rear view lifted. The shadow stays behind on the road, drawn by
  // the renderer rather than painted into the frame.
  const hop = frameFor(spec, 0)
  shiftUp(hop, 10)
  frames.push(hop)

  frames.push(frameFor(spec, 3))
  frames.push(frameFor(spec, 6))

  const squash = transparent()
  panel(squash, 10, 46, 54, 54, spec.body)
  box(squash, 10, 51, 54, 54, spec.trim)
  frames.push(squash)

  return frames
}
