import type { ControlPoint } from '../sim/spline'
import { v3 } from '../sim/vec'

/**
 * Rainbow Road, as a closed 3D circuit.
 *
 * The XZ shape is a polar curve with two harmonics rather than hand-placed
 * points. That guarantees three things a hand-authored loop does not: it is
 * smooth everywhere (no kinks a spline would overshoot), it never crosses
 * itself (r stays positive, so the shape is star-shaped about the origin), and
 * the corner radii can be checked as a formula instead of by eye.
 *
 * Banking is DERIVED from curvature, not authored. A track that leans into its
 * own corners by construction cannot end up banked the wrong way, which is the
 * single most disorienting bug this kind of geometry can have.
 */
const POINTS = 40
const R_BASE = 520
const Z_SQUASH = 0.9

// Three harmonics, chosen by sweeping the geometry rather than by eye. The
// fifth-order term is what creates genuinely tight corners: without it the
// tightest turn was 237 units and every corner was flat out, which is no
// corner at all. Pushing it further folds the inner edge over itself.
const radiusAt = (a: number) =>
  R_BASE + 120 * Math.sin(2 * a + 0.5) + 40 * Math.sin(3 * a - 0.8) + 35 * Math.sin(5 * a + 2.1)
// Kept deliberately mild: the first pass hit a 47% grade, which is a wall, not
// a hill. This tops out around 18%.
const heightAt = (a: number) =>
  120 + 38 * Math.sin(a + 0.3) + 18 * Math.sin(3 * a + 1.2) + 10 * Math.sin(2 * a - 0.6)

function centreAt(a: number) {
  const r = radiusAt(a)
  return v3(Math.cos(a) * r, heightAt(a), Math.sin(a) * r * Z_SQUASH)
}

/** Signed curvature of the XZ path, from three samples. Positive turns left. */
function curvatureAt(a: number, h = 0.015): number {
  const p0 = centreAt(a - h)
  const p1 = centreAt(a)
  const p2 = centreAt(a + h)
  const ax = p1.x - p0.x, az = p1.z - p0.z
  const bx = p2.x - p1.x, bz = p2.z - p1.z
  const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz)
  if (la < 1e-6 || lb < 1e-6) return 0
  const crossXZ = (ax * bz - az * bx) / (la * lb)
  return crossXZ / ((la + lb) * 0.5)
}

export const RAINBOW_ROAD: ControlPoint[] = Array.from({ length: POINTS }, (_, i) => {
  const a = (i / POINTS) * Math.PI * 2
  const k = curvatureAt(a)
  return {
    pos: centreAt(a),
    // Wider on the fast open sections, tighter through the twisty part.
    halfWidth: 52 + 10 * Math.sin(3 * a + 0.4),
    // Lean into the corner, capped so it never becomes a wall.
    bank: Math.max(-0.38, Math.min(0.38, k * 90)),
  }
})

/** Arc length of the finish line, filled in once the model is built. */
export const START_LINE_S = 0
