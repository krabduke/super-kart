import { createBitmap, setPixel, type Bitmap } from './png'
import { scaleRgb } from './colour'

export const ICON_SIZE = 32
const OUTLINE = 0x101018

export const ITEM_SPRITES = [
  'boost', 'shell', 'homing', 'slick', 'star', 'bolt', 'ghost', 'feather',
] as const

function blank(): Bitmap {
  return createBitmap(ICON_SIZE, ICON_SIZE, 0x000000, 0)
}

function disc(b: Bitmap, cx: number, cy: number, r: number, colour: number): void {
  for (let y = Math.ceil(cy - r); y <= cy + r; y++) {
    for (let x = Math.ceil(cx - r); x <= cx + r; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) setPixel(b, x, y, colour)
    }
  }
}

function outlined(b: Bitmap, draw: () => void): void {
  draw()
  // Grow a dark edge around whatever was just drawn. One pass over the sprite
  // is cheaper to write than outlining each shape, and it keeps every icon
  // reading against a road that is every colour at once.
  const src = new Uint8Array(b.data)
  const solidAt = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < b.width && y < b.height && src[(y * b.width + x) * 4 + 3] !== 0
  for (let y = 0; y < b.height; y++) {
    for (let x = 0; x < b.width; x++) {
      if (solidAt(x, y)) continue
      if (solidAt(x - 1, y) || solidAt(x + 1, y) || solidAt(x, y - 1) || solidAt(x, y + 1)) {
        setPixel(b, x, y, OUTLINE)
      }
    }
  }
}

function star(b: Bitmap, cx: number, cy: number, outer: number, inner: number, colour: number): void {
  for (let y = 0; y < ICON_SIZE; y++) {
    for (let x = 0; x < ICON_SIZE; x++) {
      const dx = x - cx
      const dy = y - cy
      const a = Math.atan2(dx, dy) / (Math.PI * 2) + 0.5
      const f = Math.abs(((a * 5) % 1) - 0.5) * 2
      const radius = outer + (inner - outer) * f
      if (Math.hypot(dx, dy) <= radius) setPixel(b, x, y, colour)
    }
  }
}

export function buildItemIcon(kind: (typeof ITEM_SPRITES)[number]): Bitmap {
  const b = blank()
  outlined(b, () => {
    switch (kind) {
      case 'boost': {
        disc(b, 16, 14, 11, 0xf03030)
        for (let y = 14; y < 26; y++) for (let x = 11; x <= 20; x++) setPixel(b, x, y, 0xf8e8c8)
        disc(b, 11, 11, 3, 0xf8f0e0)
        disc(b, 21, 15, 3, 0xf8f0e0)
        disc(b, 16, 7, 2, 0xf8f0e0)
        break
      }
      case 'shell':
      case 'homing': {
        const shell = kind === 'shell' ? 0x38c838 : 0xf03838
        disc(b, 16, 15, 12, shell)
        disc(b, 16, 15, 8, scaleRgb(shell, 1.35))
        for (let x = 4; x <= 28; x++) for (let y = 20; y <= 23; y++) setPixel(b, x, y, 0xf8f0e0)
        disc(b, 16, 25, 4, 0xf8f0e0)
        break
      }
      case 'slick': {
        // A crescent: one disc with a second punched out of it.
        for (let y = 0; y < ICON_SIZE; y++) {
          for (let x = 0; x < ICON_SIZE; x++) {
            const inBig = (x - 16) ** 2 + (y - 16) ** 2 <= 144
            const inCut = (x - 22) ** 2 + (y - 12) ** 2 <= 110
            if (inBig && !inCut) setPixel(b, x, y, 0xf8d020)
          }
        }
        disc(b, 10, 24, 2, 0x806010)
        break
      }
      case 'star':
        star(b, 16, 16, 15, 6, 0xffe23a)
        star(b, 16, 16, 9, 3.5, 0xfff6b0)
        break
      case 'bolt': {
        const zig: [number, number][] = [[18, 2], [10, 15], [15, 15], [8, 30], [22, 12], [16, 12], [24, 2]]
        for (let y = 0; y < ICON_SIZE; y++) {
          for (let x = 0; x < ICON_SIZE; x++) {
            let inside = false
            for (let i = 0, j = zig.length - 1; i < zig.length; j = i++) {
              const [xi, yi] = zig[i]!
              const [xj, yj] = zig[j]!
              if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
            }
            if (inside) setPixel(b, x, y, 0xffd83a)
          }
        }
        break
      }
      case 'ghost': {
        disc(b, 16, 14, 11, 0xf0f4ff)
        for (let y = 14; y <= 25; y++) for (let x = 5; x <= 27; x++) setPixel(b, x, y, 0xf0f4ff)
        for (let x = 5; x <= 27; x++) {
          const wave = 25 - (Math.floor((x - 5) / 4) % 2 === 0 ? 0 : 3)
          for (let y = wave; y <= 25; y++) setPixel(b, x, y, 0x000000, 0)
        }
        disc(b, 12, 13, 2.6, 0x202840)
        disc(b, 21, 13, 2.6, 0x202840)
        break
      }
      case 'feather': {
        for (let y = 3; y <= 28; y++) {
          const t = (y - 3) / 25
          const half = Math.round(8 * Math.sin(Math.PI * t))
          for (let x = 16 - half; x <= 16 + half; x++) setPixel(b, x, y, 0xcfefff)
        }
        for (let y = 4; y <= 29; y++) setPixel(b, 16, y, 0x6fa8d0)
        break
      }
    }
  })
  return b
}

