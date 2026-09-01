/**
 * Every constant that affects how the game FEELS. Nothing else.
 * Units: world units and ticks (1 tick = 1/60s). Angles in trig units (4096 = full turn).
 */
export const TUNING = {
  // Rainbow Road's centreline is ~2144 units round. At 1.2 units/tick that is
  // a ~30 second lap. Acceleration is set so a standing start reaches 95% of
  // top speed in about 2.5s: the asymptotic model needs a = 3 * maxSpeed / t.
  accel: 0.024,
  brakeAccel: -0.032,
  coastFriction: 0.988,
  overspeedDecay: 0.08,
  maxSpeed: 1.2,

  steerRateLow: 9.0,
  steerRateHigh: 3.4,
  steerAuthorityRamp: 6,

  hopTicks: 12,
  hopPeakHeight: 3.2,
  driftYawBonus: 1.85,
  driftMinSpeed: 0.5,
  miniTurboTicks: 45,
  boostImpulse: 0.3,
  boostDecayTicks: 40,

  respawnFallTicks: 36,
  respawnHoldTicks: 54,

  offRoadSpeedMul: 0.55,
  boostPanelImpulse: 0.35,

  coinCap: 10,
  coinSpeedPerCoin: 0.012,
}

export type Tuning = typeof TUNING
