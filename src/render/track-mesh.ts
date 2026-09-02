import type { TrackModel } from '../sim/track3d'
import { add, scale } from '../sim/vec'

export const KIND_ROAD = 0
export const KIND_RAIL_BASE = 1
export const KIND_RAIL_TOP = 2
export const KIND_SHOULDER = 3

// Shorter than the first attempt: at 26 the nearest stars filled a third of the
// screen and buried the track behind them.
export const RAIL_HEIGHT = 15
export const RAIL_OUTWARD = 3

/** position(3) normal(3) across(1) along(1) kind(1) */
export const FLOATS_PER_VERTEX = 9

export type TrackMesh = {
  vertices: Float32Array
  indices: Uint32Array
  ringCount: number
}

/**
 * Builds the drivable ribbon plus a star-fence rail up each edge.
 *
 * The rainbow itself is not baked in here — it is computed in the fragment
 * shader from the `across` and `along` attributes. A texture would need a mip
 * chain, and mipmapping a saturated gradient against black is exactly what
 * washed the first version of this track out to nothing at distance.
 */
export function buildTrackMesh(track: TrackModel, ringStep = 4, columns = 4): TrackMesh {
  const rings = Math.max(8, Math.round(track.length / ringStep))
  // road columns, one verge vertex each side, then two rail vertices each side
  const perRing = columns + 1 + 2 + 4
  const vertices = new Float32Array(rings * perRing * FLOATS_PER_VERTEX)
  const indices: number[] = []

  let v = 0
  const push = (
    px: number, py: number, pz: number,
    nx: number, ny: number, nz: number,
    across: number, along: number, kind: number,
  ) => {
    vertices[v++] = px; vertices[v++] = py; vertices[v++] = pz
    vertices[v++] = nx; vertices[v++] = ny; vertices[v++] = nz
    vertices[v++] = across; vertices[v++] = along; vertices[v++] = kind
  }

  for (let r = 0; r < rings; r++) {
    const s = (r / rings) * track.length
    const f = track.frameAt(s)

    // road: columns + 1 vertices spanning -halfWidth .. +halfWidth
    for (let c = 0; c <= columns; c++) {
      const across = (c / columns) * 2 - 1
      const p = add(f.pos, scale(f.right, across * f.halfWidth))
      push(p.x, p.y, p.z, f.up.x, f.up.y, f.up.z, across, s, KIND_ROAD)
    }

    // verge: a flat strip continuing outward from each road edge
    for (const side of [-1, 1]) {
      const edge = add(f.pos, scale(f.right, side * (f.halfWidth + track.shoulderWidth)))
      push(edge.x, edge.y, edge.z, f.up.x, f.up.y, f.up.z, side * 1.6, s, KIND_SHOULDER)
    }

    // rails: a vertical strip just outside the verge, leaning outward slightly
    for (const side of [-1, 1]) {
      const base = add(f.pos, scale(f.right, side * (f.halfWidth + track.shoulderWidth)))
      const top = add(add(base, scale(f.up, RAIL_HEIGHT)), scale(f.right, side * RAIL_OUTWARD))
      const n = scale(f.right, side)
      // kind interpolates 1 -> 2 up the quad, so the fragment shader gets a
      // vertical coordinate along the rail without another attribute.
      push(base.x, base.y, base.z, n.x, n.y, n.z, side, s, KIND_RAIL_BASE)
      push(top.x, top.y, top.z, n.x, n.y, n.z, side, s, KIND_RAIL_TOP)
    }
  }

  const ringBase = (r: number) => (r % rings) * perRing
  for (let r = 0; r < rings; r++) {
    const a = ringBase(r)
    const b = ringBase(r + 1)

    for (let c = 0; c < columns; c++) {
      indices.push(a + c, a + c + 1, b + c, a + c + 1, b + c + 1, b + c)
    }

    // verge strips: left edge out to its verge vertex, and the same on the right
    const vergeL = columns + 1
    const vergeR = columns + 2
    indices.push(a + vergeL, a + 0, b + vergeL, a + 0, b + 0, b + vergeL)
    indices.push(a + columns, a + vergeR, b + columns, a + vergeR, b + vergeR, b + columns)

    // rail quads: [columns+3, +4] is the left pair, [+5, +6] the right
    for (const o of [columns + 3, columns + 5]) {
      indices.push(a + o, a + o + 1, b + o, a + o + 1, b + o + 1, b + o)
    }
  }

  return { vertices, indices: new Uint32Array(indices), ringCount: rings }
}
