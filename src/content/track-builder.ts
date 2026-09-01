import type { ControlPoint } from '../sim/spline'
import { v3 } from '../sim/vec'

export type Harmonic = { amplitude: number; frequency: number; phase: number }

export type CircuitParams = {
  points: number
  baseRadius: number
  /** squashes the circuit along Z, so it is not a perfect ring */
  zSquash: number
  radiusHarmonics: Harmonic[]
  baseHeight: number
  heightHarmonics: Harmonic[]
  halfWidth: number
  halfWidthVariation: Harmonic
  /** how hard the road leans into its own corners */
  bankScale: number
  maxBank: number
}

const wave = (h: Harmonic, a: number) => h.amplitude * Math.sin(h.frequency * a + h.phase)
const sum = (hs: Harmonic[], a: number) => hs.reduce((acc, h) => acc + wave(h, a), 0)

/**
 * Builds a closed circuit from harmonics rather than hand-placed points.
 *
 * A polar curve with a positive radius is star-shaped about its centre, which
 * means it is smooth everywhere and provably cannot cross itself — and the
 * corner radii and gradients can be checked as numbers before anything is
 * drawn, instead of discovered by driving into them.
 */
export function buildCircuit(p: CircuitParams): ControlPoint[] {
  const radiusAt = (a: number) => p.baseRadius + sum(p.radiusHarmonics, a)
  const heightAt = (a: number) => p.baseHeight + sum(p.heightHarmonics, a)
  const centreAt = (a: number) =>
    v3(Math.cos(a) * radiusAt(a), heightAt(a), Math.sin(a) * radiusAt(a) * p.zSquash)

  const curvatureAt = (a: number, h = 0.015) => {
    const p0 = centreAt(a - h)
    const p1 = centreAt(a)
    const p2 = centreAt(a + h)
    const ax = p1.x - p0.x, az = p1.z - p0.z
    const bx = p2.x - p1.x, bz = p2.z - p1.z
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz)
    if (la < 1e-6 || lb < 1e-6) return 0
    return ((ax * bz - az * bx) / (la * lb)) / ((la + lb) * 0.5)
  }

  return Array.from({ length: p.points }, (_, i) => {
    const a = (i / p.points) * Math.PI * 2
    return {
      pos: centreAt(a),
      halfWidth: p.halfWidth + wave(p.halfWidthVariation, a),
      bank: Math.max(-p.maxBank, Math.min(p.maxBank, curvatureAt(a) * p.bankScale)),
    }
  })
}

export type CircuitStats = {
  length: number
  minRadius: number
  maxGrade: number
  climb: number
  minHalfWidth: number
}

/** Numbers a circuit must satisfy to be drivable, measurable before you drive it. */
export function measureCircuit(points: ControlPoint[], samples = 700): CircuitStats {
  let length = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!.pos
    const b = points[(i + 1) % points.length]!.pos
    length += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  }

  let minRadius = Infinity
  let maxGrade = 0
  let minY = Infinity
  let maxY = -Infinity
  let minHalfWidth = Infinity

  for (let i = 0; i < samples; i++) {
    const j = Math.floor((i / samples) * points.length)
    const a = points[j]!
    const b = points[(j + 1) % points.length]!
    const c = points[(j + 2) % points.length]!
    minHalfWidth = Math.min(minHalfWidth, a.halfWidth)
    minY = Math.min(minY, a.pos.y)
    maxY = Math.max(maxY, a.pos.y)

    const run = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z) || 1
    maxGrade = Math.max(maxGrade, Math.abs(b.pos.y - a.pos.y) / run)

    const h1 = Math.atan2(b.pos.z - a.pos.z, b.pos.x - a.pos.x)
    const h2 = Math.atan2(c.pos.z - b.pos.z, c.pos.x - b.pos.x)
    let d = h2 - h1
    while (d > Math.PI) d -= Math.PI * 2
    while (d < -Math.PI) d += Math.PI * 2
    if (Math.abs(d) > 1e-6) minRadius = Math.min(minRadius, Math.abs(run / d))
  }

  return { length, minRadius, maxGrade, climb: maxY - minY, minHalfWidth }
}
