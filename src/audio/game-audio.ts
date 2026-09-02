import { ChipSynth, note, type Voice } from './chip'
import type { World, Racer } from '../sim/race'

export type MusicTheme = {
  bpm: number
  /** key root, in semitones from A4 */
  root: number
  /** one chord per bar, as semitone offsets from the root */
  chords: number[][]
  /** four bars of eighth notes, semitones from the root; -99 is a rest */
  melody: number[]
  /** one character per eighth: K kick, S snare, H hat, . rest */
  drums: string
  /** pulse duty for the lead voice */
  duty: number
}

const MINOR = { i: [0, 3, 7], VI: [8, 12, 15], III: [3, 7, 10], VII: [10, 14, 17] }
const MAJOR = { I: [0, 4, 7], V: [7, 11, 14], vi: [9, 12, 16], IV: [5, 9, 12] }

/**
 * Each course gets a progression and a melody that resolves onto it.
 *
 * The first version had no harmony at all — the "melodies" were arbitrary runs
 * up a scale, which is why it grated. A melody only sounds like music when the
 * notes under it agree, so the chords come first and the tune is written against
 * them.
 */
export const THEMES: Record<string, MusicTheme> = {
  'rainbow-road': {
    bpm: 150,
    root: 0, // A minor
    chords: [MINOR.i, MINOR.VI, MINOR.III, MINOR.VII],
    melody: [
      12, 15, 19, 15, 12, -99, 10, 12,
      8, 12, 17, 12, 15, -99, 12, 8,
      7, 10, 15, 19, 15, -99, 12, 10,
      10, 14, 17, 14, 12, 10, 7, -99,
    ],
    drums: 'K.H.S.H.',
    duty: 0.25,
  },
  'sunset-coast': {
    bpm: 122,
    root: -7, // D major
    chords: [MAJOR.I, MAJOR.V, MAJOR.vi, MAJOR.IV],
    melody: [
      7, 11, 12, 11, 9, -99, 7, 4,
      11, 14, 16, 14, 11, -99, 9, 7,
      9, 12, 16, 12, 9, -99, 7, 9,
      5, 9, 12, 9, 7, 5, 4, -99,
    ],
    drums: 'K...S...',
    duty: 0.5,
  },
  'frost-peaks': {
    bpm: 138,
    root: -5, // E minor
    chords: [MINOR.i, MINOR.VII, MINOR.VI, MINOR.III],
    melody: [
      19, 15, 12, 15, 19, 22, 19, -99,
      17, 14, 10, 14, 17, 22, 17, -99,
      15, 12, 8, 12, 15, 20, 15, -99,
      10, 15, 19, 15, 12, 10, 7, -99,
    ],
    drums: 'K.H.S.HH',
    duty: 0.125,
  },
  'neon-grid': {
    bpm: 172,
    root: 3, // C minor
    chords: [MINOR.i, MINOR.i, MINOR.VI, MINOR.VII],
    melody: [
      0, -99, 12, 0, 15, -99, 12, 10,
      0, -99, 12, 0, 19, -99, 15, 12,
      8, -99, 20, 8, 17, -99, 15, 12,
      10, 14, 17, 22, 19, 17, 14, -99,
    ],
    drums: 'K.HKS.HK',
    duty: 0.25,
  },
}

/**
 * Turns simulation state into sound.
 *
 * Events are detected by comparing this tick's state with the last one rather
 * than by the simulation calling in. That keeps `sim/` free of audio entirely —
 * it has no idea sound exists — and means a replay makes the same noises.
 */
export class GameAudio {
  private engineLow: Voice | null = null
  private engineHigh: Voice | null = null
  private driftVoice: Voice | null = null
  private previous = {
    coins: 0, item: null as string | null, itemRolling: false, lap: 1,
    boost: 0, spinOut: 0, countdownSecond: -1, phase: '', finished: false,
    driftCharge: 0,
  }
  private musicUntil = 0
  private step = 0
  private theme: MusicTheme = THEMES['rainbow-road']!

