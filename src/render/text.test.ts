import { describe, it, expect } from 'vitest'
import { ordinal, formatTime } from './text'

describe('ordinal', () => {
  it('handles the irregular ones', () => {
    expect(ordinal(1)).toBe('1ST')
    expect(ordinal(2)).toBe('2ND')
    expect(ordinal(3)).toBe('3RD')
    expect(ordinal(4)).toBe('4TH')
  })

  it('handles the teens, which do not follow the last digit', () => {
    expect(ordinal(11)).toBe('11TH')
    expect(ordinal(12)).toBe('12TH')
    expect(ordinal(13)).toBe('13TH')
    expect(ordinal(21)).toBe('21ST')
  })

  it('covers a full grid', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(ordinal))
      .toEqual(['1ST', '2ND', '3RD', '4TH', '5TH', '6TH', '7TH', '8TH'])
  })
})

describe('formatTime', () => {
  it('formats a lap time from ticks', () => {
    expect(formatTime(0)).toBe('0:00.00')
    expect(formatTime(60)).toBe('0:01.00')
    expect(formatTime(60 * 90)).toBe('1:30.00')
  })

  it('shows hundredths', () => {
    expect(formatTime(90)).toBe('0:01.50')
  })

  it('never shows a negative time', () => {
    expect(formatTime(-500)).toBe('0:00.00')
  })
})
