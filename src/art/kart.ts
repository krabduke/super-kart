import { renderModel, type Box, type Vec } from './model'
import type { Bitmap } from './png'
import { scaleRgb } from './colour'
import type { KartSpec } from './characters'

export const UNIQUE_DIRECTIONS = 9
export const DIRECTION_BUCKETS = 16
export const SPRITE_SIZE = 64

export const FRAME_NAMES = [
  'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8',
  'hop', 'spin0', 'spin1', 'squash',
]

const TYRE = 0x1c1c24
const RIM = 0x7a8090
const METAL = 0xa8b0c0
const GLASS = 0x7ec8f8
const GLOVE = 0xf4f4f8

const v = (x: number, y: number, z: number): Vec => ({ x, y, z })

/**
 * The kart, as boxes, facing +z.
 *
 * Modelled once and rendered from nine angles rather than drawn nine times.
 * The proportions are what carry it: wide track, low chassis, and a driver who
 * sits high enough to read as a person rather than as cargo.
 */
function kartBoxes(spec: KartSpec): Box[] {
  const body = spec.body
  const trim = spec.trim
  const shirt = spec.shirt
  const skin = spec.driver

  return [
    // wheels — rear pair wider and taller, as on a real kart
    { at: v(-9.4, 3.6, -6.5), size: v(2.6, 3.6, 3.6), colour: TYRE },
    { at: v(9.4, 3.6, -6.5), size: v(2.6, 3.6, 3.6), colour: TYRE },
    { at: v(-8.6, 3.0, 7.6), size: v(2.1, 3.0, 3.0), colour: TYRE },
    { at: v(8.6, 3.0, 7.6), size: v(2.1, 3.0, 3.0), colour: TYRE },
    // hubs, so the wheels are not featureless blocks
    { at: v(-9.4, 3.6, -6.5), size: v(2.9, 1.5, 1.5), colour: RIM },
    { at: v(9.4, 3.6, -6.5), size: v(2.9, 1.5, 1.5), colour: RIM },

    // chassis
    { at: v(0, 4.2, -0.5), size: v(6.8, 2.4, 11), colour: body },
    { at: v(0, 2.4, -0.5), size: v(7.2, 1.0, 10.5), colour: trim },
    // side pods bridging out to the wheels
    { at: v(-7.6, 3.8, -2.0), size: v(1.8, 1.7, 6.5), colour: trim },
    { at: v(7.6, 3.8, -2.0), size: v(1.8, 1.7, 6.5), colour: trim },
    // nose
    { at: v(0, 3.4, 8.4), size: v(4.6, 1.4, 3.6), colour: body },
    { at: v(0, 2.6, 10.6), size: v(5.4, 0.8, 1.4), colour: scaleRgb(body, 1.25) },
    // engine block and exhausts at the back
    { at: v(0, 5.6, -9.4), size: v(4.4, 2.6, 1.8), colour: trim },
    { at: v(-2.6, 7.4, -10.2), size: v(0.7, 0.7, 2.2), colour: METAL },
    { at: v(2.6, 7.4, -10.2), size: v(0.7, 0.7, 2.2), colour: METAL },

    // seat
    { at: v(0, 8.4, -4.6), size: v(3.9, 4.0, 1.1), colour: trim },

    // driver
    { at: v(0, 9.4, -0.8), size: v(3.4, 3.4, 2.4), colour: shirt },
    { at: v(-4.0, 9.8, 1.6), size: v(1.1, 1.1, 3.6), colour: shirt },
    { at: v(4.0, 9.8, 1.6), size: v(1.1, 1.1, 3.6), colour: shirt },
    { at: v(-4.1, 9.2, 4.8), size: v(1.3, 1.3, 1.2), colour: GLOVE },
    { at: v(4.1, 9.2, 4.8), size: v(1.3, 1.3, 1.2), colour: GLOVE },
    // steering wheel
    { at: v(0, 9.6, 5.4), size: v(3.0, 0.5, 0.9), colour: 0x2a2a34 },

    // Head, then a helmet that sits BACK on it. The first version centred the
    // helmet on the head and swallowed it whole, so every racer was faceless.
    { at: v(0, 13.2, -0.6), size: v(2.6, 2.5, 2.5), colour: skin },
    { at: v(0, 15.1, -1.1), size: v(3.0, 2.0, 2.4), colour: body },
    { at: v(0, 14.6, 1.7), size: v(2.9, 0.45, 1.5), colour: scaleRgb(body, 0.65) },
    { at: v(0, 13.3, 1.9), size: v(2.2, 0.9, 0.5), colour: GLASS },
  ]
}

const VIEW = { pitch: -0.32, scale: 2.42, lift: -8.6 }

function frameFor(spec: KartSpec, dirIndex: number): Bitmap {
  return renderModel(kartBoxes(spec), {
    size: SPRITE_SIZE,
    // 0 looks at the back of the kart, 8 looks it in the face.
    yaw: (dirIndex / (UNIQUE_DIRECTIONS - 1)) * Math.PI,
    pitch: VIEW.pitch,
    scale: VIEW.scale,
    lift: VIEW.lift,
  })
}

export function buildKartFrames(spec: KartSpec): Bitmap[] {
  const frames: Bitmap[] = []
  for (let i = 0; i < UNIQUE_DIRECTIONS; i++) frames.push(frameFor(spec, i))

  // Hop: seen from behind with the wheels tucked up under the chassis.
  const hopped = kartBoxes(spec).map((b) =>
    Math.abs(b.at.x) > 8 && b.at.y < 5 ? { ...b, at: v(b.at.x * 0.86, b.at.y + 1.4, b.at.z) } : b,
  )
  frames.push(renderModel(hopped, { size: SPRITE_SIZE, yaw: 0, pitch: VIEW.pitch, scale: VIEW.scale, lift: VIEW.lift }))

  // Spin-out: two frames from a steeper angle, tilted by rolling the model.
  frames.push(frameFor(spec, 3))
  frames.push(frameFor(spec, 6))

  // Squashed flat by a lightning bolt.
  const squashed = kartBoxes(spec).map((b) => ({
    ...b,
    at: v(b.at.x, b.at.y * 0.28, b.at.z),
    size: v(b.size.x * 1.12, Math.max(0.5, b.size.y * 0.28), b.size.z * 1.12),
  }))
  frames.push(renderModel(squashed, { size: SPRITE_SIZE, yaw: 0, pitch: VIEW.pitch, scale: VIEW.scale, lift: VIEW.lift }))

  return frames
}
