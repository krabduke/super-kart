import { createWorld, type InputSnapshot, type World } from '../sim/world'
import { advance } from '../sim/tick'
import { parseTrack } from '../sim/track'
import type { SurfaceMap } from '../sim/surface'
import { ANGLE_UNITS } from '../sim/trig'
import { getContext, createTexture } from '../render/gl'
import { Mode7Renderer } from '../render/mode7'
import { QuadRenderer } from '../render/quad'
import { initialChase, stepChase, toMode7Camera, type ChaseState } from '../render/camera'
import { worldToScreen } from '../render/projection'
import { directionFrame } from '../render/sprites'
import { fitScreen, FRAME_WIDTH, FRAME_HEIGHT, RACE_VIEW_1P, PANEL_1P } from '../render/screen'
import { InputDevices } from '../input/devices'
import { stepAccumulator } from './loop'

const PLAYER_CHARACTER = 'nova'
const FRAME_NAMES = ['d0','d1','d2','d3','d4','d5','d6','d7','d8','hop','spin0','spin1','squash']

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.src = url
  await img.decode().catch(() => {
    throw new Error(`asset failed to load: ${url}`)
  })
  return img
}

/** Read a PNG's pixels back out so the simulation can sample it on the CPU. */
function readPixels(img: HTMLImageElement): Uint8Array {
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('main: could not get a 2D context to read the surface map')
  ctx.drawImage(img, 0, 0)
  return new Uint8Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data)
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function fail(message: string): never {
  const pre = document.createElement('pre')
  pre.style.cssText = 'color:#f88;background:#111;padding:24px;font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap'
  pre.textContent = message
  document.body.replaceChildren(pre)
  throw new Error(message)
}

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#screen')
  if (!canvas) fail('main: #screen canvas not found in index.html')
  canvas.width = FRAME_WIDTH
  canvas.height = FRAME_HEIGHT

  const resize = () => {
    const fit = fitScreen(window.innerWidth, window.innerHeight)
    canvas.style.width = `${fit.width}px`
    canvas.style.height = `${fit.height}px`
  }
  resize()
  window.addEventListener('resize', resize)

  const gl = getContext(canvas)

  const trackData = await fetch('/content/tracks/rainbow-road/track.json')
    .then((r) => r.json())
    .catch(() => fail('main: could not fetch content/tracks/rainbow-road/track.json'))
  const track = parseTrack(trackData)

  const base = '/assets/tracks/rainbow-road'
  const [roadImg, surfaceImg, skyImg] = await Promise.all([
    loadImage(`${base}/road.png`),
    loadImage(`${base}/surface.png`),
    loadImage(`${base}/sky.png`),
  ])

  const atlas = (await fetch('/assets/atlas.json').then((r) => r.json())) as {
    frames: Record<string, { file: string; w: number; h: number }>
  }
  const kartTextures = new Map<string, WebGLTexture>()
  await Promise.all(
    FRAME_NAMES.map(async (name) => {
      const key = `${PLAYER_CHARACTER}_${name}`
      const entry = atlas.frames[key]
      if (!entry) fail(`main: atlas.json has no frame "${key}" — run npm run art`)
      kartTextures.set(name, createTexture(gl, await loadImage(`/assets/${entry.file}`)))
    }),
  )

  const surfaceMap: SurfaceMap = {
    width: surfaceImg.naturalWidth,
    height: surfaceImg.naturalHeight,
    scale: track.scale,
    data: readPixels(surfaceImg),
  }

  const mode7 = new Mode7Renderer(gl)
  const quads = new QuadRenderer(gl)
  const roadTex = createTexture(gl, roadImg, { mipmap: true })
  const skyTex = createTexture(gl, skyImg, { wrap: gl.REPEAT })
  const textures = {
    road: roadTex,
    sky: skyTex,
    trackSize: track.size,
    trackScale: track.scale,
    fog: hexToRgb(track.horizon.fog),
  }

  const spawn = track.spawn[0]!
  let world: World = createWorld(1, [
    { pos: { x: spawn.x, y: spawn.y }, facing: spawn.facing, characterId: PLAYER_CHARACTER },
  ])
  let previous: World = world
  let chase: ChaseState = initialChase(world.karts[0]!)

  const devices = new InputDevices()
  devices.attach(window)

  let accumulator = 0
  let last = performance.now()

  function render(): void {
    const kart = world.karts[0]!
    const cam = toMode7Camera(chase, kart)
    const view = { width: RACE_VIEW_1P.width, height: RACE_VIEW_1P.height }

    // --- race view: the top of the frame ---
    const raceBottom = FRAME_HEIGHT - RACE_VIEW_1P.height
    gl.viewport(0, raceBottom, view.width, view.height)
    gl.scissor(0, raceBottom, view.width, view.height)
    gl.enable(gl.SCISSOR_TEST)
    mode7.draw(cam, view, textures, raceBottom)

    quads.begin(view)
    const screen = worldToScreen(cam, view, kart.pos)
    if (screen) {
      // The kart occupies ~20 world units, so its on-screen size follows the
      // same projection as everything else rather than a magic constant.
      const size = Math.max(10, Math.min(96, screen.scale * 20))
      const { frame, mirror } = directionFrame(kart.facing, chase.yaw)
      const name = kart.drift.phase === 'hop' ? 'hop' : FRAME_NAMES[frame]!
      const tex = kartTextures.get(name)
      if (tex) {
        quads.texture(
          {
            x: screen.x - size / 2,
            y: screen.y - size + kart.hopHeight * -1.4,
            width: size,
            height: size,
          },
          tex,
          mirror,
        )
      }
    }

    // --- panel: the SNES bottom half ---
    gl.viewport(0, 0, PANEL_1P.width, PANEL_1P.height)
    gl.scissor(0, 0, PANEL_1P.width, PANEL_1P.height)
    const panel = { width: PANEL_1P.width, height: PANEL_1P.height }
    quads.begin(panel)
    quads.solid({ x: 0, y: 0, width: panel.width, height: panel.height }, [0.06, 0.06, 0.16])
    quads.solid({ x: 0, y: 0, width: panel.width, height: 2 }, [0.4, 0.4, 0.6])

    // the course map IS the track bitmap, exactly as it was on the SNES
    const mapSize = 68
    const mapX = (panel.width - mapSize) / 2
    const mapY = 6
    quads.texture({ x: mapX, y: mapY, width: mapSize, height: mapSize }, roadTex)

    const dotX = mapX + (kart.pos.x / track.size[0]) * mapSize
    const dotY = mapY + (kart.pos.y / track.size[1]) * mapSize
    quads.solid({ x: dotX - 2, y: dotY - 2, width: 4, height: 4 }, [1, 1, 1])

    // speed bar, so the tuning pass has something to read
    const speedFrac = Math.min(1, (kart.speed + kart.boost) / 2.2)
    quads.solid({ x: 8, y: panel.height - 12, width: 60, height: 5 }, [0.15, 0.15, 0.3])
    quads.solid({ x: 8, y: panel.height - 12, width: 60 * speedFrac, height: 5 },
      kart.boost > 0 ? [1, 0.85, 0.2] : [0.3, 0.9, 0.9])

    // mini-turbo charge, so you can see the drift paying off
    if (kart.drift.phase === 'drift') {
      const charge = Math.min(1, kart.drift.charge / 45)
      quads.solid({ x: panel.width - 68, y: panel.height - 12, width: 60, height: 5 }, [0.15, 0.15, 0.3])
      quads.solid({ x: panel.width - 68, y: panel.height - 12, width: 60 * charge, height: 5 },
        charge >= 1 ? [1, 0.9, 0.3] : [0.9, 0.4, 0.9])
    }
    gl.disable(gl.SCISSOR_TEST)
  }

  function frame(now: number): void {
    const { ticks, remainder } = stepAccumulator(accumulator, now - last)
    accumulator = remainder
    last = now

    const input: InputSnapshot = devices.sample(navigator.getGamepads?.() ?? [])
    for (let t = 0; t < ticks; t++) {
      previous = world
      world = advance(world, [input], surfaceMap, track.waypoints)
      chase = stepChase(chase, world.karts[0]!)
    }

    render()
    requestAnimationFrame(frame)
  }

  // Dev handle. The renderer can only ever show you a picture of the
  // simulation; this lets a test assert against the simulation itself.
  Object.defineProperty(window, '__kart', {
    value: {
      state: () => ({
        tick: world.tick,
        kart: structuredClone(world.karts[0]!),
        cameraYaw: chase.yaw,
      }),
      press: (code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code })),
      release: (code: string) => window.dispatchEvent(new KeyboardEvent('keyup', { code })),
      track: { name: track.name, laps: track.laps, waypoints: track.waypoints.length },
    },
    configurable: true,
  })

  requestAnimationFrame(frame)
  console.log(
    `super-kart: ${track.name}, ${track.laps} laps, ${track.waypoints.length} waypoints, ` +
      `${ANGLE_UNITS} angle units`,
  )
}

boot().catch((e: unknown) => fail(String(e instanceof Error ? e.stack ?? e.message : e)))
