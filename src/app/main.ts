import { TrackModel } from '../sim/track3d'
import { TRACKS, resolveFeatures, type TrackDefinition } from '../content/tracks'
import { advanceRace, bestLap, createRace, isFinalLap, COUNTDOWN_TICKS, ENGINE_CLASSES, type EngineClass, type Racer, type World } from '../sim/race'
import { aiInput, createAi } from '../sim/ai'
import { ITEM_RULES } from '../sim/items'
import { TUNING } from '../sim/tuning'
import { angleDiff, cos, sin, wrapAngle } from '../sim/trig'
import { add, scale, v3, type Vec3 } from '../sim/vec'
import type { InputSnapshot } from '../sim/world'
import { getContext, createTexture } from '../render/gl'
import { SceneRenderer, type Billboard } from '../render/scene'
import { QuadRenderer } from '../render/quad'
import { buildMinimap } from '../render/minimap'
import { directionFrame } from '../render/sprites'
import { drawText, ordinal, formatTime, type FontAtlas } from '../render/text'
import { fitScreen, FRAME_WIDTH, FRAME_HEIGHT, MINIMAP } from '../render/screen'
import { InputDevices } from '../input/devices'
import { stepAccumulator } from './loop'
import { ChipSynth } from '../audio/chip'
import { GameAudio } from '../audio/game-audio'
import { CHARACTERS } from '../content/characters'
import { createGrandPrix, currentCourse, recordResults, pointsFor, type GrandPrix } from '../sim/grandprix'

const FRAME_NAMES = ['d0','d1','d2','d3','d4','d5','d6','d7','d8','hop','spin0','spin1','squash']

