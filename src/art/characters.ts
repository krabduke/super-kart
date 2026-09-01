import { CHARACTERS as ROSTER, type Character } from '../content/characters'

/** The art generator only needs the colours; stats live with the roster. */
export type KartSpec = Pick<Character, 'id' | 'name' | 'body' | 'trim' | 'driver' | 'shirt'>

export const CHARACTERS: KartSpec[] = ROSTER.map(({ id, name, body, trim, driver, shirt }) => ({
  id, name, body, trim, driver, shirt,
}))
