import { seedRng, type RngState } from './rng'

export type Vec2 = { x: number; y: number }

export type InputSnapshot = {
  steer: -1 | 0 | 1
  accel: boolean
  brake: boolean
  hop: boolean
  item: boolean
}

export const NEUTRAL_INPUT: InputSnapshot = {
  steer: 0,
  accel: false,
  brake: false,
  hop: false,
  item: false,
}

export type DriftPhase = 'grounded' | 'hop' | 'drift' | 'boost'

export type DriftState = {
  phase: DriftPhase
  /** ticks elapsed inside the current phase */
  timer: number
  /** -1 left, +1 right, 0 while grounded */
  direction: -1 | 0 | 1
  /** mini-turbo charge, in ticks */
  charge: number
  /** previous tick's hop button, so a hop fires on press rather than every tick */
  hopWasDown: boolean
}

export type RespawnState = { active: boolean; timer: number }

export type Kart = {
  characterId: string
  pos: Vec2
  /** direction the kart body points, in trig units */
  facing: number
  /** direction the kart actually travels; differs from facing only while drifting */
  heading: number
  speed: number
  /** transient hop height. Never enters the Mode-7 projection. */
  hopHeight: number
  /** 0..1, ramps while steer is held; restores analog nuance from quantized input */
  steerAuthority: number
  boost: number
  drift: DriftState
  respawn: RespawnState
}

export type KartSpawn = { pos: Vec2; facing: number; characterId: string }

export type World = {
  tick: number
  rng: RngState
  karts: Kart[]
}

export function createWorld(seed: number, spawns: KartSpawn[]): World {
  return {
    tick: 0,
    rng: seedRng(seed),
    karts: spawns.map((s) => ({
      characterId: s.characterId,
      pos: { x: s.pos.x, y: s.pos.y },
      facing: s.facing,
      heading: s.facing,
      speed: 0,
      hopHeight: 0,
      steerAuthority: 0,
      boost: 0,
      drift: { phase: 'grounded', timer: 0, direction: 0, charge: 0, hopWasDown: false },
      respawn: { active: false, timer: 0 },
    })),
  }
}
