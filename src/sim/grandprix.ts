import { TRACKS, type TrackDefinition } from '../content/tracks'

/** Points for 1st through 8th, as the SNES original awarded them. */
export const POINTS = [9, 6, 3, 1, 0, 0, 0, 0]

export type Standing = { characterId: string; points: number; position: number }

export type GrandPrix = {
  courses: TrackDefinition[]
  /** index of the course being raced */
  round: number
  standings: Standing[]
  finished: boolean
}

export function pointsFor(place: number): number {
  return POINTS[place - 1] ?? 0
}

export function createGrandPrix(characterIds: string[], courses = TRACKS): GrandPrix {
  return {
    courses,
    round: 0,
    standings: characterIds.map((characterId) => ({ characterId, points: 0, position: 0 })),
    finished: false,
  }
}

/**
 * Applies one race's finishing order, then re-ranks the championship.
 *
 * Ties are broken by the most recent race, which is what makes a final round
 * decisive rather than a formality — matching how the original settled a draw.
 */
export function recordResults(gp: GrandPrix, placeByCharacter: Map<string, number>): void {
  for (const standing of gp.standings) {
    const place = placeByCharacter.get(standing.characterId)
    if (place !== undefined) standing.points += pointsFor(place)
  }

  const ranked = [...gp.standings].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points
    const aPlace = placeByCharacter.get(a.characterId) ?? 99
    const bPlace = placeByCharacter.get(b.characterId) ?? 99
    return aPlace - bPlace
  })
  ranked.forEach((s, i) => {
    s.position = i + 1
  })

  gp.round++
  if (gp.round >= gp.courses.length) gp.finished = true
}

export function currentCourse(gp: GrandPrix): TrackDefinition {
  return gp.courses[Math.min(gp.round, gp.courses.length - 1)]!
}
