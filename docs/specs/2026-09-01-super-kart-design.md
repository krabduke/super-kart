# super-kart — design

> **SUPERSEDED on 2026-09-01** by `2026-09-01-super-kart-3d-design.md`.
>
> This document specifies a flat Mode-7 game in the 1992 SNES style. That was
> built, and it worked. It was then superseded by a direction change: modern
> Mario Kart mechanics with Mario Kart DS visuals, which requires elevation —
> the one thing this design rules out permanently. Kept because the reasoning
> here is still why the deterministic simulation core is shaped as it is.

**Status:** superseded
**Target:** a browser kart racer with the visual language of Super Mario Kart (SNES, 1992) and the frame-accuracy of a modern engine.

---

## 1. What this is

A full kart racing game that runs at a URL. It looks like it came off a 1992 cartridge — flat Mode-7 world, sprite racers, a split screen with a map panel — but it runs at a locked 60Hz simulation with clean interpolated animation, and it is built on original art so it can be shared publicly.

### Goals

- Driving that feels genuinely good, judged by the drift.
- Authentic SNES presentation: 256×224 internal resolution, hard palette, no anti-aliasing, no post-processing.
- Full game ceiling: Grand Prix, Time Trial, split-screen VS, Battle.
- Tracks are data. Adding track #5 must cost art, not engineering.

### Non-goals

- Elevation *of the world*. No hills, bridges, tunnels, overpasses, or ramps. The ground is one plane at Y=0, permanently, and every system may assume it.
  A **kart** may hold a transient hop height (§6.3). That height never touches the Mode-7 projection — it only offsets the sprite vertically and suppresses surface sampling while airborne. It is not elevation; it is a sprite offset with one gameplay consequence.
- 3D models. Every object that is not the ground is a sprite billboard.
- Online multiplayer. The architecture does not preclude it; we are not building it.
- Mobile / touch controls.
- Nintendo assets of any kind, at any stage.

### Definition of done for the project

`npm test` green, and a Grand Prix playable start to finish on 8 tracks with 8 characters, items, and 7 AI racers, deployed to a public URL.

---

## 2. Stack

| | |
|---|---|
| Language | TypeScript, `strict: true` |
| Build | Vite |
| Rendering | **Raw WebGL2.** No Three.js. |
| Testing | Vitest |
| Audio | WebAudio, hand-built chip synth |
| Deploy | Static bundle → Vercel |

**On not using Three.js:** Mode-7 needs a custom inverse projection, one fullscreen quad, and screen-space sprite billboards. It uses no scene graph, no materials, no lights, and no perspective camera. Three.js would be several hundred KB of machinery to work around. Raw WebGL2 is roughly 300 lines of setup and then the renderer does precisely what is wanted.

**On execution:** all implementation is done by the primary agent. No subagents, no delegated workers, no background jobs. This was an explicit instruction and overrides any offload policy.

---

## 3. Architecture

### 3.1 The wall

```
  input/                sim/                  render/
  ------                ----                  -------
  keyboard,       →     deterministic    →    WebGL2, Mode-7,
  gamepad               physics, AI,          sprites, HUD
                        items, race
```

**`sim/` may not import from `render/`, `input/`, or `audio/`.** It may not touch the DOM, WebGL, `Date.now()`, `performance.now()`, or `Math.random()`. It is a pure function of state and input.

**`render/` may not mutate simulation state.** It receives two `World` snapshots and an interpolation factor, and draws.

This wall is enforced by an ESLint `no-restricted-imports` rule on `src/sim/**`, so a violation fails CI rather than being noticed later.

Everything else in this document is downstream of that wall. It does not get broken for convenience.

### 3.2 The tick

```ts
const TICK_MS = 1000 / 60

let accumulator = 0
let prev: World = world
function frame(now: number) {
  accumulator += Math.min(now - last, 250)   // clamp: never spiral after a tab-out
  while (accumulator >= TICK_MS) {
    prev  = world
    world = advance(world, sampleInputs())
    accumulator -= TICK_MS
  }
  render(prev, world, accumulator / TICK_MS)
  requestAnimationFrame(frame)
}
```

