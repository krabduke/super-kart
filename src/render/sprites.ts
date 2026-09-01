import { ANGLE_UNITS } from '../sim/trig'

export const DIRECTION_BUCKETS = 16
export const UNIQUE_DIRECTIONS = 9

/**
 * Which sprite frame to draw for a kart, given how it is turned relative to the
 * camera. Sixteen buckets of 22.5 degrees; the nine unique frames span rear
 * (0) through side-on (4) to head-on (8), and the other seven buckets are
 * horizontal mirrors of frames 7 down to 1.
 *
 * Deriving this rather than storing a per-kart frame is what lets the same
 * system draw a rival seen side-on and your own kart leaning into a turn — the
 * chase camera lags your facing, so the lean comes out for free.
 */
export function directionFrame(
  kartFacing: number,
  cameraYaw: number,
): { frame: number; mirror: boolean } {
  const relative = (((kartFacing - cameraYaw) % ANGLE_UNITS) + ANGLE_UNITS) % ANGLE_UNITS
  const bucket = Math.round(relative / (ANGLE_UNITS / DIRECTION_BUCKETS)) % DIRECTION_BUCKETS

  return bucket <= UNIQUE_DIRECTIONS - 1
    ? { frame: bucket, mirror: false }
    : { frame: DIRECTION_BUCKETS - bucket, mirror: true }
}
