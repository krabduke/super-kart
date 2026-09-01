export type RngState = { a: number; b: number; c: number; d: number }

/** splitmix32 — used only to expand one seed into four non-degenerate words. */
function splitmix(x: number): () => number {
  let s = x >>> 0
  return () => {
    s = (s + 0x9e3779b9) >>> 0
    let z = s
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad) >>> 0
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97) >>> 0
    return (z ^ (z >>> 15)) >>> 0
  }
}

export function seedRng(seed: number): RngState {
  const m = splitmix(seed)
  return { a: m(), b: m(), c: m(), d: m() }
}

/** xorshift128. Mutates state; returns an unsigned 32-bit integer. */
export function nextU32(s: RngState): number {
  const t = s.a ^ ((s.a << 11) >>> 0)
  s.a = s.b
  s.b = s.c
  s.c = s.d
  s.d = ((s.d ^ (s.d >>> 19)) ^ (t ^ (t >>> 8))) >>> 0
  return s.d
}

export function nextFloat(s: RngState): number {
  return nextU32(s) / 4294967296
}

export function nextInt(s: RngState, maxExclusive: number): number {
  return Math.floor(nextFloat(s) * maxExclusive)
}
