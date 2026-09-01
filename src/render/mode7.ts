import { compileProgram, fullscreenTriangle } from './gl'
import type { Mode7Camera } from './projection'

const VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`

const FRAG = `#version 300 es
precision highp float;

uniform vec2  uResolution;
uniform float uViewportBottom;   // GL y of this viewport's bottom edge
uniform vec2  uCamPos;
uniform vec2  uCamDir;        // (cos yaw, sin yaw)
uniform float uCamHeight;
uniform float uHorizon;       // screen y of the horizon, measured from the top
uniform float uFocal;
uniform vec2  uTrackSize;
uniform float uTrackScale;
uniform float uDrawDistance;
uniform float uYaw;
uniform vec3  uFog;
uniform sampler2D uRoad;
uniform sampler2D uSky;

out vec4 outColor;

void main() {
  // gl_FragCoord is relative to the FRAMEBUFFER's bottom-left, not this
  // viewport's. Subtracting the viewport origin is what converts it into the
  // view-local, top-down y the projection is written in. Without it the race
  // view's y ran -80..64 instead of 0..144 and the road collapsed into a
  // sliver at the bottom of the screen.
  float screenY = uResolution.y - (gl_FragCoord.y - uViewportBottom);
  float dy = screenY - uHorizon;

  if (dy <= 0.0) {
    // Sky: a strip scrolled by camera yaw. There is nothing else out there.
    float u = uYaw * 0.159154943 + (gl_FragCoord.x / uResolution.x) * 0.22;
    float v = clamp(screenY / max(uHorizon, 1.0), 0.0, 1.0);
    outColor = vec4(texture(uSky, vec2(u, v)).rgb, 1.0);
    return;
  }

  float z = (uCamHeight * uFocal) / dy;
  float xCam = ((gl_FragCoord.x - uResolution.x * 0.5) * z) / uFocal;

  float c = uCamDir.x;
  float s = uCamDir.y;
  vec2 world = uCamPos + vec2(z * c - xCam * s, z * s + xCam * c);
  vec2 uv = world * uTrackScale / uTrackSize;

  vec3 colour = uFog;
  if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
    // Distance-driven LOD, but capped hard. The track is a thin ribbon on a
    // mostly-black bitmap, so every mip level averages more void into the road;
    // by level 5 the road has literally disappeared into the background. A low
    // cap keeps the shimmer down without deleting the track.
    float lod = clamp(log2(z / 110.0), 0.0, 2.2);
    colour = textureLod(uRoad, uv, lod).rgb;
  }

  float fog = smoothstep(uDrawDistance * 0.42, uDrawDistance, z);
  outColor = vec4(mix(colour, uFog, fog), 1.0);
}`

export type Mode7Textures = {
  road: WebGLTexture
  sky: WebGLTexture
  trackSize: [number, number]
  trackScale: number
  fog: [number, number, number]
}

export class Mode7Renderer {
  private readonly program: WebGLProgram
  private readonly vao: WebGLVertexArrayObject
  private readonly u: Record<string, WebGLUniformLocation | null>

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.program = compileProgram(gl, VERT, FRAG)
    this.vao = fullscreenTriangle(gl)
    const names = [
      'uResolution', 'uCamPos', 'uCamDir', 'uCamHeight', 'uHorizon', 'uFocal',
      'uTrackSize', 'uTrackScale', 'uDrawDistance', 'uYaw', 'uFog', 'uRoad', 'uSky',
      'uViewportBottom',
    ]
    this.u = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(this.program, n)]))
  }

  draw(
    cam: Mode7Camera,
    view: { width: number; height: number },
    tex: Mode7Textures,
    viewportBottom = 0,
  ): void {
    const gl = this.gl
    gl.useProgram(this.program)
    gl.bindVertexArray(this.vao)

    gl.uniform2f(this.u.uResolution!, view.width, view.height)
    gl.uniform1f(this.u.uViewportBottom!, viewportBottom)
    gl.uniform2f(this.u.uCamPos!, cam.pos.x, cam.pos.y)
    gl.uniform2f(this.u.uCamDir!, Math.cos(cam.yaw), Math.sin(cam.yaw))
    gl.uniform1f(this.u.uCamHeight!, cam.height)
    gl.uniform1f(this.u.uHorizon!, cam.horizon)
    gl.uniform1f(this.u.uFocal!, cam.focal)
    gl.uniform2f(this.u.uTrackSize!, tex.trackSize[0], tex.trackSize[1])
    gl.uniform1f(this.u.uTrackScale!, tex.trackScale)
    gl.uniform1f(this.u.uDrawDistance!, 900)
    gl.uniform1f(this.u.uYaw!, cam.yaw)
    gl.uniform3f(this.u.uFog!, tex.fog[0], tex.fog[1], tex.fog[2])

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex.road)
    gl.uniform1i(this.u.uRoad!, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, tex.sky)
    gl.uniform1i(this.u.uSky!, 1)

    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindVertexArray(null)
  }
}
