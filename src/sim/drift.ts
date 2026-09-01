import { TUNING } from './tuning'
import { wrapAngle } from './trig'
import type { DriftState, InputSnapshot } from './world'

/**
 * The drift machine only ever touched these five fields. Narrowing the
 * parameter from the whole Kart lets the 3D kart reuse it unchanged, rather
 * than forking a second copy of the mechanic the game lives on.
 */
export type DriftSubject = {
  speed: number
  facing: number
  hopHeight: number
  boost: number
  drift: DriftState
}

/** Height above the plane at t in [0,1] through the hop — a simple arc. */
function hopArc(t: number): number {
  return TUNING.hopPeakHeight * 4 * t * (1 - t)
}

export function stepDrift(kart: DriftSubject, input: InputSnapshot): void {
  const d = kart.drift
  // Rising edge only. Without this, holding the button re-hops the instant you
  // land, and you can never actually enter a drift.
  const hopPressed = input.hop && !d.hopWasDown
  d.hopWasDown = input.hop

  switch (d.phase) {
    case 'grounded': {
      if (hopPressed && kart.speed >= TUNING.driftMinSpeed) {
        d.phase = 'hop'
        d.timer = 0
        d.direction = 0
        d.charge = 0
      }
      break
    }

    case 'hop': {
      d.timer++
      kart.hopHeight = hopArc(Math.min(1, d.timer / TUNING.hopTicks))

      if (d.timer >= TUNING.hopTicks) {
        kart.hopHeight = 0
        // The direction held AT LANDING is the drift direction, and it is final.
        if (input.steer !== 0 && input.hop) {
          d.phase = 'drift'
          d.direction = input.steer
          d.timer = 0
          d.charge = 0
        } else {
          d.phase = 'grounded'
          d.direction = 0
          d.timer = 0
        }
      }
      break
    }

    case 'drift': {
      if (!input.hop) {
        // Release: pay out only if the charge was actually earned.
        if (d.charge >= TUNING.miniTurboTicks) {
          kart.boost = TUNING.boostImpulse
          d.phase = 'boost'
        } else {
          d.phase = 'grounded'
        }
        d.timer = 0
        d.charge = 0
        d.direction = 0
        break
      }

      d.timer++
      d.charge++
      // The body rotates faster than the direction of travel. That gap is the slide.
      kart.facing = wrapAngle(kart.facing + TUNING.driftYawBonus * d.direction)
      break
    }

    case 'boost': {
      if (kart.boost <= 0) {
        d.phase = 'grounded'
        d.timer = 0
      }
      break
    }
  }
}
