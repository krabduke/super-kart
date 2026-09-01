import { writeFileSync, mkdirSync } from 'node:fs'
import { buildKartFrames, FRAME_NAMES } from './kart'
import { CHARACTERS } from './characters'
import { writePng } from './png'
import { buildFontAtlas, CELL_W, CELL_H, COLUMNS, CHARSET } from './font'
import { buildItemIcon, buildItemBox, buildCoin, buildSpark, buildFlame, buildShadow, buildSpeedLine, ITEM_SPRITES } from './items'

const OUT = 'public/assets'

// The track is no longer a bitmap — it is a 3D mesh whose surface is computed
// in the fragment shader, so only sprites are generated here.
const frames: Record<string, { file: string; w: number; h: number }> = {}
for (const spec of CHARACTERS) {
  buildKartFrames(spec).forEach((frame, i) => {
    const key = `${spec.id}_${FRAME_NAMES[i]}`
    const file = `karts/${key}.png`
    writePng(`${OUT}/${file}`, frame)
    frames[key] = { file, w: frame.width, h: frame.height }
  })
}

writePng(`${OUT}/font.png`, buildFontAtlas())

for (const kind of ITEM_SPRITES) {
  const bitmap = buildItemIcon(kind)
  writePng(`${OUT}/items/${kind}.png`, bitmap)
  frames[`item_${kind}`] = { file: `items/${kind}.png`, w: bitmap.width, h: bitmap.height }
}
for (const [name, bitmap] of [['itembox', buildItemBox()], ['coin', buildCoin()], ['spark', buildSpark()], ['flame', buildFlame()], ['shadow', buildShadow()], ['speedline', buildSpeedLine()]] as const) {
  writePng(`${OUT}/items/${name}.png`, bitmap)
  frames[`pickup_${name}`] = { file: `items/${name}.png`, w: bitmap.width, h: bitmap.height }
}

mkdirSync(OUT, { recursive: true })
writeFileSync(
  `${OUT}/atlas.json`,
  JSON.stringify({ frames, font: { file: 'font.png', cellW: CELL_W, cellH: CELL_H, columns: COLUMNS, charset: CHARSET } }, null, 2),
)
console.log(`art: wrote ${Object.keys(frames).length} kart frames + a ${CHARSET.length}-glyph font`)
