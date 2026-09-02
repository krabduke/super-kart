import { Spline, type ControlPoint } from './spline'
import { featureAt, type FeatureKind, type TrackFeature } from './features'
import { add, cross, dot, normalise, rotateAbout, scale, sub, v3, type Vec3 } from './vec'

export type TrackFrame = {
  /** arc length this frame was taken at */
  s: number
  /** centreline position */
  pos: Vec3
  /** unit vector along the direction of travel */
  forward: Vec3
  /** unit vector across the road, banked; +right is the outside of a left turn */
  right: Vec3
  /** unit surface normal, banked */
  up: Vec3
  halfWidth: number
}

/** road: full grip. shoulder: the verge — slow, but survivable. void: a fall. */
export type SurfaceZone = 'road' | 'shoulder' | 'void'

export type SurfaceQuery = {
  s: number
  /** signed distance from the centreline along `right` */
  lateral: number
  /** the point on the road surface directly under/over the query position */
  surface: Vec3
  /** how far the query position is ABOVE the road surface, along the surface normal */
  altitude: number
  frame: TrackFrame
  onRoad: boolean
  zone: SurfaceZone
}

const WORLD_UP = v3(0, 1, 0)

const FRAME_STEP = 2

export class TrackModel {
  readonly spline: Spline
  /**
   * Width of the verge beyond the road edge.
   *
   * Without it the only thing off the road is a fall, which makes every small
   * mistake terminal. A shoulder is what lets a bad line cost you a second
   * rather than the race.
   */
  readonly shoulderWidth: number
  /** Frames precomputed at FRAME_STEP intervals; frameAt() interpolates these. */
  private readonly table: TrackFrame[]

  readonly features: TrackFeature[]

  constructor(controlPoints: ControlPoint[], shoulderWidth = 24, features: TrackFeature[] = []) {
    this.shoulderWidth = shoulderWidth
    this.features = features
    this.spline = new Spline(controlPoints)

    // Precomputing the frames does two jobs. It takes the spline evaluation and
    // the banking rotation off the per-tick path, where nearestS() alone would
    // otherwise trigger a hundred-odd of them per kart per tick. And it moves
    // every Math.sin/cos call to load time, so a difference between two JS
    // engines' trig cannot desync a replay mid-race.
    const count = Math.ceil(this.spline.totalLength / FRAME_STEP)
    this.table = Array.from({ length: count }, (_, i) => this.computeFrame(i * FRAME_STEP))
  }

  get length(): number {
    return this.spline.totalLength
  }

  /**
   * A right-handed frame on the road at arc length `s`, with banking applied.
   *
   * The frame is built from the world up rather than carried along the spline.
   * A carried (parallel-transport) frame accumulates roll through a long
   * circuit and eventually has the track subtly upside down; deriving it fresh
   * each time keeps "up" meaning up, and banking stays an explicit, authored
   * value rather than an emergent accident.
   */
  frameAt(s: number): TrackFrame {
    const wrapped = this.spline.wrap(s)
    const f = wrapped / FRAME_STEP
    const i = Math.floor(f)
    const t = f - i
    const a = this.table[i % this.table.length]!
    const b = this.table[(i + 1) % this.table.length]!
    if (t < 1e-9) return a
    const blend = (x: Vec3, y: Vec3) => normalise(add(scale(x, 1 - t), scale(y, t)))
    const forward = blend(a.forward, b.forward)
    let right = blend(a.right, b.right)
    // Re-orthogonalise: two normalised vectors lerped independently drift out of
    // square, and a non-orthogonal frame skews everything built on it.
    right = normalise(sub(right, scale(forward, dot(right, forward))))
    return {
      s: wrapped,
      pos: add(scale(a.pos, 1 - t), scale(b.pos, t)),
      forward,
      right,
      up: normalise(cross(right, forward)),
      halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * t,
    }
  }

  private computeFrame(s: number): TrackFrame {
    const wrapped = this.spline.wrap(s)
    const pos = this.spline.positionAt(wrapped)
    const forward = this.spline.tangentAt(wrapped)

    let right = cross(forward, WORLD_UP)
    if (dot(right, right) < 1e-6) right = v3(1, 0, 0) // track pointing straight up
    right = normalise(right)

    const bank = this.spline.bankAt(wrapped)
    const bankedRight = rotateAbout(right, forward, bank)
    const up = normalise(cross(bankedRight, forward))

    return {
      s: wrapped,
      pos,
      forward,
      right: bankedRight,
      up,
      halfWidth: this.spline.halfWidthAt(wrapped),
    }
  }

  /** Where is this world position relative to the road? */
  query(pos: Vec3, hint: number | null = null): SurfaceQuery {
    const s = this.spline.nearestS(pos, hint)
    const frame = this.frameAt(s)
    const offset = sub(pos, frame.pos)
    const lateral = dot(offset, frame.right)
    const surface = add(frame.pos, scale(frame.right, lateral))
    const across = Math.abs(lateral)
    const zone: SurfaceZone =
      across <= frame.halfWidth ? 'road'
      : across <= frame.halfWidth + this.shoulderWidth ? 'shoulder'
      : 'void'

    return {
      s,
      lateral,
      surface,
      altitude: dot(sub(pos, surface), frame.up),
      frame,
      onRoad: zone !== 'void',
      zone,
    }
  }

  /** The dash pad, ramp or glide stretch at an arc length, if any. */
  featureAt(s: number, kind?: FeatureKind): TrackFeature | null {
    return featureAt(this.features, s, this.length, kind)
  }

  /** A point on the road: `lateral` across, `height` above the surface. */
  place(s: number, lateral: number, height = 0): Vec3 {
    const f = this.frameAt(s)
    return add(add(f.pos, scale(f.right, lateral)), scale(f.up, height))
  }
}

export type { ControlPoint }
