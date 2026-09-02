import type { ControlPoint } from '../sim/spline'
import { measureCircuit } from './track-builder'
import { PathBuilder } from './path-builder'
import { v3 } from '../sim/vec'
import type { TrackFeature } from '../sim/features'

/** Everything the shaders need to make one track look unlike the others. */
export type TrackTheme = {
  /** hue at the left and right edges of the road, 0..1 */
  roadHue: [number, number]
  roadSaturation: number
  roadValue: number
  /** 0 = a full hue sweep across the road, 1 = a flat surface with lane markings */
  roadStyle: 0 | 1
  tileSize: number
  edgeColour: [number, number, number]
  railColour: [number, number, number]
  /** 0 = star fence, 1 = solid barrier */
  railStyle: 0 | 1
  skyTop: [number, number, number]
  skyHorizon: [number, number, number]
  nebula: [number, number, number]
  starDensity: number
  fog: [number, number, number]
  fogStart: number
  fogEnd: number
  /** the verge beyond the road edge */
  shoulderColour: [number, number, number]
  shoulderWidth: number
}

/** Where a feature sits, as a fraction of the lap: the lap length is not known
 *  until the spline is built, so placement is authored relative to it. */
export type FeatureSpec = { kind: TrackFeature['kind']; at: number; length: number; spread?: number }

export type TrackDefinition = {
  id: string
  name: string
  laps: number
  controlPoints: ControlPoint[]
  features: FeatureSpec[]
  theme: TrackTheme
}

export function resolveFeatures(specs: FeatureSpec[], trackLength: number): TrackFeature[] {
  return specs.map((f) => ({
    kind: f.kind,
    s: ((f.at % 1) + 1) % 1 * trackLength,
    length: f.length,
    spread: f.spread,
  }))
}

/**
 * A ramp with the glide stretch it launches you across.
 *
 * The glide starts AT the ramp, not after it. Placed to begin where the ramp
 * ends, a kart is already falling by the time it reaches the glide zone and the
 * glider never opens.
 */
function jump(at: number, glideLength = 320): FeatureSpec[] {
  return [
    { kind: 'ramp', at, length: 34 },
    { kind: 'glide', at, length: glideLength },
  ]
}

/**
 * Layouts are driven like a pen — straights, sweepers, hairpins, chicanes —
 * then closed by solving for the straight lengths. Corners fix every heading,
 * so a straight's direction never changes when its length does, which makes
 * closure exact rather than a matter of hand-tuning.
 */
const layouts: Record<string, () => ControlPoint[]> = {
  // A long start straight, two 90s, a slow left into a hairpin, then a fast
  // sweeper back onto the straight.
  'rainbow-road': () => new PathBuilder(v3(0, 120, 0), 0, 56)
    .straight(560, { rise: 24 })
    .right(90, 200, { rise: 16 })
    .straight(430, { rise: 14 })
    .right(90, 175)
    .straight(300, { rise: -18 })
    .left(55, 135)
    .right(175, 88, { rise: -22, width: 46 })
    .straight(330, { width: 56 })
    .right(60, 205, { rise: 12 })
    .straight(250, { rise: -14 })
    .closeLoop().build(),

  // The fast one: very long straights, wide radii, almost no elevation.
  'sunset-coast': () => new PathBuilder(v3(0, 60, 0), 0, 64)
    .straight(620)
    .right(85, 260, { rise: 15 })
    .straight(480)
    .right(55, 300)
    .straight(260, { rise: -15 })
    .left(45, 200)
    .right(100, 180, { width: 54 })
    .straight(420, { width: 64 })
    .right(90, 230)
    .straight(300)
    .right(75, 210)
    .closeLoop().build(),

  // The climb: steep rises, tight radii, a narrow section over the summit.
  'frost-peaks': () => new PathBuilder(v3(0, 180, 0), 0, 52)
    .straight(300, { rise: 40 })
    .right(110, 120, { rise: 30 })
    .straight(220)
    .left(70, 110, { rise: -20 })
    .right(130, 100, { width: 44 })
    .straight(260, { rise: -40, width: 52 })
    .right(95, 140, { rise: 20 })
    .straight(180)
    .left(55, 120)
    .right(150, 105, { rise: -30 })
    .straight(240)
    .closeLoop().build(),

  // The technical one: two chicanes and no room to relax.
  'neon-grid': () => new PathBuilder(v3(0, 90, 0), 0, 50)
    .straight(420, { rise: 18 })
    .right(90, 130)
    .straight(280, { rise: 12 })
    .left(80, 100, { width: 44 })
    .right(80, 100, { width: 50, rise: -10 })
    .straight(300)
    .right(120, 115, { rise: -14 })
    .left(60, 110)
    .right(100, 125, { rise: 10 })
    .straight(340)
    .right(110, 135, { rise: -16 })
    .straight(240)
    .closeLoop().build(),
}

function circuit(id: string): ControlPoint[] {
  const make = layouts[id]
  if (!make) throw new Error(`tracks: no layout for "${id}"`)
  return make()
}

