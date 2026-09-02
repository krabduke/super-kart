import { stepDrift, type DriftSubject } from './drift'
import type { TrackModel } from './track3d'
import { FEATURE_RULES } from './features'
import { TUNING } from './tuning'
import { angleFromVector, cos, sin, wrapAngle } from './trig'
import { add, dot, normalise, scale, sub, v3, type Vec3 } from './vec'
import type { DriftState, InputSnapshot, RespawnState } from './world'
import { characterById, type CharacterStats } from '../content/characters'

export const PHYSICS = {
  gravity: 0.085,
  hopImpulse: 1.05,
  /** how far above the road still counts as touching it */
  groundSnap: 2.6,
  /** how far past the edge before you are considered off the track */
  edgeMargin: 2,
  respawnFallTicks: 40,
  respawnHoldTicks: 46,
}

export type Kart3 = DriftSubject & {
  characterId: string
  pos: Vec3
  /** body yaw about world Y, in trig units */
  facing: number
  /** direction of travel; differs from facing only while drifting */
  heading: number
  speed: number
  /** world-space vertical velocity */
  vertical: number
  grounded: boolean
  boost: number
  steerAuthority: number
  hopHeight: number
  drift: DriftState
  respawn: RespawnState
  /** ticks the current boost decays over; a higher drift tier lasts longer */
  boostDecay: number
  /** ticks since leaving the ground, for trick timing */
  airTicks: number
  /** a trick was performed this jump and pays out on landing */
  trickArmed: boolean
  /** ticks spent tucked in behind another kart */
  draftCharge: number
  /** on the verge: slower and looser, but still on the track */
  onShoulder: boolean
  /** ticks of glider left; set by a ramp, spent while airborne */
  glideTicks: number
  /** currently hanging under the glider rather than falling */
  gliding: boolean
  /** last known arc length — the search hint that makes overpasses work */
  sHint: number
  /** total distance travelled along the track, for lap counting */
  progress: number
  stats: CharacterStats
}

export function createKart3(track: TrackModel, s: number, lateral: number, characterId: string): Kart3 {
  const frame = track.frameAt(s)
  const facing = headingFromVector(frame.forward)
  return {
    characterId,
    pos: track.place(s, lateral, 0.5),
    facing,
    heading: facing,
    speed: 0,
    vertical: 0,
    grounded: true,
    boost: 0,
    steerAuthority: 0,
    hopHeight: 0,
    boostDecay: TUNING.boostDecayTicks,
    airTicks: 0,
    trickArmed: false,
    draftCharge: 0,
    onShoulder: false,
    glideTicks: 0,
    gliding: false,
    drift: { phase: 'grounded', timer: 0, direction: 0, charge: 0, hopWasDown: false, tier: 0 },
    respawn: { active: false, timer: 0 },
    sHint: s,
    progress: s,
    stats: characterById(characterId).stats,
  }
}

/** Yaw about Y, in trig units, from a world direction. */
export function headingFromVector(dir: Vec3): number {
  return angleFromVector(dir.x, dir.z)
}

export function steerRateAt(speed: number): number {
  const t = Math.min(1, Math.max(0, speed / TUNING.maxSpeed))
  return TUNING.steerRateLow + (TUNING.steerRateHigh - TUNING.steerRateLow) * t
}

