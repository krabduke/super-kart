export function getContext(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false, // never — this game is not anti-aliased
    depth: true,   // the 3D renderer needs it; Mode-7 did not
    preserveDrawingBuffer: false,
  })
  if (!gl) {
    throw new Error(
      'This game needs WebGL2, and this browser did not provide it. Try a current ' +
        'Chrome, Firefox, Safari or Edge, and check that hardware acceleration is enabled.',
    )
  }
  return gl
}

/** Pure. Turns a driver log into something you can act on. */
export function annotateShaderError(source: string, log: string): string {
  const lines = source.split('\n')
  const match = /(?:ERROR|WARNING)?:?\s*\d+:(\d+)/.exec(log)
  if (!match) return `shader failed to compile:\n${log}`

  const lineNo = Number(match[1])
  const from = Math.max(1, lineNo - 2)
  const to = Math.min(lines.length, lineNo + 2)

  const context: string[] = []
  for (let i = from; i <= to; i++) {
    context.push(`${i === lineNo ? '>' : ' '} ${String(i).padStart(3)} | ${lines[i - 1] ?? ''}`)
  }
  return `shader failed to compile:\n${log}\n\n${context.join('\n')}`
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('gl: could not create shader object')
  gl.shaderSource(shader, src)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? '(no log)'
    gl.deleteShader(shader)
    throw new Error(annotateShaderError(src, log))
  }
  return shader
}

export function compileProgram(
  gl: WebGL2RenderingContext,
  vertexSrc: string,
  fragmentSrc: string,
): WebGLProgram {
  const program = gl.createProgram()
  if (!program) throw new Error('gl: could not create program object')
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSrc)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSrc)
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`gl: program link failed:\n${gl.getProgramInfoLog(program) ?? '(no log)'}`)
  }
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  return program
}

export function createTexture(
  gl: WebGL2RenderingContext,
  image: TexImageSource,
  { wrap, mipmap = false }: { wrap?: number; mipmap?: boolean } = {},
): WebGLTexture {
  const tex = gl.createTexture()
  if (!tex) throw new Error('gl: could not create texture')
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  const mode = wrap ?? gl.CLAMP_TO_EDGE
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, mode)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, mode)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  if (mipmap) {
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  } else {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  }
  return tex
}

/** A single oversized triangle covering clip space, for full-screen passes. */
export function fullscreenTriangle(gl: WebGL2RenderingContext): WebGLVertexArrayObject {
  const vao = gl.createVertexArray()
  if (!vao) throw new Error('gl: could not create VAO')
  gl.bindVertexArray(vao)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(null)
  return vao
}