const RAINBOW_ROAD: TrackDefinition = {
  id: 'rainbow-road',
  name: 'RAINBOW ROAD',
  laps: 3,
  controlPoints: circuit('rainbow-road'),
  features: [
    { kind: 'boost', at: 0.06, length: 70 },
    { kind: 'boost', at: 0.33, length: 60 },
    ...jump(0.62, 300),
    { kind: 'boost', at: 0.86, length: 70 },
  ],
  theme: {
    roadHue: [0.88, 0.14],
    roadSaturation: 0.66,
    roadValue: 1,
    roadStyle: 0,
    tileSize: 17,
    edgeColour: [1, 0.98, 0.9],
    railColour: [1, 0.85, 0.2],
    railStyle: 0,
    skyTop: [0.016, 0.012, 0.075],
    skyHorizon: [0.045, 0.02, 0.13],
    nebula: [0.35, 0.1, 0.5],
    starDensity: 0.972,
    fog: [0.03, 0.02, 0.1],
    fogStart: 900,
    fogEnd: 2600,
    shoulderColour: [0.30, 0.16, 0.46],
    shoulderWidth: 22,
  },
}

const SUNSET_COAST: TrackDefinition = {
  id: 'sunset-coast',
  name: 'SUNSET COAST',
  laps: 3,
  controlPoints: circuit('sunset-coast'),
  features: [
    { kind: 'boost', at: 0.08, length: 90 },
    { kind: 'boost', at: 0.30, length: 90 },
    ...jump(0.55, 360),
    { kind: 'boost', at: 0.78, length: 80 },
  ],
  theme: {
    roadHue: [0.06, 0.02],
    roadSaturation: 0.18,
    roadValue: 0.62,
    roadStyle: 1,
    tileSize: 26,
    edgeColour: [1, 0.94, 0.72],
    railColour: [0.95, 0.55, 0.25],
    railStyle: 1,
    skyTop: [0.09, 0.05, 0.22],
    skyHorizon: [0.95, 0.42, 0.22],
    nebula: [0.9, 0.45, 0.2],
    starDensity: 0.995,
    fog: [0.62, 0.34, 0.26],
    fogStart: 1100,
    fogEnd: 3000,
    shoulderColour: [0.52, 0.40, 0.24],
    shoulderWidth: 30,
  },
}

const FROST_PEAKS: TrackDefinition = {
  id: 'frost-peaks',
  name: 'FROST PEAKS',
  laps: 3,
  controlPoints: circuit('frost-peaks'),
  features: [
    { kind: 'boost', at: 0.12, length: 60 },
    ...jump(0.38, 260),
    { kind: 'boost', at: 0.66, length: 60 },
    { kind: 'boost', at: 0.88, length: 60 },
  ],
  theme: {
    roadHue: [0.55, 0.62],
    roadSaturation: 0.24,
    roadValue: 0.95,
    roadStyle: 1,
    tileSize: 21,
    edgeColour: [0.85, 0.95, 1],
    railColour: [0.6, 0.85, 1],
    railStyle: 1,
    skyTop: [0.05, 0.09, 0.2],
    skyHorizon: [0.42, 0.6, 0.8],
    nebula: [0.4, 0.6, 0.85],
    starDensity: 0.988,
    fog: [0.55, 0.68, 0.82],
    fogStart: 800,
    fogEnd: 2300,
    shoulderColour: [0.62, 0.70, 0.80],
    shoulderWidth: 24,
  },
}

const NEON_GRID: TrackDefinition = {
  id: 'neon-grid',
  name: 'NEON GRID',
  laps: 3,
  controlPoints: circuit('neon-grid'),
  features: [
    { kind: 'boost', at: 0.10, length: 60 },
    { kind: 'boost', at: 0.42, length: 55 },
    ...jump(0.70, 240),
    { kind: 'boost', at: 0.92, length: 55 },
  ],
  theme: {
    roadHue: [0.78, 0.5],
    roadSaturation: 0.5,
    roadValue: 0.78,
    roadStyle: 1,
    tileSize: 14,
    edgeColour: [0.4, 1, 0.95],
    railColour: [1, 0.25, 0.75],
    railStyle: 1,
    skyTop: [0.02, 0.01, 0.06],
    skyHorizon: [0.12, 0.02, 0.2],
    nebula: [0.6, 0.1, 0.7],
    starDensity: 0.982,
    fog: [0.06, 0.01, 0.12],
    fogStart: 700,
    fogEnd: 2100,
    shoulderColour: [0.14, 0.10, 0.26],
    shoulderWidth: 20,
  },
}

export const TRACKS: TrackDefinition[] = [RAINBOW_ROAD, SUNSET_COAST, FROST_PEAKS, NEON_GRID]

/** Convenience for tests and tools that want one concrete circuit. */
export const RAINBOW_ROAD_POINTS = RAINBOW_ROAD.controlPoints

export function trackById(id: string): TrackDefinition {
  const found = TRACKS.find((t) => t.id === id)
  if (!found) throw new Error(`tracks: no track with id "${id}"`)
  return found
}

export { measureCircuit }
