import type { TrackModel } from './track3d'
import { createKart3, stepKart3, type Kart3 } from './kart3d'
import { aiInput, createAi, rubberBand, type AiState } from './ai'
import { seedRng, type RngState } from './rng'
import { NEUTRAL_INPUT, type InputSnapshot } from './world'
import { add, scale, sub, v3 } from './vec'
import { ANGLE_UNITS, cos, sin, wrapAngle } from './trig'
import { TUNING } from './tuning'
import { buildPickups, ITEM_RULES, stepItems, useItem, type ItemKind, type Pickup, type Projectile } from './items'

export type RacePhase = 'countdown' | 'racing' | 'finished'

/**
 * Engine classes, as every Mario Kart has had. They change the whole character
 * of a course: 150cc turns a comfortable sweeper into a corner you have to
 * respect, and 200cc means braking finally matters.
 */
export const ENGINE_CLASSES = [
  { cc: 50, label: '50CC', speed: 0.78, aiSkill: 0.6 },
  { cc: 100, label: '100CC', speed: 0.9, aiSkill: 0.75 },
  { cc: 150, label: '150CC', speed: 1.0, aiSkill: 0.88 },
  { cc: 200, label: '200CC', speed: 1.18, aiSkill: 0.96 },
] as const

export type EngineClass = (typeof ENGINE_CLASSES)[number]

export const COUNTDOWN_TICKS = 210
/** Holding the throttle inside this window before GO earns a rocket start. */
export const ROCKET_WINDOW: [number, number] = [26, 2]
export const ROCKET_BOOST = 0.55

export type Racer = Kart3 & {
  index: number
  isPlayer: boolean
  /** signed distance travelled along the track: laps * length + s */
  totalDistance: number
  previousS: number
  lap: number
  /** completed lap times, in ticks */
  lapTimes: number[]
  /** raceTick the current lap began on */
  lapStartTick: number
  place: number
  /** place last tick, so the HUD can announce a change */
  previousPlace: number
  finished: boolean
  finishTick: number | null
  coins: number
  item: ItemKind | null
  /** ticks left on the item-box slot machine before the item lands */
  itemRollTicks: number
  /** ticks of lost control after a hit */
  spinOut: number
  invincible: number
  shrunk: number
  /** multiplier applied to top speed: rubber banding, coins, star, lightning */
  speedMul: number
  heldAccelAt: number
  ai: AiState | null
}

export type World = {
  tick: number
  /** ticks since GO; negative during the countdown */
  raceTick: number
  rng: RngState
  phase: RacePhase
  countdown: number
  totalLaps: number
  engine: EngineClass
  racers: Racer[]
  boxes: Pickup[]
  coins: Pickup[]
  projectiles: Projectile[]
}

export const GRID_ROWS = 4

/** Starting grid: two abreast, trailing back from the line. */
export function gridPosition(index: number, track: TrackModel): { s: number; lateral: number } {
  const row = Math.floor(index / 2)
  const column = index % 2
  // Rows must be spaced wider than the camera trails behind the player, or the
  // chase camera starts inside the car behind and you see nothing but its rear.
  return {
    s: track.spline.wrap(-(70 + row * 62)),
    lateral: column === 0 ? -26 : 26,
  }
}

export function createRace(
  track: TrackModel,
  seed: number,
  characterIds: string[],
  totalLaps = 3,
  engine: EngineClass = ENGINE_CLASSES[2],
): World {
  const difficulty = engine.aiSkill
  const rng = seedRng(seed)
  const racers: Racer[] = characterIds.map((characterId, index) => {
    const { s, lateral } = gridPosition(index, track)
    const kart = createKart3(track, s, lateral, characterId)
    return {
      ...kart,
      index,
      isPlayer: index === 0,
      totalDistance: 0,
      previousS: kart.sHint,
      lap: 1,
      lapTimes: [],
      lapStartTick: 0,
      place: index + 1,
      previousPlace: index + 1,
      finished: false,
      finishTick: null,
      coins: 0,
      item: null,
      itemRollTicks: 0,
      spinOut: 0,
      invincible: 0,
      shrunk: 0,
      speedMul: 1,
      heldAccelAt: -1,
      ai: index === 0 ? null : createAi(rng, index, difficulty - (index % 3) * 0.08),
    }
  })

  const { boxes, coins } = buildPickups(track)
  return {
    tick: 0,
    raceTick: -COUNTDOWN_TICKS,
    rng,
    phase: 'countdown',
    countdown: COUNTDOWN_TICKS,
    totalLaps,
    engine,
    racers,
    boxes,
    coins,
    projectiles: [],
  }
}

