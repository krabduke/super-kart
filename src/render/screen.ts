export const FRAME_WIDTH = 256
export const FRAME_HEIGHT = 224

export type ScreenFit = {
  scale: number
  offsetX: number
  offsetY: number
  width: number
  height: number
}

/**
 * Integer scaling only. A fractional scale resamples a pixel grid and is what
 * makes a retro game look subtly wrong no matter how good the art is.
 */
export function fitScreen(windowWidth: number, windowHeight: number): ScreenFit {
  const scale = Math.max(
    2,
    Math.floor(Math.min(windowWidth / FRAME_WIDTH, windowHeight / FRAME_HEIGHT)),
  )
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

/** 1P: race view on top, SNES map panel below. Spec section 4.1. */
export const RACE_VIEW_1P = { x: 0, y: 0, width: FRAME_WIDTH, height: 144 }
export const PANEL_1P = { x: 0, y: 144, width: FRAME_WIDTH, height: 80 }
