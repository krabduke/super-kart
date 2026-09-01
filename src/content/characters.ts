export type WeightClass = 'light' | 'medium' | 'heavy'

export type CharacterStats = {
  /** multiplier on top speed */
  topSpeed: number
  /** multiplier on acceleration */
  accel: number
  /** multiplier on steering rate */
  handling: number
  /** 0.6 light .. 1.4 heavy; decides who wins a bump */
  weight: number
}

export type Character = {
  id: string
  name: string
  weightClass: WeightClass
  /** kart shell and helmet */
  body: number
  /** darker accent: skirt, seat, engine */
  trim: number
  /** skin */
  driver: number
  /** the driver's shirt, so the character reads separately from the kart */
  shirt: number
  stats: CharacterStats
}

/**
 * Eight racers across three weight classes.
 *
 * The stats trade off deliberately — no character is strictly better than
 * another. A light kart wins the start and the hairpins; a heavy one wins the
 * long straights and every collision.
 */
export const CHARACTERS: Character[] = [
  { id: 'zip', name: 'ZIP', weightClass: 'light', body: 0x38c018, trim: 0x186810, driver: 0xf8d8a8, shirt: 0xf8f8f8,
    stats: { topSpeed: 0.93, accel: 1.22, handling: 1.14, weight: 0.62 } },
  { id: 'blip', name: 'BLIP', weightClass: 'light', body: 0x2058f8, trim: 0x102888, driver: 0xf8d8a8, shirt: 0xffd23d,
    stats: { topSpeed: 0.95, accel: 1.17, handling: 1.12, weight: 0.68 } },
  { id: 'sprocket', name: 'SPROCKET', weightClass: 'light', body: 0xf8d800, trim: 0x986800, driver: 0xc89060, shirt: 0x2e4a8f,
    stats: { topSpeed: 0.96, accel: 1.13, handling: 1.18, weight: 0.72 } },
  { id: 'wisp', name: 'WISP', weightClass: 'medium', body: 0xd038c8, trim: 0x781868, driver: 0xf8d8a8, shirt: 0x2ee6c8,
    stats: { topSpeed: 1.0, accel: 1.03, handling: 1.08, weight: 0.9 } },
  { id: 'nova', name: 'NOVA', weightClass: 'medium', body: 0x18c8c8, trim: 0x086868, driver: 0x906040, shirt: 0xf85a8f,
    stats: { topSpeed: 1.0, accel: 1.0, handling: 1.0, weight: 1.0 } },
  { id: 'cinder', name: 'CINDER', weightClass: 'medium', body: 0xf87800, trim: 0x983800, driver: 0xc89060, shirt: 0x2a2a3a,
    stats: { topSpeed: 1.04, accel: 0.96, handling: 0.98, weight: 1.06 } },
  { id: 'torque', name: 'TORQUE', weightClass: 'heavy', body: 0x6820c8, trim: 0x381068, driver: 0xf8d8a8, shirt: 0x9de84a,
    stats: { topSpeed: 1.08, accel: 0.86, handling: 0.9, weight: 1.28 } },
  { id: 'rhino', name: 'RHINO', weightClass: 'heavy', body: 0xf83820, trim: 0x981010, driver: 0x906040, shirt: 0xf8f0d0,
    stats: { topSpeed: 1.12, accel: 0.8, handling: 0.86, weight: 1.4 } },
]

export const DEFAULT_STATS: CharacterStats = { topSpeed: 1, accel: 1, handling: 1, weight: 1 }

export function characterById(id: string): Character {
  return CHARACTERS.find((c) => c.id === id) ?? { ...CHARACTERS[4]!, id, stats: DEFAULT_STATS }
}