/** Coins raise top speed. Ten of them is worth about 12%. */
/** The fastest completed lap, in ticks, or null if none is complete. */
export function bestLap(racer: Racer): number | null {
  return racer.lapTimes.length ? Math.min(...racer.lapTimes) : null
}

/** True while the leader-relative final lap is in progress for this racer. */
export function isFinalLap(racer: Racer, totalLaps: number): boolean {
  return !racer.finished && racer.lap >= totalLaps
}

export function coinSpeedBonus(coins: number): number {
  return 1 + Math.min(coins, TUNING.coinCap) * TUNING.coinSpeedPerCoin
}

/**
 * Distance travelled this tick, resolved across the start/finish wrap.
 *
 * Comparing raw arc lengths breaks exactly once per lap, and driving backwards
 * must subtract rather than count as a lap, so the delta is taken the short way
 * round and signed.
 */
export function advanceDistance(previousS: number, currentS: number, trackLength: number): number {
  let delta = currentS - previousS
  if (delta > trackLength / 2) delta -= trackLength
  if (delta < -trackLength / 2) delta += trackLength
  return delta
}

export function updatePlaces(racers: Racer[]): void {
  const order = [...racers].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTick ?? 0) - (b.finishTick ?? 0)
    if (a.finished) return -1
    if (b.finished) return 1
    return b.totalDistance - a.totalDistance
  })
  order.forEach((racer, i) => {
    racer.place = i + 1
  })
}

/**
 * Slipstream: tucking into the hole another kart punches in the air.
 *
 * Without it, a kart that falls behind on a straight can never come back on
 * one, and every modern Mario Kart gives you that route. It has to be directional
 * — sitting beside someone is not drafting — so it requires being BEHIND them
 * and pointing the same way.
 */
export function stepSlipstream(racers: Racer[]): void {
  for (const racer of racers) {
    if (racer.respawn.active || racer.spinOut > 0) {
      racer.draftCharge = 0
      continue
    }

    const forwardX = cos(racer.heading)
    const forwardZ = sin(racer.heading)
    let drafting = false

    for (const other of racers) {
      if (other.index === racer.index || other.respawn.active) continue
      const dx = other.pos.x - racer.pos.x
      const dz = other.pos.z - racer.pos.z
      const distance = Math.hypot(dx, dz)
      if (distance < 6 || distance > TUNING.draftRange) continue

      // Ahead of us, and we are pointing at them.
      const ahead = (dx * forwardX + dz * forwardZ) / distance
      if (ahead < TUNING.draftAngle) continue

      // Facing the same way, so this is a tow rather than a head-on pass.
      const aligned = cos(racer.heading) * cos(other.heading) + sin(racer.heading) * sin(other.heading)
      if (aligned < 0.55) continue

      drafting = true
      break
    }

    if (!drafting) {
      racer.draftCharge = Math.max(0, racer.draftCharge - 2)
      continue
    }

    racer.draftCharge++
    if (racer.draftCharge >= TUNING.draftChargeTicks) {
      racer.boost = Math.max(racer.boost, TUNING.draftImpulse)
      racer.boostDecay = TUNING.boostDecayTicks
      racer.draftCharge = 0
    }
  }
}

export const KART_RADIUS = 9
const BUMP_SPEED_LOSS = 0.14

/**
 * Pushes overlapping karts apart, weighted by mass.
 *
 * Weight has to mean something beyond a number on a select screen, and this is
 * where it pays: a heavy kart barely moves when a light one hits it, and shoves
 * the light one clear. Both lose a little speed, so ramming is never free.
 */
