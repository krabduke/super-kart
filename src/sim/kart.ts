import { cos, sin, wrapAngle } from './trig'
import { TUNING } from './tuning'
import { stepDrift } from './drift'
import type { SurfaceProps } from './surface'
import type { InputSnapshot, Kart } from './world'

/** Sharp at a crawl, wide at top speed. Linear between the two. */
export function steerRateAt(speed: number): number {
  const t = Math.min(1, Math.max(0, speed / TUNING.maxSpeed))
  return TUNING.steerRateLow + (TUNING.steerRateHigh - TUNING.steerRateLow) * t
}

export function stepKart(kart: Kart, input: InputSnapshot, surface: SurfaceProps): void {
  const maxSpeed = TUNING.maxSpeed * surface.speedMul

  stepDrift(kart, input)

  // --- longitudinal ---
  // Drag applies only off the throttle. Under power the asymptotic term below
  // is what sets top speed; stacking a per-tick multiplier on top of it would
  // pull the cap far below TUNING.maxSpeed and make that constant a lie.
  if (input.brake) {
    kart.speed = Math.max(0, kart.speed + TUNING.brakeAccel)
  } else if (input.accel) {
    kart.speed += TUNING.accel * Math.max(0, 1 - kart.speed / maxSpeed)
  } else {
    kart.speed *= TUNING.coastFriction
  }
  // Entering rough ground lowers the cap. Ease down to it rather than snapping,
  // which would read as hitting a wall.
  if (kart.speed > maxSpeed) kart.speed += (maxSpeed - kart.speed) * TUNING.overspeedDecay
  if (kart.speed < 0.0005) kart.speed = 0

  if (surface.kind === 'boost') kart.boost = Math.max(kart.boost, TUNING.boostPanelImpulse)

  // --- steering authority ramp ---
  // Quantized input costs us analog nuance; this ramp gives it back, so a tap
  // turns less than a hold without sim/ ever seeing a float axis.
  if (input.steer === 0) {
    kart.steerAuthority = 0
  } else {
    kart.steerAuthority = Math.min(1, kart.steerAuthority + 1 / TUNING.steerAuthorityRamp)
  }

  // --- rotation ---
  if (input.steer !== 0 && kart.speed > 0) {
    const rate = steerRateAt(kart.speed) * surface.gripMul * kart.steerAuthority
    kart.facing = wrapAngle(kart.facing + input.steer * rate)
  }

  // Grounded karts travel where they point. A drifting kart's heading lags
  // behind its facing, and that lag IS the slide.
  if (kart.drift.phase === 'grounded' || kart.drift.phase === 'boost') {
    kart.heading = kart.facing
  }

  // --- translation ---
  const v = kart.speed + kart.boost
  kart.pos.x += cos(kart.heading) * v
  kart.pos.y += sin(kart.heading) * v

  // --- boost decay ---
  if (kart.boost > 0) {
    kart.boost = Math.max(0, kart.boost - TUNING.boostImpulse / TUNING.boostDecayTicks)
  }
}
