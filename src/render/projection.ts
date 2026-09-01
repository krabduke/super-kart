import type { Vec2 } from '../sim/world'

export type Mode7Camera = {
  pos: Vec2
  /** radians; the camera looks along (cos yaw, sin yaw) in world space */
  yaw: number
  height: number
  /** screen y of the horizon line, in frame pixels */
  horizon: number
  focal: number
}

export type Viewport = { width: number; height: number }

/**
 * Screen pixel to ground position. Returns null at or above the horizon, where
 * the ground plane is not visible and the projection has no solution.
 *
 * This is extracted from the shader on purpose: it is the most error-prone
 * maths in the project and the errors are invisible on screen — a subtly wrong
 * projection just looks like a slightly odd track.
 */
export function screenToWorld(
  cam: Mode7Camera,
  view: Viewport,
  px: number,
  py: number,
): Vec2 | null {
  const dy = py - cam.horizon
  if (dy <= 0) return null

  const z = (cam.height * cam.focal) / dy
  const xCam = ((px - view.width / 2) * z) / cam.focal

  const c = Math.cos(cam.yaw)
  const s = Math.sin(cam.yaw)
  return {
    x: cam.pos.x + z * c - xCam * s,
    y: cam.pos.y + z * s + xCam * c,
  }
}

/**
 * Ground position to screen pixel, plus the scale factor a sprite standing
 * there should be drawn at. Returns null when the point is behind the camera.
 */
export function worldToScreen(
  cam: Mode7Camera,
  view: Viewport,
  world: Vec2,
): { x: number; y: number; scale: number } | null {
  const dx = world.x - cam.pos.x
  const dy = world.y - cam.pos.y

  const c = Math.cos(cam.yaw)
  const s = Math.sin(cam.yaw)

  const z = dx * c + dy * s
  if (z <= 0.001) return null

  const xCam = -dx * s + dy * c
  return {
    x: view.width / 2 + (xCam * cam.focal) / z,
    y: cam.horizon + (cam.height * cam.focal) / z,
    scale: cam.focal / z,
  }
}
