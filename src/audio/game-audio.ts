import { ChipSynth, note, type Voice } from './chip'
import type { World, Racer } from '../sim/race'

export type MusicTheme = {
  /** semitones from A4 for the bass line, one per eighth note */
  bass: number[]
  /** semitones from A4 for the lead, -99 is a rest */
  lead: number[]
  bpm: number
  duty: number
}

export const THEMES: Record<string, MusicTheme> = {
  'rainbow-road': {
    bass: [-17, -17, -10, -17, -15, -15, -8, -15],
    lead: [7, 12, 14, 12, 9, 14, 16, 14, 7, 12, 14, 19, 16, 14, 12, -99],
    bpm: 150,
    duty: 0.25,
  },
  'sunset-coast': {
    bass: [-19, -19, -12, -19, -14, -14, -7, -14],
    lead: [5, 9, 12, 9, 4, 7, 12, 16, 5, 9, 12, 14, 12, 9, 7, -99],
    bpm: 132,
    duty: 0.5,
  },
  'frost-peaks': {
    bass: [-20, -20, -13, -20, -18, -18, -11, -18],
    lead: [3, 10, 15, 10, 8, 15, 20, 15, 3, 10, 15, 22, 20, 15, 10, -99],
    bpm: 144,
    duty: 0.125,
  },
  'neon-grid': {
    bass: [-22, -22, -22, -15, -17, -17, -17, -10],
    lead: [2, 2, 9, 14, 12, 9, 14, 21, 2, 2, 9, 16, 14, 12, 9, -99],
    bpm: 168,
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
  private engine: Voice | null = null
  private driftVoice: Voice | null = null
  private previous = {
    coins: 0, item: null as string | null, itemRolling: false, lap: 1,
    boost: 0, spinOut: 0, countdownSecond: -1, phase: '', finished: false,
    driftCharge: 0, drifting: false,
  }
  private musicUntil = 0
  private musicStep = 0
  private theme: MusicTheme = THEMES['rainbow-road']!

  constructor(readonly synth: ChipSynth) {}

  setTrack(trackId: string): void {
    this.theme = THEMES[trackId] ?? THEMES['rainbow-road']!
    this.musicStep = 0
    this.musicUntil = 0
  }

  stopAll(): void {
    this.engine?.stop()
    this.engine = null
    this.driftVoice?.stop()
    this.driftVoice = null
  }

  /** Schedules a bar or so of music ahead of the playhead. */
  private scheduleMusic(): void {
    const { synth, theme } = this
    const eighth = 30 / theme.bpm
    const now = synth.currentTime
    if (this.musicUntil < now) this.musicUntil = now + 0.05

    while (this.musicUntil < now + 0.6) {
      const at = this.musicUntil - now
      const bass = theme.bass[this.musicStep % theme.bass.length]!
      synth.blip('triangle', note(bass), { duration: eighth * 0.9, gain: 0.16, when: at })

      const lead = theme.lead[this.musicStep % theme.lead.length]!
      if (lead > -50) {
        synth.blip('pulse', note(lead), { duration: eighth * 0.7, gain: 0.09, duty: theme.duty, when: at })
      }
      if (this.musicStep % 4 === 2) {
        synth.blip('noise', 2400, { duration: 0.05, gain: 0.07, when: at })
      }

      this.musicStep++
      this.musicUntil += eighth
    }
  }

  update(world: World, player: Racer, musicOn: boolean): void {
    const synth = this.synth
    const prev = this.previous

    if (musicOn && world.phase === 'racing') this.scheduleMusic()

    // --- countdown ---
    if (world.phase === 'countdown') {
      const second = Math.ceil(world.countdown / 60)
      if (second !== prev.countdownSecond) {
        if (second > 0 && second <= 3) synth.blip('pulse', note(4), { duration: 0.16, gain: 0.3, duty: 0.5 })
        prev.countdownSecond = second
      }
    } else if (prev.phase === 'countdown') {
      synth.blip('pulse', note(16), { duration: 0.45, gain: 0.34, duty: 0.5 })
    }
    prev.phase = world.phase

    // --- engine: pitch tracks speed, timbre shifts under boost ---
    if (world.phase === 'racing' && !player.finished) {
      const speed = player.speed + player.boost
      const hz = 62 + speed * 118 + (player.boost > 0 ? 40 : 0)
      if (!this.engine) this.engine = synth.hold('pulse', hz, 0.05, 0.15)
      this.engine.setFrequency(hz)
      this.engine.setVolume(player.spinOut > 0 ? 0.02 : 0.05 + Math.min(0.05, speed * 0.03))
    } else {
      this.engine?.stop()
      this.engine = null
    }

    // --- drift: filtered noise that rises with the charge ---
    const drifting = player.drift.phase === 'drift'
    if (drifting) {
      const charge = Math.min(1, player.drift.charge / 45)
      if (!this.driftVoice) this.driftVoice = synth.hold('noise', 900, 0.05)
      this.driftVoice.setFrequency(900 + charge * 2600)
      this.driftVoice.setVolume(0.04 + charge * 0.05)
      // A ping the moment the mini-turbo is earned, so you can hear it land.
      if (prev.driftCharge < 45 && player.drift.charge >= 45) {
        synth.blip('pulse', note(19), { duration: 0.1, gain: 0.22, duty: 0.25 })
      }
    } else if (this.driftVoice) {
      this.driftVoice.stop()
      this.driftVoice = null
    }
    prev.driftCharge = player.drift.charge
    prev.drifting = drifting

    // --- one-shots, detected as changes ---
    if (player.coins > prev.coins) {
      synth.blip('pulse', note(19), { duration: 0.07, gain: 0.2, duty: 0.5 })
      synth.blip('pulse', note(26), { duration: 0.1, gain: 0.18, duty: 0.5, when: 0.05 })
    }
    if (player.itemRollTicks > 0 && !prev.itemRolling) {
      synth.blip('pulse', note(7), { duration: 0.06, gain: 0.16, duty: 0.25 })
    }
    if (player.item && !prev.item) {
      synth.blip('pulse', note(12), { duration: 0.12, gain: 0.22, duty: 0.5, sweepTo: note(24) })
    }
    if (!player.item && prev.item) {
      synth.blip('noise', 1800, { duration: 0.16, gain: 0.2, sweepTo: 300 })
    }
    if (player.boost > prev.boost + 0.05) {
      synth.blip('noise', 500, { duration: 0.32, gain: 0.24, sweepTo: 3200 })
      synth.blip('pulse', note(0), { duration: 0.3, gain: 0.16, duty: 0.25, sweepTo: note(19) })
    }
    if (player.spinOut > 0 && prev.spinOut === 0) {
      synth.blip('noise', 900, { duration: 0.4, gain: 0.3, sweepTo: 120 })
      synth.blip('pulse', note(4), { duration: 0.4, gain: 0.18, duty: 0.5, sweepTo: note(-12) })
    }
    if (player.lap > prev.lap && !player.finished) {
      synth.blip('pulse', note(12), { duration: 0.1, gain: 0.24, duty: 0.5 })
      synth.blip('pulse', note(19), { duration: 0.16, gain: 0.24, duty: 0.5, when: 0.1 })
    }
    if (player.finished && !prev.finished) {
      ;[0, 4, 7, 12, 16, 19].forEach((n, i) => {
        synth.blip('pulse', note(n), { duration: 0.18, gain: 0.26, duty: 0.5, when: i * 0.09 })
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
