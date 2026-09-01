import { writeFileSync, mkdirSync } from 'node:fs'
import { buildRainbowRoad } from './tracks/rainbow-road'
import { buildKartFrames, FRAME_NAMES } from './kart'
import { CHARACTERS } from './characters'
import { writePng } from './png'

const OUT = 'public/assets'

const rr = buildRainbowRoad()
writePng(`${OUT}/tracks/rainbow-road/road.png`, rr.road)
writePng(`${OUT}/tracks/rainbow-road/surface.png`, rr.surface)
writePng(`${OUT}/tracks/rainbow-road/sky.png`, rr.sky)
console.log('art: wrote Rainbow Road')

const frames: Record<string, { file: string; w: number; h: number }> = {}
for (const spec of CHARACTERS) {
  buildKartFrames(spec).forEach((frame, i) => {
    const key = `${spec.id}_${FRAME_NAMES[i]}`
    const file = `karts/${key}.png`
    writePng(`${OUT}/${file}`, frame)
    frames[key] = { file, w: frame.width, h: frame.height }
  })
}

mkdirSync(OUT, { recursive: true })
writeFileSync(`${OUT}/atlas.json`, JSON.stringify({ frames }, null, 2))
console.log(`art: wrote ${Object.keys(frames).length} kart frames`)
