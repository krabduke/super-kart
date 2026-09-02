/**
 * A small chip synth: two pulse voices, a triangle, and a noise channel.
 *
 * No sample files. Music is note data and effects are envelopes, which keeps
 * the bundle tiny and the sound honest to the era the visuals are aiming at.
 * Every voice is created on demand and disposed when it ends, so a race does
 * not accumulate oscillators.
 */
export type Waveform = 'pulse' | 'triangle' | 'noise'

export type Voice = {
  stop: (at?: number) => void
  setFrequency: (hz: number, at?: number) => void
  setVolume: (gain: number, at?: number) => void
}

function pulseWave(ctx: AudioContext, duty: number): PeriodicWave {
  // A pulse of a given duty cycle, as a Fourier series. Duty is what separates
  // a hollow chiptune lead from a fat square bass.
  const n = 24
  const real = new Float32Array(n)
  const imag = new Float32Array(n)
  for (let i = 1; i < n; i++) {
    imag[i] = (2 / (i * Math.PI)) * Math.sin(Math.PI * i * duty)
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false })
}

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = ctx.sampleRate * 2
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  let seed = 0x2545f491
  for (let i = 0; i < length; i++) {
    // xorshift rather than Math.random: the same noise every run makes an audio
    // problem reproducible instead of a matter of luck.
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    data[i] = ((seed >>> 0) / 4294967296) * 2 - 1
  }
  return buffer
}

export type Bus = 'music' | 'sfx' | 'engine'

export class ChipSynth {
  readonly ctx: AudioContext
  private readonly master: GainNode
  private readonly buses: Record<Bus, GainNode>
  private readonly waves = new Map<number, PeriodicWave>()
  private noise: AudioBuffer | null = null
  private muted = false

  /**
   * Three buses through a shared tone stage.
   *
   * One bus was the mistake: music, engine and effects all fought for the same
   * headroom, and raw pulse waves straight to the speakers are piercing. A
   * lowpass takes the edge off the square harmonics, a compressor stops an item
   * hit from clipping over the music, and a short delay gives the whole thing
   * somewhere to sit instead of sounding stuck to the glass.
   */
  constructor(ctx?: AudioContext) {
    this.ctx = ctx ?? new AudioContext()
    const ctxRef = this.ctx

    this.master = ctxRef.createGain()
    this.master.gain.value = 0.9

    const tone = ctxRef.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 4200
    tone.Q.value = 0.6

    const shelf = ctxRef.createBiquadFilter()
    shelf.type = 'highshelf'
    shelf.frequency.value = 2600
    shelf.gain.value = -5

    const compressor = ctxRef.createDynamicsCompressor()
    compressor.threshold.value = -18
    compressor.knee.value = 22
    compressor.ratio.value = 4
    compressor.attack.value = 0.004
    compressor.release.value = 0.18

    // WebAudio's compressor has no makeup gain — it only ever attenuates. With
    // a -18dB threshold that alone held the whole mix around -27dB peak, which
    // is why raising the bus gains barely helped. This is the missing half.
    const makeup = ctxRef.createGain()
    makeup.gain.value = 3.0

    const delay = ctxRef.createDelay(0.5)
    delay.delayTime.value = 0.19
    const feedback = ctxRef.createGain()
    feedback.gain.value = 0.24
    const wet = ctxRef.createGain()
    wet.gain.value = 0.16
    const damp = ctxRef.createBiquadFilter()
    damp.type = 'lowpass'
    damp.frequency.value = 2200

    this.master.connect(tone)
    tone.connect(shelf)
    shelf.connect(compressor)
    compressor.connect(makeup)
    makeup.connect(ctxRef.destination)
    shelf.connect(delay)
    delay.connect(damp)
    damp.connect(feedback)
    feedback.connect(delay)
    damp.connect(wet)
    wet.connect(compressor)

    const bus = (gain: number) => {
      const node = ctxRef.createGain()
      node.gain.value = gain
      node.connect(this.master)
      return node
    }
    // Measured by rendering a bar offline: at 0.20/0.30/0.10 the mix peaked at
    // 0.045, roughly -27dB, which is inaudible next to anything else on the
    // machine. These land it near -3dB peak with the compressor catching the
    // rest.
    this.buses = { music: bus(0.62), sfx: bus(0.8), engine: bus(0.3) }
  }

