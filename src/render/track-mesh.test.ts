import { describe, it, expect } from 'vitest'
import { buildTrackMesh, FLOATS_PER_VERTEX, KIND_ROAD, KIND_RAIL_BASE, KIND_RAIL_TOP, KIND_SHOULDER, RAIL_HEIGHT } from './track-mesh'
import { TrackModel } from '../sim/track3d'
import { RAINBOW_ROAD } from '../content/rainbow-road'

const track = new TrackModel(RAINBOW_ROAD)
const mesh = buildTrackMesh(track)

const vertexAt = (i: number) => {
  const o = i * FLOATS_PER_VERTEX
  return {
    pos: { x: mesh.vertices[o]!, y: mesh.vertices[o + 1]!, z: mesh.vertices[o + 2]! },
    normal: { x: mesh.vertices[o + 3]!, y: mesh.vertices[o + 4]!, z: mesh.vertices[o + 5]! },
    across: mesh.vertices[o + 6]!,
    along: mesh.vertices[o + 7]!,
    kind: mesh.vertices[o + 8]!,
  }
}

describe('track mesh', () => {
  it('produces geometry', () => {
    expect(mesh.ringCount).toBeGreaterThan(400)
    expect(mesh.indices.length).toBeGreaterThan(mesh.ringCount * 6)
  })

  it('never indexes a vertex that does not exist', () => {
    const count = mesh.vertices.length / FLOATS_PER_VERTEX
    expect(Math.max(...mesh.indices)).toBeLessThan(count)
    expect(Math.min(...mesh.indices)).toBeGreaterThanOrEqual(0)
  })

  it('holds every vertex inside the world the track occupies', () => {
    for (let i = 0; i < mesh.vertices.length / FLOATS_PER_VERTEX; i += 37) {
      const p = vertexAt(i).pos
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true)
      expect(Math.hypot(p.x, p.z)).toBeLessThan(1200)
    }
  })

  // One ring is: 5 road vertices, 2 verge vertices, then 2 rail vertices a side.
  const PER_RING = 11

  it('spans the full width of the road, edge to edge', () => {
    const road: number[] = []
    for (let i = 0; i <= 4; i++) road.push(vertexAt(i).across)
    expect(Math.min(...road)).toBe(-1)
    expect(Math.max(...road)).toBe(1)
  })

  it('extends a verge beyond each road edge', () => {
    const left = vertexAt(5)
    const right = vertexAt(6)
    expect(left.kind).toBe(KIND_SHOULDER)
    expect(right.kind).toBe(KIND_SHOULDER)
    // Further from the centreline than the road edge, on both sides.
    expect(Math.abs(left.across)).toBeGreaterThan(1)
    expect(Math.sign(left.across)).toBe(-Math.sign(right.across))
    const edge = vertexAt(0).pos
    const verge = left.pos
    expect(Math.hypot(verge.x - edge.x, verge.y - edge.y, verge.z - edge.z))
      .toBeGreaterThan(track.shoulderWidth * 0.8)
  })

  it('carries arc length so the shader can pattern along the track', () => {
    expect(vertexAt(PER_RING).along).toBeGreaterThan(vertexAt(0).along)
  })

  it('builds rails that stand up off the road surface', () => {
    const railBase = vertexAt(7)
    const railTop = vertexAt(8)
    expect(railBase.kind).toBe(KIND_RAIL_BASE)
    expect(railTop.kind).toBe(KIND_RAIL_TOP)
    // Tied to the constant, not a literal: banking tilts the rail, so it rises
    // by somewhat less than its full length, but it must clearly stand up.
    expect(railTop.pos.y).toBeGreaterThan(railBase.pos.y + RAIL_HEIGHT * 0.5)
  })

  it('marks the road surface as road', () => {
    expect(vertexAt(0).kind).toBe(KIND_ROAD)
    expect(vertexAt(2).kind).toBe(KIND_ROAD)
  })

  it('closes the loop — the last ring joins back to the first', () => {
    const count = mesh.vertices.length / FLOATS_PER_VERTEX
    // the final ring's triangles must reference ring 0
    const tail = Array.from(mesh.indices.slice(-36))
    expect(tail.some((i) => i < 9)).toBe(true)
    expect(Math.max(...tail)).toBeLessThan(count)
  })
})
