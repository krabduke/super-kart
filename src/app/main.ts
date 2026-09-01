import { TrackModel } from '../sim/track3d'
import { createKart3, stepKart3, type Kart3 } from '../sim/kart3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'
import { angleDiff, cos, sin, wrapAngle } from '../sim/trig'
import { add, scale, v3 } from '../sim/vec'
import type { InputSnapshot } from '../sim/world'
import { getContext, createTexture } from '../render/gl'
import { SceneRenderer, type Billboard } from '../render/scene'
import { QuadRenderer } from '../render/quad'
import { buildMinimap } from '../render/minimap'
import { directionFrame } from '../render/sprites'
import { fitScreen, FRAME_WIDTH, FRAME_HEIGHT, MINIMAP } from '../render/screen'
import { InputDevices } from '../input/devices'
import { stepAccumulator } from './loop'

const PLAYER = 'nova'
const FRAME_NAMES = ['d0','d1','d2','d3','d4','d5','d6','d7','d8','hop','spin0','spin1','squash']

const CAMERA = {
  trail: 66,
  height: 27,
  lookAhead: 70,
  lookUp: 12,
  fovY: 0.95,
  yawStiffness: 0.13,
  boostFov: 0.12,
}

function fail(message: string): never {
  const pre = document.createElement('pre')
  pre.style.cssText =
    'color:#f88;background:#111;padding:24px;font:13px/1.6 ui-monospace,monospace;white-space:pre-wrap'
  pre.textContent = message
  document.body.replaceChildren(pre)
  throw new Error(message)
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.src = url
  await img.decode().catch(() => fail(`asset failed to load: ${url}\n\nRun "npm run art" — every sprite is generated.`))
  return img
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
  const track = new TrackModel(RAINBOW_ROAD)

  const atlas = (await fetch('/assets/atlas.json').then((r) => r.json()).catch(() =>
    fail('main: could not load /assets/atlas.json — run "npm run art"'),
  )) as { frames: Record<string, { file: string }> }

  const kartTextures = new Map<string, WebGLTexture>()
  await Promise.all(
    FRAME_NAMES.map(async (name) => {
      const entry = atlas.frames[`${PLAYER}_${name}`]
      if (!entry) fail(`main: atlas.json has no frame "${PLAYER}_${name}"`)
      kartTextures.set(name, createTexture(gl, await loadImage(`/assets/${entry.file}`)))
    }),
  )

  const scene = new SceneRenderer(gl, track)
  const quads = new QuadRenderer(gl)
  const { canvas: mapCanvas, projection } = buildMinimap(track)
  const mapTexture = createTexture(gl, mapCanvas)

  let kart: Kart3 = createKart3(track, 0, 0, PLAYER)
  let camYaw = kart.facing
  let fov = CAMERA.fovY

  const devices = new InputDevices()
  devices.attach(window)

  let accumulator = 0
  let last = performance.now()
  const startedAt = performance.now()
  let running = true
  let rafId = 0

  function stepCamera(): void {
    camYaw = wrapAngle(camYaw + angleDiff(kart.facing, camYaw) * CAMERA.yawStiffness)
    const target = CAMERA.fovY + (kart.boost > 0 ? CAMERA.boostFov : 0)
    fov += (target - fov) * 0.08
  }

  function render(time: number): void {
    const frame = track.frameAt(kart.sHint)
    const up = frame.up
    const back = v3(-cos(camYaw), 0, -sin(camYaw))
    const ahead = v3(cos(camYaw), 0, sin(camYaw))

    const eye = add(add(kart.pos, scale(back, CAMERA.trail)), scale(up, CAMERA.height))
    const look = add(add(kart.pos, scale(ahead, CAMERA.lookAhead)), scale(up, CAMERA.lookUp))

    // Banking rolls the camera with the road. It is the single cheapest thing
    // that makes a banked corner feel banked rather than just look tilted.
    const billboards: Billboard[] = []
    const { frame: spriteFrame, mirror } = directionFrame(kart.facing, camYaw)
    const name = kart.drift.phase === 'hop' || !kart.grounded ? 'hop' : FRAME_NAMES[spriteFrame]!
    const texture = kartTextures.get(name)
    if (texture) {
      billboards.push({ pos: kart.pos, width: 30, height: 30, texture, mirror })
    }

    gl.viewport(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    scene.render(
      { eye, target: look, up, fovY: fov },
      { width: FRAME_WIDTH, height: FRAME_HEIGHT },
      time / 1000,
      billboards,
    )

    // --- HUD overlay ---
    gl.disable(gl.DEPTH_TEST)
    quads.begin({ width: FRAME_WIDTH, height: FRAME_HEIGHT })
    quads.solid({ x: MINIMAP.x - 3, y: MINIMAP.y - 3, width: MINIMAP.width + 6, height: MINIMAP.height + 6 }, [0.85, 0.88, 1])
    quads.solid(MINIMAP, [0.04, 0.03, 0.12])
    quads.texture(MINIMAP, mapTexture)

    const here = projection.toMap(kart.pos.x, kart.pos.z)
    quads.solid(
      { x: MINIMAP.x + here.u * MINIMAP.width - 3, y: MINIMAP.y + here.v * MINIMAP.height - 3, width: 6, height: 6 },
      [1, 1, 1],
    )

    const speedFrac = Math.min(1, (kart.speed + kart.boost) / 2.4)
    quads.solid({ x: 12, y: FRAME_HEIGHT - 22, width: 140, height: 8 }, [0.1, 0.1, 0.22])
    quads.solid({ x: 12, y: FRAME_HEIGHT - 22, width: 140 * speedFrac, height: 8 },
      kart.boost > 0 ? [1, 0.86, 0.25] : [0.35, 0.95, 0.95])

    if (kart.drift.phase === 'drift') {
      const charge = Math.min(1, kart.drift.charge / 45)
      quads.solid({ x: FRAME_WIDTH - 152, y: FRAME_HEIGHT - 22, width: 140, height: 8 }, [0.1, 0.1, 0.22])
      quads.solid({ x: FRAME_WIDTH - 152, y: FRAME_HEIGHT - 22, width: 140 * charge, height: 8 },
        charge >= 1 ? [1, 0.92, 0.35] : [0.95, 0.4, 0.95])
    }
  }

  function tick(now: number): void {
    const { ticks, remainder } = stepAccumulator(accumulator, now - last)
    accumulator = remainder
    last = now

    const input: InputSnapshot = devices.sample(navigator.getGamepads?.() ?? [])
    for (let t = 0; t < ticks; t++) {
      stepKart3(kart, input, track)
      stepCamera()
    }
    render(now - startedAt)
    if (running) rafId = requestAnimationFrame(tick)
  }

  Object.defineProperty(window, '__kart', {
    value: {
      state: () => ({
        pos: { ...kart.pos },
        facing: kart.facing,
        speed: kart.speed,
        boost: kart.boost,
        grounded: kart.grounded,
        drift: { ...kart.drift },
        respawn: { ...kart.respawn },
        progress: kart.progress,
        trackLength: track.length,
      }),
      press: (code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code })),
      release: (code: string) => window.dispatchEvent(new KeyboardEvent('keyup', { code })),
      reset: () => { kart = createKart3(track, 0, 0, PLAYER); camYaw = kart.facing },
      // Halting the loop lets a screenshot capture a settled frame; a canvas
      // redrawing every rAF starves the compositor and the capture times out.
      pause: () => { running = false; cancelAnimationFrame(rafId) },
      resume: () => {
        if (running) return
        running = true
        last = performance.now()
        rafId = requestAnimationFrame(tick)
      },
      /**
       * Draw a frame and read it straight back out of the framebuffer.
       * Playwright's page screenshot times out against this canvas, and
       * readPixels is both more reliable and gives exactly the rendered frame
       * rather than whatever the compositor happened to have.
       */
      snapshot: (scaleDown = 1, quality = 0.72): string => {
        render(performance.now() - startedAt)
        const pixels = new Uint8Array(FRAME_WIDTH * FRAME_HEIGHT * 4)
        gl.readPixels(0, 0, FRAME_WIDTH, FRAME_HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        const out = document.createElement('canvas')
        out.width = FRAME_WIDTH
        out.height = FRAME_HEIGHT
        const ctx = out.getContext('2d')
        if (!ctx) throw new Error('snapshot: no 2D context')
        const image = ctx.createImageData(FRAME_WIDTH, FRAME_HEIGHT)
        const rowBytes = FRAME_WIDTH * 4
        for (let y = 0; y < FRAME_HEIGHT; y++) {
          // GL reads bottom-up; an image is top-down.
          const from = (FRAME_HEIGHT - 1 - y) * rowBytes
          image.data.set(pixels.subarray(from, from + rowBytes), y * rowBytes)
        }
        ctx.putImageData(image, 0, 0)
        if (scaleDown <= 1) return out.toDataURL('image/png')
        const small = document.createElement('canvas')
        small.width = Math.round(FRAME_WIDTH / scaleDown)
        small.height = Math.round(FRAME_HEIGHT / scaleDown)
        const sctx = small.getContext('2d')
        if (!sctx) throw new Error('snapshot: no 2D context')
        sctx.drawImage(out, 0, 0, small.width, small.height)
        return small.toDataURL('image/jpeg', quality)
      },
      /** Advance exactly n simulation ticks while paused, then draw once. */
      step: (n: number, input: Partial<InputSnapshot> = {}) => {
        const snapshot = { steer: 0, accel: false, brake: false, hop: false, item: false, ...input } as InputSnapshot
        for (let i = 0; i < n; i++) { stepKart3(kart, snapshot, track); stepCamera() }
        render(performance.now() - startedAt)
      },
    },
    configurable: true,
  })

  rafId = requestAnimationFrame(tick)
  console.log(`super-kart: Rainbow Road, ${track.length.toFixed(0)} units round`)
}

boot().catch((e: unknown) => fail(String(e instanceof Error ? (e.stack ?? e.message) : e)))
