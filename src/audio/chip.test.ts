import { describe, it, expect } from 'vitest'
import { note } from './chip'
import { THEMES } from './game-audio'
import { TRACKS } from '../content/tracks'

describe('note', () => {
  it('puts A4 at 440 and an octave at double', () => {
    expect(note(0)).toBeCloseTo(440, 6)
    expect(note(12)).toBeCloseTo(880, 6)
    expect(note(-12)).toBeCloseTo(220, 6)
  })

  it('never produces a frequency an oscillator cannot play', () => {
    for (let n = -36; n <= 36; n++) {
      expect(note(n)).toBeGreaterThan(20)
      expect(note(n)).toBeLessThan(20000)
    }
  })
})

describe('music themes', () => {
  it('gives every course its own theme', () => {
    for (const track of TRACKS) {
      expect(THEMES[track.id], `no theme for ${track.id}`).toBeDefined()
    }
  })

  it('makes each theme distinct', () => {
    const signatures = Object.values(THEMES).map((t) => `${t.bpm}:${t.root}:${t.melody.join()}`)
    expect(new Set(signatures).size).toBe(signatures.length)
  })

  it('writes four bars of melody, so it loops on a musical boundary', () => {
    for (const theme of Object.values(THEMES)) {
      expect(theme.melody.length % 8).toBe(0)
      expect(theme.melody.length / 8).toBe(theme.chords.length)
    }
  })

  it('resolves the phrase onto a chord tone rather than stopping anywhere', () => {
    for (const [id, theme] of Object.entries(THEMES)) {
      const sounded = theme.melody.filter((n) => n > -50)
      const last = sounded[sounded.length - 1]!
      const finalChord = theme.chords[theme.chords.length - 1]!
      const tonic = theme.chords[0]!
      const fits = [...finalChord, ...tonic].some((t) => ((last - t) % 12 + 12) % 12 === 0)
      expect(fits, `${id} ends on ${last}, which is in neither the final chord nor the tonic`).toBe(true)
    }
  })

  it('builds chords from three distinct tones', () => {
    for (const theme of Object.values(THEMES)) {
      for (const chord of theme.chords) {
        expect(chord).toHaveLength(3)
        expect(new Set(chord.map((n) => ((n % 12) + 12) % 12)).size).toBe(3)
      }
    }
  })

  it('keeps every note inside a playable range', () => {
    for (const theme of Object.values(THEMES)) {
      const all = [...theme.melody, ...theme.chords.flat()]
      for (const n of all) {
        if (n < -50) continue // a rest
        expect(theme.root + n).toBeGreaterThan(-30)
        expect(theme.root + n).toBeLessThan(34)
      }
    }
  })

  it('writes a drum pattern that fits a bar', () => {
    for (const theme of Object.values(THEMES)) {
      expect(theme.drums.length).toBe(8)
      expect(theme.drums).toMatch(/^[KSH.]+$/)
      expect(theme.drums).toContain('K')
    }
  })

  it('uses a tempo a kart game can move to', () => {
    for (const theme of Object.values(THEMES)) {
      expect(theme.bpm).toBeGreaterThan(100)
      expect(theme.bpm).toBeLessThan(200)
    }
  })
})
