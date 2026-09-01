import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const FORBIDDEN = [
  /from ['"].*\/render\//,
  /from ['"].*\/input\//,
  /from ['"].*\/audio\//,
  /from ['"].*\/app\//,
  /\bdocument\b/,
  /\bwindow\b/,
  /WebGL/,
  /Date\.now/,
  /performance\.now/,
  /Math\.random/,
  /Math\.sin\(/,
  /Math\.cos\(/,
]

// Two sanctioned places may name the engine's trig, both because they run it
// ONCE at load rather than per tick: trig.ts builds the angle table, and vec.ts
// holds the rotation used to bank track frames, which TrackModel precomputes in
// its constructor. determinism.test.ts enforces the part that actually matters
// — that a simulation tick calls neither.
const ALLOWLIST = new Set(['src/sim/trig.ts', 'src/sim/vec.ts'])

/**
 * Strip comments before scanning. The guard is about what the code DOES, and a
 * rule that also reads prose fails on an English sentence containing the word
 * "window" — which trains you to reword comments to appease a test, or worse,
 * to loosen the rule that is actually protecting the simulation.
 */
function codeOnly(source: string): string[] {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
  return withoutBlocks.split('\n').map((line) => line.replace(/\/\/.*$/, ''))
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e)
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : []
  })
}

describe('the sim/render wall', () => {
  it('keeps src/sim free of impure references', () => {
    const offences: string[] = []
    for (const file of walk('src/sim')) {
      if (file.endsWith('.test.ts') || ALLOWLIST.has(file)) continue
      codeOnly(readFileSync(file, 'utf8'))
        .forEach((line, i) => {
          for (const rx of FORBIDDEN) {
            if (rx.test(line)) offences.push(`${file}:${i + 1} matched ${rx}`)
          }
        })
    }
    expect(offences).toEqual([])
  })
})
