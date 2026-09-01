import { angleFromRadians } from './trig'
import { TUNING } from './tuning'
import type { Kart, Vec2 } from './world'

export type Waypoint = { x: number; y: number; halfWidth: number }

export function nearestWaypointIndex(waypoints: Waypoint[], pos: Vec2): number {
  let best = 0
  let bestDist = Infinity
  for (let i = 0; i < waypoints.length; i++) {
    const w = waypoints[i]!
    const d = (w.x - pos.x) ** 2 + (w.y - pos.y) ** 2
    if (d < bestDist) {
      bestDist = d
      best = i
    }
  }
  return best
}

export function beginRespawn(kart: Kart): void {
  kart.respawn.active = true
  kart.respawn.timer = 0
  kart.speed = 0
  kart.boost = 0
  kart.steerAuthority = 0
  kart.drift.phase = 'grounded'
  kart.drift.timer = 0
  kart.drift.charge = 0
  kart.drift.direction = 0
}

/** Returns true while the kart is still out of the player's control. */
export function stepRespawn(kart: Kart, waypoints: Waypoint[]): boolean {
  if (!kart.respawn.active) return false

  kart.respawn.timer++
  const total = TUNING.respawnFallTicks + TUNING.respawnHoldTicks

  if (kart.respawn.timer <= TUNING.respawnFallTicks) {
    // Falling: sink below the plane. Render reads hopHeight; negative means falling.
    kart.hopHeight = -(kart.respawn.timer / TUNING.respawnFallTicks) * 40
    return true
  }

  if (kart.respawn.timer >= total) {
    if (waypoints.length === 0) {
      // No racing line to return to. Leave the kart where it is rather than
      // throwing — a track with no waypoints is a content bug, and track.ts
      // already rejects it at load; this is only the last line of defence.
      kart.hopHeight = 0
      kart.speed = 0
      kart.respawn.active = false
      kart.respawn.timer = 0
      return false
    }
    // Place on the racing line, facing along it toward the next waypoint.
    const i = nearestWaypointIndex(waypoints, kart.pos)
    const here = waypoints[i]!
    const next = waypoints[(i + 1) % waypoints.length]!
    kart.pos = { x: here.x, y: here.y }
    kart.facing = angleFromRadians(Math.atan2(next.y - here.y, next.x - here.x))
    kart.heading = kart.facing
    kart.hopHeight = 0
    kart.speed = 0
    kart.respawn.active = false
    kart.respawn.timer = 0
    return false
  }

  // Held aloft while the pickup animation plays.
  kart.hopHeight = 24
  return true
}
