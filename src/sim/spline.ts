import { add, dist, lerp3, normalise, scale, sub, v3, type Vec3 } from './vec'

export type ControlPoint = {
  pos: Vec3
  /** road half-width at this point, in world units */
  halfWidth: number
  /** roll about the direction of travel, in radians; positive banks the left edge up */
  bank: number
}

/**
 * Closed Catmull-Rom spline with an arc-length table.
 *
 * Arc-length parameterisation is the point of this class. Every downstream
 * system — lap progress, race position, respawn placement, mesh generation,
 * AI steering — wants "how far along the track am I", not "which spline segment
 * and what local t". Raw spline t is not proportional to distance, so anything
 * built on it drifts wherever control points are unevenly spaced.
 */
export class Spline {
  readonly points: ControlPoint[]
  /** cumulative arc length at each sample */
  private readonly arc: number[] = []
  private readonly samples: Vec3[] = []
  readonly totalLength: number

  constructor(points: ControlPoint[], samplesPerSegment = 48) {
    if (points.length < 4) {
      throw new Error(`spline: a closed Catmull-Rom needs at least 4 control points, got ${points.length}`)
    }
    this.points = points

    let running = 0
    let previous: Vec3 | null = null
    const n = points.length
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < samplesPerSegment; j++) {
        const p = this.rawAt(i + j / samplesPerSegment)
        if (previous) running += dist(previous, p)
        this.arc.push(running)
        this.samples.push(p)
        previous = p
      }
    }
    // close the loop
    running += dist(previous!, this.samples[0]!)
    this.arc.push(running)
    this.samples.push(this.samples[0]!)
    this.totalLength = running
  }

  /** Catmull-Rom evaluated at a raw segment coordinate; u wraps over the loop. */
  private rawAt(u: number): Vec3 {
    const n = this.points.length
    const i = Math.floor(u)
    const t = u - i
    const at = (k: number) => this.points[((k % n) + n) % n]!.pos
    return catmullRom(at(i - 1), at(i), at(i + 1), at(i + 2), t)
  }

  private rawScalar(u: number, pick: (c: ControlPoint) => number): number {
    const n = this.points.length
    const i = Math.floor(u)
    const t = u - i
    const at = (k: number) => pick(this.points[((k % n) + n) % n]!)
    return catmullRomScalar(at(i - 1), at(i), at(i + 1), at(i + 2), t)
  }

  /** Normalise a distance into [0, totalLength). */
  wrap(s: number): number {
    const L = this.totalLength
    return ((s % L) + L) % L
  }

  /** Convert an arc length into the raw segment coordinate, by table lookup. */
  private uAt(s: number): number {
    const target = this.wrap(s)
    let lo = 0
    let hi = this.arc.length - 1
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1
      if (this.arc[mid]! <= target) lo = mid
      else hi = mid
    }
    const a = this.arc[lo]!
    const b = this.arc[hi]!
    const f = b - a < 1e-9 ? 0 : (target - a) / (b - a)
    const perSegment = this.samples.length - 1
    return ((lo + f) / perSegment) * this.points.length
  }

  positionAt(s: number): Vec3 {
    return this.rawAt(this.uAt(s))
  }

  halfWidthAt(s: number): number {
    return this.rawScalar(this.uAt(s), (c) => c.halfWidth)
  }

  bankAt(s: number): number {
    return this.rawScalar(this.uAt(s), (c) => c.bank)
  }

  /** Unit tangent, by central difference in ARC LENGTH so it is evenly scaled. */
  tangentAt(s: number, h = 0.5): Vec3 {
    return normalise(sub(this.positionAt(s + h), this.positionAt(s - h)))
  }

  /**
   * Nearest arc length to a world position.
   *
   * `hint` is not an optimisation, it is a correctness requirement: once the
   * track crosses over itself, two very different arc lengths sit at nearly the
   * same place, and a global search will happily teleport a kart onto the wrong
   * deck. Searching a window around where the kart was last tick is what keeps
   * an overpass working.
   */
  nearestS(p: Vec3, hint: number | null = null, searchRadius = 260): number {
    const coarse = hint === null
      ? this.searchRange(p, 0, this.totalLength, 240)
      : this.searchRange(p, hint - searchRadius, hint + searchRadius, 96)
    return this.searchRange(p, coarse - 8, coarse + 8, 64)
  }

  private searchRange(p: Vec3, from: number, to: number, steps: number): number {
    let best = from
    let bestD = Infinity
    for (let i = 0; i <= steps; i++) {
      const s = from + ((to - from) * i) / steps
      const d = dist(this.positionAt(s), p)
      if (d < bestD) {
        bestD = d
        best = s
      }
    }
    return this.wrap(best)
  }
}

export function catmullRom(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const t2 = t * t
  const t3 = t2 * t
  const a = scale(p1, 2)
  const b = scale(sub(p2, p0), t)
  const c = scale(add(sub(scale(p0, 2), scale(p1, 5)), sub(scale(p2, 4), p3)), t2)
  const d = scale(add(sub(scale(p1, 3), p0), sub(p3, scale(p2, 3))), t3)
  return scale(add(add(a, b), add(c, d)), 0.5)
}

export function catmullRomScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t
  const t3 = t2 * t
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
}

/** Unused re-exports kept out; helpers above are the whole surface. */
export const _internal = { lerp3, v3 }
