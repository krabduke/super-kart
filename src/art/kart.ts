import { createBitmap, setPixel, type Bitmap } from './png'
import type { KartSpec } from './characters'

export const UNIQUE_DIRECTIONS = 9
export const DIRECTION_BUCKETS = 16
const S = 32

const OUTLINE = 0x101010
const TYRE = 0x282828
const TYRE_HI = 0x505050
const GLASS = 0x88c8f8
const HELMET_HI = 0xf8f8f8

export const FRAME_NAMES = [
  'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8',
  'hop', 'spin0', 'spin1', 'squash',
]

function transparent(): Bitmap {
  return createBitmap(S, S, 0x000000, 0)
}

function box(b: Bitmap, x0: number, y0: number, x1: number, y1: number, c: number): void {
  for (let y = Math.round(y0); y <= Math.round(y1); y++) {
    for (let x = Math.round(x0); x <= Math.round(x1); x++) setPixel(b, x, y, c)
  }
}

/** Filled box with a one-pixel dark border. At 32px an outline is what makes it read. */
function panel(b: Bitmap, x0: number, y0: number, x1: number, y1: number, c: number): void {
  box(b, x0 - 1, y0 - 1, x1 + 1, y1 + 1, OUTLINE)
  box(b, x0, y0, x1, y1, c)
}

function wheel(b: Bitmap, cx: number, cy: number, w: number, h: number): void {
  panel(b, cx - w, cy - h, cx + w, cy + h, TYRE)
  box(b, cx - w, cy - h, cx + w, cy - h, TYRE_HI)
}

/**
 * Frames 0..8 span a half turn: 0 is the kart seen from directly behind, 4 is
 * side-on, 8 is head-on. The renderer mirrors these for the other seven of the
 * sixteen buckets.
 *
 * Two things carry the read at this size. A kart is WIDER on screen side-on
 * than from behind, because you are then looking down its length — so the body
 * grows toward frame 4 and shrinks again toward 8. And the wheels are drawn
 * over the chassis, not under it: hidden wheels were what made the first
 * attempt look like a teal brick.
 */
function drawBody(b: Bitmap, spec: KartSpec, dirIndex: number): void {
  const theta = (dirIndex / (UNIQUE_DIRECTIONS - 1)) * Math.PI
  const side = Math.abs(Math.sin(theta))       // 0 rear/front, 1 side-on
  const facingUs = (1 - Math.cos(theta)) / 2   // 0 rear, 1 head-on
  const cx = 16

  // A kart is wider on screen side-on than from behind, because side-on you are
  // looking down its length.
  const halfW = 7 + side * 4

  // hard contact shadow — an ellipse, never a soft blob
  box(b, cx - halfW - 1, 27, cx + halfW + 1, 27, OUTLINE)

  // wheels: small, dark, and set OUTSIDE the body so the kart has a stance.
  // Tucked inside the chassis they vanish and the sprite reads as a stack of boxes.
  wheel(b, cx - halfW - 1, 23, 2, 3)
  wheel(b, cx + halfW + 1, 23, 2, 3)

  // kart body: a low wedge under the driver
  panel(b, cx - halfW + 1, 19, cx + halfW - 1, 25, spec.body)
  box(b, cx - halfW + 1, 24, cx + halfW - 1, 25, spec.trim)
  // rear bumper reads only when you are behind it
  if (facingUs < 0.4) box(b, cx - halfW + 2, 20, cx + halfW - 2, 21, spec.trim)

  // driver: the hero of the sprite, as on the SNES. Torso, then helmet.
  const lean = side * 2 * (dirIndex > 4 ? -1 : 1)
  panel(b, cx - 5 + lean, 13, cx + 5 + lean, 20, spec.trim)
  panel(b, cx - 4 + lean, 7, cx + 4 + lean, 13, spec.body)
  box(b, cx - 3 + lean, 7, cx + 3 + lean, 7, HELMET_HI)

  if (facingUs > 0.55) {
    // head-on: a face under a visor
    box(b, cx - 3 + lean, 9, cx + 3 + lean, 10, GLASS)
    box(b, cx - 2 + lean, 11, cx + 2 + lean, 12, spec.driver)
  } else if (facingUs > 0.25) {
    // three-quarter: only the edge of the visor catches the light
    box(b, cx + lean, 9, cx + 3 + lean, 10, GLASS)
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

  // hop: the rear view lifted, its shadow left behind and shrunk
  const hop = frameFor(spec, 0)
  shiftUp(hop, 6)
  box(hop, 12, 27, 20, 27, OUTLINE)
  frames.push(hop)

  // spin-out: two frames of the body slewed round, reused from the turn set
  frames.push(frameFor(spec, 3))
  frames.push(frameFor(spec, 6))

  // squashed flat
  const squash = transparent()
  panel(squash, 5, 23, 27, 26, spec.body)
  box(squash, 5, 25, 27, 26, spec.trim)
  frames.push(squash)

  return frames
}
