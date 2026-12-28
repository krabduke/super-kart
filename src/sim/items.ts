import type { TrackModel } from './track3d'
import { nextFloat, type RngState } from './rng'
import { sin } from './trig'
import type { Racer, World } from './race'

export type ItemKind =
  | 'boost' | 'shell' | 'homing' | 'slick' | 'star' | 'bolt' | 'ghost' | 'feather'

export const ITEM_KINDS: ItemKind[] = ['boost', 'shell', 'homing', 'slick', 'star', 'bolt', 'ghost', 'feather']

export const ITEM_RULES = {
  boostImpulse: 0.62,
  starTicks: 380,
  boltTicks: 300,
  ghostTicks: 260,
  featherImpulse: 1.9,
  spinOutTicks: 84,
  spinOutSpeedKeep: 0.32,
  coinsLostOnHit: 3,
  shellSpeed: 2.9,
  shellLife: 460,
  homingSpeed: 3.3,
  homingLife: 420,
  slickLife: 3600,
  hitRadiusS: 22,
  hitRadiusLateral: 20,
  pickupRadiusS: 20,
  pickupRadiusLateral: 18,
  boxRespawnTicks: 240,
  coinRespawnTicks: 420,
  rollTicks: 42,
}

export type Projectile = {
  kind: 'shell' | 'homing' | 'slick'
  owner: number
  /** track-relative, so projectiles follow the road instead of flying off it */
  s: number
  lateral: number
  speed: number
  life: number
}

export type Pickup = { s: number; lateral: number; respawn: number }

/**
 * Item odds by finishing position.
 *
 * The leader gets defensive junk and the back of the field gets the weapons.
 * That asymmetry IS the game's catch-up mechanic — without it a good start
 * decides the race on lap one.
 */
const TABLES: [ItemKind, number][][] = [
  // 1st
  [['slick', 34], ['shell', 30], ['boost', 10], ['ghost', 14], ['feather', 12]],
  // 2nd-3rd
  [['shell', 24], ['slick', 20], ['homing', 20], ['boost', 14], ['ghost', 10], ['feather', 12]],
  // 4th-5th
  [['homing', 24], ['boost', 24], ['shell', 14], ['star', 10], ['slick', 8], ['bolt', 6], ['feather', 14]],
  // 6th and back
  [['boost', 24], ['star', 20], ['bolt', 18], ['homing', 20], ['feather', 18]],
]

export function tableForPlace(place: number): [ItemKind, number][] {
  if (place <= 1) return TABLES[0]!
  if (place <= 3) return TABLES[1]!
  if (place <= 5) return TABLES[2]!
  return TABLES[3]!
}

export function rollItem(place: number, rng: RngState): ItemKind {
  const table = tableForPlace(place)
  const total = table.reduce((a, [, w]) => a + w, 0)
  let roll = nextFloat(rng) * total
  for (const [kind, weight] of table) {
    roll -= weight
    if (roll <= 0) return kind
  }
  return table[table.length - 1]![0]
}

/** Item boxes in rows across the road, and a trail of coins between them. */
export function buildPickups(track: TrackModel): { boxes: Pickup[]; coins: Pickup[] } {
  const boxes: Pickup[] = []
  const coins: Pickup[] = []
  const rows = 5
  const boxRows = 4

  for (let r = 0; r < boxRows; r++) {
    const s = (r / boxRows) * track.length + track.length * 0.12
    const halfWidth = track.frameAt(s).halfWidth
    for (let i = 0; i < rows; i++) {
      boxes.push({ s, lateral: ((i / (rows - 1)) * 2 - 1) * halfWidth * 0.66, respawn: 0 })
    }
  }

  const spacing = 46
  for (let s = 0; s < track.length; s += spacing) {
    const halfWidth = track.frameAt(s).halfWidth
    // Angle units, not radians: sin() here is the lookup table, so the coin
    // line is identical in every browser. A full cycle is 4096 units, and 7.2
    // units per world unit gives about six swings a lap.
    const swing = sin(s * 7.2) * halfWidth * 0.5
    coins.push({ s, lateral: swing, respawn: 0 })
  }

  return { boxes, coins }
}

/** Shortest signed distance between two arc lengths. */
export function arcDelta(a: number, b: number, length: number): number {
  let d = a - b
  if (d > length / 2) d -= length
  if (d < -length / 2) d += length
  return d
}

/** Where across the road a kart is, kept on the road so a shell fired from the verge survives. */
function laneOf(racer: Racer, track: TrackModel): number {
  const { lateral, frame } = track.query(racer.pos, racer.sHint)
  return Math.max(-frame.halfWidth, Math.min(frame.halfWidth, lateral))
}

export function useItem(world: World, racer: Racer, track: TrackModel): void {
  const kind = racer.item
  if (!kind) return
  racer.item = null

  switch (kind) {
    case 'boost':
      racer.boost = Math.max(racer.boost, ITEM_RULES.boostImpulse)
      break
    case 'feather':
      if (racer.grounded) {
        racer.vertical = ITEM_RULES.featherImpulse
        racer.grounded = false
      }
      break
    case 'star':
      racer.invincible = ITEM_RULES.starTicks
      break
    case 'bolt':
      for (const other of world.racers) {
        if (other.index === racer.index || other.invincible > 0) continue
        other.shrunk = ITEM_RULES.boltTicks
        other.speed *= 0.55
        other.coins = Math.max(0, other.coins - 1)
      }
      break
    case 'ghost': {
      // Steal from whoever is directly ahead.
      const ahead = world.racers.find((r) => r.place === racer.place - 1)
      if (ahead?.item) {
        racer.item = ahead.item
        ahead.item = null
      }
      break
    }
    case 'shell':
      world.projectiles.push({
        kind: 'shell', owner: racer.index, s: racer.sHint + 18,
        lateral: laneOf(racer, track), speed: ITEM_RULES.shellSpeed, life: ITEM_RULES.shellLife,
      })
      break
    case 'homing':
      world.projectiles.push({
        kind: 'homing', owner: racer.index, s: racer.sHint + 18,
        lateral: laneOf(racer, track), speed: ITEM_RULES.homingSpeed, life: ITEM_RULES.homingLife,
      })
      break
    case 'slick':
      world.projectiles.push({
        kind: 'slick', owner: racer.index, s: track.spline.wrap(racer.sHint - 26),
        lateral: laneOf(racer, track), speed: 0, life: ITEM_RULES.slickLife,
      })
      break
  }
}

