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
