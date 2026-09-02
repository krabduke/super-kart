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
  /** you cannot hop off thin air; without this a mid-air hop blocked tricks */
  grounded: boolean
  /** ticks of boost left to decay over; longer for a higher tier */
  boostDecay: number
  drift: DriftState
}

/** Which tier a given charge has reached. */
export function tierFor(charge: number): 0 | 1 | 2 | 3 {
  if (charge >= TUNING.ultraTurboTicks) return 3
  if (charge >= TUNING.superTurboTicks) return 2
  if (charge >= TUNING.miniTurboTicks) return 1
  return 0
}

const TIER_BOOST = [0, TUNING.boostImpulse, TUNING.superBoostImpulse, TUNING.ultraBoostImpulse]
const TIER_DECAY = [
  TUNING.boostDecayTicks, TUNING.boostDecayTicks,
  TUNING.superBoostDecayTicks, TUNING.ultraBoostDecayTicks,
]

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
      if (hopPressed && kart.grounded && kart.speed >= TUNING.driftMinSpeed) {
        d.phase = 'hop'
        d.timer = 0
        d.direction = 0
        d.charge = 0
        d.tier = 0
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
          d.tier = 0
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
        // Release pays out by tier, so a long committed slide beats two short ones.
        const tier = tierFor(d.charge)
        if (tier > 0) {
          kart.boost = Math.max(kart.boost, TIER_BOOST[tier]!)
          kart.boostDecay = TIER_DECAY[tier]!
          d.phase = 'boost'
        } else {
          d.phase = 'grounded'
        }
        d.timer = 0
        d.charge = 0
        d.tier = 0
        d.direction = 0
        break
      }

      d.timer++
      d.charge++
      d.tier = tierFor(d.charge)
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
