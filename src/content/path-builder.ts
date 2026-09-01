import type { ControlPoint } from '../sim/spline'
import { v3, type Vec3 } from '../sim/vec'

export type SegmentOptions = {
  /** height gained over this segment */
  rise?: number
  /** road half-width to ease toward across this segment */
  width?: number
  /** bank in radians, overriding what the corner radius implies */
  bank?: number
}

type Op =
  | { kind: 'straight'; length: number; opts: SegmentOptions }
  | { kind: 'turn'; degrees: number; radius: number; opts: SegmentOptions }

const SPACING = 34

/**
 * Builds a circuit by driving a pen: straights, corners, climbs.
 *
 * The previous generator produced a polar curve — a smooth periodic wobble
 * around a circle. It could not express a straight, a hairpin, or a chicane,
 * which is why every course felt the same: there was nothing to remember,
 * because there were no features to remember.
 */
export class PathBuilder {
  private readonly ops: Op[] = []

  constructor(
    private readonly start: Vec3,
    private readonly startHeadingDegrees: number,
    private readonly startWidth: number,
  ) {}

  straight(length: number, opts: SegmentOptions = {}): this {
    this.ops.push({ kind: 'straight', length, opts })
    return this
  }

  /** An arc of `degrees` (positive turns right) at a given radius. */
  turn(degrees: number, radius: number, opts: SegmentOptions = {}): this {
    this.ops.push({ kind: 'turn', degrees, radius, opts })
    return this
  }

  left(degrees: number, radius: number, opts: SegmentOptions = {}): this {
    return this.turn(-degrees, radius, opts)
  }

  right(degrees: number, radius: number, opts: SegmentOptions = {}): this {
    return this.turn(degrees, radius, opts)
  }

  private replay(lengthDeltas: number[] = []): {
    points: ControlPoint[]
    end: Vec3
    heading: number
    straightDirections: { x: number; z: number }[]
  } {
    let position = { ...this.start }
    let heading = (this.startHeadingDegrees * Math.PI) / 180
    let width = this.startWidth
    const points: ControlPoint[] = [{ pos: { ...position }, halfWidth: width, bank: 0 }]
    const straightDirections: { x: number; z: number }[] = []
    let straightIndex = 0

    for (const op of this.ops) {
      const targetWidth = op.opts.width ?? width
      const fromWidth = width

      if (op.kind === 'straight') {
        straightDirections.push({ x: Math.cos(heading), z: Math.sin(heading) })
        const length = Math.max(SPACING, op.length + (lengthDeltas[straightIndex] ?? 0))
        straightIndex++
        const steps = Math.max(1, Math.round(length / SPACING))
        // Rise scales with the ADJUSTED length. Closing the loop shortens some
        // straights, and holding the rise as a fixed total turned one of them
        // into a 61% cliff — the author meant a gradient, not a step.
        const totalRise = (op.opts.rise ?? 0) * (length / op.length)
        const rise = totalRise / steps
        for (let i = 1; i <= steps; i++) {
          position = v3(
            position.x + Math.cos(heading) * (length / steps),
            position.y + rise,
            position.z + Math.sin(heading) * (length / steps),
          )
          width = fromWidth + (targetWidth - fromWidth) * (i / steps)
          points.push({ pos: { ...position }, halfWidth: width, bank: op.opts.bank ?? 0 })
        }
        continue
      }

      const radians = (op.degrees * Math.PI) / 180
      const steps = Math.max(2, Math.round((Math.abs(radians) * op.radius) / SPACING))
      const rise = (op.opts.rise ?? 0) / steps
      // Bank follows the radius, so a tighter corner leans harder without
      // anyone having to remember to ask for it.
      const bank = op.opts.bank ?? Math.max(-0.42, Math.min(0.42, (Math.sign(op.degrees) * 46) / op.radius))

      for (let i = 1; i <= steps; i++) {
        const step = radians / steps
        const chord = 2 * op.radius * Math.sin(Math.abs(step) / 2)
        heading += step / 2
        position = v3(
          position.x + Math.cos(heading) * chord,
          position.y + rise,
          position.z + Math.sin(heading) * chord,
        )
        heading += step / 2
        width = fromWidth + (targetWidth - fromWidth) * (i / steps)
        points.push({ pos: { ...position }, halfWidth: width, bank })
      }
    }

    return { points, end: position, heading, straightDirections }
  }

  /**
   * Adjusts the straights so the circuit meets its own start.
   *
   * The corners fix every heading, so a straight's DIRECTION never changes when
   * its length does — which makes closure an exact linear problem rather than a
   * hand-tuning exercise. Solving for the minimum-norm change spreads the
   * correction across the straights instead of distorting any one of them.
   */
  closeLoop(): this {
    const first = this.replay()
    const straights = first.straightDirections
    if (straights.length < 2) return this

    const errorX = this.start.x - first.end.x
    const errorZ = this.start.z - first.end.z

    // A is 2 x n of unit directions. Minimum-norm solution of A d = e is
    // d = A^T (A A^T)^-1 e, and A A^T is only 2x2.
    let axx = 0
    let axz = 0
    let azz = 0
    for (const d of straights) {
      axx += d.x * d.x
      axz += d.x * d.z
      azz += d.z * d.z
    }
    const det = axx * azz - axz * axz
    if (Math.abs(det) < 1e-9) return this

    const lx = (azz * errorX - axz * errorZ) / det
    const lz = (-axz * errorX + axx * errorZ) / det
    const deltas = straights.map((d) => d.x * lx + d.z * lz)

    this.solvedDeltas = deltas
    return this
  }

  private solvedDeltas: number[] = []

  closure(): { gap: number; headingErrorDegrees: number } {
    const { end, heading } = this.replay(this.solvedDeltas)
    const gap = Math.hypot(end.x - this.start.x, end.y - this.start.y, end.z - this.start.z)
    let d = (heading - (this.startHeadingDegrees * Math.PI) / 180) % (Math.PI * 2)
    while (d > Math.PI) d -= Math.PI * 2
    while (d < -Math.PI) d += Math.PI * 2
    return { gap, headingErrorDegrees: (d * 180) / Math.PI }
  }

  build(): ControlPoint[] {
    const { points } = this.replay(this.solvedDeltas)

    // Spread any leftover height error around the lap, so the start line does
    // not have a step in it.
    const first = points[0]!
    const last = points[points.length - 1]!
    const dy = last.pos.y - first.pos.y
    if (Math.abs(dy) > 0.01) {
      points.forEach((p, i) => {
        p.pos.y -= dy * (i / (points.length - 1))
      })
    }

    // Drop a final point sitting on top of the first: the spline closes the
    // loop itself, and two coincident controls kink it at the start line.
    const gap = Math.hypot(last.pos.x - first.pos.x, last.pos.z - first.pos.z)
    return gap < SPACING * 0.6 ? points.slice(0, -1) : points
  }
}
