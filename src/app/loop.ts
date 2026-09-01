export const TICK_MS = 1000 / 60
/** A backgrounded tab can hand back an arbitrarily large elapsed time. Past this
 *  we drop the excess rather than trying to catch up, which would spiral. */
export const MAX_CATCHUP_MS = 250

export function stepAccumulator(
  accumulator: number,
  elapsedMs: number,
): { ticks: number; remainder: number } {
  const bounded = Math.min(Math.max(elapsedMs, 0), MAX_CATCHUP_MS)
  const total = accumulator + bounded
  const ticks = Math.floor(total / TICK_MS)
  return { ticks, remainder: total - ticks * TICK_MS }
}
