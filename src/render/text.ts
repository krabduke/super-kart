import type { QuadRenderer } from './quad'

export type FontAtlas = {
  texture: WebGLTexture
  cellW: number
  cellH: number
  columns: number
  charset: string[]
  imageWidth: number
  imageHeight: number
}

export type TextOptions = {
  scale?: number
  tint?: [number, number, number]
  /** 'left' | 'centre' | 'right' */
  align?: 'left' | 'centre' | 'right'
  /** extra pixels between glyphs, before scaling */
  tracking?: number
}

export function textWidth(font: FontAtlas, text: string, scale = 1, tracking = 0): number {
  return text.length * (font.cellW + tracking) * scale
}

/** Draws a string. `quads.begin()` must already have been called. */
export function drawText(
  quads: QuadRenderer,
  font: FontAtlas,
  text: string,
  x: number,
  y: number,
  { scale = 1, tint = [1, 1, 1], align = 'left', tracking = 0 }: TextOptions = {},
): void {
  const step = (font.cellW + tracking) * scale
  const total = text.length * step
  let cursor = align === 'left' ? x : align === 'centre' ? x - total / 2 : x - total

  for (const ch of text) {
    const index = font.charset.indexOf(ch.toUpperCase())
    const glyph = index < 0 ? font.charset.indexOf(' ') : index
    if (ch !== ' ') {
      const col = glyph % font.columns
      const row = Math.floor(glyph / font.columns)
      const u0 = (col * font.cellW) / font.imageWidth
      const v0 = (row * font.cellH) / font.imageHeight
      quads.texture(
        { x: cursor, y, width: font.cellW * scale, height: font.cellH * scale },
        font.texture,
        false,
        tint,
        [u0, v0, u0 + font.cellW / font.imageWidth, v0 + font.cellH / font.imageHeight],
      )
    }
    cursor += step
  }
}

/** "1st", "2nd", "3rd", "4th"… */
export function ordinal(place: number): string {
  const mod100 = place % 100
  if (mod100 >= 11 && mod100 <= 13) return `${place}TH`
  switch (place % 10) {
    case 1: return `${place}ST`
    case 2: return `${place}ND`
    case 3: return `${place}RD`
    default: return `${place}TH`
  }
}

export function formatTime(ticks: number): string {
  const total = Math.max(0, ticks) / 60
  const minutes = Math.floor(total / 60)
  const seconds = Math.floor(total % 60)
  const hundredths = Math.floor((total * 100) % 100)
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`
}
