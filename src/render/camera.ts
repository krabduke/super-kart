import { angleDiff, angleToRadians, cos, sin, wrapAngle } from '../sim/trig'
import type { Kart } from '../sim/world'
import type { Mode7Camera } from './projection'

export const CAMERA = {
  // These four are geometry, not taste, and two constraints pin them down.
  //   road width at the kart = 120 * focal / trail        -> 168px of 256
  //   kart's screen row      = horizon + height * focal / trail  -> y 103 of 144
  // Camera height is what controls foreground magnification: too low and the
  // nearest visible ground is only ~20 units away, so the stripes at your
  // bumper are enormous and the track reads as tarmac rather than as a road.
  trailDistance: 60,
  height: 42,
  horizon: 44,
  focal: 84,
  /** fraction of the remaining yaw error closed per tick */
  yawStiffness: 0.16,
  boostFocalPull: 22,
}

export type ChaseState = {
  /** in trig units, so it shares the simulation's angle space */
  yaw: number
  focal: number
}

export function initialChase(kart: Kart): ChaseState {
  return { yaw: kart.facing, focal: CAMERA.focal }
}

/**
 * The camera yaw chases the kart's facing rather than matching it. That lag is
 * what makes a drift visibly swing the view, and it is also what produces the
 * lean on your own kart for free — the sprite frame comes from facing minus
 * camera yaw, which is non-zero exactly while you are turning.
 */
export function stepChase(state: ChaseState, kart: Kart): ChaseState {
  const error = angleDiff(kart.facing, state.yaw)
  const yaw = wrapAngle(state.yaw + error * CAMERA.yawStiffness)

  // Widening the view under boost sells speed and costs nothing in authenticity.
  const target = CAMERA.focal - (kart.boost > 0 ? CAMERA.boostFocalPull : 0)
  const focal = state.focal + (target - state.focal) * 0.1

  return { yaw, focal }
}

export function toMode7Camera(state: ChaseState, kart: Kart): Mode7Camera {
  return {
    pos: {
      x: kart.pos.x - cos(state.yaw) * CAMERA.trailDistance,
      y: kart.pos.y - sin(state.yaw) * CAMERA.trailDistance,
    },
    yaw: angleToRadians(state.yaw),
    height: CAMERA.height,
    horizon: CAMERA.horizon,
    focal: state.focal,
  }
}