Frame rate may vary. The simulation may not. The 250ms clamp prevents the death-spiral when a backgrounded tab resumes.

### 3.3 The input contract

```ts
type InputSnapshot = {
  steer: -1 | 0 | 1
  accel: boolean
  brake: boolean
  hop:   boolean
  item:  boolean
}
```

**Steering is quantized to an integer at the input boundary.** An analog stick produces a float; a float makes two machines diverge on the same replay. Quantization happens once, in `input/devices.ts`, and `sim/` never sees a raw axis value.

Analog feel is preserved by the *physics*, not by the input: steering authority ramps in over several ticks while `steer` is held, so a tap turns less than a hold.

### 3.4 Randomness

`sim/rng.ts` exposes a seeded xorshift128 PRNG carried inside `World`. It is the only source of randomness in the simulation. Item rolls, AI error, and hazard timing all draw from it. A race is fully described by `(seed, trackId, characterIds, inputStream)`.

### 3.5 Module layout

```
src/
  sim/
    tick.ts        advance(world, inputs) -> World   (only mutator)
    world.ts       World, Kart, Item, Hazard types
    kart.ts        acceleration, friction, steering, collision
    drift.ts       hop -> drift -> mini-turbo state machine
    surface.ts     sample surface map -> SurfaceProps
    items.ts       roll, hold, fire, projectile behaviour
    ai.ts          racing-line controller -> InputSnapshot
    race.ts        checkpoints, laps, positions, finish order
    coins.ts       coin pickup + top-speed scaling
    rng.ts         seeded PRNG
    replay.ts      input recording + deterministic playback
    tuning.ts      EVERY feel constant, one file
  render/
    gl.ts          context, shader/texture/buffer helpers
    mode7.ts       ground-plane fragment shader
    sprites.ts     depth-sorted billboard batch
    hud.ts         bottom panel: map, position, lap, item, coins
    camera.ts      chase camera with lag
    screen.ts      viewport allocation (1P / 2P)
    palette.ts     runtime palette lookup
  input/
    devices.ts     keyboard + Gamepad API -> InputSnapshot
    binding.ts     remappable bindings, persisted
  content/
    characters.ts  8 racers, stats
    tracks/rainbow-road/track.json      hand-authored, committed
                        (road.png + surface.png are GENERATED into
                         public/assets/ by npm run art — see §11.2)
  art/             build-time generator, never shipped
    palette.ts  kart.ts  items.ts  font.ts  hud.ts
    tracks/rainbow-road.ts
    build.ts       npm run art -> public/assets/ + atlas.json
  audio/
    chip.ts        square / triangle / noise synth
    music.ts  sfx.ts
  app/
    main.ts        the loop
    modes/         title, select, grandprix, timetrial, vs, battle
```

`sim/tuning.ts` exists because tuning *is* the work on a kart game. Every constant that affects feel lives there, named, in one hot-reloadable file. No feel constant is written inline anywhere else.

---

## 4. Rendering

### 4.1 Resolution and screen layout

Internal framebuffer is **256×224**, always. It is then blitted to the canvas at the **largest integer scale that fits** the window (minimum 2×), nearest-neighbour, letterboxed. No fractional scaling, ever — fractional scaling is what makes retro games look wrong.

```
1 player                     2 player
+----------------------+     +----------------------+
|                      |     |                      |
|   race view          |     |   P1 race view       |
|   256 x 144          |     |   256 x 112          |
|                      |     +----------------------+
+----------------------+     |                      |
|  map | pos | lap     |     |   P2 race view       |
|  256 x 80            |     |   256 x 112          |
+----------------------+     +----------------------+
```

The bottom panel in 1P is not a HUD overlay — it is the SNES identity. It contains the course map with live racer dots, position, lap counter, coin count, and the held item box.

### 4.2 The Mode-7 shader

One fullscreen quad. For each fragment below the horizon line:

