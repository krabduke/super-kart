# super-kart

A kart racer with the visual language of Super Mario Kart (SNES, 1992) and the
frame-accuracy of a modern engine. Flat Mode-7 world, sprite racers, split
screen with a map panel — running on a locked 60Hz deterministic simulation.

Original art throughout. No Nintendo assets, at any stage.

## Running it

```bash
npm install
npm run art      # generates every sprite and track bitmap into public/assets
npm run dev      # http://localhost:4500
npm test         # 133 tests
npm run build    # typecheck + production bundle
```

`npm run art` is not optional on a fresh clone — `public/assets/` is gitignored
because every pixel in it is generated from `src/art/`.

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
  input/          →   sim/            →   render/
  keyboard,           deterministic       WebGL2, Mode-7,
  gamepad             physics, drift,     sprites, HUD
                      surfaces, respawn
```

**`sim/` is pure.** No DOM, no WebGL, no `Date.now`, no `Math.random`, no
`Math.sin`. It is a function of state and input, advanced in fixed 1/60s ticks.
`src/sim/wall.test.ts` fails the build if that is ever violated.

That single constraint is what buys input-only ghost replays, split-screen from
one world, and physics you can actually write a regression test against. All
three become rewrites without it.

A few consequences worth knowing before you edit anything:

- **Angles are integers on a lookup table** (`sim/trig.ts`), 4096 to a turn.
  `Math.sin` is not guaranteed bit-identical across JS engines, so a replay
  recorded in one browser would desync in another.
- **Steering is quantized to `-1 | 0 | 1`** at the input boundary. Analog feel
  comes from a per-tick authority ramp in the physics, not from a float axis.
- **Every feel constant lives in `sim/tuning.ts`.** Tuning is the actual work on
  a kart game, so it gets one file rather than numbers scattered across ten.
- **Art is code.** `src/art/` generates all 104 kart frames and the track
  bitmaps. Re-tinting a character is one line; a palette change is one diff.

## Documents

- `docs/specs/2026-09-01-super-kart-design.md` — the design, and why
- `docs/plans/2026-09-01-drivable-rainbow-road.md` — the plan for milestones 1–2

## Where it is up to

Milestones 1 and 2 are done: Rainbow Road renders, you can drive it, hop into a
drift, earn a mini-turbo, and fall off the edge to be replaced on the racing
line. Two full autopilot laps run clean at 21.8s and 28.3s.

Not built yet: items, coins, AI opponents, lap and position logic, characters as
stats, audio, split-screen, Battle, and tracks 2–8. Each gets its own plan.
