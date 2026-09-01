# Drivable Rainbow Road — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A kart you can drive around Rainbow Road in a browser — Mode-7 rendered, hop/drift/mini-turbo working, falling off the edge respawns you — running on a deterministic 60Hz simulation with a passing test suite.

**Architecture:** A hard wall between a pure `sim/` layer (deterministic, no DOM, no WebGL, no wall clock, no `Math.random`) and a `render/` layer that reads simulation snapshots and draws them with raw WebGL2. The simulation advances in fixed 1/60s ticks driven by an accumulator; rendering interpolates between the last two ticks. All sprites and track bitmaps are emitted by a build-time TypeScript generator rather than drawn by hand.

**Tech Stack:** TypeScript (strict), Vite, Vitest, raw WebGL2, `pngjs` (build-time only, for the art generator).

**Spec:** `docs/specs/2026-09-01-super-kart-design.md` — read it before Task 1. This plan implements §1–6 and §11 of that document. Sections §7–§10 and §12–§14 (items, AI, race logic, replays, audio, modes) are **out of scope** for this plan and get their own plans later.

**Covers:** Milestones 1 and 2 from spec §17.

## Global Constraints

Copied verbatim from the spec. Every task's requirements implicitly include this section.

- **`src/sim/**` may not import from `render/`, `input/`, `audio/`, or `app/`.** It may not reference `document`, `window`, `WebGL`, `Date.now()`, `performance.now()`, or `Math.random()`. Task 1 adds a test that fails the build if this is violated.
- **`render/` may never mutate simulation state.** It receives snapshots and draws.
- **All randomness** comes from the seeded PRNG in `sim/rng.ts`, carried inside `World`.
- **All trigonometry in `sim/`** uses the lookup table in `sim/trig.ts`, never `Math.sin`/`Math.cos`. `Math.sin` is not guaranteed bit-identical across JS engines, which would break replay portability.
- **Steering is quantized to `-1 | 0 | 1`** at the input boundary. `sim/` never sees a float axis value.
- **Every feel constant lives in `sim/tuning.ts`.** No feel number is written inline anywhere else, ever.
- **Internal framebuffer is exactly 256×224**, scaled to the canvas by the largest integer factor that fits (minimum 2×), nearest-neighbour, letterboxed. Never fractional.
- **The ground is one plane at Y=0.** A kart may hold a transient hop height; that height never enters the Mode-7 projection.
- **Art rules:** no anti-aliasing, no gradients, no soft shadows. Sprite alpha is binary. Karts authored at 32×32, never downscaled from larger.
- **TypeScript `strict: true`.** No `any` in committed code.
- **Zero Nintendo assets at any stage.**

## File Structure

| file | responsibility |
|---|---|
| `src/sim/trig.ts` | 4096-entry sin/cos table; portable angle math |
| `src/sim/rng.ts` | seeded xorshift128; the only randomness |
| `src/sim/tuning.ts` | every feel constant, named |
| `src/sim/world.ts` | `World`, `Kart`, `InputSnapshot`, `Vec2` types + factory |
| `src/sim/surface.ts` | surface bitmap → `SurfaceProps` at a world position |
| `src/sim/kart.ts` | acceleration, friction, steering, speed |
| `src/sim/drift.ts` | hop → drift → mini-turbo state machine |
| `src/sim/respawn.ts` | void detection, fall sequence, placement |
| `src/sim/track.ts` | track load + validation |
| `src/sim/tick.ts` | `advance()` — the only mutator |
| `src/render/gl.ts` | WebGL2 context, shader compile with readable errors |
| `src/render/projection.ts` | Mode-7 projection math, pure and testable |
| `src/render/mode7.ts` | the ground shader + uniform wiring |
| `src/render/camera.ts` | chase camera with spring yaw lag |
| `src/render/sprites.ts` | billboard batch, depth sort, direction buckets |
| `src/render/screen.ts` | integer-scale viewport allocation |
| `src/input/devices.ts` | keyboard + gamepad → `InputSnapshot` |
| `src/app/loop.ts` | accumulator stepping, pure and testable |
| `src/app/main.ts` | wiring; the only file that touches `document` |
| `src/art/palette.ts` | master palette + per-character sub-palettes |
| `src/art/kart.ts` | kart sprite definitions → frames |
| `src/art/tracks/rainbow-road.ts` | road + surface bitmap generator |
| `src/art/build.ts` | `npm run art` entry point |
| `content/tracks/rainbow-road/track.json` | hand-authored track data |

Pure logic is deliberately separated from its effectful shell in three places — `projection.ts` from `mode7.ts`, `loop.ts` from `main.ts`, and the direction-bucket function from `sprites.ts` — because those are the three places where bugs are invisible on screen but trivial to unit test.

---

### Task 1: Project scaffold and the sim/render wall

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `.gitignore`
- Create: `src/app/main.ts`
- Test: `src/sim/wall.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces: `npm run dev`, `npm test`, `npm run build`, `npm run art` scripts

- [ ] **Step 1: Write the failing test**

`src/sim/wall.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const FORBIDDEN = [
  /from ['"].*\/render\//, /from ['"].*\/input\//,
  /from ['"].*\/audio\//,  /from ['"].*\/app\//,
  /\bdocument\b/, /\bwindow\b/, /\bWebGL/,
  /Date\.now/, /performance\.now/, /Math\.random/,
  /Math\.sin\(/, /Math\.cos\(/,
]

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
      if (file.endsWith('.test.ts')) continue
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        for (const rx of FORBIDDEN) {
          if (rx.test(line)) offences.push(`${file}:${i + 1} matched ${rx}`)
        }
      })
    }
    expect(offences).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- wall`
Expected: FAIL — `npm` script does not exist yet, or `src/sim` is missing.

- [ ] **Step 3: Write minimal implementation**

`package.json`:

```json
{
  "name": "super-kart",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "art": "tsx src/art/build.ts"
  },
  "devDependencies": {
    "typescript": "^5.6.0",
    "vite": "^5.4.0",
    "vitest": "^2.1.0",
    "tsx": "^4.19.0",
    "pngjs": "^7.0.0",
    "@types/pngjs": "^6.0.5"
  }
}
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "verbatimModuleSyntax": true,
    "lib": ["ES2022", "DOM"],
    "types": ["vitest/globals"],
    "noEmit": true
  },
  "include": ["src"]
}
```

`index.html`:

```html
<!doctype html>
<meta charset="utf-8" />
<title>super-kart</title>
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
  canvas { display: block; image-rendering: pixelated; margin: auto; }
</style>
<canvas id="screen"></canvas>
<script type="module" src="/src/app/main.ts"></script>
```

`.gitignore`:

```
node_modules/
dist/
public/assets/
*.local
.DS_Store
```

`src/app/main.ts`:

```ts
const canvas = document.querySelector<HTMLCanvasElement>('#screen')
if (!canvas) throw new Error('main: #screen canvas not found in index.html')
canvas.width = 256
canvas.height = 224
```

Create empty `src/sim/` by adding the test file there.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm install && npm test`
Expected: PASS — 1 test.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "Scaffold the project, and make the sim/render wall a test"
```

---

### Task 2: Portable trigonometry

**Files:**
- Create: `src/sim/trig.ts`
- Test: `src/sim/trig.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `ANGLE_UNITS = 4096` — a full turn
  - `sin(a: number): number`, `cos(a: number): number` — `a` in angle units, wraps
  - `angleFromRadians(r: number): number`, `angleToRadians(a: number): number`
  - `angleDiff(a: number, b: number): number` — signed shortest difference in `[-2048, 2048)`

Angles are integers in `[0, 4096)`, not radians. This is how the SNES did it, it removes engine-dependent `Math.sin` from the simulation, and it makes `angleDiff` wrapping exact instead of floating-point fussy.

- [ ] **Step 1: Write the failing test**

`src/sim/trig.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { ANGLE_UNITS, sin, cos, angleDiff, angleFromRadians } from './trig'

describe('trig table', () => {
  it('has known values at the quarter turns', () => {
    expect(sin(0)).toBeCloseTo(0, 3)
    expect(cos(0)).toBeCloseTo(1, 3)
    expect(sin(ANGLE_UNITS / 4)).toBeCloseTo(1, 3)
    expect(cos(ANGLE_UNITS / 2)).toBeCloseTo(-1, 3)
  })

  it('wraps out-of-range angles instead of returning undefined', () => {
    expect(sin(ANGLE_UNITS + 7)).toBeCloseTo(sin(7), 6)
    expect(sin(-1)).toBeCloseTo(sin(ANGLE_UNITS - 1), 6)
  })

  it('satisfies the pythagorean identity everywhere', () => {
    for (let a = 0; a < ANGLE_UNITS; a += 37) {
      expect(sin(a) ** 2 + cos(a) ** 2).toBeCloseTo(1, 6)
    }
  })

  it('returns the SHORTEST signed difference across the wrap point', () => {
    expect(angleDiff(10, 0)).toBe(10)
    expect(angleDiff(0, 10)).toBe(-10)
    // 10 units past zero vs 10 units before it is a 20-unit gap, not 4076
    expect(angleDiff(10, ANGLE_UNITS - 10)).toBe(20)
    expect(angleDiff(ANGLE_UNITS - 10, 10)).toBe(-20)
  })

  it('converts from radians', () => {
    expect(angleFromRadians(Math.PI)).toBe(ANGLE_UNITS / 2)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- trig`
Expected: FAIL — `Cannot find module './trig'`.

- [ ] **Step 3: Write minimal implementation**

`src/sim/trig.ts`:

```ts
export const ANGLE_UNITS = 4096
const MASK = ANGLE_UNITS - 1
const HALF = ANGLE_UNITS / 2

// Built once at module load. Math.sin is allowed HERE and nowhere else in sim/:
// the table is computed once and then every consumer reads the same numbers,
// so a cross-engine difference cannot desync a replay mid-race.
const SIN = new Float64Array(ANGLE_UNITS)
for (let i = 0; i < ANGLE_UNITS; i++) {
  SIN[i] = Math.sin((i / ANGLE_UNITS) * Math.PI * 2)
}

export function sin(a: number): number {
  return SIN[((a | 0) % ANGLE_UNITS + ANGLE_UNITS) & MASK]!
}

export function cos(a: number): number {
  return sin((a | 0) + ANGLE_UNITS / 4)
}

export function angleFromRadians(r: number): number {
  return Math.round((r / (Math.PI * 2)) * ANGLE_UNITS) & MASK
}

export function angleToRadians(a: number): number {
  return (a / ANGLE_UNITS) * Math.PI * 2
}

/** Signed shortest difference a - b, in [-HALF, HALF). */
export function angleDiff(a: number, b: number): number {
  return (((a - b) % ANGLE_UNITS) + ANGLE_UNITS + HALF) % ANGLE_UNITS - HALF
}
```

Note: `wall.test.ts` forbids `Math.sin(` in `src/sim`. Add `src/sim/trig.ts` to an explicit allowlist in that test — it is the single sanctioned exception, and the allowlist makes the exception visible rather than silent.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS — trig suite green, wall test still green.

- [ ] **Step 5: Commit**

```bash
git add src/sim/trig.ts src/sim/trig.test.ts src/sim/wall.test.ts
git commit -m "Angles become integers on a table, so replays survive a change of browser"
```

---

### Task 3: Seeded randomness