  constructor(readonly synth: ChipSynth) {}

  setTrack(trackId: string): void {
    this.theme = THEMES[trackId] ?? THEMES['rainbow-road']!
    this.step = 0
    this.musicUntil = 0
  }

  stopAll(): void {
    this.engineLow?.stop()
    this.engineHigh?.stop()
    this.driftVoice?.stop()
    this.engineLow = this.engineHigh = this.driftVoice = null
  }

  /** Schedules a little over a bar ahead of the playhead. */
  private scheduleMusic(): void {
    const { synth, theme } = this
    const eighth = 30 / theme.bpm
    const now = synth.currentTime
    if (this.musicUntil < now) this.musicUntil = now + 0.05

    while (this.musicUntil < now + 0.7) {
      const at = this.musicUntil - now
      const bar = Math.floor(this.step / 8) % theme.chords.length
      const chord = theme.chords[bar]!
      const inBar = this.step % 8

      // Bass: root on the downbeat and the half bar, with a lift into the next.
      if (inBar === 0 || inBar === 4) {
        synth.blip('triangle', note(theme.root + chord[0]! - 24), {
          duration: eighth * 1.5, gain: 0.5, when: at, bus: 'music',
        })
      } else if (inBar === 7) {
        synth.blip('triangle', note(theme.root + chord[2]! - 24), {
          duration: eighth * 0.7, gain: 0.34, when: at, bus: 'music',
        })
      }

      // Arpeggio: two sixteenths per eighth through the chord. This is what
      // makes a three-voice chiptune sound harmonically full.
      for (let half = 0; half < 2; half++) {
        const tone = chord[(this.step * 2 + half) % chord.length]!
        synth.blip('pulse', note(theme.root + tone + 12), {
          duration: eighth * 0.36, gain: 0.1, duty: 0.125,
          when: at + half * eighth * 0.5, bus: 'music',
        })
      }

      const lead = theme.melody[this.step % theme.melody.length]!
      if (lead > -50) {
        synth.blip('pulse', note(theme.root + lead), {
          duration: eighth * 0.82, gain: 0.2, duty: theme.duty, when: at, bus: 'music',
        })
      }

      switch (theme.drums[this.step % theme.drums.length]) {
        case 'K':
          // The kick sets the peak of the whole mix. Neon Grid's three-kick bar
          // pushed it to 0.985 at 0.5, which is no headroom at all.
          synth.blip('triangle', 92, { duration: 0.1, gain: 0.38, sweepTo: 44, when: at, bus: 'music' })
          break
        case 'S':
          synth.blip('noise', 1500, { duration: 0.1, gain: 0.24, when: at, bus: 'music' })
          break
        case 'H':
          synth.blip('noise', 6800, { duration: 0.035, gain: 0.1, when: at, bus: 'music' })
          break
      }

      this.step++
      this.musicUntil += eighth
    }
  }

