/**
 * The 1992 palette rules (15 flat colours, no gradients) still govern SPRITES.
 * Track surfaces are exempt by explicit direction: the Mario Kart DS look is
 * built on smooth cross-track gradients, and reproducing it with flat bands is
 * what made the first Rainbow Road read as a colour wheel.
 */
export function hsv(h: number, s: number, v: number): number {
  const hh = ((h % 1) + 1) % 1
  const i = Math.floor(hh * 6)
  const f = hh * 6 - i
  const p = v * (1 - s)
  const q = v * (1 - s * f)
  const t = v * (1 - s * (1 - f))
  const [r, g, b] =
    i % 6 === 0 ? [v, t, p] :
    i % 6 === 1 ? [q, v, p] :
    i % 6 === 2 ? [p, v, t] :
    i % 6 === 3 ? [p, q, v] :
    i % 6 === 4 ? [t, p, v] :
                  [v, p, q]
  const to8 = (c: number) => Math.max(0, Math.min(255, Math.round(c * 255)))
  return (to8(r) << 16) | (to8(g) << 8) | to8(b)
}

export function mixRgb(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t))
  const ch = (shift: number) => {
    const av = (a >> shift) & 255
    const bv = (b >> shift) & 255
    return Math.round(av + (bv - av) * k) & 255
  }
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

export function scaleRgb(c: number, k: number): number {
  const ch = (shift: number) => Math.max(0, Math.min(255, Math.round(((c >> shift) & 255) * k)))
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}