```glsl
float dy = gl_FragCoord.y - horizonY;        // < 0 below horizon
float z  = (camHeight * focal) / -dy;        // depth into the scene
float x  = z * (gl_FragCoord.x - centerX) / focal;

vec2 p   = rotate(vec2(x, z), camYaw) + camPos;
vec2 uv  = p * trackScale;

vec4 road = textureLod(roadTex, uv, lodFromDepth(z));
```

Two details are load-bearing:

- **`lodFromDepth`.** Without a distance-driven LOD bias the far road shimmers violently under rotation. This is the single largest quality difference between a good and a bad Mode-7 renderer, and it is not optional.
- **Fog toward the horizon colour**, ramping over the last third of the draw distance. SMK faded road into sky. On Rainbow Road that fade is into black, which is exactly why that track suits this technique so well.

Above `horizonY`, a scrolling sky strip is drawn, offset by `camYaw`. That is the entire background — there is nothing else out there.

### 4.3 Sprites

Every non-ground object is a screen-space quad, positioned by projecting its world position through the inverse of the Mode-7 transform, scaled by `1/z`, and drawn back-to-front by depth.

**Sprite direction is derived, not stored per-kart.** The frame shown is chosen from `angleDiff(kart.facing, camera.facing)`, bucketed into **16 directions of 22.5°**, of which **9 are unique art and 7 are horizontal mirrors** of them.

This one system covers both cases. Seeing a rival side-on and seeing your own kart lean into a turn are the same computation — during your own turn the chase camera lags behind your facing, which produces the lean for free. It is how SMK did it, and it cuts the art requirement nearly in half.

### 4.4 Camera

Chase camera at a fixed height behind the kart, yaw easing toward the kart's facing with a spring, so hard turns produce visible lag and drift produces a noticeable swing. During a mini-turbo the camera pulls back slightly and the FOV widens a touch — one of the few places where a modern flourish is allowed, because it sells speed and costs nothing in authenticity.

---

## 5. Track data

A track is three files. No track logic lives in code.

| file | role |
|---|---|
| `road.png` | 1024×1024 — what you see |
| `surface.png` | 1024×1024 — what you touch, one flat colour per surface type |
| `track.json` | waypoints, checkpoints, spawns, pickups, hazards, metadata |

### 5.1 Surface colour codes

| colour | surface | effect |
|---|---|---|
| `#FFFFFF` | road | full grip, full speed |
| `#00FF00` | rough | 55% top speed, reduced grip |
| `#0000FF` | boost panel | applies boost impulse |
| `#FFFF00` | jump panel | applies hop impulse |
| `#FF0000` | wall | solid — reflect with speed penalty |
| `#000000` | **void** | fall — respawn sequence |

Sampled with nearest-neighbour at the kart's world position. Exact equality against these six values; anything else is a content error and throws at load with the offending pixel coordinate.

### 5.2 `track.json`

Arrays below are abbreviated — a trailing string marks an elision and is not part of the format.

```json
{
  "name": "Rainbow Road",
  "laps": 5,
  "size": [1024, 1024],
  "scale": 0.5,
  "spawn": [[512, 900, 0], "... 8 grid positions [x, y, angleRad]"],
  "waypoints": [[512, 880, 60], "... [x, y, halfWidth] around the circuit"],
  "checkpoints": [[480, 860, 544, 860], "... [x1,y1,x2,y2] gate segments"],
  "itemBoxes": [[400, 700], "..."],
  "coins": [[420, 690], "..."],
  "hazards": [{ "type": "stomper", "pos": [600, 400], "period": 120, "phase": 0 }],
  "horizon": { "sky": "sky-rainbow.png", "fog": "#000010" },
  "music": "rainbow"
}
```

`waypoints` is the closed racing line: AI steering targets, lap-progress measurement, race position ranking, and respawn placement all read from it. `checkpoints` are ordered gates that must be crossed in sequence for a lap to count — this is what stops reverse driving and corner cutting.

### 5.3 Rainbow Road, specifically

Five laps. A rainbow-striped road on pure void — no walls anywhere, so the *only* boundary is falling. Boost panels on the long straights, and stompers as timed hazards.

Building it first is deliberate: it is flat (free for Mode-7), it has no wall geometry to author, and it forces the fall-and-respawn path — the hardest physics edge case — into milestone 2 instead of milestone 8.