  update(world: World, player: Racer, musicOn: boolean): void {
    const synth = this.synth
    const prev = this.previous

    if (musicOn && world.phase === 'racing') this.scheduleMusic()

    if (world.phase === 'countdown') {
      const second = Math.ceil(world.countdown / 60)
      if (second !== prev.countdownSecond) {
        if (second > 0 && second <= 3) {
          synth.blip('pulse', note(4), { duration: 0.14, gain: 0.34, duty: 0.5 })
        }
        prev.countdownSecond = second
      }
    } else if (prev.phase === 'countdown') {
      synth.blip('pulse', note(16), { duration: 0.4, gain: 0.4, duty: 0.5 })
      synth.blip('pulse', note(23), { duration: 0.4, gain: 0.28, duty: 0.5, when: 0.02 })
    }
    prev.phase = world.phase

    // Engine: two voices a few cents apart. A single oscillator is a test tone;
    // the beating between two detuned ones is what makes it sound mechanical.
    if (world.phase === 'racing' && !player.finished) {
      const speed = player.speed + player.boost
      const hz = 58 + speed * 96 + (player.boost > 0 ? 34 : 0)
      if (!this.engineLow) {
        this.engineLow = synth.hold('pulse', hz, 0.05, 0.32, 'engine')
        this.engineHigh = synth.hold('pulse', hz * 1.005, 0.03, 0.18, 'engine')
      }
      const load = player.spinOut > 0 ? 0.2 : 1
      this.engineLow.setFrequency(hz)
      this.engineHigh?.setFrequency(hz * 1.005)
      this.engineLow.setVolume(0.05 * load)
      this.engineHigh?.setVolume(0.028 * load)
    } else {
      this.engineLow?.stop()
      this.engineHigh?.stop()
      this.engineLow = this.engineHigh = null
    }

    const drifting = player.drift.phase === 'drift'
    if (drifting) {
      const charge = Math.min(1, player.drift.charge / 45)
      if (!this.driftVoice) this.driftVoice = synth.hold('noise', 900, 0.03, 0.5, 'sfx')
      this.driftVoice.setFrequency(1000 + charge * 2400)
      this.driftVoice.setVolume(0.03 + charge * 0.04)
      if (prev.driftCharge < 45 && player.drift.charge >= 45) {
        synth.blip('pulse', note(19), { duration: 0.09, gain: 0.26, duty: 0.25 })
        synth.blip('pulse', note(26), { duration: 0.09, gain: 0.2, duty: 0.25, when: 0.05 })
      }
    } else if (this.driftVoice) {
      this.driftVoice.stop()
      this.driftVoice = null
    }
    prev.driftCharge = player.drift.charge

    if (player.coins > prev.coins) {
      synth.blip('pulse', note(19), { duration: 0.06, gain: 0.16, duty: 0.5 })
      synth.blip('pulse', note(26), { duration: 0.09, gain: 0.14, duty: 0.5, when: 0.045 })
    }
    if (player.itemRollTicks > 0 && !prev.itemRolling) {
      synth.blip('pulse', note(7), { duration: 0.05, gain: 0.12, duty: 0.25 })
    }
    if (player.item && !prev.item) {
      synth.blip('pulse', note(12), { duration: 0.11, gain: 0.2, duty: 0.5, sweepTo: note(24) })
    }
    if (!player.item && prev.item) {
      synth.blip('noise', 1800, { duration: 0.14, gain: 0.18, sweepTo: 300 })
    }
    if (player.boost > prev.boost + 0.05) {
      synth.blip('noise', 500, { duration: 0.3, gain: 0.22, sweepTo: 3200 })
      synth.blip('pulse', note(0), { duration: 0.28, gain: 0.14, duty: 0.25, sweepTo: note(19) })
    }
    if (player.spinOut > 0 && prev.spinOut === 0) {
      synth.blip('noise', 900, { duration: 0.36, gain: 0.26, sweepTo: 120 })
      synth.blip('pulse', note(4), { duration: 0.36, gain: 0.16, duty: 0.5, sweepTo: note(-12) })
    }
    if (player.lap > prev.lap && !player.finished) {
      synth.blip('pulse', note(12), { duration: 0.09, gain: 0.22, duty: 0.5 })
      synth.blip('pulse', note(19), { duration: 0.14, gain: 0.22, duty: 0.5, when: 0.09 })
    }
    if (player.finished && !prev.finished) {
      // An arpeggio up the tonic triad, which is what a fanfare actually is.
      ;[0, 4, 7, 12, 16, 19, 24].forEach((n, i) => {
        synth.blip('pulse', note(this.theme.root + n), {
          duration: 0.2, gain: 0.26, duty: 0.5, when: i * 0.085,
        })
      })
    }

    prev.coins = player.coins
    prev.item = player.item
    prev.itemRolling = player.itemRollTicks > 0
    prev.boost = player.boost
    prev.spinOut = player.spinOut
    prev.lap = player.lap
    prev.finished = player.finished
  }
}
