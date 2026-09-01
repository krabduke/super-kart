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

// trig.ts is the one sanctioned place Math.sin may appear: it builds the table
// once so no consumer ever calls the engine's trig directly. Keeping the
// exception here, as a list, makes it visible instead of silent.
const ALLOWLIST = new Set(['src/sim/trig.ts'])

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
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          for (const rx of FORBIDDEN) {
            if (rx.test(line)) offences.push(`${file}:${i + 1} matched ${rx}`)
          }
        })
    }
    expect(offences).toEqual([])
  })
})
