import { NEUTRAL_INPUT, type InputSnapshot } from '../sim/world'

export const DEADZONE = 0.35

/**
 * An analog axis becomes one of three integers before the simulation ever sees
 * it. A float axis would make two machines diverge on the same replay, so the
 * quantization happens once, here, at the boundary.
 */
export function quantizeAxis(v: number, deadzone = DEADZONE): -1 | 0 | 1 {
  if (!Number.isFinite(v)) return 0
  if (v > deadzone) return 1
  if (v < -deadzone) return -1
  return 0
}

const DEFAULT_KEYS = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  accel: 'KeyZ',
  brake: 'KeyX',
  hop: 'ShiftLeft',
  item: 'Space',
}

export class InputDevices {
  private down = new Set<string>()
  private disconnected = false

  constructor(private readonly keys = DEFAULT_KEYS) {}

  attach(target: Window): () => void {
    const onDown = (e: KeyboardEvent) => {
      this.down.add(e.code)
      if (Object.values(this.keys).includes(e.code)) e.preventDefault()
    }
    const onUp = (e: KeyboardEvent) => this.down.delete(e.code)
    const onBlur = () => this.down.clear()
    const onGamepadLost = () => {
      this.disconnected = true
    }

    target.addEventListener('keydown', onDown)
    target.addEventListener('keyup', onUp)
    target.addEventListener('blur', onBlur)
    target.addEventListener('gamepaddisconnected', onGamepadLost)

    return () => {
      target.removeEventListener('keydown', onDown)
      target.removeEventListener('keyup', onUp)
      target.removeEventListener('blur', onBlur)
      target.removeEventListener('gamepaddisconnected', onGamepadLost)
    }
  }

  /** True once a gamepad has vanished mid-race — the caller pauses rather than
   *  leaving a kart driving itself into the void. */
  lostDevice(): boolean {
    return this.disconnected
  }

  acknowledgeLoss(): void {
    this.disconnected = false
  }

  sample(pads: (Gamepad | null)[] = []): InputSnapshot {
    const k = this.keys
    let steer: -1 | 0 | 1 = 0
    if (this.down.has(k.left)) steer = -1
    if (this.down.has(k.right)) steer = steer === -1 ? 0 : 1

    let accel = this.down.has(k.accel)
    let brake = this.down.has(k.brake)
    let hop = this.down.has(k.hop)
    let item = this.down.has(k.item)

    const pad = pads.find((p) => p !== null && p.connected)
    if (pad) {
      const axis = quantizeAxis(pad.axes[0] ?? 0)
      if (axis !== 0) steer = axis
      accel = accel || (pad.buttons[0]?.pressed ?? false)
      brake = brake || (pad.buttons[2]?.pressed ?? false)
      hop = hop || (pad.buttons[5]?.pressed ?? false) || (pad.buttons[4]?.pressed ?? false)
      item = item || (pad.buttons[1]?.pressed ?? false)
    }

    return { ...NEUTRAL_INPUT, steer, accel, brake, hop, item }
  }
}
