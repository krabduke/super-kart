import { describe, it, expect } from 'vitest'
import { TrackModel } from './track3d'
import { RAINBOW_ROAD_POINTS } from '../content/tracks'
import { createKart3, stepKart3 } from './kart3d'
import { stepDrift, tierFor, type DriftSubject } from './drift'
import { TUNING } from './tuning'
import { NEUTRAL_INPUT, type InputSnapshot } from './world'
import { advanceRace, createRace, stepSlipstream, ENGINE_CLASSES, COUNTDOWN_TICKS, type Racer } from './race'
import { CHARACTERS } from '../content/characters'

const track = new TrackModel(RAINBOW_ROAD_POINTS)
const ids = CHARACTERS.map((c) => c.id)
const input = (p: Partial<InputSnapshot> = {}): InputSnapshot => ({ ...NEUTRAL_INPUT, ...p })

const subject = (speed = 1): DriftSubject => ({
  speed, facing: 0, hopHeight: 0, boost: 0, boostDecay: TUNING.boostDecayTicks, grounded: true,
  drift: { phase: 'grounded', timer: 0, direction: 0, charge: 0, hopWasDown: false, tier: 0 },
})

function driftFor(ticks: number): DriftSubject {
  const k = subject()
  for (let t = 0; t < TUNING.hopTicks + 2 + ticks; t++) stepDrift(k, input({ hop: true, steer: 1 }))
  stepDrift(k, input({ steer: 1 }))   // release
  return k
}

describe('drift tiers', () => {
  it('names the tier for a given charge', () => {
    expect(tierFor(0)).toBe(0)
    expect(tierFor(TUNING.miniTurboTicks)).toBe(1)
    expect(tierFor(TUNING.superTurboTicks)).toBe(2)
    expect(tierFor(TUNING.ultraTurboTicks)).toBe(3)
  })

  it('orders the thresholds so each tier is harder than the last', () => {
    expect(TUNING.miniTurboTicks).toBeLessThan(TUNING.superTurboTicks)
    expect(TUNING.superTurboTicks).toBeLessThan(TUNING.ultraTurboTicks)
  })

  it('pays nothing for a drift released too early', () => {
    expect(driftFor(5).boost).toBe(0)
  })

  it('pays more for each tier reached', () => {
    const mini = driftFor(TUNING.miniTurboTicks + 4).boost
    const superT = driftFor(TUNING.superTurboTicks + 4).boost
    const ultra = driftFor(TUNING.ultraTurboTicks + 4).boost
    expect(mini).toBeGreaterThan(0)
    expect(superT).toBeGreaterThan(mini)
    expect(ultra).toBeGreaterThan(superT)
  })

  it('makes a higher tier last longer, not just hit harder', () => {
    expect(driftFor(TUNING.ultraTurboTicks + 4).boostDecay)
      .toBeGreaterThan(driftFor(TUNING.miniTurboTicks + 4).boostDecay)
  })

  it('reports the tier while the drift is still held, so the HUD can show it', () => {
    const k = subject()
    for (let t = 0; t < TUNING.hopTicks + 2 + TUNING.superTurboTicks + 4; t++) {
      stepDrift(k, input({ hop: true, steer: 1 }))
    }
    expect(k.drift.tier).toBe(2)
  })
})

describe('tricks', () => {
  const airborne = () => {
    const k = createKart3(track, 0, 0, 'nova')
    k.speed = 1.2
    k.grounded = false
    k.vertical = 2.2
    k.pos = { ...k.pos, y: k.pos.y + 30 }
    return k
  }

  it('pays a boost for a trick held through a long enough jump', () => {
    const k = airborne()
    for (let t = 0; t < 200 && !k.grounded; t++) stepKart3(k, input({ accel: true, hop: true }), track)
    expect(k.boost).toBeGreaterThan(0)
  })

  it('pays nothing for a trick on a jump too short to be one', () => {
    const k = createKart3(track, 0, 0, 'nova')
    k.speed = 1.2
    k.grounded = false
    k.vertical = 0.2
    for (let t = 0; t < 200 && !k.grounded; t++) stepKart3(k, input({ accel: true, hop: true }), track)
    expect(k.boost).toBe(0)
  })

  it('pays nothing for a jump taken without a trick', () => {
    const k = airborne()
    for (let t = 0; t < 200 && !k.grounded; t++) stepKart3(k, input({ accel: true }), track)
    expect(k.boost).toBe(0)
  })

  it('disarms the trick after landing, so one jump cannot pay twice', () => {
    const k = airborne()
    for (let t = 0; t < 220; t++) stepKart3(k, input({ accel: true, hop: true }), track)
    expect(k.trickArmed).toBe(false)
  })
})