export function hitRacer(racer: Racer, world: World): void {
  if (racer.invincible > 0) return
  racer.spinOut = ITEM_RULES.spinOutTicks
  racer.speed *= ITEM_RULES.spinOutSpeedKeep
  racer.boost = 0
  racer.coins = Math.max(0, racer.coins - ITEM_RULES.coinsLostOnHit)
  racer.drift.phase = 'grounded'
  racer.drift.charge = 0
  void world
}

export function stepItems(world: World, track: TrackModel): void {
  const L = track.length

  // --- pickups ---
  for (const box of world.boxes) {
    if (box.respawn > 0) {
      box.respawn--
      continue
    }
    for (const racer of world.racers) {
      if (racer.item || racer.itemRollTicks > 0) continue
      if (Math.abs(arcDelta(racer.sHint, box.s, L)) > ITEM_RULES.pickupRadiusS) continue
      const frame = track.frameAt(racer.sHint)
      const lateral =
        (racer.pos.x - frame.pos.x) * frame.right.x +
        (racer.pos.y - frame.pos.y) * frame.right.y +
        (racer.pos.z - frame.pos.z) * frame.right.z
      if (Math.abs(lateral - box.lateral) > ITEM_RULES.pickupRadiusLateral) continue
      racer.itemRollTicks = ITEM_RULES.rollTicks
      box.respawn = ITEM_RULES.boxRespawnTicks
      break
    }
  }

  for (const coin of world.coins) {
    if (coin.respawn > 0) {
      coin.respawn--
      continue
    }
    for (const racer of world.racers) {
      if (Math.abs(arcDelta(racer.sHint, coin.s, L)) > ITEM_RULES.pickupRadiusS) continue
      const frame = track.frameAt(racer.sHint)
      const lateral =
        (racer.pos.x - frame.pos.x) * frame.right.x +
        (racer.pos.y - frame.pos.y) * frame.right.y +
        (racer.pos.z - frame.pos.z) * frame.right.z
      if (Math.abs(lateral - coin.lateral) > ITEM_RULES.pickupRadiusLateral) continue
      racer.coins++
      coin.respawn = ITEM_RULES.coinRespawnTicks
      break
    }
  }

  // --- the item roll finishing ---
  for (const racer of world.racers) {
    if (racer.itemRollTicks > 0) {
      racer.itemRollTicks--
      if (racer.itemRollTicks === 0) racer.item = rollItem(racer.place, world.rng)
    }
  }

  // --- projectiles ---
  for (const p of world.projectiles) {
    p.life--
    if (p.kind !== 'slick') {
      if (p.kind === 'homing') {
        // Follow the road toward the nearest target ahead, rather than flying
        // straight at it — a shell that leaves the track is no threat at all.
        const target = world.racers
          .filter((r) => r.index !== p.owner)
          .map((r) => ({ r, d: arcDelta(r.sHint, p.s, L) }))
          .filter((x) => x.d > 0 && x.d < 900)
          .sort((a, b) => a.d - b.d)[0]
        if (target) {
          const frame = track.frameAt(target.r.sHint)
          const lateral =
            (target.r.pos.x - frame.pos.x) * frame.right.x +
            (target.r.pos.y - frame.pos.y) * frame.right.y +
            (target.r.pos.z - frame.pos.z) * frame.right.z
          p.lateral += Math.max(-1.6, Math.min(1.6, lateral - p.lateral))
        }
      }
      p.s = track.spline.wrap(p.s + p.speed)
      const halfWidth = track.frameAt(p.s).halfWidth
      if (Math.abs(p.lateral) > halfWidth) p.life = 0
    }

    for (const racer of world.racers) {
      if (racer.index === p.owner && p.kind !== 'slick') continue
      if (racer.spinOut > 0 || racer.invincible > 0) continue
      if (Math.abs(arcDelta(racer.sHint, p.s, L)) > ITEM_RULES.hitRadiusS) continue
      const frame = track.frameAt(racer.sHint)
      const lateral =
        (racer.pos.x - frame.pos.x) * frame.right.x +
        (racer.pos.y - frame.pos.y) * frame.right.y +
        (racer.pos.z - frame.pos.z) * frame.right.z
      if (Math.abs(lateral - p.lateral) > ITEM_RULES.hitRadiusLateral) continue
      hitRacer(racer, world)
      p.life = 0
      break
    }
  }

  world.projectiles = world.projectiles.filter((p) => p.life > 0)

  // --- star contact: an invincible kart spins whatever it touches ---
  for (const a of world.racers) {
    if (a.invincible <= 0) continue
    for (const b of world.racers) {
      if (a.index === b.index || b.invincible > 0 || b.spinOut > 0) continue
      if (Math.abs(arcDelta(a.sHint, b.sHint, L)) > 18) continue
      hitRacer(b, world)
    }
  }
}
