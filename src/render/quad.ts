import { compileProgram } from './gl'

const VERT = `#version 300 es
layout(location = 0) in vec2 aCorner;   // 0..1
uniform vec4 uRect;       // x, y, w, h in frame pixels, y from the TOP
uniform vec2 uViewport;   // viewport size in frame pixels
uniform float uFlip;      // 1.0 mirrors horizontally
uniform vec4 uUv;         // u0, v0, u1, v1 within the texture
out vec2 vUv;
void main() {
  vec2 p = uRect.xy + aCorner * uRect.zw;
  vec2 ndc = vec2(p.x / uViewport.x * 2.0 - 1.0, 1.0 - p.y / uViewport.y * 2.0);
  float u = uFlip > 0.5 ? 1.0 - aCorner.x : aCorner.x;
  vUv = vec2(mix(uUv.x, uUv.z, u), mix(uUv.y, uUv.w, aCorner.y));
  gl_Position = vec4(ndc, 0.0, 1.0);
}`

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec4 uTint;
uniform float uUseTexture;
out vec4 outColor;
void main() {
  vec4 c = uUseTexture > 0.5 ? texture(uTex, vUv) : vec4(1.0);
  // Sprite alpha is binary. Blending a retro sprite's edge is how it stops
  // looking retro.
  if (c.a < 0.5) discard;
  outColor = vec4(c.rgb * uTint.rgb, 1.0);
}`

export type Rect = { x: number; y: number; width: number; height: number }

/** Draws axis-aligned quads in frame-pixel space: sprites, HUD panels, map dots. */
export class QuadRenderer {
  private readonly program: WebGLProgram
  private readonly vao: WebGLVertexArrayObject
  private readonly u: Record<string, WebGLUniformLocation | null>

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.program = compileProgram(gl, VERT, FRAG)

    const vao = gl.createVertexArray()
    if (!vao) throw new Error('quad: could not create VAO')
    gl.bindVertexArray(vao)
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]),
      gl.STATIC_DRAW,
    )
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)
    this.vao = vao

    const names = ['uRect', 'uViewport', 'uFlip', 'uTex', 'uTint', 'uUseTexture', 'uUv']
    this.u = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(this.program, n)]))
  }

  begin(viewport: { width: number; height: number }): void {
    const gl = this.gl
    gl.useProgram(this.program)
    gl.bindVertexArray(this.vao)
    gl.uniform2f(this.u.uViewport!, viewport.width, viewport.height)
  }

  texture(
    rect: Rect,
    tex: WebGLTexture,
    flip = false,
    tint: [number, number, number] = [1, 1, 1],
    uv: [number, number, number, number] = [0, 0, 1, 1],
  ): void {
    const gl = this.gl
    gl.uniform4f(this.u.uRect!, rect.x, rect.y, rect.width, rect.height)
    gl.uniform4f(this.u.uUv!, uv[0], uv[1], uv[2], uv[3])
    gl.uniform1f(this.u.uFlip!, flip ? 1 : 0)
    gl.uniform1f(this.u.uUseTexture!, 1)
    gl.uniform4f(this.u.uTint!, tint[0], tint[1], tint[2], 1)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.uniform1i(this.u.uTex!, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  solid(rect: Rect, colour: [number, number, number]): void {
    const gl = this.gl
    gl.uniform4f(this.u.uRect!, rect.x, rect.y, rect.width, rect.height)
    gl.uniform4f(this.u.uUv!, 0, 0, 1, 1)
    gl.uniform1f(this.u.uFlip!, 0)
    gl.uniform1f(this.u.uUseTexture!, 0)
    gl.uniform4f(this.u.uTint!, colour[0], colour[1], colour[2], 1)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }
}
