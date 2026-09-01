import { TUNING } from './tuning'
import type { Vec2 } from './world'

export type SurfaceKind = 'road' | 'rough' | 'boost' | 'jump' | 'wall' | 'void'

export type SurfaceProps = { kind: SurfaceKind; speedMul: number; gripMul: number }

export const SURFACE_BY_KIND: Record<SurfaceKind, SurfaceProps> = {
  road: { kind: 'road', speedMul: 1, gripMul: 1 },
  rough: { kind: 'rough', speedMul: TUNING.offRoadSpeedMul, gripMul: 0.6 },
  boost: { kind: 'boost', speedMul: 1, gripMul: 1 },
  jump: { kind: 'jump', speedMul: 1, gripMul: 1 },
  wall: { kind: 'wall', speedMul: 1, gripMul: 1 },
  void: { kind: 'void', speedMul: 1, gripMul: 1 },
}

/** The six legal surface colours, packed as 0xRRGGBB. Spec section 5.1. */
const KIND_BY_RGB = new Map<number, SurfaceKind>([
  [0xffffff, 'road'],
  [0x00ff00, 'rough'],
  [0x0000ff, 'boost'],
  [0xffff00, 'jump'],
  [0xff0000, 'wall'],
  [0x000000, 'void'],
])

export type SurfaceMap = {
  width: number
  height: number
  /** world units -> texels */
  scale: number
  /** RGBA, row-major from top-left */
  data: Uint8Array
}

export function sampleSurface(map: SurfaceMap, pos: Vec2): SurfaceProps {
  const tx = Math.floor(pos.x * map.scale)
  const ty = Math.floor(pos.y * map.scale)

  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
    return SURFACE_BY_KIND.void
  }

  const i = (ty * map.width + tx) * 4
  const r = map.data[i]!
  const g = map.data[i + 1]!
  const b = map.data[i + 2]!
  const kind = KIND_BY_RGB.get((r << 16) | (g << 8) | b)

  if (!kind) {
    throw new Error(
      `surface map holds an illegal colour at (${tx}, ${ty}): rgb(${r}, ${g}, ${b}). ` +
        `Legal colours are listed in spec section 5.1.`,
    )
  }
  return SURFACE_BY_KIND[kind]
}
