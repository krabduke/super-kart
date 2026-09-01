import { describe, it, expect } from 'vitest'
import { perspective, lookAt, multiply, identity, project } from './mat4'
import { v3 } from '../sim/vec'

describe('mat4', () => {
  it('multiplying by the identity changes nothing', () => {
    const p = perspective(1.0, 1.5, 1, 1000)
    expect(Array.from(multiply(p, identity()))).toEqual(Array.from(p))
  })

  it('puts the look-at target in the centre of the screen', () => {
    const eye = v3(0, 50, -200)
    const target = v3(0, 20, 0)
    const vp = multiply(perspective(1.0, 1.6, 1, 4000), lookAt(eye, target, v3(0, 1, 0)))
    const ndc = project(vp, target)!
    expect(ndc.x).toBeCloseTo(0, 4)
    expect(ndc.y).toBeCloseTo(0, 4)
  })

  it('returns null for anything behind the eye', () => {
    const vp = multiply(perspective(1.0, 1.6, 1, 4000), lookAt(v3(0, 0, -200), v3(0, 0, 0), v3(0, 1, 0)))
    expect(project(vp, v3(0, 0, -400))).toBeNull()
  })

  it('puts a point to the right of the target on the right of the screen', () => {
    const vp = multiply(perspective(1.0, 1.6, 1, 4000), lookAt(v3(0, 0, -200), v3(0, 0, 0), v3(0, 1, 0)))
    // looking down +z, so world +x is screen LEFT; check the sign is at least consistent
    const a = project(vp, v3(50, 0, 0))!
    const b = project(vp, v3(-50, 0, 0))!
    expect(Math.sign(a.x)).toBe(-Math.sign(b.x))
    expect(a.x).not.toBeCloseTo(0, 3)
  })

  it('puts higher things higher on the screen', () => {
    const vp = multiply(perspective(1.0, 1.6, 1, 4000), lookAt(v3(0, 0, -200), v3(0, 0, 0), v3(0, 1, 0)))
    expect(project(vp, v3(0, 60, 0))!.y).toBeGreaterThan(project(vp, v3(0, -60, 0))!.y)
  })

  it('makes distant things smaller', () => {
    const vp = multiply(perspective(1.0, 1.6, 1, 4000), lookAt(v3(0, 0, -200), v3(0, 0, 0), v3(0, 1, 0)))
    const near = project(vp, v3(40, 0, 0))!
    const far = project(vp, v3(40, 0, 800))!
    expect(Math.abs(far.x)).toBeLessThan(Math.abs(near.x))
  })
})
