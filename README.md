# super-kart

A 3D kart racer with the visual language of Mario Kart DS: four courses with
real hills and banked corners, eight racers, items, coins, drifting and
mini-turbos — running on a locked 60Hz deterministic simulation.

Original art throughout. No Nintendo assets, at any stage.

## Running it

```bash
npm install
npm run art      # generates every sprite and track bitmap into public/assets
npm run dev      # http://localhost:4500
npm test         # 267 tests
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
| `Space` | use item |
| `R` | restart the race |
| `Esc` | back to course select |
| `C` | look behind |
| `M` | mute |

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

Playable end to end: pick a course, a three-two-one countdown with a rocket
start, three laps against seven bots, items and coins, live positions, and a
finish screen.

**Courses:** Rainbow Road, Sunset Coast, Frost Peaks, Neon Grid — each with its
own geometry and its own look, all driven by the same shaders through a theme.

**Items:** boost, green shell, homing shell, banana, star, lightning, ghost,
feather. Odds depend on your position, so the back of the field gets the
weapons — that asymmetry is the catch-up mechanic.

**Driving:** three drift tiers (mini, super, ultra — read them off the spark
colour), slipstream when you tuck in behind someone, tricks off a jump, dash
pads, ramps with gliders, and a verge that slows you rather than killing you.

**Classes:** 50, 100, 150 and 200cc. They change a course's character, not just
its numbers — at 200cc, braking finally matters.

**Characters:** eight racers across three weight classes, whose stats trade off
against each other — a light kart wins the start and the hairpins, a heavy one
wins the straights and every collision.

**Grand Prix:** all four courses, 9/6/3/1 points, standings between rounds, ties
broken on the most recent race.

**Audio:** a chip synth — two pulse voices, a triangle and noise. No sample
files: music is note data and effects are envelopes. Engine pitch tracks speed,
and the drift hiss rises with the charge so you can hear a mini-turbo land
without looking at the bar.

Not built yet: split-screen, Battle mode, ghost replays as a mode.

## Debugging

`window.__kart` is exposed in dev: `state()` reads the simulation, `pause()` /
`resume()` / `step(n, input)` drive it a tick at a time, and `snapshot()` reads
a frame out of the framebuffer. POST that to `/__frame/<name>` and the dev
server writes it to `.frames/` — Playwright's page screenshot times out against
this canvas, so that endpoint is how frames actually get captured.
