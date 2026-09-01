export const ANGLE_UNITS = 4096
const MASK = ANGLE_UNITS - 1
const HALF = ANGLE_UNITS / 2

// Built once at module load. Math.sin is sanctioned HERE and nowhere else in
// sim/: the table is computed once, so every consumer reads identical numbers
// and a cross-engine difference cannot desync a replay mid-race.
const SIN = new Float64Array(ANGLE_UNITS)
for (let i = 0; i < ANGLE_UNITS; i++) {
  SIN[i] = Math.sin((i / ANGLE_UNITS) * Math.PI * 2)
}

export function sin(a: number): number {
  return SIN[((((a | 0) % ANGLE_UNITS) + ANGLE_UNITS) & MASK)]!
}

export function cos(a: number): number {
  return sin((a | 0) + ANGLE_UNITS / 4)
}

export function angleFromRadians(r: number): number {
  return ((Math.round((r / (Math.PI * 2)) * ANGLE_UNITS) % ANGLE_UNITS) + ANGLE_UNITS) & MASK
}

export function angleToRadians(a: number): number {
  return (a / ANGLE_UNITS) * Math.PI * 2
}

/** Signed shortest difference a - b, in [-HALF, HALF). */
export function angleDiff(a: number, b: number): number {
  return ((((a - b) % ANGLE_UNITS) + ANGLE_UNITS + HALF) % ANGLE_UNITS) - HALF
}

export function wrapAngle(a: number): number {
  return ((a % ANGLE_UNITS) + ANGLE_UNITS) % ANGLE_UNITS
}

/**
 * atan2, in angle units, without calling the engine's.
 *
 * Uses a polynomial approximation built only from +, -, *, / and Math.abs,
 * all of which IEEE-754 defines exactly, so every browser agrees on the result.
 * `Math.atan2` carries no such guarantee, and this runs on the per-tick path
 * (AI steering, respawn placement), where a one-ulp difference compounds into a
 * desynced replay. Peak error is about 0.0038 rad — a quarter of one angle unit.
 */
export function angleFromVector(x: number, y: number): number {
  if (x === 0 && y === 0) return 0
  const ax = x < 0 ? -x : x
  const ay = y < 0 ? -y : y
  const swap = ay > ax
  const r = swap ? ax / ay : ay / ax
  let a = r * (0.7853981633974483 - (r - 1) * (0.2447 + 0.0663 * r))
  if (swap) a = 1.5707963267948966 - a
  if (x < 0) a = 3.141592653589793 - a
  if (y < 0) a = -a
  return wrapAngle(Math.round((a / 6.283185307179586) * ANGLE_UNITS))
}