export function stepKart3(
  kart: Kart3,
  input: InputSnapshot,
  track: TrackModel,
  speedMul = 1,
): void {
  if (kart.respawn.active) {
    stepRespawn3(kart, track)
    return
  }

  const before = kart.drift.phase
  const wasGrounded = kart.grounded
  stepDrift(kart, input)

  // Tricks. Pressing hop while genuinely airborne — off a ramp or a crest, not
  // out of a drift hop — arms a trick that pays out on landing. It is what
  // makes a jump worth aiming for rather than something to survive.
  if (!kart.grounded && kart.airTicks >= 3 && input.hop && !kart.trickArmed && kart.drift.phase !== 'hop') {
    kart.trickArmed = true
  }
  // The 2D game faked the hop with a sprite offset. Here it is a real impulse,
  // so a hop taken over a crest actually leaves the road.
  if (before === 'grounded' && kart.drift.phase === 'hop' && kart.grounded) {
    kart.vertical = PHYSICS.hopImpulse
    kart.grounded = false
  }

  // --- longitudinal ---
  const maxSpeed = TUNING.maxSpeed * speedMul * kart.stats.topSpeed * (kart.onShoulder ? TUNING.shoulderSpeedMul : 1)
  if (input.brake) {
    kart.speed = Math.max(0, kart.speed + TUNING.brakeAccel)
  } else if (input.accel) {
    kart.speed += TUNING.accel * kart.stats.accel * Math.max(0, 1 - kart.speed / maxSpeed)
  } else {
    kart.speed *= TUNING.coastFriction
  }
  if (kart.speed > maxSpeed) kart.speed += (maxSpeed - kart.speed) * TUNING.overspeedDecay
  if (kart.speed < 0.0005) kart.speed = 0

  // --- steering ---
  kart.steerAuthority = input.steer === 0
    ? 0
    : Math.min(1, kart.steerAuthority + 1 / TUNING.steerAuthorityRamp)

  if (input.steer !== 0 && kart.speed > 0) {
    // Steering in mid-air is weaker, so a jump is a commitment.
    const airFactor = kart.grounded ? 1 : 0.35
    const grip = kart.onShoulder ? TUNING.shoulderGrip : 1
    const rate = steerRateAt(kart.speed) * kart.stats.handling * grip
    kart.facing = wrapAngle(kart.facing + input.steer * rate * kart.steerAuthority * airFactor)
  }
  if (kart.drift.phase === 'grounded' || kart.drift.phase === 'boost') kart.heading = kart.facing

  // --- move along the surface ---
  const query = track.query(kart.pos, kart.sHint)
  kart.sHint = query.s
  const onShoulder = query.zone === 'shoulder' && kart.grounded

  let forward = v3(cos(kart.heading), 0, sin(kart.heading))
  if (kart.grounded) {
    // Project the heading onto the road plane so climbing a hill does not
    // shorten the distance travelled along it.
    const up = query.frame.up
    forward = normalise(sub(forward, scale(up, dot(forward, up))))
  }
  kart.pos = add(kart.pos, scale(forward, kart.speed + kart.boost))

  // --- track features ---
  if (kart.grounded) {
    const pad = track.featureAt(kart.sHint, 'boost')
    if (pad) {
      kart.boost = Math.max(kart.boost, FEATURE_RULES.boostImpulse)
      kart.boostDecay = TUNING.boostDecayTicks
    }
    const ramp = track.featureAt(kart.sHint, 'ramp')
    if (ramp) {
      kart.vertical = FEATURE_RULES.rampImpulse
      kart.grounded = false
      // The glider is armed by the ramp, not by the glide stretch: you have to
      // have taken the jump to be hanging under one.
      kart.glideTicks = FEATURE_RULES.glideWindowTicks
    }
  }

  // --- gravity and ground contact ---
  // Gliding: fall slowly and keep driving forward, so a long jump crosses the
  // gap instead of stalling halfway over it.
  kart.gliding = !kart.grounded && kart.glideTicks > 0 && track.featureAt(kart.sHint, 'glide') !== null
  if (kart.glideTicks > 0) kart.glideTicks--
  if (kart.gliding) {
    kart.vertical -= PHYSICS.gravity * FEATURE_RULES.glideGravity
    kart.pos = add(kart.pos, scale(forward, FEATURE_RULES.glideDrive))
  } else {
    kart.vertical -= PHYSICS.gravity
  }
  kart.pos = add(kart.pos, v3(0, kart.vertical, 0))

  const after = track.query(kart.pos, kart.sHint)
  kart.sHint = after.s

  if (after.altitude <= PHYSICS.groundSnap && kart.vertical <= 0) {
    kart.pos = add(after.surface, scale(after.frame.up, 0.05))
    kart.vertical = 0
    kart.grounded = true
    // Landing: a trick pays out only if the jump was long enough to be one.
    if (!wasGrounded && kart.trickArmed && kart.airTicks >= TUNING.trickMinAirTicks) {
      kart.boost = Math.max(kart.boost, TUNING.trickImpulse)
      kart.boostDecay = TUNING.boostDecayTicks
    }
    kart.trickArmed = false
    kart.airTicks = 0
    kart.glideTicks = 0
    kart.gliding = false
  } else {
    kart.grounded = false
    kart.airTicks++
  }

  kart.hopHeight = Math.max(0, after.altitude)
  kart.progress = after.s
  kart.onShoulder = after.zone === 'shoulder'

  if (after.zone === 'void') beginRespawn3(kart)

  if (kart.boost > 0) {
    kart.boost = Math.max(0, kart.boost - TUNING.ultraBoostImpulse / kart.boostDecay)
  }
}

export function beginRespawn3(kart: Kart3): void {
  kart.respawn.active = true
  kart.respawn.timer = 0
  kart.speed = 0
  kart.boost = 0
  kart.airTicks = 0
  kart.trickArmed = false
  kart.draftCharge = 0
  kart.glideTicks = 0
  kart.gliding = false
  kart.vertical = 0
  kart.steerAuthority = 0
  kart.drift.phase = 'grounded'
  kart.drift.timer = 0
  kart.drift.charge = 0
  kart.drift.tier = 0
  kart.drift.direction = 0
}

export function stepRespawn3(kart: Kart3, track: TrackModel): void {
  kart.respawn.timer++
  const total = PHYSICS.respawnFallTicks + PHYSICS.respawnHoldTicks

  if (kart.respawn.timer <= PHYSICS.respawnFallTicks) {
    kart.pos = add(kart.pos, v3(0, -1.6, 0)) // keep falling, visibly
    return
  }
  if (kart.respawn.timer >= total) {
    const frame = track.frameAt(kart.sHint)
    kart.pos = track.place(kart.sHint, 0, 1)
    kart.facing = headingFromVector(frame.forward)
    kart.heading = kart.facing
    kart.vertical = 0
    kart.grounded = true
    kart.hopHeight = 0
    kart.respawn.active = false
    kart.respawn.timer = 0
  }
}
