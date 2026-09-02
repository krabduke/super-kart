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
  /**
   * Three drift tiers, as modern Mario Kart has: mini, super and ultra.
   * A single threshold makes every corner worth the same; tiers make a long
   * committed drift worth more than two short ones, which is the whole reason
   * to hold a slide through a hairpin.
   */
  miniTurboTicks: 42,
  superTurboTicks: 96,
  ultraTurboTicks: 158,
  boostImpulse: 0.3,
  superBoostImpulse: 0.46,
  ultraBoostImpulse: 0.66,
  boostDecayTicks: 40,
  superBoostDecayTicks: 54,
  ultraBoostDecayTicks: 70,

  /** Slipstream: tucking in behind another kart. */
  draftRange: 78,
  draftAngle: 0.62,
  draftChargeTicks: 66,
  draftImpulse: 0.4,

  /** Tricks off a ramp. */
  trickMinAirTicks: 14,
  trickImpulse: 0.34,

  respawnFallTicks: 36,
  respawnHoldTicks: 54,

  offRoadSpeedMul: 0.55,
  shoulderSpeedMul: 0.56,
  shoulderGrip: 0.72,
  boostPanelImpulse: 0.35,

  coinCap: 10,
  coinSpeedPerCoin: 0.012,
}

export type Tuning = typeof TUNING
