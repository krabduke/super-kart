import type { Waypoint } from './respawn'

export type TrackSpawn = { x: number; y: number; facing: number }

export type TrackData = {
  name: string
  laps: number
  size: [number, number]
  scale: number
  spawn: TrackSpawn[]
  waypoints: Waypoint[]
  horizon: { sky: string; fog: string }
}

function field(raw: Record<string, unknown>, key: string): unknown {
  if (!(key in raw) || raw[key] === undefined || raw[key] === null) {
    throw new Error(`track: required field "${key}" is missing`)
  }
  return raw[key]
}

function num(v: unknown, where: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error(`track: ${where} must be a finite number, got ${JSON.stringify(v)}`)
  }
  return v
}

export function parseTrack(raw: unknown): TrackData {
  if (typeof raw !== 'object' || raw === null) throw new Error('track: expected an object')
  const r = raw as Record<string, unknown>

  const laps = num(field(r, 'laps'), 'laps')
  if (laps < 1) throw new Error(`track: laps must be at least 1, got ${laps}`)

  const rawWaypoints = field(r, 'waypoints')
  if (!Array.isArray(rawWaypoints) || rawWaypoints.length < 3) {
    throw new Error(
      `track: waypoints must be an array of at least 3 points to form a circuit, got ` +
        `${Array.isArray(rawWaypoints) ? rawWaypoints.length : typeof rawWaypoints}`,
    )
  }
  const waypoints: Waypoint[] = rawWaypoints.map((w, i) => {
    if (!Array.isArray(w) || w.length !== 3) {
      throw new Error(`track: waypoint at index ${i} must be [x, y, halfWidth]`)
    }
    return {
      x: num(w[0], `waypoint ${i}.x`),
      y: num(w[1], `waypoint ${i}.y`),
      halfWidth: num(w[2], `waypoint ${i}.halfWidth`),
    }
  })

  const rawSpawn = field(r, 'spawn')
  if (!Array.isArray(rawSpawn) || rawSpawn.length === 0) {
    throw new Error('track: spawn must be a non-empty array of [x, y, facing]')
  }
  const spawn: TrackSpawn[] = rawSpawn.map((s, i) => {
    if (!Array.isArray(s) || s.length !== 3) {
      throw new Error(`track: spawn at index ${i} must be [x, y, facing]`)
    }
    return {
      x: num(s[0], `spawn ${i}.x`),
      y: num(s[1], `spawn ${i}.y`),
      facing: num(s[2], `spawn ${i}.facing`),
    }
  })

  const size = field(r, 'size')
  if (!Array.isArray(size) || size.length !== 2) throw new Error('track: size must be [width, height]')

  const horizon = field(r, 'horizon') as Record<string, unknown>
  if (typeof horizon.sky !== 'string' || typeof horizon.fog !== 'string') {
    throw new Error('track: horizon must be { sky: string, fog: string }')
  }

  return {
    name: String(field(r, 'name')),
    laps,
    size: [num(size[0], 'size[0]'), num(size[1], 'size[1]')],
    scale: num(field(r, 'scale'), 'scale'),
    spawn,
    waypoints,
    horizon: { sky: horizon.sky, fog: horizon.fog },
  }
}
