import { cross, normalise, sub, type Vec3 } from '../sim/vec'

/** Column-major 4x4, the layout WebGL's uniformMatrix4fv expects. */
export type Mat4 = Float32Array

export function identity(): Mat4 {
  const m = new Float32Array(16)
  m[0] = m[5] = m[10] = m[15] = 1
  return m
}

export function perspective(fovYRadians: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovYRadians / 2)
  const m = new Float32Array(16)
  m[0] = f / aspect
  m[5] = f
  m[10] = (far + near) / (near - far)
  m[11] = -1
  m[14] = (2 * far * near) / (near - far)
  return m
}

export function lookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  const f = normalise(sub(target, eye))
  const s = normalise(cross(f, up))
  const u = cross(s, f)
  const m = new Float32Array(16)
  m[0] = s.x; m[4] = s.y; m[8] = s.z
  m[1] = u.x; m[5] = u.y; m[9] = u.z
  m[2] = -f.x; m[6] = -f.y; m[10] = -f.z
  m[12] = -(s.x * eye.x + s.y * eye.y + s.z * eye.z)
  m[13] = -(u.x * eye.x + u.y * eye.y + u.z * eye.z)
  m[14] = f.x * eye.x + f.y * eye.y + f.z * eye.z
  m[15] = 1
  return m
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const m = new Float32Array(16)
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      m[c * 4 + r] =
        a[r]! * b[c * 4]! +
        a[4 + r]! * b[c * 4 + 1]! +
        a[8 + r]! * b[c * 4 + 2]! +
        a[12 + r]! * b[c * 4 + 3]!
    }
  }
  return m
}

/** Project a world point to normalised device coordinates. Returns null behind the eye. */
export function project(m: Mat4, p: Vec3): { x: number; y: number; z: number; w: number } | null {
  const x = m[0]! * p.x + m[4]! * p.y + m[8]! * p.z + m[12]!
  const y = m[1]! * p.x + m[5]! * p.y + m[9]! * p.z + m[13]!
  const z = m[2]! * p.x + m[6]! * p.y + m[10]! * p.z + m[14]!
  const w = m[3]! * p.x + m[7]! * p.y + m[11]! * p.z + m[15]!
  if (w <= 1e-6) return null
  return { x: x / w, y: y / w, z: z / w, w }
}