  get currentTime(): number {
    return this.ctx.currentTime
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.02)
  }

  isMuted(): boolean {
    return this.muted
  }

  /** Browsers start audio suspended until a gesture; call this on first input. */
  async resume(): Promise<void> {
    if (this.ctx.state === 'suspended') await this.ctx.resume()
  }

  private wave(duty: number): PeriodicWave {
    const key = Math.round(duty * 100)
    let wave = this.waves.get(key)
    if (!wave) {
      wave = pulseWave(this.ctx, duty)
      this.waves.set(key, wave)
    }
    return wave
  }

  /** A held voice you drive yourself — the engine note. */
  hold(kind: Waveform, hz: number, gain: number, duty = 0.5, bus: Bus = 'engine'): Voice {
    const ctx = this.ctx
    const amp = ctx.createGain()
    amp.gain.value = 0
    amp.connect(this.buses[bus])
    amp.gain.setTargetAtTime(gain, ctx.currentTime, 0.05)

    if (kind === 'noise') {
      if (!this.noise) this.noise = noiseBuffer(ctx)
      const src = ctx.createBufferSource()
      src.buffer = this.noise
      src.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = hz
      filter.Q.value = 1.4
      src.connect(filter).connect(amp)
      src.start()
      return {
        stop: (at = 0) => {
          amp.gain.setTargetAtTime(0, ctx.currentTime + at, 0.03)
          src.stop(ctx.currentTime + at + 0.2)
        },
        setFrequency: (f, at = 0) => filter.frequency.setTargetAtTime(f, ctx.currentTime + at, 0.03),
        setVolume: (g, at = 0) => amp.gain.setTargetAtTime(g, ctx.currentTime + at, 0.04),
      }
    }

    const osc = ctx.createOscillator()
    if (kind === 'triangle') osc.type = 'triangle'
    else osc.setPeriodicWave(this.wave(duty))
    osc.frequency.value = hz
    osc.connect(amp)
    osc.start()
    return {
      stop: (at = 0) => {
        amp.gain.setTargetAtTime(0, ctx.currentTime + at, 0.03)
        osc.stop(ctx.currentTime + at + 0.2)
      },
      setFrequency: (f, at = 0) => osc.frequency.setTargetAtTime(f, ctx.currentTime + at, 0.02),
      setVolume: (g, at = 0) => amp.gain.setTargetAtTime(g, ctx.currentTime + at, 0.04),
    }
  }

  /** A fire-and-forget blip with an envelope. */
  blip(
    kind: Waveform,
    hz: number,
    { duration = 0.12, gain = 0.3, duty = 0.5, sweepTo = 0, when = 0, bus = 'sfx' as Bus } = {},
  ): void {
    const ctx = this.ctx
    const start = ctx.currentTime + when
    const amp = ctx.createGain()
    amp.connect(this.buses[bus])
    amp.gain.setValueAtTime(0.0001, start)
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.012)
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration)

    if (kind === 'noise') {
      if (!this.noise) this.noise = noiseBuffer(ctx)
      const src = ctx.createBufferSource()
      src.buffer = this.noise
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(hz, start)
      if (sweepTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), start + duration)
      filter.Q.value = 1.1
      src.connect(filter).connect(amp)
      src.start(start)
      src.stop(start + duration + 0.05)
      return
    }

    const osc = ctx.createOscillator()
    if (kind === 'triangle') osc.type = 'triangle'
    else osc.setPeriodicWave(this.wave(duty))
    osc.frequency.setValueAtTime(hz, start)
    if (sweepTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, sweepTo), start + duration)
    osc.connect(amp)
    osc.start(start)
    osc.stop(start + duration + 0.05)
  }
}

/** Semitone above A0, as a frequency. */
export function note(semitonesAboveA4: number): number {
  return 440 * Math.pow(2, semitonesAboveA4 / 12)
}
