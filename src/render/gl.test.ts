import { describe, it, expect } from 'vitest'
import { annotateShaderError } from './gl'

const SOURCE = `#version 300 es
precision highp float;
out vec4 outColor;
void main() {
  outColor = vec4(1.0, 0.0, 0.0 1.0);
}`

const LOG = "ERROR: 0:5: ',' : syntax error"

describe('annotateShaderError', () => {
  it('quotes the offending source line', () => {
    expect(annotateShaderError(SOURCE, LOG)).toContain('outColor = vec4(1.0, 0.0, 0.0 1.0);')
  })

  it('marks which line number failed', () => {
    expect(annotateShaderError(SOURCE, LOG)).toMatch(/>\s*5\s*\|/)
  })

  it('shows a few lines of context around the error', () => {
    expect(annotateShaderError(SOURCE, LOG)).toContain('void main() {')
  })

  it('keeps the raw driver log, since it is sometimes the only real clue', () => {
    expect(annotateShaderError(SOURCE, LOG)).toContain(LOG)
  })

  it('degrades gracefully when the log has no parseable line number', () => {
    expect(annotateShaderError(SOURCE, 'catastrophic driver failure'))
      .toContain('catastrophic driver failure')
    expect(() => annotateShaderError(SOURCE, '')).not.toThrow()
  })

  it('does not invent a line past the end of the source', () => {
    expect(() => annotateShaderError(SOURCE, 'ERROR: 0:9999: nonsense')).not.toThrow()
  })
})
