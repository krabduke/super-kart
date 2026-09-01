import { describe, it, expect } from 'vitest'
import { createGrandPrix, recordResults, pointsFor, currentCourse, POINTS } from './grandprix'
import { CHARACTERS } from '../content/characters'
import { TRACKS } from '../content/tracks'

const ids = CHARACTERS.map((c) => c.id)
const order = (places: string[]) => new Map(places.map((id, i) => [id, i + 1]))

describe('points', () => {
  it('awards 9 for a win, down to nothing from fifth', () => {
    expect(pointsFor(1)).toBe(9)
    expect(pointsFor(2)).toBe(6)
    expect(pointsFor(4)).toBe(1)
    expect(pointsFor(5)).toBe(0)
    expect(pointsFor(8)).toBe(0)
  })

  it('gives nothing for a place off the end of the table', () => {
    expect(pointsFor(99)).toBe(0)
    expect(POINTS).toHaveLength(8)
  })
})

describe('a grand prix', () => {
  it('starts everyone on zero, at round one', () => {
    const gp = createGrandPrix(ids)
    expect(gp.round).toBe(0)
    expect(gp.finished).toBe(false)
    expect(gp.standings.every((s) => s.points === 0)).toBe(true)
  })

  it('accumulates points across rounds', () => {
    const gp = createGrandPrix(ids)
    recordResults(gp, order(ids))
    recordResults(gp, order(ids))
    expect(gp.standings.find((s) => s.characterId === ids[0])!.points).toBe(18)
    expect(gp.round).toBe(2)
  })

  it('ranks the championship by points', () => {
    const gp = createGrandPrix(ids)
    recordResults(gp, order([...ids].reverse()))
    const leader = gp.standings.find((s) => s.position === 1)!
    expect(leader.characterId).toBe(ids[ids.length - 1])
  })

  it('breaks a tie on the most recent race, so the last round decides it', () => {
    const gp = createGrandPrix([ids[0]!, ids[1]!])
    recordResults(gp, order([ids[0]!, ids[1]!]))   // 9 / 6
    recordResults(gp, order([ids[1]!, ids[0]!]))   // 6 / 9 -> both on 15
    const both = gp.standings.map((s) => s.points)
    expect(both[0]).toBe(both[1])
    // the winner of the LAST race takes the tie
    expect(gp.standings.find((s) => s.characterId === ids[1])!.position).toBe(1)
  })

  it('finishes after the last course', () => {
    const gp = createGrandPrix(ids)
    for (let i = 0; i < TRACKS.length; i++) {
      expect(gp.finished).toBe(false)
      recordResults(gp, order(ids))
    }
    expect(gp.finished).toBe(true)
  })

  it('names the course for the current round, and stops at the last one', () => {
    const gp = createGrandPrix(ids)
    expect(currentCourse(gp).id).toBe(TRACKS[0]!.id)
    for (let i = 0; i < TRACKS.length + 3; i++) recordResults(gp, order(ids))
    expect(currentCourse(gp).id).toBe(TRACKS[TRACKS.length - 1]!.id)
  })

  it('ignores a racer who was not in the race', () => {
    const gp = createGrandPrix(ids)
    recordResults(gp, new Map([['nobody', 1]]))
    expect(gp.standings.every((s) => s.points === 0)).toBe(true)
  })
})
