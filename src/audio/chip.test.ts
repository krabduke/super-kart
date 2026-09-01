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
    for (let n = -30; n <= 30; n++) {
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

  it('makes each theme actually distinct', () => {
    const signatures = Object.values(THEMES).map((t) => `${t.bpm}:${t.bass.join()}:${t.lead.join()}`)
    expect(new Set(signatures).size).toBe(signatures.length)
  })

  it('keeps every note inside a playable range', () => {
    for (const theme of Object.values(THEMES)) {
      for (const n of [...theme.bass, ...theme.lead]) {
        if (n < -50) continue // a rest
        expect(n).toBeGreaterThan(-30)
        expect(n).toBeLessThan(30)
      }
    }
  })

  it('uses a tempo a kart game can move to', () => {
    for (const theme of Object.values(THEMES)) {
      expect(theme.bpm).toBeGreaterThan(100)
      expect(theme.bpm).toBeLessThan(200)
    }
  })
})