describe('slipstream', () => {
  const pair = (behindAt: { x: number; z: number }, aheadAt: { x: number; z: number }, headings = [0, 0]) => {
    const w = createRace(track, 7, ['nova', 'wisp'], 1)
    const [a, b] = w.racers as [Racer, Racer]
    a.pos = { x: behindAt.x, y: 0, z: behindAt.z }
    b.pos = { x: aheadAt.x, y: 0, z: aheadAt.z }
    a.heading = headings[0]!
    b.heading = headings[1]!
    a.draftCharge = 0
    return { w, a, b }
  }

  it('charges while tucked in behind another kart', () => {
    const { w, a } = pair({ x: 0, z: 0 }, { x: 40, z: 0 })
    stepSlipstream(w.racers)
    expect(a.draftCharge).toBe(1)
  })

  it('pays out a boost once the tow is held long enough', () => {
    const { w, a } = pair({ x: 0, z: 0 }, { x: 40, z: 0 })
    for (let t = 0; t < TUNING.draftChargeTicks; t++) stepSlipstream(w.racers)
    expect(a.boost).toBeGreaterThan(0)
  })

  it('does not draft off a kart that is beside you rather than ahead', () => {
    const { w, a } = pair({ x: 0, z: 0 }, { x: 0, z: 40 })
    stepSlipstream(w.racers)
    expect(a.draftCharge).toBe(0)
  })

  it('does not draft off a kart coming the other way', () => {
    const { w, a } = pair({ x: 0, z: 0 }, { x: 40, z: 0 }, [0, 2048])
    stepSlipstream(w.racers)
    expect(a.draftCharge).toBe(0)
  })

  it('does not draft from too far back', () => {
    const { w, a } = pair({ x: 0, z: 0 }, { x: 400, z: 0 })
    stepSlipstream(w.racers)
    expect(a.draftCharge).toBe(0)
  })

  it('bleeds the charge away when the tow is lost', () => {
    const { w, a, b } = pair({ x: 0, z: 0 }, { x: 40, z: 0 })
    for (let t = 0; t < 30; t++) stepSlipstream(w.racers)
    const held = a.draftCharge
    b.pos = { x: 900, y: 0, z: 0 }
    for (let t = 0; t < 5; t++) stepSlipstream(w.racers)
    expect(a.draftCharge).toBeLessThan(held)
  })
})

describe('engine classes', () => {
  it('offers the four classes in order', () => {
    expect(ENGINE_CLASSES.map((c) => c.cc)).toEqual([50, 100, 150, 200])
    for (let i = 1; i < ENGINE_CLASSES.length; i++) {
      expect(ENGINE_CLASSES[i]!.speed).toBeGreaterThan(ENGINE_CLASSES[i - 1]!.speed)
      expect(ENGINE_CLASSES[i]!.aiSkill).toBeGreaterThan(ENGINE_CLASSES[i - 1]!.aiSkill)
    }
  })

  it('actually reaches a higher top speed in a higher class', () => {
    // Measured as top speed, not distance covered. Holding the throttle flat at
    // 200cc puts you off at the first real corner, so the faster class can and
    // does travel LESS far — which is the point of the class, not a bug.
    const topSpeed = (engine: (typeof ENGINE_CLASSES)[number]) => {
      const w = createRace(track, 3, ids, 1, engine)
      let best = 0
      for (let t = 0; t < COUNTDOWN_TICKS + 60 * 20; t++) {
        advanceRace(w, input({ accel: true }), track)
        best = Math.max(best, w.racers[0]!.speed)
      }
      return best
    }
    expect(topSpeed(ENGINE_CLASSES[3])).toBeGreaterThan(topSpeed(ENGINE_CLASSES[0]) * 1.2)
  }, 40000)

})
