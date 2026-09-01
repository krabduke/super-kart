import { stepKart } from './kart'
import { beginRespawn, stepRespawn, type Waypoint } from './respawn'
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
  waypoints: Waypoint[] = [],
): World {
  const next: World = structuredClone(world)
  next.tick = world.tick + 1

  for (let i = 0; i < next.karts.length; i++) {
    const kart = next.karts[i]!

    if (kart.respawn.active) {
      stepRespawn(kart, waypoints)
      continue
    }

    const surface = sampleSurface(surfaceMap, kart.pos)
    if (surface.kind === 'void') {
      beginRespawn(kart)
      continue
    }

    stepKart(kart, inputs[i] ?? NEUTRAL_INPUT, surface)
  }

  return next
}
