import type { TrackModel } from './track3d'
import type { Kart3 } from './kart3d'
import { angleDiff, cos, sin } from './trig'
import { headingFromVector, steerRateAt } from './kart3d'
import { NEUTRAL_INPUT, type InputSnapshot } from './world'
import { nextFloat, type RngState } from './rng'

export type AiState = {
  /** preferred offset from the centreline, so the pack does not drive single file */
  lateralBias: number
  /** 0..1; scales lookahead accuracy and how early it brakes */
  skill: number
  /** ticks left of the current steering error, refreshed periodically */
  wobble: number
  wobbleTicks: number
}

/**
 * Fractions of available steering the bot will spend before it lifts.
 *
 * Swept across all four circuits: 0.30 gives zero falls everywhere, while 0.40
 * costs a couple of laps a race and 0.62 is unusable. DRIFT_AT must sit BELOW
 * BRAKE_AT — set the other way round, braking always wins and the bots can
 * never drift at all.
 */
export const BRAKE_AT = 0.3
export const DRIFT_AT = 0.2

export function createAi(rng: RngState, index: number, skill: number): AiState {
  const spread = (index % 4) - 1.5
  return {
    lateralBias: spread * 11 + (nextFloat(rng) - 0.5) * 8,
    skill,
    wobble: 0,
    wobbleTicks: 0,
  }
}

/** How sharply the track turns between two points ahead, in angle units. */
export function curvatureAhead(track: TrackModel, s: number, from: number, to: number): number {
  const a = headingFromVector(track.frameAt(s + from).forward)
  const b = headingFromVector(track.frameAt(s + to).forward)
  return angleDiff(b, a)
}

/**
 * Produces an InputSnapshot, exactly like a controller does.
 *
 * The bots cannot cheat physics because they have no access to it: their output
 * goes through the same stepKart3 the player's does. That also means any bot
 * run is recordable as a ghost, and that tuning the handling tunes it for
 * everyone at once.
 */
export function aiInput(
  kart: Kart3,
  ai: AiState,
  track: TrackModel,
  rng: RngState,
): InputSnapshot {
  // Refresh the steering error occasionally rather than every tick, so a weak
  // bot wanders like a bad driver instead of vibrating.
  ai.wobbleTicks--
  if (ai.wobbleTicks <= 0) {
    ai.wobbleTicks = 24 + Math.floor(nextFloat(rng) * 30)
    ai.wobble = (nextFloat(rng) - 0.5) * (1 - ai.skill) * 10
  }

  // Lookahead shortens in a corner. Aiming far ahead through a tight turn cuts
  // the apex and walks the bot off the inside edge — a fixed lookahead put four
  // falls a lap on the board, and shortening it took that to zero.
  const turnNow = Math.abs(curvatureAhead(track, kart.sHint, 0, 70))
  const tighten = Math.max(0.4, 1 - turnNow / 380)
  const lookahead = (40 + kart.speed * 16) * tighten

  // Edge avoidance. Aiming purely at a racing line lets a bot drift wide and
  // then leave the road entirely; once it is past a safe fraction of the
  // half-width, it abandons its preferred line and heads for the middle.
  const frame = track.frameAt(kart.sHint)
  const lateral =
    (kart.pos.x - frame.pos.x) * frame.right.x +
    (kart.pos.y - frame.pos.y) * frame.right.y +
    (kart.pos.z - frame.pos.z) * frame.right.z
  const safe = frame.halfWidth * 0.6
  const wanted = ai.lateralBias + ai.wobble
  const runningWide = Math.abs(lateral) > safe
  const aimLateral = runningWide ? 0 : Math.max(-safe, Math.min(safe, wanted))
  // Nearly out of road: scrub speed as well as steering back, which is what a
  // driver does and what stops the last stubborn fall a lap.
  const desperate = Math.abs(lateral) > frame.halfWidth * 0.8

  const target = track.place(kart.sHint + lookahead, aimLateral)

  const toTargetX = target.x - kart.pos.x
  const toTargetZ = target.z - kart.pos.z
  const len = Math.hypot(toTargetX, toTargetZ) || 1
  const tx = toTargetX / len
  const tz = toTargetZ / len

  const fx = cos(kart.facing)
  const fz = sin(kart.facing)

  // Cross product decides which way to turn, dot decides whether it is ahead.
  // Doing it this way keeps atan2 off the per-tick path entirely.
  const cross = fx * tz - fz * tx
  const dot = fx * tx + fz * tz

  const deadband = 0.025
  let steer: -1 | 0 | 1 = 0
  if (dot < 0) steer = cross >= 0 ? 1 : -1
  else if (cross > deadband) steer = 1
  else if (cross < -deadband) steer = -1

  // Brake when the corner ahead needs more turn than the kart can produce at
  // this speed. A fixed threshold only ever fits the track it was tuned on —
  // bots calibrated to Rainbow Road's wide corners fell off both tighter
  // circuits. Comparing demand against capacity fits any track.
  const span = 30 + ai.skill * 90
  const turn = Math.abs(curvatureAhead(track, kart.sHint, 25, span))
  const demand = (turn / span) * kart.speed          // angle units needed per tick
  const capacity = steerRateAt(kart.speed)           // angle units available per tick
  const brake = (desperate || demand > capacity * BRAKE_AT) && kart.speed > 0.55

  // Drift through anything sustained enough to be worth the mini-turbo.
  // Airborne, a hop is a trick rather than a drift entry, and there is never a
  // reason not to take one.
  const hop = !kart.grounded
    ? true
    : demand > capacity * DRIFT_AT && kart.speed > 0.75 && !brake

  // Hold an item briefly rather than firing the instant it lands: a shell
  // launched on the same tick it is won never has a target in front of it.
  const fire = nextFloat(rng) < 0.02

  return {
    ...NEUTRAL_INPUT,
    steer,
    accel: !brake,
    brake,
    hop,
    item: fire,
  }
}

/**
 * Rubber banding, as a speed multiplier.
 *
 * Bounded tightly on purpose. Enough to keep a race alive, not enough to read
 * as cheating — a bot that visibly reels you in on a straight is worse than no
 * bot at all.
 */
export function rubberBand(distanceBehindLeader: number, enabled: boolean): number {
  if (!enabled) return 1
  const k = Math.max(-1, Math.min(1, distanceBehindLeader / 700))
  return 1 + k * 0.06
}