---

## 6. Kart physics

### 6.1 Base model

Velocity follows the facing vector. Karts do not free-skid; lateral slip exists only in the drift state.

```
speed += accel * (1 - speed / maxSpeedEffective)     // asymptotic approach
speed *= surface.friction
facing += steer * steerRate(speed) * steerAuthority
pos    += direction(facing) * speed
```

`steerRate(speed)` falls off as speed rises — sharp at low speed, wide at top speed. `steerAuthority` ramps 0→1 over 6 ticks while `steer` is held, restoring analog nuance from a quantized input.

`maxSpeedEffective = character.maxSpeed * surface.speedMul * coinMul * boostMul`

### 6.2 Coins

An SMK mechanic, not an item, and core to the feel. Coins sit on the track; collecting one raises top speed. Cap 10. Taking a hit (shell, banana, fall) scatters coins, so the leader who never gets hit is meaningfully faster — this is the mechanic that makes clean driving pay.

```
coinMul = 1.0 + coins * 0.012        // 0 coins = 1.00, 10 coins = 1.12
```

### 6.3 Drift — the mechanic the game lives on

A four-state machine in `sim/drift.ts`:

```
GROUNDED --hop--> HOP --land while steering--> DRIFT --release--> BOOST
     ^                                            |                 |
     +--------------------------------------------+-----------------+
```

- **HOP** — a short airborne arc, ~12 ticks. Steering during it selects the drift direction.
- **DRIFT** — facing rotates faster than velocity, producing real slide. Counter-steering widens or tightens the arc. A charge counter accumulates while held.
- **BOOST** — on release, if `charge >= miniTurboThreshold`, apply a speed impulse decaying over ~40 ticks. Below threshold, release with nothing.

This is roughly 80% of whether the game is great or merely complete. It is built and tuned in milestone 2, alone, before anything else is added on top.

### 6.4 Falling

Sampling `void` starts a respawn: control is removed, the kart falls with a fixed animation, a Lakitu-equivalent lifts it, and it is replaced at the nearest waypoint ahead of its last valid checkpoint, facing along the racing line, at zero speed, with coins scattered. Total sequence is a fixed tick count so it stays deterministic.

### 6.5 Tuning constants

All in `sim/tuning.ts`, all named, with these starting values (to be tuned, not treated as final):

```ts
export const TUNING = {
  accel:              0.0042,
  brakeAccel:        -0.0090,
  friction:           0.988,
  maxSpeed:           0.62,
  steerRateLow:       0.055,
  steerRateHigh:      0.021,
  steerAuthorityRamp: 6,
  hopTicks:           12,
  driftYawBonus:      1.85,
  miniTurboTicks:     45,
  boostImpulse:       0.28,
  boostDecayTicks:    40,
  coinSpeedPerCoin:   0.012,
  coinCap:            10,
  wallBounce:         0.45,
  respawnTicks:       90,
}
```

---

## 7. Items

Eight items, plus coins as a base mechanic.

| item | behaviour |
|---|---|
| Boost | immediate speed impulse; usable off-road to escape rough |
| Shell | projectile along facing; bounces off walls; despawns after N ticks |
| Homing shell | seeks the kart one position ahead |
| Slick | dropped hazard; contact causes a spin-out |
| Star | invincible + raised top speed for a duration; contact spins others |
| Bolt | shrinks every opponent: slower, and squashable, for a duration |
| Ghost | turns the holder invisible to AI targeting and steals one held item |
| Feather | a hop ~3× higher and ~4× longer than a drift hop; while airborne, `void` and `slick` are not sampled, so it clears hazards and crosses gaps that are otherwise fatal |

### 7.1 Distribution

Rolled from the seeded PRNG against a table indexed by **race position**, so last place skews toward Bolt and Star and first place toward Slick and Shell. The table lives in `content/items.ts` as data.

### 7.2 Projectiles

Projectiles are simulation entities carrying an owner id, subject to the same surface rules. Homing uses the same waypoint racing line as the AI rather than steering straight at a target, so shells follow the road instead of flying into the void.