export function resolveCollisions(racers: Racer[]): void {
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i]!
      const b = racers[j]!
      if (a.respawn.active || b.respawn.active) continue

      const between = sub(b.pos, a.pos)
      const distance = Math.hypot(between.x, between.y, between.z)
      const overlap = KART_RADIUS * 2 - distance
      if (overlap <= 0 || distance < 1e-6) continue

      const normal = scale(between, 1 / distance)
      const total = a.stats.weight + b.stats.weight
      // Each kart yields in proportion to the OTHER's weight.
      a.pos = add(a.pos, scale(normal, -overlap * (b.stats.weight / total)))
      b.pos = add(b.pos, scale(normal, overlap * (a.stats.weight / total)))

      const lighter = a.stats.weight <= b.stats.weight ? a : b
      const heavier = lighter === a ? b : a
      lighter.speed *= 1 - BUMP_SPEED_LOSS
      heavier.speed *= 1 - BUMP_SPEED_LOSS * 0.35
      void v3
    }
  }
}

const SPIN_TURNS = 2

/**
 * How far to turn this tick of a spin-out, in whole angle units.
 *
 * Taken as the difference of a rounded running total, so the steps add up to
 * exactly SPIN_TURNS and the kart comes out facing the way it went in.
 */
export function spinStep(ticksLeft: number): number {
  const total = SPIN_TURNS * ANGLE_UNITS
  const turned = (left: number) => Math.round((total * (ITEM_RULES.spinOutTicks - left)) / ITEM_RULES.spinOutTicks)
  return turned(ticksLeft - 1) - turned(ticksLeft)
}

export function advanceRace(
  world: World,
  playerInput: InputSnapshot,
  track: TrackModel,
): void {
  world.tick++

  if (world.phase === 'countdown') {
    world.countdown--
    world.raceTick++
    // Remember when the player last squeezed the throttle, for the rocket start.
    if (playerInput.accel) {
      const racer = world.racers.find((r) => r.isPlayer)
      if (racer) racer.heldAccelAt = world.countdown
    }
    if (world.countdown <= 0) {
      world.phase = 'racing'
      for (const racer of world.racers) {
        if (!racer.isPlayer) continue
        const held = racer.heldAccelAt
        if (held >= ROCKET_WINDOW[1] && held <= ROCKET_WINDOW[0]) racer.boost = ROCKET_BOOST
      }
    }
    return
  }

  world.raceTick++
  const leader = Math.max(...world.racers.map((r) => r.totalDistance))

  for (const racer of world.racers) {
    if (racer.finished) {
      // Finished karts keep driving so the pack does not freeze mid-track.
      if (racer.ai) stepKart3(racer, aiInput(racer, racer.ai, track, world.rng), track, racer.speedMul)
      continue
    }

    let input: InputSnapshot
    if (racer.spinOut > 0) {
      racer.facing = wrapAngle(racer.facing + spinStep(racer.spinOut))
      racer.spinOut--
      input = { ...NEUTRAL_INPUT }
    } else if (racer.ai) {
      input = aiInput(racer, racer.ai, track, world.rng)
    } else {
      input = playerInput
    }

    const band = racer.ai ? rubberBand(leader - racer.totalDistance, true) : 1
    const shrink = racer.shrunk > 0 ? 0.72 : 1
    const star = racer.invincible > 0 ? 1.12 : 1
    racer.speedMul = band * shrink * star * coinSpeedBonus(racer.coins) * world.engine.speed

    // Bots fire the moment they hold something; the player fires on the button.
    if (input.item && racer.item) useItem(world, racer, track)

    stepKart3(racer, input, track, racer.speedMul)

    if (racer.invincible > 0) racer.invincible--
    if (racer.shrunk > 0) racer.shrunk--

    const delta = advanceDistance(racer.previousS, racer.sHint, track.length)
    racer.previousS = racer.sHint
    racer.totalDistance += delta

    const lap = Math.max(1, Math.floor(racer.totalDistance / track.length) + 1)
    if (lap > racer.lap) {
      // Timed from crossing to crossing rather than from the start, so a lap
      // time means the same thing on lap one as on lap three.
      racer.lapTimes.push(world.raceTick - racer.lapStartTick)
      racer.lapStartTick = world.raceTick
    }
    racer.lap = lap

    if (racer.totalDistance >= world.totalLaps * track.length) {
      racer.finished = true
      racer.finishTick = world.raceTick
      racer.lap = world.totalLaps
    }
  }

  stepSlipstream(world.racers)
  resolveCollisions(world.racers)
  for (const racer of world.racers) racer.previousPlace = racer.place
  updatePlaces(world.racers)
  stepItems(world, track)
  if (world.racers.every((r) => r.finished)) world.phase = 'finished'
}
