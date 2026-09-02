import { compileProgram } from './gl'
import { multiply, perspective, lookAt, type Mat4 } from './mat4'
import { buildTrackMesh, FLOATS_PER_VERTEX } from './track-mesh'
import { SKY_VERT, SKY_FRAG, TRACK_VERT, TRACK_FRAG, SPRITE_VERT, SPRITE_FRAG } from './shaders'
import { buildFeatureStrip, STRIP_WIDTH } from '../sim/features'
import type { TrackModel } from '../sim/track3d'
import type { TrackTheme } from '../content/tracks'
import { add, cross, normalise, scale, sub, type Vec3 } from '../sim/vec'

export type Camera = {
  eye: Vec3
  target: Vec3
  up: Vec3
  fovY: number
}

export type Billboard = {
  pos: Vec3
  width: number
  height: number
  texture: WebGLTexture
  mirror: boolean
  tint?: [number, number, number]
  /** lie the quad flat on the surface instead of standing it up */
  flat?: boolean
  /** surface normal and forward, required when `flat` is set */
  normal?: Vec3
  forward?: Vec3
}

export class SceneRenderer {
  private readonly skyProgram: WebGLProgram
  private readonly trackProgram: WebGLProgram
  private readonly spriteProgram: WebGLProgram
  private readonly skyVao: WebGLVertexArrayObject
  private readonly trackVao: WebGLVertexArrayObject
  private readonly spriteVao: WebGLVertexArrayObject
  private readonly spriteBuffer: WebGLBuffer
  private readonly indexCount: number
  private readonly featureStrip: WebGLTexture
  private readonly u: Record<string, Record<string, WebGLUniformLocation | null>> = {}

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly track: TrackModel,
    private readonly theme: TrackTheme,
  ) {
    this.skyProgram = compileProgram(gl, SKY_VERT, SKY_FRAG)
    this.trackProgram = compileProgram(gl, TRACK_VERT, TRACK_FRAG)
    this.spriteProgram = compileProgram(gl, SPRITE_VERT, SPRITE_FRAG)

    this.u.sky = this.locations(this.skyProgram, [
      'uForward', 'uRight', 'uUp', 'uTanHalf', 'uTime',
      'uSkyTop', 'uSkyHorizon', 'uNebula', 'uStarDensity',
    ])
    this.u.track = this.locations(this.trackProgram, [
      'uViewProj', 'uEye', 'uTime', 'uFogStart', 'uFogEnd', 'uFogColor', 'uStartLineS', 'uTrackLength',
      'uRoadHue', 'uRoadSat', 'uRoadVal', 'uRoadStyle', 'uTileSize', 'uEdgeColour', 'uRailColour', 'uRailStyle',
      'uShoulderColour', 'uFeatures',
    ])
    this.u.sprite = this.locations(this.spriteProgram, ['uViewProj', 'uTex', 'uTint'])

    // --- sky: one oversized triangle ---
    this.skyVao = this.makeVao(() => {
      const b = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
      gl.enableVertexAttribArray(0)
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    })

    // --- track mesh ---
    const mesh = buildTrackMesh(track)
    this.indexCount = mesh.indices.length
    this.trackVao = this.makeVao(() => {
      const vb = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, vb)
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW)
      const stride = FLOATS_PER_VERTEX * 4
      const attribs: [number, number, number][] = [[0, 3, 0], [1, 3, 12], [2, 1, 24], [3, 1, 28], [4, 1, 32]]
      for (const [loc, size, offset] of attribs) {
        gl.enableVertexAttribArray(loc)
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset)
      }
      const ib = gl.createBuffer()
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib)
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW)
    })

    // Feature strip: one row of texels indexed by arc length.
    const strip = gl.createTexture()
    if (!strip) throw new Error('scene: could not create the feature strip texture')
    gl.bindTexture(gl.TEXTURE_2D, strip)
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, STRIP_WIDTH, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      buildFeatureStrip(track.features, track.length),
    )
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    this.featureStrip = strip

    // --- sprites: rebuilt every frame, so few of them it is not worth batching ---
    const sb = gl.createBuffer()
    if (!sb) throw new Error('scene: could not create sprite buffer')
    this.spriteBuffer = sb
    this.spriteVao = this.makeVao(() => {
      gl.bindBuffer(gl.ARRAY_BUFFER, sb)
      gl.bufferData(gl.ARRAY_BUFFER, 6 * 5 * 4, gl.DYNAMIC_DRAW)
      gl.enableVertexAttribArray(0)
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0)
      gl.enableVertexAttribArray(1)
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12)
    })
  }

  private locations(program: WebGLProgram, names: string[]) {
    return Object.fromEntries(names.map((n) => [n, this.gl.getUniformLocation(program, n)]))
  }

  private makeVao(build: () => void): WebGLVertexArrayObject {
    const vao = this.gl.createVertexArray()
    if (!vao) throw new Error('scene: could not create VAO')
    this.gl.bindVertexArray(vao)
    build()
    this.gl.bindVertexArray(null)
    return vao
  }

  render(camera: Camera, viewport: { width: number; height: number }, time: number, billboards: Billboard[]): void {
    const gl = this.gl
    const aspect = viewport.width / viewport.height
    const viewProj: Mat4 = multiply(
      perspective(camera.fovY, aspect, 2, 6000),
      lookAt(camera.eye, camera.target, camera.up),
    )

    const forward = normalise(sub(camera.target, camera.eye))
    const right = normalise(cross(forward, camera.up))
    const up = cross(right, forward)
    const tanY = Math.tan(camera.fovY / 2)

    const theme = this.theme
    gl.clearColor(theme.fog[0], theme.fog[1], theme.fog[2], 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

    // --- sky, behind everything ---
    gl.disable(gl.DEPTH_TEST)
    gl.useProgram(this.skyProgram)
    gl.bindVertexArray(this.skyVao)
    gl.uniform3f(this.u.sky!.uForward!, forward.x, forward.y, forward.z)
    gl.uniform3f(this.u.sky!.uRight!, right.x, right.y, right.z)
    gl.uniform3f(this.u.sky!.uUp!, up.x, up.y, up.z)
    gl.uniform2f(this.u.sky!.uTanHalf!, tanY * aspect, tanY)
    gl.uniform1f(this.u.sky!.uTime!, time)
    gl.uniform3f(this.u.sky!.uSkyTop!, theme.skyTop[0], theme.skyTop[1], theme.skyTop[2])
    gl.uniform3f(this.u.sky!.uSkyHorizon!, theme.skyHorizon[0], theme.skyHorizon[1], theme.skyHorizon[2])
    gl.uniform3f(this.u.sky!.uNebula!, theme.nebula[0], theme.nebula[1], theme.nebula[2])
    gl.uniform1f(this.u.sky!.uStarDensity!, theme.starDensity)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    // --- track ---
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.disable(gl.CULL_FACE) // the ribbon is viewed from both sides on banked turns
    gl.useProgram(this.trackProgram)
    gl.bindVertexArray(this.trackVao)
    gl.uniformMatrix4fv(this.u.track!.uViewProj!, false, viewProj)
    gl.uniform3f(this.u.track!.uEye!, camera.eye.x, camera.eye.y, camera.eye.z)
    gl.uniform1f(this.u.track!.uTime!, time)
    gl.uniform1f(this.u.track!.uFogStart!, theme.fogStart)
    gl.uniform1f(this.u.track!.uFogEnd!, theme.fogEnd)
    gl.uniform3f(this.u.track!.uFogColor!, theme.fog[0], theme.fog[1], theme.fog[2])
    gl.uniform2f(this.u.track!.uRoadHue!, theme.roadHue[0], theme.roadHue[1])
    gl.uniform1f(this.u.track!.uRoadSat!, theme.roadSaturation)
    gl.uniform1f(this.u.track!.uRoadVal!, theme.roadValue)
    gl.uniform1f(this.u.track!.uRoadStyle!, theme.roadStyle)
    gl.uniform1f(this.u.track!.uTileSize!, theme.tileSize)
    gl.uniform3f(this.u.track!.uEdgeColour!, theme.edgeColour[0], theme.edgeColour[1], theme.edgeColour[2])
    gl.uniform3f(this.u.track!.uRailColour!, theme.railColour[0], theme.railColour[1], theme.railColour[2])
    gl.uniform1f(this.u.track!.uRailStyle!, theme.railStyle)
    gl.uniform3f(this.u.track!.uShoulderColour!, theme.shoulderColour[0], theme.shoulderColour[1], theme.shoulderColour[2])
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.featureStrip)
    gl.uniform1i(this.u.track!.uFeatures!, 0)
    gl.uniform1f(this.u.track!.uStartLineS!, 0)
    gl.uniform1f(this.u.track!.uTrackLength!, this.track.length)
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_INT, 0)

    // --- billboards, sorted far to near ---
    gl.useProgram(this.spriteProgram)
    gl.bindVertexArray(this.spriteVao)
    gl.uniformMatrix4fv(this.u.sprite!.uViewProj!, false, viewProj)
    gl.uniform1i(this.u.sprite!.uTex!, 0)
    gl.activeTexture(gl.TEXTURE0)

    const sorted = [...billboards].sort(
      (a, b) =>
        (b.pos.x - camera.eye.x) ** 2 + (b.pos.y - camera.eye.y) ** 2 + (b.pos.z - camera.eye.z) ** 2 -
        ((a.pos.x - camera.eye.x) ** 2 + (a.pos.y - camera.eye.y) ** 2 + (a.pos.z - camera.eye.z) ** 2),
    )
    for (const b of sorted) {
      let bl: Vec3
      let br: Vec3
      let tl: Vec3
      let tr: Vec3

      if (b.flat && b.normal && b.forward) {
        // Lying on the road: spanned by the surface's own forward and right, so
        // a shadow follows the camber of a banked corner instead of hovering.
        const right = normalise(cross(b.forward, b.normal))
        const hx = scale(right, b.width / 2)
        const hz = scale(b.forward, b.height / 2)
        bl = sub(sub(b.pos, hx), hz)
        br = sub(add(b.pos, hx), hz)
        tl = add(sub(b.pos, hx), hz)
        tr = add(add(b.pos, hx), hz)
      } else {
        // Face the camera, but keep the sprite upright in the world: a fully
        // camera-aligned billboard tips over on a banked turn.
        const level = normalise({ x: forward.x, y: 0, z: forward.z })
        const bRight = normalise(cross(level, { x: 0, y: 1, z: 0 }))
        const hx = scale(bRight, b.width / 2)
        const hy = scale({ x: 0, y: 1, z: 0 }, b.height)
        bl = sub(b.pos, hx)
        br = add(b.pos, hx)
        tl = add(bl, hy)
        tr = add(br, hy)
      }
      const u0 = b.mirror ? 1 : 0
      const u1 = b.mirror ? 0 : 1
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array([
        bl.x, bl.y, bl.z, u0, 1,  br.x, br.y, br.z, u1, 1,  tl.x, tl.y, tl.z, u0, 0,
        tl.x, tl.y, tl.z, u0, 0,  br.x, br.y, br.z, u1, 1,  tr.x, tr.y, tr.z, u1, 0,
      ]))
      const tint = b.tint ?? [1, 1, 1]
      gl.uniform3f(this.u.sprite!.uTint!, tint[0], tint[1], tint[2])
      gl.bindTexture(gl.TEXTURE_2D, b.texture)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
    }
    gl.bindVertexArray(null)
  }
}
