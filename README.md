# super-kart

A 3D kart racer with the visual language of Mario Kart DS — a luminous tiled
rainbow road with gold star fences, real hills and banked corners, sprite
racers — running on a locked 60Hz deterministic simulation.

Original art throughout. No Nintendo assets, at any stage.

## Running it

```bash
npm install
npm run art      # generates every sprite and track bitmap into public/assets
npm run dev      # http://localhost:4500
npm test         # 93 tests
npm run build    # typecheck + production bundle
```

`npm run art` is not optional on a fresh clone — `public/assets/` is gitignored
because every sprite in it is generated from `src/art/`. The track itself is not
art at all: its surface is computed in a fragment shader.

## Controls

| | |
|---|---|
| Arrow keys | steer |
| `Z` | accelerate |
| `X` | brake |
| `Shift` | hop, then hold to drift |
| `Space` | item (not yet implemented) |

Gamepads work too; the last device touched owns Player 1.

## How it is put together

```
  input/          →   sim/                  →   render/
  keyboard,           deterministic 3D          WebGL2, perspective,
  gamepad             physics, drift,           procedural rainbow,
                      spline track model        star rails, billboards
```

**`sim/` is pure.** No DOM, no WebGL, no `Date.now`, no `Math.random`, no
`Math.sin`. It is a function of state and input, advanced in fixed 1/60s ticks.
`src/sim/wall.test.ts` fails the build if that is ever violated.

That single constraint is what buys input-only ghost replays, split-screen from
one world, and physics you can actually write a regression test against. All
three become rewrites without it.

A few consequences worth knowing before you edit anything:

- **Angles are integers on a lookup table** (`sim/trig.ts`), 4096 to a turn, and
  the track's frames are precomputed at load. `Math.sin` is not guaranteed
  bit-identical across JS engines, so a replay recorded in one browser would
  desync in another. `sim/determinism.test.ts` enforces this by spying on
  `Math.sin/cos/tan/atan2` across 90 ticks and asserting zero calls.
- **A track is a 3D spline**, not a bitmap: control points with a half-width and
  a bank angle. Rainbow Road's shape is a polar curve whose corner radii and
  gradients were swept numerically — the first attempt had a 47% grade and a
  corner tighter than the road was wide.
- **Steering is quantized to `-1 | 0 | 1`** at the input boundary. Analog feel
  comes from a per-tick authority ramp in the physics, not from a float axis.
- **Every feel constant lives in `sim/tuning.ts`.** Tuning is the actual work on
  a kart game, so it gets one file rather than numbers scattered across ten.
- **Art is code.** `src/art/` generates all 104 kart frames. Re-tinting a
  character is one line. The road surface is not art but a shader: the rainbow
  runs *along* the direction of travel, and a tile grid supplies the motion cue.

## Documents

- `docs/specs/2026-09-01-super-kart-3d-design.md` — the current design, and why
- `docs/specs/2026-09-01-super-kart-design.md` — the superseded Mode-7 design
- `docs/plans/2026-09-01-drivable-rainbow-road.md` — the plan the first build followed

## Where it is up to

Rainbow Road renders in 3D with real hills and banked corners. You can drive it,
hop into a drift, earn a mini-turbo, launch off a crest, and fall off the edge to
be replaced on the racing line. A lap is about 31 seconds.

Not built yet: items, coins, AI opponents, lap and position logic, characters as
stats, audio, split-screen, Battle, and further tracks.

## Debugging

`window.__kart` is exposed in dev: `state()` reads the simulation, `pause()` /
`resume()` / `step(n, input)` drive it a tick at a time, and `snapshot()` reads
a frame out of the framebuffer. POST that to `/__frame/<name>` and the dev
server writes it to `.frames/` — Playwright's page screenshot times out against
this canvas, so that endpoint is how frames actually get captured.
