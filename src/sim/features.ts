/**
 * Things placed along the track by arc length: dash panels, jump ramps and
 * glider stretches.
 *
 * Kept as a sorted list rather than baked into the surface, because physics
 * wants to ask "what am I on" at an exact arc length while the renderer wants
 * to paint a band — and those are different questions about the same data.
 */
export type FeatureKind = 'boost' | 'ramp' | 'glide'

export type TrackFeature = {
  kind: FeatureKind
  /** arc length where the feature starts */
  s: number
  /** how far along the track it runs */
  length: number
  /** how far across the road it covers, as a fraction of half-width */
  spread?: number
}

export const FEATURE_RULES = {
  boostImpulse: 0.52,
  rampImpulse: 2.35,
  /** gravity is scaled by this while gliding */
  glideGravity: 0.22,
  /** forward push while gliding, so a glide carries you rather than stalling */
  glideDrive: 0.06,
  /** a glide stays available this long after leaving the ramp */
  glideWindowTicks: 220,
}

/** The feature covering an arc length, or null. Wraps across the start line. */
export function featureAt(
  features: TrackFeature[],
  s: number,
  trackLength: number,
  kind?: FeatureKind,
): TrackFeature | null {
  for (const feature of features) {
    if (kind && feature.kind !== kind) continue
    let delta = s - feature.s
    if (delta < -trackLength / 2) delta += trackLength
    if (delta > trackLength / 2) delta -= trackLength
    if (delta >= 0 && delta <= feature.length) return feature
  }
  return null
}

/** How far into a feature an arc length sits, 0..1. */
export function featureProgress(feature: TrackFeature, s: number, trackLength: number): number {
  let delta = s - feature.s
  if (delta < -trackLength / 2) delta += trackLength
  if (delta > trackLength / 2) delta -= trackLength
  return Math.max(0, Math.min(1, delta / feature.length))
}

/**
 * Packs the features into a strip the shader can sample by arc length.
 *
 * One byte per slot: the feature id in red, how far through it in green. A
 * uniform array would cap how many features a course may have; a strip does not.
 */
export const STRIP_WIDTH = 1024

export function buildFeatureStrip(features: TrackFeature[], trackLength: number): Uint8Array {
  const data = new Uint8Array(STRIP_WIDTH * 4)
  const ids: Record<FeatureKind, number> = { boost: 1, ramp: 2, glide: 3 }

  for (let i = 0; i < STRIP_WIDTH; i++) {
    const s = (i / STRIP_WIDTH) * trackLength
    const feature = featureAt(features, s, trackLength)
    const o = i * 4
    data[o] = feature ? ids[feature.kind] * 60 : 0
    data[o + 1] = feature ? Math.round(featureProgress(feature, s, trackLength) * 255) : 0
    data[o + 2] = feature ? Math.round((feature.spread ?? 1) * 255) : 0
    data[o + 3] = 255
  }
  return data
}
