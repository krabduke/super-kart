/**
 * Internal render size. Larger than the SNES 256x224 the first version used:
 * the DS ran 256x192 per screen, but a 3D track needs more vertical room than
 * that to show a horizon, and a chunky-but-legible 4:3 frame is what this look
 * wants. Still integer-scaled — fractional scaling resamples the pixel grid.
 */
export const FRAME_WIDTH = 480
export const FRAME_HEIGHT = 360

export type ScreenFit = {
  scale: number
  offsetX: number
  offsetY: number
  width: number
  height: number
}

export function fitScreen(windowWidth: number, windowHeight: number): ScreenFit {
  const scale = Math.max(1, Math.floor(Math.min(windowWidth / FRAME_WIDTH, windowHeight / FRAME_HEIGHT)))
  const width = FRAME_WIDTH * scale
  const height = FRAME_HEIGHT * scale
  return {
    scale,
    width,
    height,
    offsetX: Math.floor((windowWidth - width) / 2),
    offsetY: Math.floor((windowHeight - height) / 2),
  }
}

/** HUD boxes, in frame pixels from the top-left. */
export const MINIMAP = { x: 12, y: 12, width: 104, height: 104 }
