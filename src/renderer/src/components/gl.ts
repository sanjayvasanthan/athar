/** Builds a drawing program for the graphics card; null if it cannot. */
export function glProgram(gl: WebGLRenderingContext, vertex: string, fragment: string): WebGLProgram | null {
  const program = gl.createProgram()
  if (!program) return null
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null
}

/** The places of a program's settings, by name. */
export function glUniforms<Name extends string>(gl: WebGLRenderingContext, program: WebGLProgram, names: readonly Name[]): Record<Name, WebGLUniformLocation | null> {
  return Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<Name, WebGLUniformLocation | null>
}

/** One triangle that covers the whole canvas. */
export const COVER = new Float32Array([-1, -1, 3, -1, -1, 3])

/** Noise from -1 to 1 at a pixel. Under a 255th of a colour's range it cannot be seen, but added before the colour is
    rounded it keeps a long, faint fade from breaking up into bands. */
export const NOISE = `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noiseAt(float seed) { return hash(gl_FragCoord.xy + seed) + hash(gl_FragCoord.xy + seed + 171.0) - 1.0; }
`
