/**
 * Every constant that affects how the game FEELS. Nothing else.
 * Units: world units and ticks (1 tick = 1/60s). Angles in trig units (4096 = full turn).
 */
export const TUNING = {
  accel: 0.0115,
  brakeAccel: -0.026,
  coastFriction: 0.988,
  overspeedDecay: 0.08,
  maxSpeed: 1.7,

  steerRateLow: 9.0,
  steerRateHigh: 3.4,
  steerAuthorityRamp: 6,

  hopTicks: 12,
  hopPeakHeight: 3.2,
  driftYawBonus: 1.85,
  driftMinSpeed: 0.55,
  miniTurboTicks: 45,
  boostImpulse: 0.46,
  boostDecayTicks: 40,

  respawnFallTicks: 36,
  respawnHoldTicks: 54,

  offRoadSpeedMul: 0.55,
  boostPanelImpulse: 0.6,
}

export type Tuning = typeof TUNING
