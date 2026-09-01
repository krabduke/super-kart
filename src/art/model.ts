import { createBitmap, type Bitmap } from './png'

/**
 * A tiny software rasteriser, used at BUILD time to turn a 3D kart into sprites.
 *
 * Every previous attempt drew each viewing angle as flat 2D shapes, which is
 * why the kart had no form and why the nine directions never looked like the
 * same object. Modelling it once and rendering the angles makes them correct by
 * construction — and it is how the DS sprites were made in the first place.
 */

export type Vec = { x: number; y: number; z: number }

export type Box = {
  /** centre */
  at: Vec
  /** half-extents */
  size: Vec
  colour: number
  /** rotation about Y applied before placement, in radians */
  yaw?: number
}

const v = (x: number, y: number, z: number): Vec => ({ x, y, z })

const CORNERS: [number, number, number][] = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
]

/** Each face as four corner indices, with its outward normal. */
const FACES: { idx: [number, number, number, number]; normal: Vec }[] = [
  { idx: [0, 1, 2, 3], normal: v(0, 0, -1) },
  { idx: [5, 4, 7, 6], normal: v(0, 0, 1) },
  { idx: [4, 0, 3, 7], normal: v(-1, 0, 0) },
  { idx: [1, 5, 6, 2], normal: v(1, 0, 0) },
  { idx: [3, 2, 6, 7], normal: v(0, 1, 0) },
  { idx: [4, 5, 1, 0], normal: v(0, -1, 0) },
]

function rotY(p: Vec, angle: number): Vec {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return v(p.x * c + p.z * s, p.y, -p.x * s + p.z * c)
}

function rotX(p: Vec, angle: number): Vec {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return v(p.x, p.y * c - p.z * s, p.y * s + p.z * c)
}

function shade(colour: number, k: number): number {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)))
  const r = clamp(((colour >> 16) & 255) * k)
  const g = clamp(((colour >> 8) & 255) * k)
  const b = clamp((colour & 255) * k)
  return (r << 16) | (g << 8) | b
}

export type RenderOptions = {
  size: number
  /** view rotation about Y, radians. 0 looks at the model's back. */
  yaw: number
  /** downward tilt of the camera, radians */
  pitch: number
  scale: number
  /** shifts the whole model up the sprite, in model units */
  lift?: number
  outline?: number
}

const LIGHT = (() => {
  const l = v(-0.35, 0.85, -0.4)
  const len = Math.hypot(l.x, l.y, l.z)
  return v(l.x / len, l.y / len, l.z / len)
})()

export function renderModel(boxes: Box[], opts: RenderOptions): Bitmap {
  const { size, yaw, pitch, scale } = opts
  const outlineColour = opts.outline ?? 0x0d0d14
  const lift = opts.lift ?? 0

  const bitmap = createBitmap(size, size, 0x000000, 0)
  const depth = new Float32Array(size * size).fill(Infinity)
  const half = size / 2

  const project = (p: Vec) => {
    const r = rotX(rotY(p, yaw), pitch)
    return {
      x: half + r.x * scale,
      y: half - (r.y + lift) * scale,
      z: r.z,
    }
  }

  const put = (x: number, y: number, z: number, colour: number) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    const i = y * size + x
    if (z >= depth[i]!) return
    depth[i] = z
    const o = i * 4
    bitmap.data[o] = (colour >> 16) & 255
    bitmap.data[o + 1] = (colour >> 8) & 255
    bitmap.data[o + 2] = colour & 255
    bitmap.data[o + 3] = 255
  }

  for (const box of boxes) {
    const world = CORNERS.map(([sx, sy, sz]) => {
      const local = v(sx * box.size.x, sy * box.size.y, sz * box.size.z)
      const spun = box.yaw ? rotY(local, box.yaw) : local
      return v(spun.x + box.at.x, spun.y + box.at.y, spun.z + box.at.z)
    })
    const screen = world.map(project)

    for (const face of FACES) {
      const n = rotX(rotY(box.yaw ? rotY(face.normal, box.yaw) : face.normal, yaw), pitch)
      if (n.z > 0) continue // facing away

      const lambert = Math.max(0, n.x * LIGHT.x + n.y * LIGHT.y + n.z * LIGHT.z)
      const colour = shade(box.colour, 0.55 + 0.55 * lambert)

      const [a, b, c, d] = face.idx
      fillTriangle(screen[a]!, screen[b]!, screen[c]!, colour, put)
      fillTriangle(screen[a]!, screen[c]!, screen[d]!, colour, put)
    }
  }

  addOutline(bitmap, outlineColour)
  return bitmap
}

type Point = { x: number; y: number; z: number }

function fillTriangle(
  a: Point, b: Point, c: Point, colour: number,
  put: (x: number, y: number, z: number, colour: number) => void,
): void {
  const minX = Math.floor(Math.min(a.x, b.x, c.x))
  const maxX = Math.ceil(Math.max(a.x, b.x, c.x))
  const minY = Math.floor(Math.min(a.y, b.y, c.y))
  const maxY = Math.ceil(Math.max(a.y, b.y, c.y))

  const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  if (Math.abs(area) < 1e-9) return

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5
      const py = y + 0.5
      const w0 = ((b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x)) / area
      const w1 = ((c.x - b.x) * (py - b.y) - (c.y - b.y) * (px - b.x)) / area
      const w2 = ((a.x - c.x) * (py - c.y) - (a.y - c.y) * (px - c.x)) / area
      if (w0 < -0.002 || w1 < -0.002 || w2 < -0.002) continue
      // barycentric weights are rotated by one relative to the vertices
      const z = a.z * w1 + b.z * w2 + c.z * w0
      put(x, y, z, colour)
    }
  }
}

/** A one-pixel dark border around the silhouette, which is what makes it pop. */
function addOutline(bitmap: Bitmap, colour: number): void {
  const { width, height, data } = bitmap
  const src = new Uint8Array(data)
  const solid = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && src[(y * width + x) * 4 + 3] !== 0

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (solid(x, y)) continue
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) {
        const o = (y * width + x) * 4
        data[o] = (colour >> 16) & 255
        data[o + 1] = (colour >> 8) & 255
        data[o + 2] = colour & 255
        data[o + 3] = 255
      }
    }
  }
}

export { v as modelVec }