/** The roadside item box: a rainbow-edged cube with a question mark. */
export function buildItemBox(): Bitmap {
  const b = blank()
  outlined(b, () => {
    for (let y = 4; y <= 27; y++) {
      for (let x = 4; x <= 27; x++) {
        const edge = x <= 6 || x >= 25 || y <= 6 || y >= 25
        const hue = ((x + y) % 24) / 24
        setPixel(b, x, y, edge ? hsvQuick(hue) : 0x1a2038)
      }
    }
    const mark = ['01110', '10001', '00001', '00110', '00100', '00000', '00100']
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 5; x++) {
        if (mark[y]![x] !== '1') continue
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
          setPixel(b, 11 + x * 2 + dx, 9 + y * 2 + dy, 0xffffff)
        }
      }
    }
  })
  return b
}

export function buildCoin(): Bitmap {
  const b = blank()
  outlined(b, () => {
    disc(b, 16, 16, 12, 0xd8a018)
    disc(b, 16, 16, 9, 0xffd83a)
    disc(b, 16, 16, 5, 0xd8a018)
    disc(b, 16, 16, 3.5, 0xffe98a)
  })
  return b
}

function hsvQuick(h: number): number {
  const i = Math.floor(h * 6) % 6
  const f = h * 6 - Math.floor(h * 6)
  const q = Math.round(255 * (1 - f))
  const t = Math.round(255 * f)
  const table = [[255, t, 0], [q, 255, 0], [0, 255, t], [0, q, 255], [t, 0, 255], [255, 0, q]]
  const [r, g, bl] = table[i]!
  return (r! << 16) | (g! << 8) | bl!
}

/** A four-point burst, tinted at draw time to colour a drift by its charge. */
export function buildSpark(): Bitmap {
  const b = createBitmap(16, 16, 0x000000, 0)
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const dx = (x - 7.5) / 7.5
      const dy = (y - 7.5) / 7.5
      const spike = Math.abs(dx * dy) * 3.4 + (dx * dx + dy * dy) * 0.9
      if (spike < 0.62) setPixel(b, x, y, spike < 0.28 ? 0xffffff : 0xffe8a0)
    }
  }
  return b
}

/** A tapering flame for the boost trail. */
export function buildFlame(): Bitmap {
  const b = createBitmap(16, 24, 0x000000, 0)
  for (let y = 0; y < 24; y++) {
    const t = y / 23
    const half = Math.round(6 * (1 - t) + 1)
    for (let x = 8 - half; x <= 8 + half; x++) {
      const core = Math.abs(x - 8) < half * 0.45
      setPixel(b, x, y, core ? 0xffffff : t < 0.5 ? 0xffd23a : 0xff7a1f)
    }
  }
  return b
}

/** A soft-edged dark blob, laid flat on the road under each kart. */
export function buildShadow(): Bitmap {
  const b = createBitmap(32, 32, 0x000000, 0)
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = (x - 15.5) / 15
      const dy = (y - 15.5) / 15
      if (dx * dx + dy * dy <= 1) setPixel(b, x, y, 0x000000)
    }
  }
  return b
}

/** Radial streaks, drawn over the screen while boosting. */
export function buildSpeedLine(): Bitmap {
  const b = createBitmap(8, 48, 0x000000, 0)
  for (let y = 0; y < 48; y++) {
    const t = y / 47
    const half = Math.max(0, Math.round(3 * (1 - Math.abs(t - 0.5) * 2)))
    for (let x = 4 - half; x <= 3 + half; x++) setPixel(b, x, y, 0xffffff)
  }
  return b
}