---

## 8. AI

Seven opponents. Not scripted paths — a controller.

`sim/ai.ts` produces an `InputSnapshot` per AI kart per tick, and **that snapshot is fed through the identical `advance()` used for the player.** AI karts cannot cheat physics because they have no access to it, and any AI run is recordable as a ghost.

The controller:

1. Find the nearest waypoint, look ahead `N` waypoints (N scales with difficulty and speed).
2. Steer toward the lookahead point, offset by a per-kart lateral bias so the pack does not drive in single file.
3. Add a per-kart error term drawn from the PRNG; magnitude falls with difficulty.
4. Hop-and-drift when the upcoming waypoint sequence exceeds a curvature threshold.
5. Use items by rules keyed on rank and proximity.

**Rubber-banding** adjusts a target-speed multiplier from the signed distance to the player, clamped to `[0.94, 1.06]`. Tight bounds are deliberate: enough to keep a race alive, not enough to read as cheating. It is disabled entirely in Time Trial.

---

## 9. Race logic

`sim/race.ts` owns lap and position state.

- **Lap validation:** checkpoints must be crossed in index order. Crossing the finish line with an incomplete sequence does not count a lap.
- **Position:** ranked by `(lapsCompleted, checkpointIndex, -distanceToNextWaypoint)`. Recomputed every tick; cheap at 8 karts.
- **Finish:** on final lap completion a kart switches to AI control and drives out the remaining time, as in the original.
- **Grand Prix scoring:** 9/6/3/1/0/0/0/0 across four races per cup, standings carried between races.

---

## 10. Replays and ghosts

`sim/replay.ts` records `InputSnapshot`s, not positions.

```ts
type Replay = {
  version: number
  seed: number
  trackId: string
  characterId: string
  inputs: Uint8Array    // one packed byte per tick
}
```

One byte per tick is ~7KB for a three-minute run, versus megabytes of position data. Playback re-runs `advance()` with the recorded inputs and reproduces the run exactly.

This only works because of the determinism rules in §3, and it is the reason those rules are non-negotiable. `version` is checked on load; a mismatch after a physics change discards the ghost rather than playing a desynced one.

---

## 11. Art

### 11.1 Rules

Non-negotiable, because they are what make it look like 1992:

- Master palette in `art/palette.ts`; per-character sub-palettes of 15 colours + transparency.
- No anti-aliasing, no gradients, no soft shadows, no alpha blending on sprites. Alpha is binary.
- Karts authored at 32×32, items 16×16, font 8×8. Never authored large and downscaled.
- Kart shadow is a hard black ellipse, not a soft blob.

### 11.2 The generator

Every sprite is emitted by a TypeScript build step. Sprites are source code, not binary blobs.

```ts
defineKart({
  name: 'nova',
  palette: PALETTES.teal,
  body: [ /* tile cell shapes */ ],
})
// -> 9 unique direction frames + hop + 2 spin + squashed
```

`npm run art` writes `public/assets/*.png` plus `atlas.json`. Generated PNGs are gitignored; the *definitions* are committed. Consequences: characters are re-tintable in one line, all 8 racers are consistent by construction, and a palette change is a one-line diff rather than 100 re-exported files.

`atlas.json` is a stable contract. Any individual PNG can later be replaced with hand-drawn pixel art without touching engine code.

### 11.3 Inventory

| asset | count |
|---|---|
| Kart frames (8 characters × 13) | 104 |
| Items and pickups | ~14 |
| Effects: boost, spark, spin, splash, shadow | ~12 |
| Font (8×8, alphanumeric + symbols) | ~48 glyphs |
| HUD panel, map frame, item box, portraits | ~16 |
| Rainbow Road `road.png` + `surface.png` + sky | 3 |

### 11.4 Characters

Eight, three weight classes, in `content/characters.ts`. Stats trade off — none is strictly best.