**Files:**
- Create: `src/sim/rng.ts`
- Test: `src/sim/rng.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `type RngState = { a: number; b: number; c: number; d: number }`
  - `seedRng(seed: number): RngState`
  - `nextU32(s: RngState): number` — mutates `s`, returns unsigned 32-bit
  - `nextFloat(s: RngState): number` — `[0, 1)`
  - `nextInt(s: RngState, maxExclusive: number): number`

- [ ] **Step 1: Write the failing test**

`src/sim/rng.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { seedRng, nextU32, nextFloat, nextInt } from './rng'

describe('seeded rng', () => {
  it('produces an identical sequence for an identical seed', () => {
    const a = seedRng(12345), b = seedRng(12345)
    const seqA = Array.from({ length: 50 }, () => nextU32(a))
    const seqB = Array.from({ length: 50 }, () => nextU32(b))
    expect(seqA).toEqual(seqB)
  })

  it('diverges for different seeds', () => {
    const a = seedRng(1), b = seedRng(2)
    const seqA = Array.from({ length: 50 }, () => nextU32(a))
    const seqB = Array.from({ length: 50 }, () => nextU32(b))
    expect(seqA).not.toEqual(seqB)
  })

  it('keeps floats inside [0, 1)', () => {
    const s = seedRng(99)
    for (let i = 0; i < 1000; i++) {
      const v = nextFloat(s)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })

  it('keeps nextInt inside range and hits every bucket', () => {
    const s = seedRng(7)
    const seen = new Set<number>()
    for (let i = 0; i < 5000; i++) {
      const v = nextInt(s, 8)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(8)
      seen.add(v)
    }
    expect(seen.size).toBe(8)
  })

  it('is serializable — a cloned state resumes the same sequence', () => {
    const s = seedRng(42)
    for (let i = 0; i < 10; i++) nextU32(s)
    const clone = { ...s }
    expect(Array.from({ length: 20 }, () => nextU32(s)))
      .toEqual(Array.from({ length: 20 }, () => nextU32(clone)))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- rng`
Expected: FAIL — `Cannot find module './rng'`.

- [ ] **Step 3: Write minimal implementation**

`src/sim/rng.ts`:

```ts
export type RngState = { a: number; b: number; c: number; d: number }

/** splitmix32 — used only to expand one seed into four non-degenerate words. */
function splitmix(x: number): () => number {
  let s = x >>> 0
  return () => {
    s = (s + 0x9e3779b9) >>> 0
    let z = s
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad) >>> 0
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97) >>> 0
    return (z ^ (z >>> 15)) >>> 0
  }
}

export function seedRng(seed: number): RngState {
  const m = splitmix(seed)
  return { a: m(), b: m(), c: m(), d: m() }
}

/** xorshift128. Mutates state; returns an unsigned 32-bit integer. */
export function nextU32(s: RngState): number {
  let t = s.a ^ ((s.a << 11) >>> 0)
  s.a = s.b; s.b = s.c; s.c = s.d
  s.d = ((s.d ^ (s.d >>> 19)) ^ (t ^ (t >>> 8))) >>> 0
  return s.d
}

export function nextFloat(s: RngState): number {
  return nextU32(s) / 4294967296
}

export function nextInt(s: RngState, maxExclusive: number): number {
  return Math.floor(nextFloat(s) * maxExclusive)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/rng.ts src/sim/rng.test.ts
git commit -m "One seed, one race: randomness becomes state you can carry"
```

---

### Task 4: Tuning constants and world types

**Files:**
- Create: `src/sim/tuning.ts`, `src/sim/world.ts`
- Test: `src/sim/world.test.ts`

**Interfaces:**
- Consumes: `RngState`, `seedRng` (Task 3)
- Produces:
  - `type Vec2 = { x: number; y: number }`
  - `type InputSnapshot = { steer: -1 | 0 | 1; accel: boolean; brake: boolean; hop: boolean; item: boolean }`
  - `type DriftPhase = 'grounded' | 'hop' | 'drift' | 'boost'`
  - `type Kart` — see implementation
  - `type World = { tick: number; rng: RngState; karts: Kart[] }`
  - `createWorld(seed: number, karts: KartSpawn[]): World`
  - `NEUTRAL_INPUT: InputSnapshot`
  - `TUNING` object

- [ ] **Step 1: Write the failing test**

`src/sim/world.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createWorld, NEUTRAL_INPUT } from './world'
import { TUNING } from './tuning'

describe('world factory', () => {
  it('starts at tick zero with karts at their spawns and no speed', () => {
    const w = createWorld(1, [{ pos: { x: 10, y: 20 }, facing: 512, characterId: 'nova' }])
    expect(w.tick).toBe(0)
    expect(w.karts).toHaveLength(1)
    expect(w.karts[0]!.pos).toEqual({ x: 10, y: 20 })
    expect(w.karts[0]!.facing).toBe(512)
    expect(w.karts[0]!.speed).toBe(0)
    expect(w.karts[0]!.drift.phase).toBe('grounded')
    expect(w.karts[0]!.hopHeight).toBe(0)
  })

  it('gives identical worlds for an identical seed', () => {
    const spawn = [{ pos: { x: 0, y: 0 }, facing: 0, characterId: 'nova' }]
    expect(createWorld(7, spawn)).toEqual(createWorld(7, spawn))
  })

  it('exposes a neutral input that does nothing', () => {
    expect(NEUTRAL_INPUT).toEqual({
      steer: 0, accel: false, brake: false, hop: false, item: false,
    })
  })
})

describe('tuning', () => {
  it('holds every feel constant as a finite number', () => {
    for (const [k, v] of Object.entries(TUNING)) {
      expect(Number.isFinite(v), `TUNING.${k} must be a finite number`).toBe(true)
    }
  })

  it('keeps steering sharper at low speed than at high speed', () => {
    expect(TUNING.steerRateLow).toBeGreaterThan(TUNING.steerRateHigh)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- world`
Expected: FAIL — `Cannot find module './world'`.

- [ ] **Step 3: Write minimal implementation**

`src/sim/tuning.ts`:

```ts
/**
 * Every constant that affects how the game FEELS. Nothing else.
 * Units: world units and ticks (1 tick = 1/60s). Angles in trig units (4096 = full turn).
 * These are starting values. Task 20 tunes them against a real lap time.
 */
export const TUNING = {
  accel:               0.0115,
  brakeAccel:         -0.0260,
  friction:            0.988,
  maxSpeed:            1.70,

  steerRateLow:        9.0,
  steerRateHigh:       3.4,
  steerAuthorityRamp:  6,

  hopTicks:            12,
  hopPeakHeight:       3.2,
  driftYawBonus:       1.85,
  driftMinSpeed:       0.55,
  miniTurboTicks:      45,
  boostImpulse:        0.46,
  boostDecayTicks:     40,

  respawnFallTicks:    36,
  respawnHoldTicks:    54,

  offRoadSpeedMul:     0.55,
  boostPanelImpulse:   0.60,
} as const

export type Tuning = typeof TUNING
```

`src/sim/world.ts`:

```ts
import { seedRng, type RngState } from './rng'

export type Vec2 = { x: number; y: number }

export type InputSnapshot = {
  steer: -1 | 0 | 1
  accel: boolean
  brake: boolean
  hop: boolean
  item: boolean
}

export const NEUTRAL_INPUT: InputSnapshot = {
  steer: 0, accel: false, brake: false, hop: false, item: false,
}

export type DriftPhase = 'grounded' | 'hop' | 'drift' | 'boost'

export type DriftState = {
  phase: DriftPhase
  /** ticks elapsed inside the current phase */
  timer: number
  /** -1 left, +1 right, 0 while grounded */
  direction: -1 | 0 | 1
  /** mini-turbo charge, in ticks */
  charge: number
}

export type RespawnState = {
  active: boolean
  timer: number
}

export type Kart = {
  characterId: string
  pos: Vec2
  /** direction the kart body points, in trig units */
  facing: number
  /** direction the kart actually travels; differs from facing only while drifting */
  heading: number
  speed: number
  /** transient hop height. Never enters the Mode-7 projection. */
  hopHeight: number
  /** 0..1, ramps while steer is held. Restores analog nuance from quantized input. */
  steerAuthority: number
  /** remaining boost impulse, decays each tick */
  boost: number
  drift: DriftState
  respawn: RespawnState
}

export type KartSpawn = { pos: Vec2; facing: number; characterId: string }

export type World = {
  tick: number
  rng: RngState
  karts: Kart[]
}

export function createWorld(seed: number, spawns: KartSpawn[]): World {
  return {
    tick: 0,
    rng: seedRng(seed),
    karts: spawns.map((s) => ({
      characterId: s.characterId,
      pos: { x: s.pos.x, y: s.pos.y },
      facing: s.facing,
      heading: s.facing,
      speed: 0,
      hopHeight: 0,
      steerAuthority: 0,
      boost: 0,
      drift: { phase: 'grounded', timer: 0, direction: 0, charge: 0 },
      respawn: { active: false, timer: 0 },
    })),
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/tuning.ts src/sim/world.ts src/sim/world.test.ts
git commit -m "Every number that decides how it feels moves into one file"
```

---

### Task 5: Surface sampling

**Files:**
- Create: `src/sim/surface.ts`
- Test: `src/sim/surface.test.ts`

**Interfaces:**
- Consumes: `Vec2` (Task 4)
- Produces:
  - `type SurfaceKind = 'road' | 'rough' | 'boost' | 'jump' | 'wall' | 'void'`
  - `type SurfaceProps = { kind: SurfaceKind; speedMul: number; gripMul: number }`
  - `type SurfaceMap = { width: number; height: number; scale: number; data: Uint8Array }`
  - `sampleSurface(map: SurfaceMap, pos: Vec2): SurfaceProps`
  - `SURFACE_BY_KIND: Record<SurfaceKind, SurfaceProps>`

`data` is RGBA, 4 bytes per pixel, row-major from the top-left. `scale` converts world units to texels: `texel = world * scale`.

- [ ] **Step 1: Write the failing test**

`src/sim/surface.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { sampleSurface, type SurfaceMap } from './surface'

/** 2x2 map: road, rough / boost, void */
function fixture(): SurfaceMap {
  const px = [
    [255, 255, 255], [0, 255, 0],
    [0, 0, 255],     [0, 0, 0],
  ]
  const data = new Uint8Array(2 * 2 * 4)
  px.forEach(([r, g, b], i) => {
    data[i * 4] = r!; data[i * 4 + 1] = g!; data[i * 4 + 2] = b!; data[i * 4 + 3] = 255
  })
  return { width: 2, height: 2, scale: 1, data }
}

describe('sampleSurface', () => {
  it('maps each legal colour to its surface kind', () => {
    const m = fixture()
    expect(sampleSurface(m, { x: 0.5, y: 0.5 }).kind).toBe('road')
    expect(sampleSurface(m, { x: 1.5, y: 0.5 }).kind).toBe('rough')
    expect(sampleSurface(m, { x: 0.5, y: 1.5 }).kind).toBe('boost')
    expect(sampleSurface(m, { x: 1.5, y: 1.5 }).kind).toBe('void')
  })

  it('slows the kart on rough ground but not on road', () => {
    const m = fixture()
    expect(sampleSurface(m, { x: 0.5, y: 0.5 }).speedMul).toBe(1)
    expect(sampleSurface(m, { x: 1.5, y: 0.5 }).speedMul).toBeLessThan(1)
  })

  it('treats everything outside the map as void, not as a crash', () => {
    const m = fixture()
    expect(sampleSurface(m, { x: -100, y: -100 }).kind).toBe('void')
    expect(sampleSurface(m, { x: 9999, y: 9999 }).kind).toBe('void')
  })

  it('samples nearest-neighbour, never blending two surfaces', () => {
    const m = fixture()
    // just inside the rough texel; a bilinear sample would return something between
    expect(sampleSurface(m, { x: 1.01, y: 0.99 }).kind).toBe('rough')
  })

  it('throws naming the pixel when the map holds an illegal colour', () => {
    const m = fixture()
    m.data[0] = 123; m.data[1] = 45; m.data[2] = 67
    expect(() => sampleSurface(m, { x: 0.5, y: 0.5 }))
      .toThrow(/\(0, ?0\).*123.*45.*67/)
  })

  it('honours scale when converting world units to texels', () => {
    const m = { ...fixture(), scale: 0.5 }
    // world 3 * 0.5 = texel 1.5 -> the rough/void column
    expect(sampleSurface(m, { x: 3, y: 1 }).kind).toBe('rough')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- surface`
Expected: FAIL — `Cannot find module './surface'`.

- [ ] **Step 3: Write minimal implementation**

`src/sim/surface.ts`:

```ts
import { TUNING } from './tuning'
import type { Vec2 } from './world'

export type SurfaceKind = 'road' | 'rough' | 'boost' | 'jump' | 'wall' | 'void'

export type SurfaceProps = {
  kind: SurfaceKind
  speedMul: number
  gripMul: number
}

export const SURFACE_BY_KIND: Record<SurfaceKind, SurfaceProps> = {
  road:  { kind: 'road',  speedMul: 1,                      gripMul: 1 },
  rough: { kind: 'rough', speedMul: TUNING.offRoadSpeedMul, gripMul: 0.6 },
  boost: { kind: 'boost', speedMul: 1,                      gripMul: 1 },
  jump:  { kind: 'jump',  speedMul: 1,                      gripMul: 1 },
  wall:  { kind: 'wall',  speedMul: 1,                      gripMul: 1 },
  void:  { kind: 'void',  speedMul: 1,                      gripMul: 1 },
}

/** The six legal surface colours, packed as 0xRRGGBB. Spec §5.1. */
const KIND_BY_RGB = new Map<number, SurfaceKind>([
  [0xffffff, 'road'],
  [0x00ff00, 'rough'],
  [0x0000ff, 'boost'],
  [0xffff00, 'jump'],
  [0xff0000, 'wall'],
  [0x000000, 'void'],
])

export type SurfaceMap = {
  width: number
  height: number
  /** world units -> texels */
  scale: number
  /** RGBA, row-major from top-left */
  data: Uint8Array
}

export function sampleSurface(map: SurfaceMap, pos: Vec2): SurfaceProps {
  const tx = Math.floor(pos.x * map.scale)
  const ty = Math.floor(pos.y * map.scale)

  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
    return SURFACE_BY_KIND.void
  }

  const i = (ty * map.width + tx) * 4
  const r = map.data[i]!, g = map.data[i + 1]!, b = map.data[i + 2]!
  const kind = KIND_BY_RGB.get((r << 16) | (g << 8) | b)

  if (!kind) {
    throw new Error(
      `surface map holds an illegal colour at (${tx}, ${ty}): ` +
      `rgb(${r}, ${g}, ${b}). Legal colours are listed in spec §5.1.`,
    )
  }
  return SURFACE_BY_KIND[kind]
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/surface.ts src/sim/surface.test.ts
git commit -m "A colour under the kart decides what the ground does to it"
```

---

### Task 6: Kart physics — acceleration, friction, steering

**Files:**
- Create: `src/sim/kart.ts`
- Test: `src/sim/kart.test.ts`

**Interfaces:**
- Consumes: `Kart`, `InputSnapshot` (Task 4), `SurfaceProps`, `SURFACE_BY_KIND` (Task 5), `TUNING` (Task 4), `sin`/`cos` (Task 2)
- Produces:
  - `steerRateAt(speed: number): number`
  - `stepKart(kart: Kart, input: InputSnapshot, surface: SurfaceProps): void` — mutates `kart` by exactly one tick

There is no reverse gear in this plan. Speed is clamped at zero; reverse arrives with the race-logic plan.

- [ ] **Step 1: Write the failing test**

`src/sim/kart.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createWorld, NEUTRAL_INPUT, type Kart, type InputSnapshot } from './world'
import { SURFACE_BY_KIND } from './surface'
import { TUNING } from './tuning'
import { stepKart, steerRateAt } from './kart'

const makeKart = (): Kart =>
  createWorld(1, [{ pos: { x: 0, y: 0 }, facing: 0, characterId: 'nova' }]).karts[0]!

const input = (p: Partial<InputSnapshot> = {}): InputSnapshot => ({ ...NEUTRAL_INPUT, ...p })

const drive = (k: Kart, i: InputSnapshot, ticks: number, s = SURFACE_BY_KIND.road) => {
  for (let t = 0; t < ticks; t++) stepKart(k, i, s)
}

describe('acceleration', () => {
  it('speeds the kart up from rest', () => {
    const k = makeKart()
    drive(k, input({ accel: true }), 10)
    expect(k.speed).toBeGreaterThan(0)
  })

  it('approaches top speed without ever exceeding it', () => {
    const k = makeKart()
    drive(k, input({ accel: true }), 3000)
    expect(k.speed).toBeGreaterThan(TUNING.maxSpeed * 0.95)
    expect(k.speed).toBeLessThanOrEqual(TUNING.maxSpeed)
  })

  it('gains less per tick when already fast than when slow', () => {
    const slow = makeKart(), fast = makeKart()
    fast.speed = TUNING.maxSpeed * 0.9
    const before = { slow: slow.speed, fast: fast.speed }
    stepKart(slow, input({ accel: true }), SURFACE_BY_KIND.road)
    stepKart(fast, input({ accel: true }), SURFACE_BY_KIND.road)
    expect(slow.speed - before.slow).toBeGreaterThan(fast.speed - before.fast)
  })
})

describe('friction and braking', () => {
  it('bleeds speed off while coasting', () => {
    const k = makeKart()
    k.speed = 1
    drive(k, input(), 30)
    expect(k.speed).toBeLessThan(1)
    expect(k.speed).toBeGreaterThan(0)
  })

  it('brakes faster than it coasts', () => {
    const coast = makeKart(), brake = makeKart()
    coast.speed = brake.speed = 1
    drive(coast, input(), 20)
    drive(brake, input({ brake: true }), 20)
    expect(brake.speed).toBeLessThan(coast.speed)
  })

  it('never drives backwards', () => {
    const k = makeKart()
    k.speed = 0.1
    drive(k, input({ brake: true }), 200)
    expect(k.speed).toBe(0)
  })
})

describe('steering', () => {
  it('does not turn on the very first tick of input', () => {
    const k = makeKart()
    k.speed = 1
    const facing = k.facing
    stepKart(k, input({ steer: 1 }), SURFACE_BY_KIND.road)
    expect(Math.abs(k.facing - facing)).toBeLessThan(1)
  })

  it('ramps steering authority to full over steerAuthorityRamp ticks', () => {
    const k = makeKart()
    k.speed = 1
    drive(k, input({ steer: 1 }), TUNING.steerAuthorityRamp + 1)
    expect(k.steerAuthority).toBeCloseTo(1, 5)
  })

  it('drops authority back to zero when the stick is released', () => {
    const k = makeKart()
    k.speed = 1
    drive(k, input({ steer: 1 }), 20)
    drive(k, input({ steer: 0 }), 20)
    expect(k.steerAuthority).toBe(0)
  })

  it('turns the two directions symmetrically', () => {
    const l = makeKart(), r = makeKart()
    l.speed = r.speed = 1
    drive(l, input({ steer: -1 }), 30)
    drive(r, input({ steer: 1 }), 30)
    expect(l.facing).toBeLessThan(0 + 4096)   // wrapped left
    expect(Math.abs(4096 - l.facing)).toBeCloseTo(r.facing, 5)
  })

  it('steers more sharply at low speed than at high speed', () => {
    expect(steerRateAt(0)).toBeGreaterThan(steerRateAt(TUNING.maxSpeed))
  })
})

describe('surface effects', () => {
  it('caps top speed lower on rough ground', () => {
    const road = makeKart(), rough = makeKart()
    drive(road, input({ accel: true }), 3000, SURFACE_BY_KIND.road)
    drive(rough, input({ accel: true }), 3000, SURFACE_BY_KIND.rough)
    expect(rough.speed).toBeLessThan(road.speed)
    expect(rough.speed).toBeCloseTo(TUNING.maxSpeed * TUNING.offRoadSpeedMul, 1)
  })
})

describe('movement', () => {
  it('moves along its heading, not sideways', () => {
    const k = makeKart()          // facing 0 = +x
    k.speed = 1
    stepKart(k, input(), SURFACE_BY_KIND.road)
    expect(k.pos.x).toBeGreaterThan(0)
    expect(k.pos.y).toBeCloseTo(0, 6)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- kart`
Expected: FAIL — `Cannot find module './kart'`.

- [ ] **Step 3: Write minimal implementation**

`src/sim/kart.ts`:

```ts
import { cos, sin } from './trig'
import { TUNING } from './tuning'
import type { SurfaceProps } from './surface'
import type { InputSnapshot, Kart } from './world'

/** Sharp at a crawl, wide at top speed. Linear between the two. */
export function steerRateAt(speed: number): number {
  const t = Math.min(1, Math.max(0, speed / TUNING.maxSpeed))
  return TUNING.steerRateLow + (TUNING.steerRateHigh - TUNING.steerRateLow) * t
}

export function stepKart(kart: Kart, input: InputSnapshot, surface: SurfaceProps): void {
  const maxSpeed = TUNING.maxSpeed * surface.speedMul

  // --- longitudinal ---
  if (input.brake) {
    kart.speed = Math.max(0, kart.speed + TUNING.brakeAccel)
  } else if (input.accel) {
    // Asymptotic: the closer to the cap, the smaller the gain.
    kart.speed += TUNING.accel * Math.max(0, 1 - kart.speed / maxSpeed)
  }
  kart.speed *= TUNING.friction
  if (kart.speed < 0.0005) kart.speed = 0
  if (kart.speed > maxSpeed) kart.speed = maxSpeed

  // --- steering authority ramp ---
  // Quantized input costs us analog nuance; this ramp gives it back, so a tap
  // turns less than a hold without sim/ ever seeing a float axis.
  if (input.steer === 0) {
    kart.steerAuthority = 0
  } else {
    kart.steerAuthority = Math.min(1, kart.steerAuthority + 1 / TUNING.steerAuthorityRamp)
  }

  // --- rotation ---
  if (input.steer !== 0 && kart.speed > 0) {
    const rate = steerRateAt(kart.speed) * surface.gripMul * kart.steerAuthority
    kart.facing = (kart.facing + input.steer * rate + 4096) % 4096
  }

  // Grounded karts travel where they point. Drift (Task 8) breaks this.
  if (kart.drift.phase === 'grounded') kart.heading = kart.facing

  // --- translation ---
  const v = kart.speed + kart.boost
  kart.pos.x += cos(kart.heading) * v
  kart.pos.y += sin(kart.heading) * v

  // --- boost decay ---
  if (kart.boost > 0) {
    kart.boost = Math.max(0, kart.boost - TUNING.boostImpulse / TUNING.boostDecayTicks)
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/kart.ts src/sim/kart.test.ts
git commit -m "The kart accelerates, brakes and turns, and turns worse the faster it goes"
```

---

### Task 7: The tick, and the determinism guarantee

**Files:**
- Create: `src/sim/tick.ts`
- Test: `src/sim/tick.test.ts`

**Interfaces:**
- Consumes: everything above
- Produces: `advance(world: World, inputs: InputSnapshot[], surfaceMap: SurfaceMap): World`

`advance` returns a **new** `World`. It does not mutate its argument — the renderer holds the previous snapshot to interpolate against, and mutation would corrupt it mid-frame.

- [ ] **Step 1: Write the failing test**

`src/sim/tick.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createWorld, NEUTRAL_INPUT, type InputSnapshot } from './world'
import { advance } from './tick'
import type { SurfaceMap } from './surface'

/** 64x64 of pure road. */
function roadMap(): SurfaceMap {
  const data = new Uint8Array(64 * 64 * 4).fill(255)
  return { width: 64, height: 64, scale: 1, data }
}

const spawn = [{ pos: { x: 8, y: 8 }, facing: 0, characterId: 'nova' }]
const accel: InputSnapshot = { ...NEUTRAL_INPUT, accel: true }

function run(seed: number, inputs: InputSnapshot[], ticks: number) {
  let w = createWorld(seed, spawn)
  const map = roadMap()
  for (let t = 0; t < ticks; t++) w = advance(w, inputs, map)
  return w
}

describe('advance', () => {
  it('increments the tick counter', () => {
    expect(run(1, [accel], 30).tick).toBe(30)
  })

  it('does not mutate the world it was given', () => {
    const before = createWorld(1, spawn)
    const snapshot = structuredClone(before)
    advance(before, [accel], roadMap())
    expect(before).toEqual(snapshot)
  })

  it('is deterministic — same seed and inputs give a byte-identical result', () => {
    expect(run(1234, [accel], 600)).toEqual(run(1234, [accel], 600))
  })

  it('diverges when the seed differs', () => {
    // Seeds must actually reach the karts; if this ever passes trivially the
    // rng is not wired into the simulation at all.
    const a = run(1, [accel], 60), b = run(2, [accel], 60)
    expect(a.rng).not.toEqual(b.rng)
  })

  it('advances every kart, not only the first', () => {
    const w0 = createWorld(1, [
      { pos: { x: 8, y: 8 }, facing: 0, characterId: 'nova' },
      { pos: { x: 8, y: 20 }, facing: 0, characterId: 'zip' },
    ])
    const w1 = advance(w0, [accel, accel], roadMap())
    expect(w1.karts[0]!.speed).toBeGreaterThan(0)
    expect(w1.karts[1]!.speed).toBeGreaterThan(0)
  })

  it('treats a missing input as neutral rather than crashing', () => {
    const w0 = createWorld(1, [
      { pos: { x: 8, y: 8 }, facing: 0, characterId: 'nova' },
      { pos: { x: 8, y: 20 }, facing: 0, characterId: 'zip' },
    ])
    const w1 = advance(w0, [accel], roadMap())
    expect(w1.karts[1]!.speed).toBe(0)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tick`
Expected: FAIL — `Cannot find module './tick'`.

- [ ] **Step 3: Write minimal implementation**

`src/sim/tick.ts`:

```ts
import { stepKart } from './kart'
import { sampleSurface, type SurfaceMap } from './surface'
import { NEUTRAL_INPUT, type InputSnapshot, type World } from './world'

/**
 * The only mutator in the simulation. Returns a NEW world; the caller keeps the
 * previous one so the renderer can interpolate between two snapshots.
 */
export function advance(
  world: World,
  inputs: InputSnapshot[],
  surfaceMap: SurfaceMap,
): World {
  const next: World = structuredClone(world)
  next.tick = world.tick + 1

  for (let i = 0; i < next.karts.length; i++) {
    const kart = next.karts[i]!
    const input = inputs[i] ?? NEUTRAL_INPUT
    const surface = sampleSurface(surfaceMap, kart.pos)
    stepKart(kart, input, surface)
  }

  return next
}
```

`structuredClone` is correct and fast enough at eight karts. If profiling in Task 22 shows it on the frame budget, replace it with a hand-written clone then — not before, and not on suspicion.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/tick.ts src/sim/tick.test.ts
git commit -m "One function moves the world forward, and proves it does so identically twice"
```

---

### Task 8: Drift — hop, slide, mini-turbo

**Files:**
- Create: `src/sim/drift.ts`
- Modify: `src/sim/kart.ts` — call `stepDrift` and honour drift heading
- Test: `src/sim/drift.test.ts`

**Interfaces:**
- Consumes: `Kart`, `InputSnapshot`, `TUNING`
- Produces: `stepDrift(kart: Kart, input: InputSnapshot): void` — mutates drift state and `hopHeight`

This is the mechanic the game lives on. The state machine:

```
grounded --hop pressed--> hop --lands steering--> drift --hop released-->  boost (if charged)
    ^                       |                                          \-> grounded (if not)
    +-----------------------+--(lands not steering)--------------------------------+
```

- [ ] **Step 1: Write the failing test**

`src/sim/drift.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createWorld, NEUTRAL_INPUT, type Kart, type InputSnapshot } from './world'
import { TUNING } from './tuning'
import { stepDrift } from './drift'

const makeKart = (speed = 1): Kart => {
  const k = createWorld(1, [{ pos: { x: 0, y: 0 }, facing: 0, characterId: 'nova' }]).karts[0]!
  k.speed = speed
  return k
}
const input = (p: Partial<InputSnapshot> = {}): InputSnapshot => ({ ...NEUTRAL_INPUT, ...p })
const feed = (k: Kart, i: InputSnapshot, ticks: number) => {
  for (let t = 0; t < ticks; t++) stepDrift(k, i)
}

describe('hop', () => {
  it('enters the hop phase when hop is pressed', () => {
    const k = makeKart()
    stepDrift(k, input({ hop: true }))
    expect(k.drift.phase).toBe('hop')
  })

  it('leaves the ground and comes back down', () => {
    const k = makeKart()
    stepDrift(k, input({ hop: true }))
    feed(k, input({ hop: true }), 5)
    expect(k.hopHeight).toBeGreaterThan(0)
    feed(k, input({ hop: true }), TUNING.hopTicks)
    expect(k.hopHeight).toBe(0)
  })

  it('refuses to hop below the minimum drift speed', () => {
    const k = makeKart(TUNING.driftMinSpeed - 0.01)
    stepDrift(k, input({ hop: true }))
    expect(k.drift.phase).toBe('grounded')
  })
})

describe('entering the drift', () => {
  it('drifts when it lands with a direction held', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + 2)
    expect(k.drift.phase).toBe('drift')
    expect(k.drift.direction).toBe(1)
  })

  it('returns to grounded when it lands with no direction held', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 0 }), TUNING.hopTicks + 2)
    expect(k.drift.phase).toBe('grounded')
  })

  it('locks the drift direction at landing — later counter-steer does not flip it', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + 2)
    feed(k, input({ hop: true, steer: -1 }), 20)
    expect(k.drift.direction).toBe(1)
  })
})

describe('mini-turbo', () => {
  it('accumulates charge while the drift is held', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + 2)
    const early = k.drift.charge
    feed(k, input({ hop: true, steer: 1 }), 20)
    expect(k.drift.charge).toBeGreaterThan(early)
  })

  it('pays out a boost when released above the threshold', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + 2)
    feed(k, input({ hop: true, steer: 1 }), TUNING.miniTurboTicks + 5)
    stepDrift(k, input({ steer: 1 }))     // released
    expect(k.boost).toBeCloseTo(TUNING.boostImpulse, 5)
    expect(k.drift.phase).toBe('boost')
  })

  it('pays out NOTHING when released early', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + 2)
    feed(k, input({ hop: true, steer: 1 }), 5)
    stepDrift(k, input({ steer: 1 }))
    expect(k.boost).toBe(0)
    expect(k.drift.phase).toBe('grounded')
  })

  it('resets charge after a payout so one drift cannot boost twice', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + TUNING.miniTurboTicks + 10)
    stepDrift(k, input({ steer: 1 }))
    expect(k.drift.charge).toBe(0)
  })
})

describe('the slide itself', () => {
  it('points the body away from the direction of travel', () => {
    const k = makeKart()
    feed(k, input({ hop: true, steer: 1 }), TUNING.hopTicks + 2)
    k.heading = k.facing
    feed(k, input({ hop: true, steer: 1 }), 15)
    expect(k.facing).not.toBe(k.heading)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- drift`
Expected: FAIL — `Cannot find module './drift'`.

- [ ] **Step 3: Write minimal implementation**

`src/sim/drift.ts`:

```ts
import { TUNING } from './tuning'
import type { InputSnapshot, Kart } from './world'

/** Height above the plane at t in [0,1] through the hop — a simple arc. */
function hopArc(t: number): number {
  return TUNING.hopPeakHeight * 4 * t * (1 - t)
}

export function stepDrift(kart: Kart, input: InputSnapshot): void {
  const d = kart.drift

  switch (d.phase) {
    case 'grounded': {
      if (input.hop && kart.speed >= TUNING.driftMinSpeed) {
        d.phase = 'hop'
        d.timer = 0
        d.direction = 0
        d.charge = 0
      }
      break
    }

    case 'hop': {
      d.timer++
      kart.hopHeight = hopArc(Math.min(1, d.timer / TUNING.hopTicks))

      if (d.timer >= TUNING.hopTicks) {
        kart.hopHeight = 0
        // The direction held AT LANDING is the drift direction, and it is final.
        if (input.steer !== 0 && input.hop) {
          d.phase = 'drift'
          d.direction = input.steer
          d.timer = 0
          d.charge = 0
        } else {
          d.phase = 'grounded'
          d.direction = 0
          d.timer = 0
        }
      }
      break
    }

    case 'drift': {
      if (!input.hop) {
        // Release: pay out only if the charge was actually earned.
        if (d.charge >= TUNING.miniTurboTicks) {
          kart.boost = TUNING.boostImpulse
          d.phase = 'boost'
        } else {
          d.phase = 'grounded'
        }
        d.timer = 0
        d.charge = 0
        d.direction = 0
        break
      }

      d.timer++
      d.charge++
      // The body rotates faster than the direction of travel. That gap is the slide.
      const yaw = TUNING.driftYawBonus * d.direction
      kart.facing = (kart.facing + yaw + 4096) % 4096
      break
    }

    case 'boost': {
      if (kart.boost <= 0) {
        d.phase = 'grounded'
        d.timer = 0
      }
      break
    }
  }
}
```

Then in `src/sim/kart.ts`, `stepKart` must call `stepDrift(kart, input)` **before** the rotation block, and the heading line becomes:

```ts
// Grounded karts travel where they point. A drifting kart's heading lags behind
// its facing, and that lag IS the slide.
if (kart.drift.phase === 'grounded' || kart.drift.phase === 'boost') {
  kart.heading = kart.facing
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS — drift, kart, and tick suites all green.

- [ ] **Step 5: Commit**

```bash
git add src/sim/drift.ts src/sim/drift.test.ts src/sim/kart.ts
git commit -m "Hop, hold, and the kart slides; hold long enough and it pays you a boost"
```

---

### Task 9: Falling off the edge

**Files:**
- Create: `src/sim/respawn.ts`
- Modify: `src/sim/tick.ts` — check for void, run the respawn sequence
- Test: `src/sim/respawn.test.ts`

**Interfaces:**
- Consumes: `Kart`, `SurfaceProps`, `TUNING`
- Produces:
  - `type Waypoint = { x: number; y: number; halfWidth: number }`
  - `beginRespawn(kart: Kart): void`
  - `stepRespawn(kart: Kart, waypoints: Waypoint[]): boolean` — returns `true` while the kart is still out of the player's control
  - `nearestWaypointIndex(waypoints: Waypoint[], pos: Vec2): number`

Rainbow Road has no walls. Falling is the only boundary, which is exactly why it is built now rather than in milestone 8.

- [ ] **Step 1: Write the failing test**

`src/sim/respawn.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createWorld, type Kart } from './world'
import { TUNING } from './tuning'
import { beginRespawn, stepRespawn, nearestWaypointIndex, type Waypoint } from './respawn'

const WAYPOINTS: Waypoint[] = [
  { x: 0,   y: 0,   halfWidth: 40 },
  { x: 100, y: 0,   halfWidth: 40 },
  { x: 100, y: 100, halfWidth: 40 },
  { x: 0,   y: 100, halfWidth: 40 },
]

const makeKart = (): Kart => {
  const k = createWorld(1, [{ pos: { x: 0, y: 0 }, facing: 0, characterId: 'nova' }]).karts[0]!
  k.speed = 1.4
  return k
}

describe('nearestWaypointIndex', () => {
  it('finds the closest waypoint', () => {
    expect(nearestWaypointIndex(WAYPOINTS, { x: 95, y: 5 })).toBe(1)
    expect(nearestWaypointIndex(WAYPOINTS, { x: 5, y: 95 })).toBe(3)
  })
})

describe('the fall', () => {
  it('takes all speed away immediately', () => {
    const k = makeKart()
    beginRespawn(k)
    expect(k.respawn.active).toBe(true)
    expect(k.speed).toBe(0)
    expect(k.boost).toBe(0)
  })

  it('cancels any drift in progress', () => {
    const k = makeKart()
    k.drift.phase = 'drift'
    k.drift.charge = 30
    beginRespawn(k)
    expect(k.drift.phase).toBe('grounded')
    expect(k.drift.charge).toBe(0)
  })

  it('holds control away for exactly the specified number of ticks', () => {
    const k = makeKart()
    beginRespawn(k)
    const total = TUNING.respawnFallTicks + TUNING.respawnHoldTicks
    for (let t = 0; t < total - 1; t++) {
      expect(stepRespawn(k, WAYPOINTS)).toBe(true)
    }
    expect(stepRespawn(k, WAYPOINTS)).toBe(false)
    expect(k.respawn.active).toBe(false)
  })

  it('puts the kart back on the racing line, not where it fell', () => {
    const k = makeKart()
    k.pos = { x: 400, y: 400 }        // far off in the void
    beginRespawn(k)
    const total = TUNING.respawnFallTicks + TUNING.respawnHoldTicks
    for (let t = 0; t < total; t++) stepRespawn(k, WAYPOINTS)
    const onLine = WAYPOINTS.some(
      (w) => Math.hypot(w.x - k.pos.x, w.y - k.pos.y) < 1,
    )
    expect(onLine).toBe(true)
  })

  it('faces the kart along the track, not back the way it came', () => {
    const k = makeKart()
    k.pos = { x: 0, y: 0 }
    k.facing = 2048                    // pointing backwards
    beginRespawn(k)
    const total = TUNING.respawnFallTicks + TUNING.respawnHoldTicks
    for (let t = 0; t < total; t++) stepRespawn(k, WAYPOINTS)
    // waypoint 0 -> 1 runs along +x, which is angle 0
    expect(k.facing).toBeCloseTo(0, 0)
  })

  it('is deterministic — two identical falls land identically', () => {
    const run = () => {
      const k = makeKart()
      k.pos = { x: 400, y: 400 }
      beginRespawn(k)
      const total = TUNING.respawnFallTicks + TUNING.respawnHoldTicks
      for (let t = 0; t < total; t++) stepRespawn(k, WAYPOINTS)
      return k
    }
    expect(run()).toEqual(run())
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- respawn`
Expected: FAIL — `Cannot find module './respawn'`.

- [ ] **Step 3: Write minimal implementation**

`src/sim/respawn.ts`:

```ts
import { angleFromRadians } from './trig'
import { TUNING } from './tuning'
import type { Kart, Vec2 } from './world'

export type Waypoint = { x: number; y: number; halfWidth: number }

export function nearestWaypointIndex(waypoints: Waypoint[], pos: Vec2): number {
  let best = 0
  let bestDist = Infinity
  for (let i = 0; i < waypoints.length; i++) {
    const w = waypoints[i]!
    const d = (w.x - pos.x) ** 2 + (w.y - pos.y) ** 2
    if (d < bestDist) { bestDist = d; best = i }
  }
  return best
}

export function beginRespawn(kart: Kart): void {
  kart.respawn.active = true
  kart.respawn.timer = 0
  kart.speed = 0
  kart.boost = 0
  kart.steerAuthority = 0
  kart.drift.phase = 'grounded'
  kart.drift.timer = 0
  kart.drift.charge = 0
  kart.drift.direction = 0
}

/** Returns true while the kart is still out of the player's control. */
export function stepRespawn(kart: Kart, waypoints: Waypoint[]): boolean {
  if (!kart.respawn.active) return false

  kart.respawn.timer++
  const total = TUNING.respawnFallTicks + TUNING.respawnHoldTicks

  if (kart.respawn.timer <= TUNING.respawnFallTicks) {
    // Falling: sink below the plane. Render reads hopHeight; negative means "falling".
    kart.hopHeight = -(kart.respawn.timer / TUNING.respawnFallTicks) * 40
    return true
  }

  if (kart.respawn.timer >= total) {
    // Place on the racing line, facing along it toward the next waypoint.
    const i = nearestWaypointIndex(waypoints, kart.pos)
    const here = waypoints[i]!
    const next = waypoints[(i + 1) % waypoints.length]!
    kart.pos = { x: here.x, y: here.y }
    kart.facing = angleFromRadians(Math.atan2(next.y - here.y, next.x - here.x))
    kart.heading = kart.facing
    kart.hopHeight = 0
    kart.speed = 0
    kart.respawn.active = false
    kart.respawn.timer = 0
    return false
  }

  // Held aloft while the pickup animation plays.
  kart.hopHeight = 24
  return true
}
```

Then in `src/sim/tick.ts`, inside the kart loop, before `stepKart`:

```ts
if (kart.respawn.active) {
  stepRespawn(kart, waypoints)
  continue                       // no driving while being fished out
}
if (surface.kind === 'void') {
  beginRespawn(kart)
  continue
}
```

`advance` gains a `waypoints: Waypoint[]` parameter. Update `tick.test.ts` call sites to pass `[]`, and add one assertion there: a kart driven into a void tile begins a respawn.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/respawn.ts src/sim/respawn.test.ts src/sim/tick.ts src/sim/tick.test.ts
git commit -m "Drive off Rainbow Road and something fishes you back onto it"
```

---

### Task 10: Track loading and validation

**Files:**
- Create: `src/sim/track.ts`, `content/tracks/rainbow-road/track.json`
- Test: `src/sim/track.test.ts`

**Interfaces:**
- Consumes: `Waypoint` (Task 9)
- Produces:
  - `type TrackData` — the parsed, validated shape
  - `parseTrack(raw: unknown): TrackData` — throws with the failing field name

Loading bitmaps is the renderer's job. This task validates the JSON only, so it stays inside `sim/` and testable without a browser.

- [ ] **Step 1: Write the failing test**

`src/sim/track.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { parseTrack } from './track'
import rainbowRoad from '../../content/tracks/rainbow-road/track.json'

const valid = () => ({
  name: 'Test',
  laps: 5,
  size: [1024, 1024],
  scale: 0.5,
  spawn: [[512, 900, 0]],
  waypoints: [[512, 880, 60], [400, 700, 60], [300, 500, 60]],
  horizon: { sky: 'sky.png', fog: '#000010' },
})

describe('parseTrack', () => {
  it('accepts a well-formed track', () => {
    const t = parseTrack(valid())
    expect(t.name).toBe('Test')
    expect(t.laps).toBe(5)
    expect(t.waypoints[0]).toEqual({ x: 512, y: 880, halfWidth: 60 })
  })

  it('names the missing field rather than failing vaguely', () => {
    const t = valid() as Record<string, unknown>
    delete t.laps
    expect(() => parseTrack(t)).toThrow(/laps/)
  })

  it('rejects a track with too few waypoints to form a circuit', () => {
    expect(() => parseTrack({ ...valid(), waypoints: [[0, 0, 10]] }))
      .toThrow(/waypoints/)
  })

  it('rejects a malformed waypoint tuple', () => {
    expect(() => parseTrack({ ...valid(), waypoints: [[0, 0], [1, 1, 1], [2, 2, 2]] }))
      .toThrow(/waypoint.*1|index 0/i)
  })

  it('rejects a non-positive lap count', () => {
    expect(() => parseTrack({ ...valid(), laps: 0 })).toThrow(/laps/)
  })
})

describe('the real Rainbow Road', () => {
  it('parses', () => {
    expect(() => parseTrack(rainbowRoad)).not.toThrow()
  })

  it('runs five laps, as the original did', () => {
    expect(parseTrack(rainbowRoad).laps).toBe(5)
  })

  it('has a closed racing line of real length', () => {
    expect(parseTrack(rainbowRoad).waypoints.length).toBeGreaterThanOrEqual(24)
  })

  it('spawns as many karts as a full grid', () => {
    expect(parseTrack(rainbowRoad).spawn.length).toBe(8)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- track`
Expected: FAIL — `Cannot find module './track'`.

- [ ] **Step 3: Write minimal implementation**

`src/sim/track.ts`:

```ts
import type { Waypoint } from './respawn'

export type TrackSpawn = { x: number; y: number; facing: number }

export type TrackData = {
  name: string
  laps: number
  size: [number, number]
  scale: number
  spawn: TrackSpawn[]
  waypoints: Waypoint[]
  horizon: { sky: string; fog: string }
}

function field(raw: Record<string, unknown>, key: string): unknown {
  if (!(key in raw) || raw[key] === undefined || raw[key] === null) {
    throw new Error(`track: required field "${key}" is missing`)
  }
  return raw[key]
}

function num(v: unknown, where: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error(`track: ${where} must be a finite number, got ${JSON.stringify(v)}`)
  }
  return v
}

export function parseTrack(raw: unknown): TrackData {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('track: expected an object')
  }
  const r = raw as Record<string, unknown>

  const laps = num(field(r, 'laps'), 'laps')
  if (laps < 1) throw new Error(`track: laps must be at least 1, got ${laps}`)

  const rawWaypoints = field(r, 'waypoints')
  if (!Array.isArray(rawWaypoints) || rawWaypoints.length < 3) {
    throw new Error(
      `track: waypoints must be an array of at least 3 points to form a circuit, ` +
      `got ${Array.isArray(rawWaypoints) ? rawWaypoints.length : typeof rawWaypoints}`,
    )
  }
  const waypoints: Waypoint[] = rawWaypoints.map((w, i) => {
    if (!Array.isArray(w) || w.length !== 3) {
      throw new Error(`track: waypoint at index ${i} must be [x, y, halfWidth]`)
    }
    return {
      x: num(w[0], `waypoint ${i}.x`),
      y: num(w[1], `waypoint ${i}.y`),
      halfWidth: num(w[2], `waypoint ${i}.halfWidth`),
    }
  })

  const rawSpawn = field(r, 'spawn')
  if (!Array.isArray(rawSpawn) || rawSpawn.length === 0) {
    throw new Error('track: spawn must be a non-empty array of [x, y, facing]')
  }
  const spawn: TrackSpawn[] = rawSpawn.map((s, i) => {
    if (!Array.isArray(s) || s.length !== 3) {
      throw new Error(`track: spawn at index ${i} must be [x, y, facing]`)
    }
    return {
      x: num(s[0], `spawn ${i}.x`),
      y: num(s[1], `spawn ${i}.y`),
      facing: num(s[2], `spawn ${i}.facing`),
    }
  })

  const size = field(r, 'size')
  if (!Array.isArray(size) || size.length !== 2) {
    throw new Error('track: size must be [width, height]')
  }

  const horizon = field(r, 'horizon') as Record<string, unknown>
  if (typeof horizon.sky !== 'string' || typeof horizon.fog !== 'string') {
    throw new Error('track: horizon must be { sky: string, fog: string }')
  }

  return {
    name: String(field(r, 'name')),
    laps,
    size: [num(size[0], 'size[0]'), num(size[1], 'size[1]')],
    scale: num(field(r, 'scale'), 'scale'),
    spawn,
    waypoints,
    horizon: { sky: horizon.sky, fog: horizon.fog },
  }
}
```

`content/tracks/rainbow-road/track.json` — an oval circuit on a 1024×1024 bitmap, 32 waypoints, 8 spawn positions in a staggered grid. Generate the waypoint ring with this one-off script rather than typing 32 tuples by hand, then paste its output in:

```bash
node -e '
const cx=512, cy=512, rx=380, ry=300, n=32, out=[];
for (let i=0;i<n;i++){const a=(i/n)*Math.PI*2;
  out.push([Math.round(cx+Math.cos(a)*rx), Math.round(cy+Math.sin(a)*ry), 60]);}
const spawn=[];
for(let i=0;i<8;i++){const row=Math.floor(i/2), col=i%2;
  spawn.push([cx+rx-20-row*26, cy+(col?22:-22), 1024]);}
console.log(JSON.stringify({
  name:"Rainbow Road", laps:5, size:[1024,1024], scale:1,
  spawn, waypoints:out,
  horizon:{sky:"sky-rainbow.png", fog:"#000010"},
  music:"rainbow"
}, null, 2));'
```

Facing `1024` is a quarter turn — the grid faces along +y, which is the direction the first waypoint leads.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS — including the four Rainbow Road assertions.

- [ ] **Step 5: Commit**

```bash
git add src/sim/track.ts src/sim/track.test.ts content/tracks/rainbow-road/track.json
git commit -m "A track is data, and a malformed one says which field is wrong"
```

---

### Task 11: The art generator — palette and Rainbow Road

**Files:**
- Create: `src/art/palette.ts`, `src/art/png.ts`, `src/art/tracks/rainbow-road.ts`, `src/art/build.ts`
- Test: `src/art/rainbow-road.test.ts`

**Interfaces:**
- Consumes: `parseTrack` (Task 10)
- Produces:
  - `type Bitmap = { width: number; height: number; data: Uint8Array }` (RGBA)
  - `createBitmap(w: number, h: number): Bitmap`, `setPixel(b, x, y, rgb: number): void`
  - `writePng(path: string, bitmap: Bitmap): void`
  - `buildRainbowRoad(): { road: Bitmap; surface: Bitmap; sky: Bitmap }`
  - `npm run art` writes `public/assets/tracks/rainbow-road/{road,surface,sky}.png`

**This is visual design work.** The stripe rhythm, the palette, and the edge treatment are what make the track read as 1992 rather than as a test pattern. The numbers below are a starting point to look at and adjust, not a specification to satisfy.

- [ ] **Step 1: Write the failing test**

`src/art/rainbow-road.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { buildRainbowRoad } from './tracks/rainbow-road'
import { parseTrack } from '../sim/track'
import { sampleSurface } from '../sim/surface'
import rainbowRoad from '../../content/tracks/rainbow-road/track.json'

const built = buildRainbowRoad()
const track = parseTrack(rainbowRoad)

const LEGAL = new Set([0xffffff, 0x00ff00, 0x0000ff, 0xffff00, 0xff0000, 0x000000])

describe('generated Rainbow Road', () => {
  it('produces road and surface maps of the declared size', () => {
    expect(built.road.width).toBe(track.size[0])
    expect(built.road.height).toBe(track.size[1])
    expect(built.surface.width).toBe(built.road.width)
    expect(built.surface.height).toBe(built.road.height)
  })

  it('uses ONLY the six legal surface colours in the surface map', () => {
    const d = built.surface.data
    const illegal = new Set<number>()
    for (let i = 0; i < d.length; i += 4) {
      const rgb = (d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!
      if (!LEGAL.has(rgb)) illegal.add(rgb)
    }
    expect([...illegal].map((c) => '#' + c.toString(16).padStart(6, '0'))).toEqual([])
  })

  it('has binary alpha only — no semi-transparent pixels', () => {
    const d = built.surface.data
    for (let i = 3; i < d.length; i += 4) {
      expect(d[i] === 0 || d[i] === 255).toBe(true)
    }
  })

  // The test that actually matters: the racing line must be ON the road.
  // A track whose waypoints sit over void is unplayable, and this catches it
  // instantly instead of after you drive into a hole.
  it('places every waypoint on drivable ground', () => {
    const map = {
      width: built.surface.width,
      height: built.surface.height,
      scale: track.scale,
      data: built.surface.data,
    }
    const offRoad = track.waypoints.filter(
      (w) => sampleSurface(map, { x: w.x, y: w.y }).kind === 'void',
    )
    expect(offRoad).toEqual([])
  })

  it('places every spawn position on drivable ground', () => {
    const map = {
      width: built.surface.width,
      height: built.surface.height,
      scale: track.scale,
      data: built.surface.data,
    }
    const bad = track.spawn.filter(
      (s) => sampleSurface(map, { x: s.x, y: s.y }).kind === 'void',
    )
    expect(bad).toEqual([])
  })

  it('surrounds the road with void, because that is the whole track', () => {
    const map = {
      width: built.surface.width,
      height: built.surface.height,
      scale: track.scale,
      data: built.surface.data,
    }
    expect(sampleSurface(map, { x: 512, y: 512 }).kind).toBe('void')  // the infield
    expect(sampleSurface(map, { x: 4, y: 4 }).kind).toBe('void')      // the corner
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- rainbow`
Expected: FAIL — `Cannot find module './tracks/rainbow-road'`.

- [ ] **Step 3: Write minimal implementation**

`src/art/palette.ts`:

```ts
/** Master palette. Saturated, flat, no in-between tones — the 1992 rule. */
export const PALETTE = {
  void:      0x000000,
  star:      0xf8f8f8,
  deepBlue:  0x101038,

  rainbow: [
    0xf83820, // red
    0xf87800, // orange
    0xf8d800, // yellow
    0x38c018, // green
    0x2058f8, // blue
    0x6820c8, // indigo
    0xd038c8, // violet
  ],

  edgeLight: 0xf8f8f8,
  edgeDark:  0x585858,
  checkerA:  0xf8f8f8,
  checkerB:  0x202020,
} as const
```

`src/art/png.ts`:

```ts
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { PNG } from 'pngjs'

export type Bitmap = { width: number; height: number; data: Uint8Array }

export function createBitmap(width: number, height: number, fill = 0x000000): Bitmap {
  const data = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = (fill >> 16) & 0xff
    data[i * 4 + 1] = (fill >> 8) & 0xff
    data[i * 4 + 2] = fill & 0xff
    data[i * 4 + 3] = 255
  }
  return { width, height, data }
}

export function setPixel(b: Bitmap, x: number, y: number, rgb: number, a = 255): void {
  if (x < 0 || y < 0 || x >= b.width || y >= b.height) return
  const i = (y * b.width + x) * 4
  b.data[i] = (rgb >> 16) & 0xff
  b.data[i + 1] = (rgb >> 8) & 0xff
  b.data[i + 2] = rgb & 0xff
  b.data[i + 3] = a
}

export function writePng(path: string, bitmap: Bitmap): void {
  mkdirSync(dirname(path), { recursive: true })
  const png = new PNG({ width: bitmap.width, height: bitmap.height })
  png.data = Buffer.from(bitmap.data)
  writeFileSync(path, PNG.sync.write(png))
}
```

`src/art/tracks/rainbow-road.ts`:

```ts
import { PALETTE } from '../palette'
import { createBitmap, setPixel, type Bitmap } from '../png'

const SIZE = 1024
const CX = 512, CY = 512
const RX = 380, RY = 300
const HALF_WIDTH = 60          // world units; scale is 1, so also texels

const SURFACE_ROAD = 0xffffff
const SURFACE_VOID = 0x000000
const SURFACE_BOOST = 0x0000ff

/**
 * Signed distance from the oval's centreline, in texels, plus the angle around
 * it. Normalising by the gradient keeps the band an even width all the way
 * round — without it the ends of the oval pinch, which looks wrong immediately.
 */
function ovalBand(x: number, y: number): { dist: number; angle: number } {
  const nx = (x - CX) / RX
  const ny = (y - CY) / RY
  const r = Math.hypot(nx, ny)
  const gradient = Math.hypot(nx / RX, ny / RY) || 1e-6
  return { dist: (r - 1) / gradient, angle: Math.atan2(ny, nx) }
}

export function buildRainbowRoad(): { road: Bitmap; surface: Bitmap; sky: Bitmap } {
  const road = createBitmap(SIZE, SIZE, PALETTE.void)
  const surface = createBitmap(SIZE, SIZE, SURFACE_VOID)

  // Deterministic starfield in the void. A fixed lattice with a hash offset,
  // not Math.random, so `npm run art` is reproducible.
  for (let y = 0; y < SIZE; y += 7) {
    for (let x = 0; x < SIZE; x += 11) {
      const h = (x * 73856093) ^ (y * 19349663)
      if ((h & 7) === 0) setPixel(road, x + (h & 3), y + ((h >> 2) & 5), PALETTE.star)
    }
  }

  const stripeCount = PALETTE.rainbow.length
  // Four boost panels, evenly spaced round the oval.
  const boostAngles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const { dist, angle } = ovalBand(x, y)
      const inside = Math.abs(dist) <= HALF_WIDTH
      if (!inside) continue

      const edge = Math.abs(dist) > HALF_WIDTH - 5
      const t = (angle + Math.PI * 3) / (Math.PI * 2)   // 0..1 round the loop, no negatives

      // Stripes run ACROSS the direction of travel and cycle as you drive.
      const band = Math.floor(t * stripeCount * 24) % stripeCount
      const onBoost = boostAngles.some((a) => Math.abs(((angle - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.06)

      // start/finish: a checker band at the top of the oval
      const atLine = Math.abs(((angle + Math.PI / 2 + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.02

      let colour: number
      if (atLine) {
        colour = (Math.floor(dist / 8) + Math.floor(x / 8)) % 2 === 0
          ? PALETTE.checkerA : PALETTE.checkerB
      } else if (edge) {
        colour = Math.floor(t * 240) % 2 === 0 ? PALETTE.edgeLight : PALETTE.edgeDark
      } else {
        colour = PALETTE.rainbow[band]!
      }

      setPixel(road, x, y, colour)
      setPixel(surface, x, y, onBoost && !edge ? SURFACE_BOOST : SURFACE_ROAD)
    }
  }

  // Sky: a wide strip of deep blue with stars, scrolled by camera yaw at runtime.
  const sky = createBitmap(512, 64, PALETTE.deepBlue)
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 512; x++) {
      const h = (x * 374761393) ^ (y * 668265263)
      if ((h & 63) === 0) setPixel(sky, x, y, PALETTE.star)
    }
  }

  return { road, surface, sky }
}
```

`src/art/build.ts`:

```ts
import { buildRainbowRoad } from './tracks/rainbow-road'
import { writePng } from './png'

const OUT = 'public/assets'

const rr = buildRainbowRoad()
writePng(`${OUT}/tracks/rainbow-road/road.png`, rr.road)
writePng(`${OUT}/tracks/rainbow-road/surface.png`, rr.surface)
writePng(`${OUT}/tracks/rainbow-road/sky.png`, rr.sky)

console.log('art: wrote Rainbow Road')
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- rainbow && npm run art`
Expected: PASS, and three PNGs appear under `public/assets/tracks/rainbow-road/`.

- [ ] **Step 5: Look at it**

Open `public/assets/tracks/rainbow-road/road.png`. It should read as a rainbow ribbon on a starfield with a visible start line. If the stripes are too fine, too coarse, or the edge dashes look wrong, adjust the constants now — this is the one step in the plan where the passing test is not the point.

- [ ] **Step 6: Commit**

```bash
git add src/art content/tracks
git commit -m "Rainbow Road is generated from a script, and its waypoints are proven to be on it"
```

---

### Task 12: The art generator — kart sprites

**Files:**
- Create: `src/art/kart.ts`, `src/art/characters.ts`
- Modify: `src/art/build.ts` — emit karts and `atlas.json`
- Test: `src/art/kart.test.ts`

**Interfaces:**
- Consumes: `Bitmap`, `createBitmap`, `setPixel`, `PALETTE` (Task 11)
- Produces:
  - `UNIQUE_DIRECTIONS = 9`, `DIRECTION_BUCKETS = 16`
  - `buildKartFrames(spec: KartSpec): Bitmap[]` — 13 frames: 9 directions, hop, 2 spin, squashed
  - `type Atlas = { frames: Record<string, { x: number; y: number; w: number; h: number }> }`
  - `public/assets/karts/<id>_<frame>.png` + `public/assets/atlas.json`

Nine unique directions, not sixteen. The other seven are horizontal mirrors, applied at draw time by the renderer (Task 18). That halves both the art and the texture memory.

- [ ] **Step 1: Write the failing test**

`src/art/kart.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { buildKartFrames, UNIQUE_DIRECTIONS } from './kart'
import { CHARACTERS } from './characters'

describe('kart sprite generation', () => {
  it('defines eight characters', () => {
    expect(CHARACTERS).toHaveLength(8)
  })

  it('gives every character a unique id', () => {
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(8)
  })

  it('emits 13 frames per character', () => {
    // 9 directions + hop + 2 spin + squashed
    expect(buildKartFrames(CHARACTERS[0]!)).toHaveLength(UNIQUE_DIRECTIONS + 4)
  })

  it('authors every frame at exactly 32x32', () => {
    for (const frame of buildKartFrames(CHARACTERS[0]!)) {
      expect(frame.width).toBe(32)
      expect(frame.height).toBe(32)
    }
  })

  it('keeps each frame within 15 colours plus transparency', () => {
    for (const frame of buildKartFrames(CHARACTERS[0]!)) {
      const colours = new Set<number>()
      for (let i = 0; i < frame.data.length; i += 4) {
        if (frame.data[i + 3] === 0) continue
        colours.add((frame.data[i]! << 16) | (frame.data[i + 1]! << 8) | frame.data[i + 2]!)
      }
      expect(colours.size).toBeLessThanOrEqual(15)
    }
  })

  it('uses binary alpha — no anti-aliased edges', () => {
    for (const frame of buildKartFrames(CHARACTERS[0]!)) {
      for (let i = 3; i < frame.data.length; i += 4) {
        expect(frame.data[i] === 0 || frame.data[i] === 255).toBe(true)
      }
    }
  })

  it('draws visibly different silhouettes for the extreme turn frames', () => {
    const frames = buildKartFrames(CHARACTERS[0]!)
    expect(frames[0]!.data).not.toEqual(frames[UNIQUE_DIRECTIONS - 1]!.data)
  })

  it('re-tints per character rather than reusing one sprite', () => {
    const a = buildKartFrames(CHARACTERS[0]!)[0]!
    const b = buildKartFrames(CHARACTERS[1]!)[0]!
    expect(a.data).not.toEqual(b.data)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- art/kart`
Expected: FAIL — `Cannot find module './kart'`.

- [ ] **Step 3: Write minimal implementation**

`src/art/characters.ts` — the eight racers from spec §11.4. Body colour is what distinguishes them at a glance, so it leads:

```ts
export type KartSpec = {
  id: string
  name: string
  body: number
  trim: number
  driver: number
}

export const CHARACTERS: KartSpec[] = [
  { id: 'zip',      name: 'Zip',      body: 0x38c018, trim: 0x186810, driver: 0xf8d8a8 },
  { id: 'blip',     name: 'Blip',     body: 0x2058f8, trim: 0x102888, driver: 0xf8d8a8 },
  { id: 'sprocket', name: 'Sprocket', body: 0xf8d800, trim: 0x986800, driver: 0xc89060 },
  { id: 'wisp',     name: 'Wisp',     body: 0xd038c8, trim: 0x781868, driver: 0xf8d8a8 },
  { id: 'nova',     name: 'Nova',     body: 0x18c8c8, trim: 0x086868, driver: 0x906040 },
  { id: 'cinder',   name: 'Cinder',   body: 0xf87800, trim: 0x983800, driver: 0xc89060 },
  { id: 'torque',   name: 'Torque',   body: 0x6820c8, trim: 0x381068, driver: 0xf8d8a8 },
  { id: 'rhino',    name: 'Rhino',    body: 0xf83820, trim: 0x981010, driver: 0x906040 },
]
```

`src/art/kart.ts`:

```ts
import { createBitmap, setPixel, type Bitmap } from './png'
import type { KartSpec } from './characters'

export const UNIQUE_DIRECTIONS = 9
export const DIRECTION_BUCKETS = 16
const S = 32

const SHADOW = 0x000000
const TYRE = 0x181818
const GLASS = 0xa8d8f8

/**
 * Frames 0..8 span rear view (0) through side-on (8) in 22.5-degree steps.
 * The renderer mirrors these for the other seven buckets.
 *
 * The kart is drawn as a stack of horizontal runs: a wide rear, a narrower
 * nose, tyres at the corners, and a driver block. As the view angle turns,
 * the body foreshortens on one side and the far tyre slides inward. Crude by
 * description, correct by silhouette — which is all a 32px sprite conveys.
 */
function drawBody(b: Bitmap, spec: KartSpec, dirIndex: number): void {
  const t = dirIndex / (UNIQUE_DIRECTIONS - 1)       // 0 = rear, 1 = side
  const halfW = Math.round(11 - t * 3)               // narrows as it turns side-on
  const skew = Math.round(t * 6)                     // body slides across
  const cx = 16 + skew - 3

  // hard black contact shadow — an ellipse, never a soft blob
  for (let y = 25; y <= 27; y++) {
    const w = y === 26 ? halfW + 2 : halfW
    for (let x = cx - w; x <= cx + w; x++) setPixel(b, x, y, SHADOW)
  }

  // rear tyres
  for (let y = 20; y <= 25; y++) {
    for (let d = 0; d < 4; d++) {
      setPixel(b, cx - halfW + d, y, TYRE)
      setPixel(b, cx + halfW - d, y, TYRE)
    }
  }

  // chassis
  for (let y = 14; y <= 24; y++) {
    const w = halfW - Math.max(0, 14 - y)
    for (let x = cx - w; x <= cx + w; x++) {
      setPixel(b, x, y, y >= 22 ? spec.trim : spec.body)
    }
  }

  // driver
  for (let y = 8; y <= 15; y++) {
    for (let x = cx - 4; x <= cx + 4; x++) {
      setPixel(b, x, y, y <= 11 ? spec.driver : spec.trim)
    }
  }
  for (let x = cx - 3; x <= cx + 3; x++) setPixel(b, x, 9, GLASS)
}

export function buildKartFrames(spec: KartSpec): Bitmap[] {
  const frames: Bitmap[] = []

  for (let i = 0; i < UNIQUE_DIRECTIONS; i++) {
    const b = createBitmap(S, S, 0x000000)
    for (let p = 3; p < b.data.length; p += 4) b.data[p] = 0   // start fully transparent
    drawBody(b, spec, i)
    frames.push(b)
  }

  // hop: the rear view, lifted, with the shadow left behind and shrunk
  const hop = createBitmap(S, S, 0x000000)
  for (let p = 3; p < hop.data.length; p += 4) hop.data[p] = 0
  drawBody(hop, spec, 0)
  shiftUp(hop, 4)
  for (let x = 12; x <= 20; x++) setPixel(hop, x, 27, SHADOW)
  frames.push(hop)

  // two spin frames + squashed
  frames.push(rotatedCopy(spec, 4))
  frames.push(rotatedCopy(spec, 8))
  frames.push(squashed(spec))

  return frames
}

function shiftUp(b: Bitmap, by: number): void {
  const row = b.width * 4
  b.data.copyWithin(0, by * row)
  b.data.fill(0, b.data.length - by * row)
}

function rotatedCopy(spec: KartSpec, dirIndex: number): Bitmap {
  const b = createBitmap(S, S, 0x000000)
  for (let p = 3; p < b.data.length; p += 4) b.data[p] = 0
  drawBody(b, spec, dirIndex)
  return b
}

function squashed(spec: KartSpec): Bitmap {
  const b = createBitmap(S, S, 0x000000)
  for (let p = 3; p < b.data.length; p += 4) b.data[p] = 0
  for (let y = 24; y <= 27; y++) {
    for (let x = 6; x <= 26; x++) setPixel(b, x, y, y >= 26 ? spec.trim : spec.body)
  }
  for (let x = 4; x <= 28; x++) setPixel(b, x, 28, SHADOW)
  return b
}
```

Extend `src/art/build.ts`:

```ts
import { CHARACTERS } from './characters'
import { buildKartFrames } from './kart'

const FRAME_NAMES = [
  'd0','d1','d2','d3','d4','d5','d6','d7','d8',
  'hop','spin0','spin1','squash',
]

const atlas: Record<string, { file: string; w: number; h: number }> = {}
for (const spec of CHARACTERS) {
  buildKartFrames(spec).forEach((frame, i) => {
    const key = `${spec.id}_${FRAME_NAMES[i]}`
    const file = `karts/${key}.png`
    writePng(`${OUT}/${file}`, frame)
    atlas[key] = { file, w: frame.width, h: frame.height }
  })
}
writeFileSync(`${OUT}/atlas.json`, JSON.stringify({ frames: atlas }, null, 2))
console.log(`art: wrote ${Object.keys(atlas).length} kart frames`)
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test && npm run art`
Expected: PASS, and 104 kart PNGs plus `atlas.json` under `public/assets/`.

- [ ] **Step 5: Look at them**

Open a handful. `nova_d0` should read as a kart from behind; `nova_d8` as a kart side-on. If the silhouette does not read at 32px, fix `drawBody` now. The tests prove the constraints are honoured; only your eye proves it looks like a kart.

- [ ] **Step 6: Commit**

```bash
git add src/art public/assets/atlas.json
git commit -m "Eight racers come out of one script, each recognisably its own colour"
```

---

### Task 13: WebGL2 context and readable shader errors

**Files:**
- Create: `src/render/gl.ts`
- Test: `src/render/gl.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `getContext(canvas: HTMLCanvasElement): WebGL2RenderingContext` — throws a plain-language error if WebGL2 is absent
  - `annotateShaderError(source: string, log: string): string` — **pure**, testable
  - `compileProgram(gl, vertexSrc, fragmentSrc): WebGLProgram`
  - `createTexture(gl, image: TexImageSource, opts): WebGLTexture`
  - `fullscreenQuad(gl): WebGLVertexArrayObject`

A shader that fails to compile with an unannotated driver log is the single most time-wasting failure in WebGL work. `annotateShaderError` is pure, so it is the part that gets tested; the GL calls around it are verified by running the game.

- [ ] **Step 1: Write the failing test**

`src/render/gl.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { annotateShaderError } from './gl'

const SOURCE = `#version 300 es
precision highp float;
out vec4 outColor;
void main() {
  outColor = vec4(1.0, 0.0, 0.0 1.0);
}`

describe('annotateShaderError', () => {
  it('quotes the offending source line', () => {
    const out = annotateShaderError(SOURCE, "ERROR: 0:5: ',' : syntax error")
    expect(out).toContain('outColor = vec4(1.0, 0.0, 0.0 1.0);')
  })

  it('marks which line number failed', () => {
    const out = annotateShaderError(SOURCE, "ERROR: 0:5: ',' : syntax error")
    expect(out).toMatch(/>\s*5\s*\|/)
  })

  it('shows a few lines of context around the error', () => {
    const out = annotateShaderError(SOURCE, "ERROR: 0:5: ',' : syntax error")
    expect(out).toContain('void main() {')
  })

  it('keeps the raw driver log, since it is sometimes the only real clue', () => {
    const log = "ERROR: 0:5: ',' : syntax error"
    expect(annotateShaderError(SOURCE, log)).toContain(log)
  })

  it('degrades gracefully when the log has no parseable line number', () => {
    const out = annotateShaderError(SOURCE, 'catastrophic driver failure')
    expect(out).toContain('catastrophic driver failure')
    expect(() => annotateShaderError(SOURCE, '')).not.toThrow()
  })

  it('does not invent a line that is past the end of the source', () => {
    expect(() => annotateShaderError(SOURCE, 'ERROR: 0:9999: nonsense')).not.toThrow()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- render/gl`
Expected: FAIL — `Cannot find module './gl'`.

- [ ] **Step 3: Write minimal implementation**

`src/render/gl.ts`:

```ts
export function getContext(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,          // never — this game is not anti-aliased
    depth: false,
    preserveDrawingBuffer: false,
  })
  if (!gl) {
    throw new Error(
      'This game needs WebGL2, and this browser did not provide it. ' +
      'Try a current Chrome, Firefox, Safari or Edge, and check that ' +
      'hardware acceleration is enabled.',
    )
  }
  return gl
}

/** Pure. Turns a driver log into something you can act on. */
export function annotateShaderError(source: string, log: string): string {
  const lines = source.split('\n')
  const match = /(?:ERROR|WARNING)?:?\s*\d+:(\d+)/.exec(log)
  if (!match) return `shader failed to compile:\n${log}`

  const lineNo = Number(match[1])
  const from = Math.max(1, lineNo - 2)
  const to = Math.min(lines.length, lineNo + 2)

  const context: string[] = []
  for (let i = from; i <= to; i++) {
    const marker = i === lineNo ? '>' : ' '
    context.push(`${marker} ${String(i).padStart(3)} | ${lines[i - 1] ?? ''}`)
  }

  return `shader failed to compile:\n${log}\n\n${context.join('\n')}`
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('gl: could not create shader object')
  gl.shaderSource(shader, src)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? '(no log)'
    gl.deleteShader(shader)
    throw new Error(annotateShaderError(src, log))
  }
  return shader
}

export function compileProgram(
  gl: WebGL2RenderingContext, vertexSrc: string, fragmentSrc: string,
): WebGLProgram {
  const program = gl.createProgram()
  if (!program) throw new Error('gl: could not create program object')
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSrc)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSrc)
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`gl: program link failed:\n${gl.getProgramInfoLog(program) ?? '(no log)'}`)
  }
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  return program
}

export function createTexture(
  gl: WebGL2RenderingContext,
  image: TexImageSource,
  { wrap = gl.CLAMP_TO_EDGE, mipmap = false } = {},
): WebGLTexture {
  const tex = gl.createTexture()
  if (!tex) throw new Error('gl: could not create texture')
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  if (mipmap) {
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  } else {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  }
  return tex
}

/** A triangle pair covering clip space, for full-screen passes. */
export function fullscreenQuad(gl: WebGL2RenderingContext): WebGLVertexArrayObject {
  const vao = gl.createVertexArray()
  if (!vao) throw new Error('gl: could not create VAO')
  gl.bindVertexArray(vao)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1, -1, 3, -1, -1, 3,
  ]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(null)
  return vao
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/render/gl.ts src/render/gl.test.ts
git commit -m "A broken shader says which line broke, and shows it to you"
```

---

## Tasks 14–22 — condensed

Tasks 1–13 carry full TDD detail because they define the interfaces everything else consumes. The remaining tasks are specified tightly rather than at full ceremony; each still ends with tests passing and a commit.

### Task 14: Screen scaling (`src/render/screen.ts`)

Pure: `fitScreen(winW, winH): { scale, offsetX, offsetY, width, height }`.
Framebuffer is 256×224. Scale is `Math.max(2, Math.floor(Math.min(winW/256, winH/224)))`.

**Tests:** never returns a fractional scale; never below 2; centres with integer offsets; a 1920×1080 window gives scale 4 (`floor(min(7.5, 4.82)) = 4`); a tiny 320×240 window still gives 2 rather than 1 or 0.

### Task 15: Mode-7 projection (`src/render/projection.ts`)

Pure, and the most bug-prone maths in the project — which is why it is extracted from the shader and tested on the CPU.

```ts
type Mode7Camera = { pos: Vec2; yaw: number; height: number; horizon: number; focal: number }
screenToWorld(cam, px, py): Vec2 | null      // null at or above the horizon
worldToScreen(cam, world): { x, y, scale } | null   // null when behind the camera
```

**Tests:** round-trip `screenToWorld` → `worldToScreen` returns the original pixel within 0.01 for a grid of sample points; pixels above the horizon return `null`; a point behind the camera returns `null`; depth increases monotonically as `py` approaches the horizon; yawing the camera by a quarter turn rotates the sampled world point by a quarter turn about the camera.

### Task 16: Mode-7 ground shader (`src/render/mode7.ts`)

One fullscreen quad; the fragment shader mirrors `projection.ts` exactly. Uniforms: `camPos`, `camYaw` (sin/cos pair, to avoid trig in GLSL), `camHeight`, `horizonY`, `focal`, `roadTex`, `fogColor`, `drawDistance`.

Two required details from spec §4.2:
- `textureLod` with a bias derived from depth. Without it the far road shimmers.
- `mix(road, fogColor, smoothstep(fogStart, drawDistance, z))`.

Sky strip drawn above `horizonY`, scrolled by `camYaw`.

**Verification:** no unit test — run it and look. The projection maths is already covered by Task 15.

### Task 17: Chase camera (`src/render/camera.ts`)

Pure: `stepCamera(cam, kart, dt): Mode7Camera`. Position trails the kart by a fixed distance along its **heading**; yaw springs toward `kart.facing` with damping, so drift visibly swings the view. During boost, `focal` widens slightly.

**Tests:** yaw converges to the kart's facing when held straight; yaw lags for several ticks after a sharp turn; camera sits behind the kart, never in front; yaw takes the short way round the 4096↔0 wrap rather than spinning the long way.

### Task 18: Sprite billboards (`src/render/sprites.ts`)

The testable core is pure:

```ts
directionFrame(kartFacing: number, cameraYaw: number): { frame: number; mirror: boolean }
```

16 buckets of 256 angle units; buckets 0–8 map to frames 0–8 unmirrored; buckets 9–15 map to frames 7–1 mirrored.

**Tests:** all 16 buckets produce a valid frame index in 0–8; bucket 0 is unmirrored; mirrored and unmirrored halves are symmetric about the rear view; the function is total over all 4096 angles and never returns an out-of-range index.

Drawing: project via `worldToScreen`, scale by the returned `scale`, sort back-to-front, draw with `NEAREST` filtering and binary alpha. `hopHeight` offsets the sprite vertically only — never the projection.

### Task 19: Input (`src/input/devices.ts`)

Pure core: `quantizeAxis(v: number, deadzone: number): -1 | 0 | 1`.

**Tests:** values inside the deadzone give 0; above gives 1; below gives -1; exactly at the deadzone boundary gives 0; `NaN` gives 0 rather than propagating.

Shell: keyboard listeners plus `navigator.getGamepads()`, merged into an `InputSnapshot`. Defaults per spec §13. A gamepad disconnect raises a pause event.

### Task 20: The loop (`src/app/loop.ts`)

Pure: `stepAccumulator(acc: number, elapsedMs: number): { ticks: number; remainder: number }`.

**Tests:** 16.67ms yields 1 tick; 33ms yields 2; 5ms yields 0 and carries the remainder; a 5000ms gap is clamped to at most 15 ticks (250ms) so a backgrounded tab cannot spiral; the remainder is always in `[0, 16.67)`.

### Task 21: Integration — it is playable

`src/app/main.ts` wires everything: load `track.json`, `road.png`, `surface.png`, `sky.png`, `atlas.json`; build the world from the track's spawn grid; run the loop; render ground, then sprites.

**Definition of done:** `npm run dev`, drive a full lap of Rainbow Road with the arrow keys, hop and drift, fall off the edge and get replaced on the track. **Milestone 1 and 2 are complete here.**

### Task 22: The golden replay, and the tuning gate

Record a clean lap's inputs to `src/sim/__fixtures__/lap.json`. Add `src/sim/golden.test.ts`: replaying that input stream must reproduce the same finishing tick and final position exactly.

Then tune `src/sim/tuning.ts` until **a clean lap of Rainbow Road takes 35–45 seconds** and the drift is worth using — a mini-turbo must beat holding the racing line. Re-record the golden fixture afterwards, since tuning intentionally invalidates it.

**This is the gate.** If the drift is not fun here, stop and fix it. Items, AI, tracks and characters do not rescue a kart game that is not enjoyable to drive.

---

## Out of scope for this plan

Items, coins, AI opponents, lap and position logic, ghosts as a *mode*, characters as *stats*, audio, split-screen, Battle, and tracks 2–8. Each gets its own plan, built on the interfaces above.
