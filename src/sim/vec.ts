export type Vec3 = { x: number; y: number; z: number }

/** World axes: +x right, +y UP, +z forward. Height is y, everywhere. */
export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z })
export const add = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z)
export const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z)
export const scale = (a: Vec3, k: number): Vec3 => v3(a.x * k, a.y * k, a.z * k)
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z
export const cross = (a: Vec3, b: Vec3): Vec3 =>
  v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
export const length = (a: Vec3): number => Math.sqrt(dot(a, a))
export const dist = (a: Vec3, b: Vec3): number => length(sub(a, b))

export function normalise(a: Vec3): Vec3 {
  const l = length(a)
  return l < 1e-9 ? v3(0, 0, 0) : scale(a, 1 / l)
}

export function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)
}

/** Rotate a vector about an arbitrary axis (Rodrigues). Used for track banking. */
export function rotateAbout(vec: Vec3, axis: Vec3, radians: number): Vec3 {
  const k = normalise(axis)
  const c = Math.cos(radians)
  const s = Math.sin(radians)
  return add(
    add(scale(vec, c), scale(cross(k, vec), s)),
    scale(k, dot(k, vec) * (1 - c)),
  )
}
