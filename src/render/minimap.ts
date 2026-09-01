import type { TrackModel } from '../sim/track3d'

export type MinimapProjection = {
  /** world XZ -> minimap pixel, normalised 0..1 */
  toMap: (x: number, z: number) => { u: number; v: number }
}

/**
 * Rasterises the track's actual shape into a texture.
 *
 * The first version drew a circle, because the track WAS a circle. Now that the
 * circuit is a real closed spline, the map is generated from the same geometry
 * the car drives on — so it cannot drift out of sync with the track, and a new
 * track gets a correct map for free.
 */
export function buildMinimap(
  track: TrackModel,
  size = 256,
): { canvas: HTMLCanvasElement; projection: MinimapProjection } {
  const samples = 600
  const pts: { x: number; z: number; hw: number }[] = []
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (let i = 0; i < samples; i++) {
    const f = track.frameAt((i / samples) * track.length)
    pts.push({ x: f.pos.x, z: f.pos.z, hw: f.halfWidth })
    minX = Math.min(minX, f.pos.x); maxX = Math.max(maxX, f.pos.x)
    minZ = Math.min(minZ, f.pos.z); maxZ = Math.max(maxZ, f.pos.z)
  }

  const pad = 70
  const spanX = maxX - minX + pad * 2
  const spanZ = maxZ - minZ + pad * 2
  const span = Math.max(spanX, spanZ)
  const originX = (minX + maxX) / 2 - span / 2
  const originZ = (minZ + maxZ) / 2 - span / 2

  const toMap = (x: number, z: number) => ({ u: (x - originX) / span, v: (z - originZ) / span })

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('minimap: could not get a 2D context')

  ctx.clearRect(0, 0, size, size)
  const path = new Path2D()
  pts.forEach((p, i) => {
    const { u, v } = toMap(p.x, p.z)
    const px = u * size
    const py = v * size
    if (i === 0) path.moveTo(px, py)
    else path.lineTo(px, py)
  })
  path.closePath()

  const avgHalfWidth = pts.reduce((a, p) => a + p.hw, 0) / pts.length
  const widthPx = Math.max(5, (avgHalfWidth * 2 * size) / span)

  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = 'rgba(190, 210, 255, 0.85)'
  ctx.lineWidth = widthPx + 3
  ctx.stroke(path)

  const gradient = ctx.createLinearGradient(0, 0, size, size)
  gradient.addColorStop(0, '#ff4de0')
  gradient.addColorStop(0.35, '#4d7bff')
  gradient.addColorStop(0.65, '#3ddc84')
  gradient.addColorStop(1, '#ffd23d')
  ctx.strokeStyle = gradient
  ctx.lineWidth = widthPx
  ctx.stroke(path)

  // start/finish tick, drawn across the road at s = 0
  const startFrame = track.frameAt(0)
  const a = toMap(startFrame.pos.x - startFrame.right.x * startFrame.halfWidth, startFrame.pos.z - startFrame.right.z * startFrame.halfWidth)
  const b = toMap(startFrame.pos.x + startFrame.right.x * startFrame.halfWidth, startFrame.pos.z + startFrame.right.z * startFrame.halfWidth)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(a.u * size, a.v * size)
  ctx.lineTo(b.u * size, b.v * size)
  ctx.stroke()

  return { canvas, projection: { toMap } }
}
