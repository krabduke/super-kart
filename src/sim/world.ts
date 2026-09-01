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