const CAMERA = {
  trail: 66, height: 27, lookAhead: 70, lookUp: 12,
  fovY: 0.95, yawStiffness: 0.13, boostFov: 0.12,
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
  await img.decode().catch(() => fail(`asset failed to load: ${url}\n\nRun "npm run art".`))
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

  const atlas = (await fetch('/assets/atlas.json').then((r) => r.json()).catch(() =>
    fail('main: could not load /assets/atlas.json — run "npm run art"'),
  )) as {
    frames: Record<string, { file: string; w: number; h: number }>
    font: { file: string; cellW: number; cellH: number; columns: number; charset: string[] }
  }

  const textures = new Map<string, WebGLTexture>()
  const loadFrame = async (key: string) => {
    const entry = atlas.frames[key]
    if (!entry) fail(`main: atlas.json has no frame "${key}" — run "npm run art"`)
    textures.set(key, createTexture(gl, await loadImage(`/assets/${entry.file}`)))
  }

  await Promise.all([
    ...CHARACTERS.flatMap((c) => FRAME_NAMES.map((n) => loadFrame(`${c.id}_${n}`))),
    ...['boost', 'shell', 'homing', 'slick', 'star', 'bolt', 'ghost', 'feather'].map((k) => loadFrame(`item_${k}`)),
    loadFrame('pickup_itembox'),
    loadFrame('pickup_coin'),
    loadFrame('pickup_spark'),
    loadFrame('pickup_flame'),
    loadFrame('pickup_shadow'),
    loadFrame('pickup_speedline'),
  ])

  const fontImage = await loadImage(`/assets/${atlas.font.file}`)
  const font: FontAtlas = {
    texture: createTexture(gl, fontImage),
    cellW: atlas.font.cellW,
    cellH: atlas.font.cellH,
    columns: atlas.font.columns,
    charset: atlas.font.charset,
    imageWidth: fontImage.naturalWidth,
    imageHeight: fontImage.naturalHeight,
  }

  const quads = new QuadRenderer(gl)
  const ids = CHARACTERS.map((c) => c.id)

  // Everything below is rebuilt when the track changes: the mesh, the sky
  // theme and the minimap are all derived from the track definition.
  let definition: TrackDefinition = TRACKS[0]!
  let track = (() => {
    const measured = new TrackModel(definition.controlPoints, definition.theme.shoulderWidth)
    return new TrackModel(definition.controlPoints, definition.theme.shoulderWidth, resolveFeatures(definition.features, measured.length))
  })()
  let scene = new SceneRenderer(gl, track, definition.theme)
  let minimap = buildMinimap(track)
  let mapTexture = createTexture(gl, minimap.canvas)
  let world: World = createRace(track, 1, ids, definition.laps, ENGINE_CLASSES[2])
  let finishedAt = 0
  let camYaw = world.racers[0]!.facing
  let fov = CAMERA.fovY

  type Mode = 'character' | 'course' | 'race' | 'results' | 'standings'
  let mode: Mode = 'character'
  let selected = 0
  let chosenCharacter = 4
  let chosenEngine = 2
  let grandPrix: GrandPrix | null = null
  const engine = (): EngineClass => ENGINE_CLASSES[chosenEngine]!

  /** The player's pick races first; the rest of the roster fills the grid. */
  function raceRoster(): string[] {
    const mine = CHARACTERS[chosenCharacter]!.id
    return [mine, ...CHARACTERS.filter((c) => c.id !== mine).map((c) => c.id)]
  }

  function loadTrack(index: number): void {
    useTrack(TRACKS[((index % TRACKS.length) + TRACKS.length) % TRACKS.length]!)
  }

  function startRace(): void {
    world = createRace(track, Date.now() & 0xffff, raceRoster(), definition.laps, engine())
    camYaw = world.racers[0]!.facing
    fov = CAMERA.fovY
    bannerText = ''
    bannerTicks = 0
    lastAnnouncedLap = 1
    placeFlashTicks = 0
  }

  function useTrack(def: TrackDefinition): void {
    definition = def
    audio?.setTrack(def.id)
    // Two passes: the lap length is not known until the spline exists, and
    // features are authored as a fraction of the lap.
    const measured = new TrackModel(def.controlPoints, def.theme.shoulderWidth)
    track = new TrackModel(def.controlPoints, def.theme.shoulderWidth, resolveFeatures(def.features, measured.length))
    scene = new SceneRenderer(gl, track, def.theme)
    minimap = buildMinimap(track)
    mapTexture = createTexture(gl, minimap.canvas)
    startRace()
  }

  const previewTextures = TRACKS.map((t) =>
    createTexture(gl, buildMinimap(new TrackModel(t.controlPoints, t.theme.shoulderWidth), 192).canvas),
  )

  const devices = new InputDevices()
  devices.attach(window)

  // Audio cannot start until the page has had a gesture, so it is built on the
  // first key rather than at boot — constructing it eagerly gives a suspended
  // context that silently never plays.
  let audio: GameAudio | null = null
  let soundOn = true
  function ensureAudio(): void {
    if (audio || !soundOn) return
    try {
      audio = new GameAudio(new ChipSynth())
      audio.setTrack(definition.id)
      void audio.synth.resume()
    } catch {
      // No audio context available (some embedded browsers). The game is still
      // entirely playable; failing loudly here would help nobody.
      soundOn = false
    }
  }

  // Announcements: a banner fades after a moment rather than sitting there.
  let bannerText = ''
  let bannerTicks = 0
  let lastAnnouncedLap = 1
  let placeFlashTicks = 0
  let placeWentUp = false
  let lookBehind = false

  let accumulator = 0
  let last = performance.now()
  const startedAt = performance.now()
  let running = true
  let rafId = 0

  const player = (): Racer => world.racers.find((r) => r.isPlayer)!

  /**
   * Lap banners and the position flash.
   *
   * Kept out of the render path and called by everything that advances the
   * race, so the debug driver sees the same announcements the real loop does —
   * living only inside tick() meant they never fired under test.
   */
  function updateAnnouncements(ticks: number): void {
    const p = player()
    if (p.lap > lastAnnouncedLap) {
      lastAnnouncedLap = p.lap
      if (isFinalLap(p, definition.laps)) {
        bannerText = 'FINAL LAP'
        bannerTicks = 170
      } else {
        bannerText = `LAP ${p.lap}`
        bannerTicks = 90
      }
    }
    if (p.place !== p.previousPlace) {
      placeWentUp = p.place < p.previousPlace
      placeFlashTicks = 60
    }
    if (bannerTicks > 0) bannerTicks -= ticks
    if (placeFlashTicks > 0) placeFlashTicks -= ticks
  }

  function stepCamera(): void {
    const p = player()
    camYaw = wrapAngle(camYaw + angleDiff(p.facing, camYaw) * CAMERA.yawStiffness)
    fov += (CAMERA.fovY + (p.boost > 0 ? CAMERA.boostFov : 0) - fov) * 0.08
  }

  function kartBillboard(racer: Racer, time: number, viewYaw: number): Billboard | null {
    const { frame, mirror } = directionFrame(racer.facing, viewYaw)
    let name = FRAME_NAMES[frame]!
    if (racer.spinOut > 0) name = Math.floor(time * 14) % 2 === 0 ? 'spin0' : 'spin1'
    else if (racer.drift.phase === 'hop' || !racer.grounded) name = 'hop'
    const texture = textures.get(`${racer.characterId}_${name}`)
    if (!texture) return null
    const size = racer.shrunk > 0 ? 17 : 30
    return { pos: racer.pos, width: size, height: size, texture, mirror }
  }

  /** Drift sparks, boost flames, and the shadow that keeps a kart on the road. */
  function effectsFor(racer: Racer, time: number, list: Billboard[]): void {
    const behind = v3(-cos(racer.heading), 0, -sin(racer.heading))
    const across = v3(-behind.z, 0, behind.x)

    // The shadow stays on the ROAD while the kart leaves it. Baked into the
    // sprite it rose with every hop, which is what made jumps look weightless.
    const shadow = textures.get('pickup_shadow')
    if (shadow) {
      const frame = track.frameAt(racer.sHint)
      const surface = track.query(racer.pos, racer.sHint).surface
      const height = Math.max(0, racer.hopHeight)
      const shrink = 1 / (1 + height * 0.05)
      list.push({
        pos: add(surface, scale(frame.up, 0.35)),
        width: 20 * shrink, height: 20 * shrink,
        texture: shadow, mirror: false,
        tint: [0.06, 0.05, 0.12],
        flat: true, normal: frame.up, forward: frame.forward,
      })
    }

    if (racer.drift.phase === 'drift' && racer.grounded) {
      const spark = textures.get('pickup_spark')
      if (spark) {
        // Colour tracks the charge, so you can see the mini-turbo coming
        // without reading the bar: blue, then orange, then white-hot.
        // One colour per tier, as modern Mario Kart does: you read the tier off
        // the sparks without ever looking at a bar.
        const tier = racer.drift.tier
        const tint: [number, number, number] =
          tier >= 3 ? [0.78, 0.42, 1] : tier === 2 ? [1, 0.58, 0.15] : tier === 1 ? [0.42, 0.72, 1] : [0.75, 0.8, 0.9]
        const size = 5 + tier * 2.6
        for (const side of [-1, 1]) {
          const jitter = ((Math.floor(time * 40) * 37 + side * 13) % 7) / 7 - 0.5
          const at = add(add(racer.pos, scale(behind, 9)), scale(across, side * (7 + jitter * 3)))
          list.push({
            pos: add(at, v3(0, 2 + jitter, 0)),
            width: size, height: size,
            texture: spark, mirror: false, tint,
          })
        }
      }
    }

    if (racer.boost > 0) {
      const flame = textures.get('pickup_flame')
      if (flame) {
        const flicker = 1 + (((Math.floor(time * 30) * 61) % 5) / 5) * 0.5
        list.push({
          pos: add(add(racer.pos, scale(behind, 13)), v3(0, 3, 0)),
          width: 12, height: 15 * flicker, texture: flame, mirror: false,
          tint: [1, 0.95, 0.7],
        })
      }
    }
  }

  function worldBillboards(time: number, viewYaw: number): Billboard[] {
    const list: Billboard[] = []
    for (const racer of world.racers) {
      effectsFor(racer, time, list)
      const b = kartBillboard(racer, time, viewYaw)
      if (b) list.push(b)
    }

    const box = textures.get('pickup_itembox')
    if (box) {
      for (const p of world.boxes) {
        if (p.respawn > 0) continue
        const bob = Math.sin(time * 2 + p.s) * 2
        list.push({ pos: track.place(p.s, p.lateral, 12 + bob), width: 17, height: 17, texture: box, mirror: false })
      }
    }

    const coin = textures.get('pickup_coin')
    if (coin) {
      for (const p of world.coins) {
        if (p.respawn > 0) continue
        // Spin by squeezing the billboard horizontally — cheaper than frames,
        // and at this size indistinguishable from them.
        const spin = Math.abs(Math.cos(time * 3 + p.s * 0.05))
        list.push({ pos: track.place(p.s, p.lateral, 9), width: 2 + 11 * spin, height: 13, texture: coin, mirror: false })
      }
    }

    for (const p of world.projectiles) {
      const key = p.kind === 'slick' ? 'item_slick' : p.kind === 'homing' ? 'item_homing' : 'item_shell'
      const texture = textures.get(key)
      if (texture) {
        list.push({ pos: track.place(p.s, p.lateral, 7), width: 15, height: 15, texture, mirror: false })
      }
    }
    return list
  }

  function drawHud(time: number): void {
    const p = player()
    gl.disable(gl.DEPTH_TEST)
    quads.begin({ width: FRAME_WIDTH, height: FRAME_HEIGHT })

    // minimap
    quads.solid({ x: MINIMAP.x - 3, y: MINIMAP.y - 3, width: MINIMAP.width + 6, height: MINIMAP.height + 6 }, [0.85, 0.88, 1])
    quads.solid(MINIMAP, [0.04, 0.03, 0.12])
    quads.texture(MINIMAP, mapTexture)
    for (const racer of world.racers) {
      const at = minimap.projection.toMap(racer.pos.x, racer.pos.z)
      const size = racer.isPlayer ? 7 : 5
      const spec = CHARACTERS.find((c) => c.id === racer.characterId)
      const tint: [number, number, number] = racer.isPlayer
        ? [1, 1, 1]
        : [((spec?.body ?? 0) >> 16 & 255) / 255, ((spec?.body ?? 0) >> 8 & 255) / 255, ((spec?.body ?? 0) & 255) / 255]
      quads.solid(
        { x: MINIMAP.x + at.u * MINIMAP.width - size / 2, y: MINIMAP.y + at.v * MINIMAP.height - size / 2, width: size, height: size },
        tint,
      )
    }

    // lap + position
    drawText(quads, font, `LAP ${Math.min(p.lap, definition.laps)}/${definition.laps}`, FRAME_WIDTH - 12, 12, { scale: 2, align: 'right' })
    // Position, flashing green on a gain and red on a loss.
    const placeTint: [number, number, number] =
      placeFlashTicks > 0 && Math.floor(time * 12) % 2 === 0
        ? (placeWentUp ? [0.5, 1, 0.55] : [1, 0.45, 0.4])
        : [1, 1, 1]
    drawText(quads, font, ordinal(p.place), 14, FRAME_HEIGHT - 46, { scale: 4, tint: placeTint })
    drawText(quads, font, formatTime(Math.max(0, world.raceTick)), FRAME_WIDTH - 12, 36, { scale: 1.6, align: 'right' })
    const best = bestLap(p)
    if (best !== null) {
      drawText(quads, font, `BEST ${formatTime(best)}`, FRAME_WIDTH - 12, 74, {
        scale: 1.0, align: 'right', tint: [0.7, 0.9, 0.75],
      })
    }
    drawText(quads, font, `LAP  ${formatTime(Math.max(0, world.raceTick - p.lapStartTick))}`, FRAME_WIDTH - 12, 90, {
      scale: 1.0, align: 'right', tint: [0.62, 0.66, 0.85],
    })

    // item slot
    const slot = { x: FRAME_WIDTH / 2 - 22, y: 10, width: 44, height: 44 }
    quads.solid({ x: slot.x - 2, y: slot.y - 2, width: slot.width + 4, height: slot.height + 4 }, [0.9, 0.92, 1])
    quads.solid(slot, [0.08, 0.07, 0.18])
    if (p.itemRollTicks > 0) {
      const spinning = ['boost', 'shell', 'star', 'bolt', 'slick', 'homing', 'ghost', 'feather']
      const t = textures.get(`item_${spinning[Math.floor(time * 22) % spinning.length]}`)
      if (t) quads.texture({ x: slot.x + 6, y: slot.y + 6, width: 32, height: 32 }, t)
    } else if (p.item) {
      const t = textures.get(`item_${p.item}`)
      if (t) quads.texture({ x: slot.x + 6, y: slot.y + 6, width: 32, height: 32 }, t)
    }

    // coins
    const coinTex = textures.get('pickup_coin')
    if (coinTex) quads.texture({ x: 14, y: FRAME_HEIGHT - 74, width: 20, height: 20 }, coinTex)
    drawText(quads, font, `${p.coins}`, 38, FRAME_HEIGHT - 72, { scale: 2 })

    // speed and drift charge
    const speedFrac = Math.min(1, (p.speed + p.boost) / 2.4)
    quads.solid({ x: FRAME_WIDTH - 152, y: FRAME_HEIGHT - 22, width: 140, height: 8 }, [0.1, 0.1, 0.22])
    quads.solid({ x: FRAME_WIDTH - 152, y: FRAME_HEIGHT - 22, width: 140 * speedFrac, height: 8 },
      p.boost > 0 ? [1, 0.86, 0.25] : [0.35, 0.95, 0.95])
    // Drift charge, marked at each tier boundary so you can see what a longer
    // slide is buying rather than guessing.
    if (p.drift.phase === 'drift') {
      const full = TUNING.ultraTurboTicks
      const charge = Math.min(1, p.drift.charge / full)
      const bar = { x: FRAME_WIDTH - 152, y: FRAME_HEIGHT - 34, width: 140, height: 6 }
      const tint: [number, number, number] =
        p.drift.tier >= 3 ? [0.78, 0.42, 1] : p.drift.tier === 2 ? [1, 0.58, 0.15] : p.drift.tier === 1 ? [0.42, 0.72, 1] : [0.5, 0.5, 0.6]
      quads.solid(bar, [0.1, 0.1, 0.22])
      quads.solid({ ...bar, width: bar.width * charge }, tint)
      for (const mark of [TUNING.miniTurboTicks, TUNING.superTurboTicks]) {
        quads.solid({ x: bar.x + bar.width * (mark / full), y: bar.y - 1, width: 1, height: 8 }, [0.85, 0.88, 1])
      }
    }

    // Slipstream, shown only while it is actually building.
    if (p.draftCharge > 0) {
      const draft = Math.min(1, p.draftCharge / TUNING.draftChargeTicks)
      quads.solid({ x: FRAME_WIDTH - 152, y: FRAME_HEIGHT - 44, width: 140, height: 4 }, [0.1, 0.1, 0.22])
      quads.solid({ x: FRAME_WIDTH - 152, y: FRAME_HEIGHT - 44, width: 140 * draft, height: 4 }, [0.55, 0.95, 1])
      if (draft >= 1) drawText(quads, font, 'SLIPSTREAM', FRAME_WIDTH - 152, FRAME_HEIGHT - 60, { scale: 1.1, tint: [0.6, 1, 1] })
    }

    drawText(quads, font, world.engine.label, FRAME_WIDTH - 12, 58, { scale: 1.1, align: 'right', tint: [0.7, 0.75, 0.95] })

    // Speed lines while boosting: drawn from the edges inward, which reads as
    // motion without obscuring the road you are trying to steer along.
    const line = textures.get('pickup_speedline')
    if (line && p.boost > 0.02) {
      const strength = Math.min(1, p.boost / 0.5)
      for (let i = 0; i < 10; i++) {
        const seed = (i * 2654435761) >>> 0
        const side = i % 2 === 0 ? -1 : 1
        const drift = ((seed >>> 8) % 100) / 100
        const x = FRAME_WIDTH / 2 + side * (110 + drift * 120)
        const y = 40 + ((seed >>> 3) % 260) + ((time * 260) % 60)
        quads.texture(
          { x, y: y % (FRAME_HEIGHT - 40), width: 4, height: 26 + strength * 26 },
          line, false, [0.85, 0.95, 1],
        )
      }
    }

    if (bannerTicks > 0 && world.phase === 'racing') {
      const flash = bannerText === 'FINAL LAP' && Math.floor(time * 8) % 2 === 0
      drawText(quads, font, bannerText, FRAME_WIDTH / 2, 128, {
        scale: 3.4, align: 'centre', tint: flash ? [1, 0.5, 0.4] : [1, 0.92, 0.4],
      })
    }

    if (lookBehind) {
      drawText(quads, font, 'LOOKING BACK', FRAME_WIDTH / 2, FRAME_HEIGHT - 46, {
        scale: 1.3, align: 'centre', tint: [0.75, 0.85, 1],
      })
    }

    // countdown and finish
    if (world.phase === 'countdown') {
      const seconds = Math.ceil(world.countdown / 60)
      const label = seconds > 3 ? 'READY' : seconds > 0 ? String(seconds) : 'GO!'
      const pulse = 6 + (1 - (world.countdown % 60) / 60) * 2
      drawText(quads, font, label, FRAME_WIDTH / 2, FRAME_HEIGHT / 2 - 40, {
        scale: label.length > 2 ? 4 : pulse, align: 'centre',
        tint: seconds > 0 ? [1, 0.95, 0.4] : [0.5, 1, 0.6],
      })
    } else if (p.finished) {
      drawText(quads, font, 'FINISH', FRAME_WIDTH / 2, FRAME_HEIGHT / 2 - 60, { scale: 5, align: 'centre', tint: [1, 0.9, 0.35] })
      drawText(quads, font, `${ordinal(p.place)} PLACE`, FRAME_WIDTH / 2, FRAME_HEIGHT / 2 - 4, { scale: 2.4, align: 'centre' })
      drawText(quads, font, 'PRESS R TO RESTART', FRAME_WIDTH / 2, FRAME_HEIGHT / 2 + 36, { scale: 1.4, align: 'centre', tint: [0.8, 0.85, 1] })
    }
  }

  function render(time: number): void {
    if (mode !== 'race') {
      audio?.stopAll()
      gl.viewport(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
      gl.clearColor(0.05, 0.04, 0.13, 1)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      if (mode === 'character') drawCharacterSelect(time / 1000)
      else if (mode === 'course') drawSelect(time / 1000)
      else if (mode === 'results') drawResults()
      else drawStandings()
      return
    }
    const p = player()
    const frame = track.frameAt(p.sHint)
    const up: Vec3 = frame.up
    // Look behind: the camera swings to the far side and looks back down the
    // track, which is the only way to see a shell coming.
    const viewYaw = lookBehind ? wrapAngle(camYaw + 2048) : camYaw
    const back = v3(-cos(viewYaw), 0, -sin(viewYaw))
    const ahead = v3(cos(viewYaw), 0, sin(viewYaw))
    const eye = add(add(p.pos, scale(back, CAMERA.trail)), scale(up, CAMERA.height))
    const look = add(add(p.pos, scale(ahead, CAMERA.lookAhead)), scale(up, CAMERA.lookUp))

    gl.viewport(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    scene.render(
      { eye, target: look, up, fovY: fov },
      { width: FRAME_WIDTH, height: FRAME_HEIGHT },
      time / 1000,
      worldBillboards(time / 1000, viewYaw),
    )
    drawHud(time / 1000)
  }

  function panel(x: number, y: number, w: number, h: number): void {
    quads.solid({ x: x - 3, y: y - 3, width: w + 6, height: h + 6 }, [0.8, 0.84, 1])
    quads.solid({ x, y, width: w, height: h }, [0.05, 0.05, 0.14])
  }

  function statBar(x: number, y: number, value: number, tint: [number, number, number]): void {
    const width = 62
    quads.solid({ x, y, width, height: 5 }, [0.16, 0.16, 0.28])
    quads.solid({ x, y, width: width * Math.max(0, Math.min(1, value)), height: 5 }, tint)
  }

  function drawCharacterSelect(time: number): void {
    gl.disable(gl.DEPTH_TEST)
    quads.begin({ width: FRAME_WIDTH, height: FRAME_HEIGHT })
    quads.solid({ x: 0, y: 0, width: FRAME_WIDTH, height: FRAME_HEIGHT }, [0.05, 0.04, 0.13])
    drawText(quads, font, 'CHOOSE YOUR RACER', FRAME_WIDTH / 2, 20, { scale: 2.2, align: 'centre', tint: [1, 0.9, 0.4] })

    CHARACTERS.forEach((c, i) => {
      const col = i % 4
      const row = Math.floor(i / 4)
      const x = 26 + col * 110
      const y = 62 + row * 96
      const active = i === chosenCharacter
      if (active) {
        const pulse = 0.5 + 0.25 * Math.abs(Math.sin(time * 3))
        quads.solid({ x: x - 6, y: y - 6, width: 96, height: 88 }, [pulse * 0.4, pulse * 0.35, pulse * 0.9])
      }
      quads.solid({ x: x - 2, y: y - 2, width: 88, height: 80 }, [0.08, 0.08, 0.18])
      const tex = textures.get(`${c.id}_d8`)
      if (tex) quads.texture({ x: x + 10, y, width: 64, height: 64 }, tex)
      drawText(quads, font, c.name, x + 42, y + 66, {
        scale: 1.1, align: 'centre', tint: active ? [1, 1, 1] : [0.62, 0.66, 0.82],
      })
    })

    const pick = CHARACTERS[chosenCharacter]!
    const box = { x: 96, y: FRAME_HEIGHT - 88, w: 288, h: 62 }
    panel(box.x, box.y, box.w, box.h)
    drawText(quads, font, pick.weightClass.toUpperCase(), box.x + 10, box.y + 8, { scale: 1.3, tint: [1, 0.85, 0.4] })
    const rows: [string, number, [number, number, number]][] = [
      ['SPEED', (pick.stats.topSpeed - 0.85) / 0.35, [0.4, 0.95, 1]],
      ['ACCEL', (pick.stats.accel - 0.75) / 0.55, [0.5, 1, 0.6]],
      ['GRIP', (pick.stats.handling - 0.8) / 0.45, [1, 0.75, 0.4]],
    ]
    rows.forEach(([label, value, tint], i) => {
      drawText(quads, font, label, box.x + 118, box.y + 8 + i * 17, { scale: 1.1, tint: [0.75, 0.8, 0.95] })
      statBar(box.x + 190, box.y + 11 + i * 17, value, tint)
    })

    drawText(quads, font, 'ARROWS CHOOSE    Z CONFIRM', FRAME_WIDTH / 2, FRAME_HEIGHT - 18, {
      scale: 1.2, align: 'centre', tint: [0.65, 0.7, 0.9],
    })
  }

  function drawResults(): void {
    gl.disable(gl.DEPTH_TEST)
    quads.begin({ width: FRAME_WIDTH, height: FRAME_HEIGHT })
    quads.solid({ x: 0, y: 0, width: FRAME_WIDTH, height: FRAME_HEIGHT }, [0.04, 0.04, 0.12])
    drawText(quads, font, 'RESULTS', FRAME_WIDTH / 2, 18, { scale: 2.6, align: 'centre', tint: [1, 0.9, 0.4] })
    drawText(quads, font, definition.name, FRAME_WIDTH / 2, 48, { scale: 1.3, align: 'centre', tint: [0.7, 0.75, 0.95] })

    drawText(quads, font, 'COINS', 282, 62, { scale: 0.9, tint: [0.55, 0.6, 0.78] })
    if (grandPrix) drawText(quads, font, 'PTS', 322, 62, { scale: 0.9, tint: [0.55, 0.6, 0.78] })
    drawText(quads, font, 'TIME', 442, 62, { scale: 0.9, align: 'right', tint: [0.55, 0.6, 0.78] })

    const order = [...world.racers].sort((a, b) => a.place - b.place)
    order.forEach((racer, i) => {
      const y = 78 + i * 29
      const mine = racer.isPlayer
      if (mine) quads.solid({ x: 40, y: y - 5, width: 400, height: 27 }, [0.18, 0.16, 0.42])
      const spec = CHARACTERS.find((c) => c.id === racer.characterId)!
      drawText(quads, font, ordinal(racer.place), 52, y, { scale: 1.5, tint: [1, 0.88, 0.4] })
      const tex = textures.get(`${racer.characterId}_d8`)
      if (tex) quads.texture({ x: 108, y: y - 4, width: 26, height: 26 }, tex)
      drawText(quads, font, spec.name, 142, y, { scale: 1.4, tint: mine ? [1, 1, 1] : [0.72, 0.76, 0.9] })
      // Columns are spaced so the widest value in each still clears the next:
      // a right-aligned time is ~64px, so points must end before x=376.
      drawText(quads, font, `${racer.coins}`, 282, y, { scale: 1.3, tint: [1, 0.85, 0.3] })
      if (grandPrix) {
        drawText(quads, font, `+${pointsFor(racer.place)}`, 322, y, { scale: 1.3, tint: [0.6, 1, 0.7] })
      }
      drawText(quads, font, formatTime(racer.finishTick ?? 0), 442, y, { scale: 1.0, align: 'right', tint: [0.65, 0.7, 0.88] })
    })

    drawText(quads, font, 'Z CONTINUE', FRAME_WIDTH / 2, FRAME_HEIGHT - 18, {
      scale: 1.3, align: 'centre', tint: [0.65, 0.7, 0.9],
    })
  }

  function drawStandings(): void {
    gl.disable(gl.DEPTH_TEST)
    quads.begin({ width: FRAME_WIDTH, height: FRAME_HEIGHT })
    quads.solid({ x: 0, y: 0, width: FRAME_WIDTH, height: FRAME_HEIGHT }, [0.04, 0.04, 0.12])
    const gp = grandPrix!
    drawText(quads, font, gp.finished ? 'FINAL STANDINGS' : 'STANDINGS', FRAME_WIDTH / 2, 18, {
      scale: 2.2, align: 'centre', tint: [1, 0.9, 0.4],
    })
    drawText(quads, font, `ROUND ${Math.min(gp.round, gp.courses.length)}/${gp.courses.length}`, FRAME_WIDTH / 2, 48, {
      scale: 1.3, align: 'centre', tint: [0.7, 0.75, 0.95],
    })

    const ranked = [...gp.standings].sort((a, b) => a.position - b.position)
    ranked.forEach((standing, i) => {
      const y = 76 + i * 29
      const spec = CHARACTERS.find((c) => c.id === standing.characterId)!
      const mine = standing.characterId === CHARACTERS[chosenCharacter]!.id
      if (mine) quads.solid({ x: 60, y: y - 5, width: 360, height: 26 }, [0.18, 0.16, 0.42])
      drawText(quads, font, `${standing.position}`, 74, y, { scale: 1.5, tint: [1, 0.88, 0.4] })
      const tex = textures.get(`${standing.characterId}_d8`)
      if (tex) quads.texture({ x: 104, y: y - 4, width: 24, height: 24 }, tex)
      drawText(quads, font, spec.name, 138, y, { scale: 1.4, tint: mine ? [1, 1, 1] : [0.72, 0.76, 0.9] })
      drawText(quads, font, `${standing.points}`, 400, y, { scale: 1.6, align: 'right', tint: [0.6, 1, 0.7] })
    })

    drawText(quads, font, gp.finished ? 'Z RETURN TO COURSES' : 'Z NEXT RACE', FRAME_WIDTH / 2, FRAME_HEIGHT - 18, {
      scale: 1.3, align: 'centre', tint: [0.65, 0.7, 0.9],
    })
  }

  function drawSelect(time: number): void {
    gl.disable(gl.DEPTH_TEST)
    quads.begin({ width: FRAME_WIDTH, height: FRAME_HEIGHT })
    quads.solid({ x: 0, y: 0, width: FRAME_WIDTH, height: FRAME_HEIGHT }, [0.05, 0.04, 0.13])

    drawText(quads, font, 'SUPER KART', FRAME_WIDTH / 2, 26, { scale: 4, align: 'centre', tint: [1, 0.9, 0.4] })
    drawText(quads, font, 'CHOOSE A COURSE', FRAME_WIDTH / 2, 74, { scale: 1.6, align: 'centre', tint: [0.75, 0.8, 1] })

    const entries = [...TRACKS.map((t) => t.name), 'GRAND PRIX']
    entries.forEach((label, i) => {
      const y = 106 + i * 28
      const active = i === selected
      if (active) {
        const pulse = 0.55 + 0.2 * Math.abs(Math.sin(time * 3))
        quads.solid({ x: 24, y: y - 6, width: 236, height: 25 }, [pulse * 0.35, pulse * 0.3, pulse * 0.8])
      }
      const cup = i === TRACKS.length
      drawText(quads, font, label, 34, y, {
        scale: 1.7,
        tint: active ? [1, 1, 1] : cup ? [1, 0.85, 0.45] : [0.6, 0.64, 0.8],
      })
    })

    // Preview the highlighted course, drawn from its own geometry.
    const preview = { x: 292, y: 108, width: 164, height: 164 }
    panel(preview.x, preview.y, preview.width, preview.height)
    const isCup = selected >= TRACKS.length
    quads.texture(preview, previewTextures[isCup ? 0 : selected]!)
    drawText(
      quads, font,
      isCup ? `${TRACKS.length} COURSES` : `${TRACKS[selected]!.laps} LAPS`,
      preview.x + preview.width / 2, preview.y + preview.height + 10,
      { scale: 1.4, align: 'centre', tint: [0.8, 0.85, 1] },
    )

    // Engine class, picked with left/right on the same screen.
    const classRow = FRAME_HEIGHT - 62
    drawText(quads, font, 'CLASS', 34, classRow, { scale: 1.2, tint: [0.6, 0.64, 0.8] })
    ENGINE_CLASSES.forEach((c, i) => {
      const x = 96 + i * 62
      const active = i === chosenEngine
      if (active) quads.solid({ x: x - 6, y: classRow - 5, width: 56, height: 22 }, [0.3, 0.26, 0.7])
      drawText(quads, font, c.label, x, classRow, {
        scale: 1.2, tint: active ? [1, 0.92, 0.45] : [0.55, 0.6, 0.75],
      })
    })

    drawText(quads, font, 'UP/DOWN COURSE   L/R CLASS   Z START', FRAME_WIDTH / 2, FRAME_HEIGHT - 26, {
      scale: 1.15, align: 'centre', tint: [0.65, 0.7, 0.9],
    })
  }

  function restart(): void {
    startRace()
  }

  const confirmKey = (code: string) => code === 'KeyZ' || code === 'Space' || code === 'Enter'

  window.addEventListener('keydown', (e) => {
    ensureAudio()
    // Every key here is one press, one action. Z is both accelerate and confirm,
    // so the auto-repeat of a held throttle would skip the results screen.
    if (e.repeat) return
    if (e.code === 'KeyM') {
      const synth = audio?.synth
      if (synth) synth.setMuted(!synth.isMuted())
      return
    }
    if (mode === 'character') {
      if (e.code === 'ArrowLeft') chosenCharacter = (chosenCharacter + CHARACTERS.length - 1) % CHARACTERS.length
      if (e.code === 'ArrowRight') chosenCharacter = (chosenCharacter + 1) % CHARACTERS.length
      if (e.code === 'ArrowUp') chosenCharacter = (chosenCharacter + CHARACTERS.length - 4) % CHARACTERS.length
      if (e.code === 'ArrowDown') chosenCharacter = (chosenCharacter + 4) % CHARACTERS.length
      if (confirmKey(e.code)) mode = 'course'
      return
    }

    if (mode === 'course') {
      const count = TRACKS.length + 1
      if (e.code === 'ArrowUp') selected = (selected - 1 + count) % count
      if (e.code === 'ArrowDown') selected = (selected + 1) % count
      if (e.code === 'ArrowLeft') chosenEngine = (chosenEngine + ENGINE_CLASSES.length - 1) % ENGINE_CLASSES.length
      if (e.code === 'ArrowRight') chosenEngine = (chosenEngine + 1) % ENGINE_CLASSES.length
      if (e.code === 'Escape') mode = 'character'
      if (confirmKey(e.code)) {
        if (selected >= TRACKS.length) {
          grandPrix = createGrandPrix(raceRoster())
          useTrack(currentCourse(grandPrix))
        } else {
          grandPrix = null
          loadTrack(selected)
        }
        mode = 'race'
      }
      return
    }

    if (mode === 'results') {
      if (!confirmKey(e.code)) return
      if (grandPrix) {
        mode = 'standings'
      } else {
        mode = 'course'
      }
      return
    }

    if (mode === 'standings') {
      if (!confirmKey(e.code)) return
      const gp = grandPrix!
      if (gp.finished) {
        grandPrix = null
        mode = 'course'
      } else {
        useTrack(currentCourse(gp))
        mode = 'race'
      }
      return
    }

    if (e.code === 'KeyR') restart()
    if (e.code === 'KeyC') lookBehind = true
    if (e.code === 'Escape') mode = 'course'
  })

  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyC') lookBehind = false
  })

  function tick(now: number): void {
    const { ticks, remainder } = stepAccumulator(accumulator, now - last)
    accumulator = remainder
    last = now
    const input: InputSnapshot = devices.sample(navigator.getGamepads?.() ?? [])
    if (mode === 'race') {
      for (let t = 0; t < ticks; t++) {
        advanceRace(world, input, track)
        stepCamera()
      }
      updateAnnouncements(ticks)
      audio?.update(world, player(), true)

      // Let the finish flash on screen before cutting to the results.
      if (player().finished) {
        finishedAt += ticks
        if (finishedAt > 150) {
          finishedAt = 0
          if (grandPrix) {
            recordResults(grandPrix, new Map(world.racers.map((r) => [r.characterId, r.place])))
          }
          mode = 'results'
        }
      } else {
        finishedAt = 0
      }
    }
    render(now - startedAt)
    if (running) rafId = requestAnimationFrame(tick)
  }

  Object.defineProperty(window, '__kart', {
    value: {
      state: () => {
        const p = player()
        return {
          phase: world.phase, countdown: world.countdown, raceTick: world.raceTick,
          lap: p.lap, place: p.place, coins: p.coins, item: p.item,
          speed: p.speed, boost: p.boost, grounded: p.grounded,
          drift: { ...p.drift }, respawn: { ...p.respawn },
          pos: { ...p.pos }, totalDistance: p.totalDistance,
          racers: world.racers.map((r) => ({ id: r.characterId, place: r.place, lap: r.lap, coins: r.coins, item: r.item, distance: Math.round(r.totalDistance) })),
          projectiles: world.projectiles.length,
          boxesActive: world.boxes.filter((b) => b.respawn === 0).length,
          itemRules: { rollTicks: ITEM_RULES.rollTicks },
        }
      },
      press: (code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code })),
      release: (code: string) => window.dispatchEvent(new KeyboardEvent('keyup', { code })),
      restart,
      chooseTrack: (i: number) => { selected = i; loadTrack(i); mode = 'race' },
      chooseCharacter: (i: number) => { chosenCharacter = i },
      chooseEngine: (i: number) => { chosenEngine = i },
      setMode: (m: string) => { mode = m as typeof mode },
      getMode: () => mode,
      startCup: () => {
        grandPrix = createGrandPrix(raceRoster())
        useTrack(currentCourse(grandPrix))
        mode = 'race'
      },
      finishRace: () => {
        // Jump to the end so the results and standings screens can be checked
        // without driving three laps.
        for (const r of world.racers) {
          r.finished = true
          r.finishTick = 60 * (80 + r.index * 3)
        }
        if (grandPrix) recordResults(grandPrix, new Map(world.racers.map((r) => [r.characterId, r.place])))
        mode = 'results'
      },
      standings: () => grandPrix?.standings ?? null,
      trackName: () => definition.name,
      tracks: () => TRACKS.map((t) => t.name),
      pause: () => { running = false; cancelAnimationFrame(rafId) },
      resume: () => { if (running) return; running = true; last = performance.now(); rafId = requestAnimationFrame(tick) },
      /**
       * Hands the player kart to the bot controller for n ticks. Used to drive
       * the game for screenshots and to sanity-check the track end to end
       * without hand-authoring an input stream that stays on the road.
       */
      demo: (n: number, overrides: Partial<InputSnapshot> = {}) => {
        const p = player()
        const ai = createAi(world.rng, 0, 0.95)
        for (let i = 0; i < n; i++) {
          const input = { ...aiInput(p, ai, track, world.rng), ...overrides }
          advanceRace(world, input, track)
          stepCamera()
          updateAnnouncements(1)
        }
        render(performance.now() - startedAt)
      },
      step: (n: number, input: Partial<InputSnapshot> = {}) => {
        const snapshot = { steer: 0, accel: false, brake: false, hop: false, item: false, ...input } as InputSnapshot
        for (let i = 0; i < n; i++) { advanceRace(world, snapshot, track); stepCamera(); updateAnnouncements(1) }
        render(performance.now() - startedAt)
      },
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
          const from = (FRAME_HEIGHT - 1 - y) * rowBytes
          image.data.set(pixels.subarray(from, from + rowBytes), y * rowBytes)
        }
        ctx.putImageData(image, 0, 0)
        if (scaleDown <= 1) return out.toDataURL('image/png')
        const small = document.createElement('canvas')
        small.width = Math.round(FRAME_WIDTH / scaleDown)
        small.height = Math.round(FRAME_HEIGHT / scaleDown)
        small.getContext('2d')!.drawImage(out, 0, 0, small.width, small.height)
        return small.toDataURL('image/jpeg', quality)
      },
    },
    configurable: true,
  })

  rafId = requestAnimationFrame(tick)
  console.log(`super-kart: ${TRACKS.length} courses, 8 racers`)
}

boot().catch((e: unknown) => fail(String(e instanceof Error ? (e.stack ?? e.message) : e)))
