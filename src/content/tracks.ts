import type { ControlPoint } from '../sim/spline'
import { buildCircuit, measureCircuit, type CircuitParams } from './track-builder'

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
}

export type TrackDefinition = {
  id: string
  name: string
  laps: number
  controlPoints: ControlPoint[]
  theme: TrackTheme
}

function circuit(params: CircuitParams): ControlPoint[] {
  return buildCircuit(params)
}

const RAINBOW_ROAD: TrackDefinition = {
  id: 'rainbow-road',
  name: 'RAINBOW ROAD',
  laps: 3,
  controlPoints: circuit({
    points: 40,
    baseRadius: 520,
    zSquash: 0.9,
    radiusHarmonics: [
      { amplitude: 120, frequency: 2, phase: 0.5 },
      { amplitude: 40, frequency: 3, phase: -0.8 },
      { amplitude: 35, frequency: 5, phase: 2.1 },
    ],
    baseHeight: 120,
    heightHarmonics: [
      { amplitude: 38, frequency: 1, phase: 0.3 },
      { amplitude: 18, frequency: 3, phase: 1.2 },
      { amplitude: 10, frequency: 2, phase: -0.6 },
    ],
    halfWidth: 52,
    halfWidthVariation: { amplitude: 10, frequency: 3, phase: 0.4 },
    bankScale: 90,
    maxBank: 0.38,
  }),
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
  },
}

const SUNSET_COAST: TrackDefinition = {
  id: 'sunset-coast',
  name: 'SUNSET COAST',
  laps: 3,
  controlPoints: circuit({
    points: 36,
    baseRadius: 610,
    zSquash: 0.72,
    radiusHarmonics: [
      { amplitude: 150, frequency: 1, phase: 1.1 },
      { amplitude: 70, frequency: 2, phase: 0.2 },
      { amplitude: 26, frequency: 4, phase: -1.4 },
    ],
    baseHeight: 60,
    heightHarmonics: [
      { amplitude: 22, frequency: 1, phase: -0.9 },
      { amplitude: 9, frequency: 2, phase: 0.5 },
    ],
    halfWidth: 62,
    halfWidthVariation: { amplitude: 8, frequency: 2, phase: 1 },
    bankScale: 70,
    maxBank: 0.3,
  }),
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
  },
}

const FROST_PEAKS: TrackDefinition = {
  id: 'frost-peaks',
  name: 'FROST PEAKS',
  laps: 3,
  controlPoints: circuit({
    points: 44,
    baseRadius: 470,
    zSquash: 1,
    radiusHarmonics: [
      { amplitude: 95, frequency: 2, phase: -0.3 },
      { amplitude: 55, frequency: 3, phase: 1.7 },
      { amplitude: 30, frequency: 6, phase: 0.4 },
    ],
    baseHeight: 180,
    // Halved from the first attempt, which measured a 38% gradient — steeper
    // than anything you can drive up, and caught as a number before it was ever
    // rendered.
    heightHarmonics: [
      { amplitude: 34, frequency: 1, phase: 0.9 },
      { amplitude: 16, frequency: 2, phase: -0.4 },
      { amplitude: 8, frequency: 4, phase: 1.9 },
    ],
    halfWidth: 50,
    halfWidthVariation: { amplitude: 9, frequency: 4, phase: -0.5 },
    bankScale: 85,
    maxBank: 0.36,
  }),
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
  },
}

const NEON_GRID: TrackDefinition = {
  id: 'neon-grid',
  name: 'NEON GRID',
  laps: 3,
  controlPoints: circuit({
    points: 48,
    baseRadius: 500,
    zSquash: 0.95,
    // The seventh harmonic at 26 produced a 61-unit corner on a 96-unit road,
    // which inverts the inside edge. Technical, not impossible.
    radiusHarmonics: [
      { amplitude: 74, frequency: 2, phase: 0 },
      { amplitude: 34, frequency: 4, phase: 1.2 },
      { amplitude: 12, frequency: 7, phase: -0.7 },
    ],
    baseHeight: 90,
    heightHarmonics: [
      { amplitude: 26, frequency: 2, phase: 0.2 },
      { amplitude: 12, frequency: 5, phase: 1.5 },
    ],
    halfWidth: 48,
    halfWidthVariation: { amplitude: 7, frequency: 5, phase: 0.9 },
    bankScale: 80,
    maxBank: 0.34,
  }),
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
  },
}

export const TRACKS: TrackDefinition[] = [RAINBOW_ROAD, SUNSET_COAST, FROST_PEAKS, NEON_GRID]

export function trackById(id: string): TrackDefinition {
  const found = TRACKS.find((t) => t.id === id)
  if (!found) throw new Error(`tracks: no track with id "${id}"`)
  return found
}

export { measureCircuit }