| name | class | accel | top speed | grip |
|---|---|---|---|---|
| Zip | light | highest | lowest | high |
| Blip | light | high | low | high |
| Sprocket | light | high | low | highest |
| Wisp | medium | med | med | high |
| Nova | medium | med | med | med |
| Cinder | medium | med | high | med |
| Torque | heavy | low | high | low |
| Rhino | heavy | lowest | highest | lowest |

Names are placeholders in the sense that renaming is a one-line change in that file; they are not TBD.

---

## 12. Audio

A small chip synth in `audio/chip.ts`: two square channels with duty cycle, one triangle, one noise. No sample files — music is note data, which keeps the bundle tiny and the sound honest.

Engine noise is a square oscillator whose pitch tracks speed, with a distinct timbre shift during boost. Drift is a filtered noise loop rising with charge, so **you can hear when a mini-turbo is ready without looking.** That is a real gameplay signal, not decoration.

All audio is triggered from render-side observation of simulation state. `sim/` never calls into audio.

---

## 13. Input

Keyboard and Gamepad API, both live simultaneously; the last device touched owns Player 1. Bindings are remappable and persisted to localStorage.

Defaults — P1: arrows steer, `Z` accelerate, `X` brake, `Shift` hop/drift, `Space` item. P2: `WASD`, `Q`, `E`, `Tab`, `F`.

Gamepad axes are deadzoned then quantized to `-1 | 0 | 1` at the boundary, per §3.3.

Losing a gamepad mid-race pauses the game. It never leaves a kart driving itself.

---

## 14. Modes

| mode | contents |
|---|---|
| Title | attract loop running a recorded replay |
| Character select | 8 portraits, stat bars |
| Grand Prix | 2 cups × 4 tracks, 3 difficulties, scoring, standings |
| Time Trial | solo, ghost record and race against best |
| VS | split-screen 2P, single race |
| Battle | balloon arena, split-screen 2P |

---

## 15. Testing

`sim/` is pure, so it tests without a browser.

- **Unit:** surface sampling, lap validation, position ranking, item distribution, drift state machine transitions, coin arithmetic.
- **Golden replay:** a committed input stream must produce an identical finish time **to the tick**. This is the regression net for physics — any accidental change to feel fails loudly instead of being discovered weeks later.
- **Determinism:** the same `(seed, inputs)` run twice yields byte-identical final state.
- **Renderer:** a smoke test that shaders compile and a frame draws. Beyond that it is judged by eye, which is the honest position — no assertion tells you whether Mode-7 *looks* right.

`npm test` is the definition of done for every milestone.

---

## 16. Failure handling

Failures are loud and specific. A black screen with a silent console is treated as a bug in itself.

| failure | behaviour |
|---|---|
| Missing asset | throw at boot naming the file and who requested it |
| No WebGL2 | plain-language message on the page, not a stack trace |
| Shader compile error | log GLSL error with source line numbers |
| Malformed `track.json` | validate on load; report the failing field and track |
| Unknown surface colour | throw with the offending pixel coordinate |
| Gamepad disconnect | pause the race |
| Corrupt localStorage | reset to defaults, warn, continue |
| Tab backgrounded | clamp accumulator, never spiral |

---

## 17. Milestones

Each one ends playable.

| # | milestone | done when |
|---|---|---|
| 1 | Mode-7 + one kart on Rainbow Road | you can drive a lap of it |
| 2 | **Drift, mini-turbo, falling, respawn** | **it is fun with nothing else present** |
| 3 | Laps, checkpoints, timer, HUD panel, ghosts | Time Trial is a real mode |
| 4 | 7 AI racers, positions, finish order | it is a race |
| 5 | Items and coins | it is a kart game |
| 6 | 8 characters, select screen, Grand Prix | it is a product |
| 7 | Tracks 2–4 | art only — no engine changes |
| 8 | Split-screen 2P VS | |
| 9 | Battle mode | |
| 10 | Audio, title, attract loop, polish | |

**Milestone 2 is a gate, not a step.** If the drift does not feel good there, the correct action is to stop and fix it. No quantity of items, tracks, or characters rescues a kart game that is not enjoyable to drive.

Milestone 7 is the proof of §5. If adding a track requires touching `src/`, the track format failed and gets fixed then, while it is still cheap.
