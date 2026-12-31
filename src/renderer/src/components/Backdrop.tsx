import { useEffect, useRef, type ReactNode } from 'react'
import { useSettings } from '../state/settings'
import { useDockFill } from '../state/workspace'
import { COVER, glProgram, glUniforms, NOISE } from './gl'

/*
 * The background behind the whole window in Classic and Ripple: the title bar's colour easing into the space round
 * the pages, the library's tint fading out towards its edge, and on the Welcome screen the drifting light (and, in
 * Ripple, the slow rings).
 *
 * The graphics card works out every pixel in one pass. That keeps it sharp at the screen's full resolution, and so
 * light that it keeps up with a screen of any refresh rate. A trace of noise, too fine to see, is added before the
 * colours are rounded, so the long fades never break up into stripes as stacked CSS gradients do. All movement
 * follows the clock, not the number of frames. With a document open nothing moves, so nothing is drawn at all.
 *
 * Without a graphics card the plain CSS background shows instead (blend.css, ripple.css).
 */

const VERTEX = `attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }`

const FRAGMENT = `
precision highp float;
uniform vec2 size;          // the window, in CSS pixels
uniform float scale;        // screen pixels to a CSS pixel
uniform float intro;        // 1: only the light and the rings, over the introduction's own background
uniform float ripple;
uniform float library;      // the library's width
uniform float rtl;
uniform float live;         // how far the moving light has faded in
uniform vec2 centre;        // where the rings spread from
uniform vec3 chrome, workspace, sideTop, sideBottom, accent, deep;
uniform vec4 spots[5];      // x, y, radius, opacity
uniform float spotDeep[5];
uniform vec2 rings[4];      // reach, opacity

${NOISE}
void over(inout vec4 under, vec3 rgb, float a) {
  under = vec4(rgb * a + under.rgb * (1.0 - a), a + under.a * (1.0 - a));
}
// A glow's falloff: round at the middle, with a long tail that never ends in an edge.
float soft(float t) { return 0.92 * max(0.0, exp(-2.05 * t * t) - 0.041) / 0.959; }
float pool(vec2 p, vec2 at, vec2 reach) { return soft(length((p - at * size) / (reach * size)) / 0.7); }

void main() {
  vec2 p = vec2(gl_FragCoord.x / scale, size.y - gl_FragCoord.y / scale);
  vec4 c = vec4(0.0);
  if (intro < 0.5) {
    c = vec4(mix(chrome, workspace, smoothstep(0.0, 150.0, p.y)), 1.0);
    if (ripple > 0.5) {
      over(c, deep, 0.09 * pool(p, vec2(1.0, 1.0), vec2(0.9, 0.75)));
      over(c, accent, 0.08 * pool(p, vec2(0.3, 0.2), vec2(0.8, 0.6)));
      over(c, accent, 0.13 * pool(p, vec2(0.0, 1.0), vec2(0.9, 0.7)));
    }
  }
  if (live > 0.0) {
    for (int i = 0; i < 5; i++)
      if (spots[i].w > 0.0) over(c, mix(accent, deep, spotDeep[i]), live * spots[i].w * soft(length(p - spots[i].xy) / spots[i].z));
    float away = length(p - centre);
    for (int i = 0; i < 4; i++)
      if (rings[i].y > 0.0) {
        float d = (away / rings[i].x - 0.62) / 0.05;
        over(c, accent, live * rings[i].y * 0.12 * exp(-d * d));
      }
  }
  if (intro < 0.5 && library > 1.0) {
    float along = (rtl > 0.5 ? size.x - p.x : p.x) / library;
    over(c, mix(sideTop, sideBottom, p.y / size.y), 1.0 - smoothstep(0.08, 1.0, along));
  }
  vec3 noise = vec3(noiseAt(0.0), noiseAt(57.0), noiseAt(113.0));
  if (intro > 0.5) {
    float a = clamp(c.a + noise.x / 255.0, 0.0, 1.0);
    gl_FragColor = vec4(clamp(c.rgb + noise.x / 255.0, 0.0, a), a);
  } else gl_FragColor = vec4(c.rgb + noise / 255.0, 1.0);
}`

/** Ripple's two layers of soft light, as [x, y, opacity, deep colour?] within a square 1.5 × the window's longer
    side, and the seconds each takes to turn once. */
const LIGHTS: { turn: number; spots: [number, number, number, boolean][] }[] = [
  { turn: 140, spots: [[0.3, 0.34, 0.22, false], [0.68, 0.62, 0.17, true], [0.44, 0.74, 0.13, false]] },
  { turn: -190, spots: [[0.7, 0.3, 0.14, false], [0.36, 0.6, 0.1, true]] }
]
/** Seconds for one ring to spread out and fade. */
const SPREAD = 18
const RINGS = 4

/** A ring's opacity through its spread: in quickly, then slowly out. */
function ringOpacity(p: number): number {
  if (p < 0.18) return p / 0.18
  if (p < 0.7) return 1 - ((p - 0.18) / 0.52) * 0.45
  return 0.55 * (1 - (p - 0.7) / 0.3)
}

/** Classic's two glows drift between three places and back: [x, y, size], as parts of a glow 60 vmax wide. */
function drift(seconds: number, length: number, stops: [number, number, number][]): [number, number, number] {
  const turn = (seconds / length) % 2
  const along = (turn < 1 ? turn : 2 - turn) * 2
  const from = along < 1 ? 0 : 1
  const ease = 0.5 - 0.5 * Math.cos((along - from) * Math.PI)
  return stops[from].map((value, i) => value + (stops[from + 1][i] - value) * ease) as [number, number, number]
}

type Rgb = [number, number, number]

/** Every colour in a computed CSS value, in order, as 0–1 sRGB. */
function coloursIn(value: string, reader: CanvasRenderingContext2D): Rgb[] {
  return (value.match(/(?:rgba?|color|oklab|oklch|lab|lch|hsla?)\([^()]*\)|#[0-9a-f]{3,8}/gi) ?? []).map((colour) => {
    reader.fillStyle = colour
    reader.fillRect(0, 0, 1, 1)
    const [r, g, b] = reader.getImageData(0, 0, 1, 1).data
    return [r / 255, g / 255, b / 255]
  })
}

const UNIFORMS = ['size', 'scale', 'intro', 'ripple', 'library', 'rtl', 'live', 'centre', 'chrome', 'workspace', 'sideTop', 'sideBottom', 'accent', 'deep', 'spots', 'spotDeep', 'rings'] as const

/** Sets up the drawing; null if the graphics card cannot. */
function prepare(gl: WebGLRenderingContext): Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null> | null {
  const program = glProgram(gl, VERTEX, FRAGMENT)
  if (!program) return null
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, COVER, gl.STATIC_DRAW)
  const at = gl.getAttribLocation(program, 'at')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  return glUniforms(gl, program, UNIFORMS)
}

export function Backdrop({ intro = false }: { intro?: boolean }): ReactNode {
  const look = useSettings((state) => state.settings.look)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Classic's introduction and the whole of Galaxy have backgrounds of their own.
  const shown = intro ? look === 'ripple' : look !== 'galaxy'

  useEffect(() => {
    const canvas = canvasRef.current
    const host = canvas?.parentElement
    if (!shown || !canvas || !host) return
    const gl = canvas.getContext('webgl', { alpha: intro, antialias: false, depth: false, failIfMajorPerformanceCaveat: true })
    const reader = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
    let at = gl && prepare(gl)
    if (!gl || !reader || !at) return
    host.classList.add('backdrop-on')

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const isRipple = look === 'ripple'
    const shell = host.querySelector('.sidebar-shell')
    const beside = host.querySelector('.workspace')
    let width = 0
    let height = 0
    let scale = 1
    let library = 0
    let centre = 0

    const readColours = (): void => {
      if (!at) return
      const style = getComputedStyle(canvas)
      const triple = (name: string): Rgb => style.getPropertyValue(name).split(',').map((part) => Number(part) / 255) as Rgb
      const side = coloursIn(style.borderImageSource, reader)
      const chrome = coloursIn(style.color, reader)[0]
      gl.uniform3fv(at.chrome, chrome)
      gl.uniform3fv(at.workspace, coloursIn(style.outlineColor, reader)[0])
      gl.uniform3fv(at.sideTop, side[0] ?? chrome)
      gl.uniform3fv(at.sideBottom, side[side.length - 1] ?? chrome)
      gl.uniform3fv(at.accent, triple('--accent-rgb'))
      gl.uniform3fv(at.deep, triple('--accent-deep-rgb'))
    }
    const measure = (): void => {
      const box = canvas.getBoundingClientRect()
      width = box.width
      height = box.height
      scale = window.devicePixelRatio || 1
      library = shell?.getBoundingClientRect().width ?? 0
      const space = beside?.getBoundingClientRect()
      centre = space ? space.left - box.left + space.width / 2 : width / 2
      const w = Math.max(1, Math.round(width * scale))
      const h = Math.max(1, Math.round(height * scale))
      if (w !== canvas.width || h !== canvas.height) {
        canvas.width = w
        canvas.height = h
      }
    }

    const draw = (seconds: number, live: number): void => {
      if (!at || gl.isContextLost()) return
      const moving = !reduced.matches
      const time = moving ? seconds : 0
      const vmax = Math.max(window.innerWidth, window.innerHeight)
      const spots: number[] = []
      const deep: number[] = []
      const rings: number[] = []
      if (isRipple) {
        const size = 1.5 * vmax
        for (const layer of LIGHTS) {
          const angle = (time / layer.turn) * Math.PI * 2
          for (const [x, y, alpha, isDeep] of layer.spots) {
            const dx = (x - 0.5) * size
            const dy = (y - 0.5) * size
            spots.push(centre + dx * Math.cos(angle) - dy * Math.sin(angle), height / 2 + dx * Math.sin(angle) + dy * Math.cos(angle), Math.min(x, 1 - x, y, 1 - y) * size, alpha)
            deep.push(isDeep ? 1 : 0)
          }
        }
        for (let i = 0; i < RINGS; i++) {
          // Evenly spaced through the cycle, so one ring is always on its way and the spreading never jumps.
          const p = (time / SPREAD + i / RINGS) % 1
          rings.push(0.65 * vmax * (0.08 + 0.92 * p) * Math.SQRT2, moving ? ringOpacity(p) : 0)
        }
      } else {
        const glow = 0.6 * vmax
        const [ax, ay, a] = drift(time, 22, [[-0.1, -0.08, 1], [0.12, 0.06, 1.15], [-0.04, 0.12, 0.95]])
        const [bx, by, b] = drift(time, 26, [[0.1, 0.1, 1.1], [-0.12, -0.06, 0.92], [0.06, -0.12, 1.05]])
        spots.push(0.26 * vmax + ax * glow, 0.05 * vmax + ay * glow, 0.263 * vmax * a, 0.34)
        spots.push(width - 0.1 * vmax + bx * glow, height + by * glow, 0.263 * vmax * b, 0.3)
        deep.push(0, 1)
      }
      while (spots.length < 20) spots.push(0, 0, 1, 0)
      while (deep.length < 5) deep.push(0)
      while (rings.length < 8) rings.push(1, 0)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(at.size, width, height)
      gl.uniform1f(at.scale, scale)
      gl.uniform1f(at.intro, intro ? 1 : 0)
      gl.uniform1f(at.ripple, isRipple ? 1 : 0)
      gl.uniform1f(at.library, library)
      gl.uniform1f(at.rtl, document.documentElement.dir === 'rtl' ? 1 : 0)
      gl.uniform1f(at.live, live)
      gl.uniform2f(at.centre, centre, height / 2)
      gl.uniform4fv(at.spots, spots)
      gl.uniform1fv(at.spotDeep, deep)
      gl.uniform2fv(at.rings, rings)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }

    // The moving light fades in when the last document closes, and out when one opens.
    const wanted = (): number => (intro || useDockFill.getState().fill !== 'open' ? 1 : 0)
    let live = wanted()
    let frame = 0
    let last = performance.now()
    const start = last
    const redraw = (): void => draw((performance.now() - start) / 1000, live)
    const tick = (now: number): void => {
      const step = Math.max(0, now - last) / 180
      last = now
      live = wanted() ? Math.min(1, live + step) : Math.max(0, live - step)
      draw((now - start) / 1000, live)
      // Nothing moves behind an open document, nor with reduced motion: stop until something changes.
      const still = live === wanted() && (live === 0 || reduced.matches)
      frame = still ? 0 : requestAnimationFrame(tick)
    }
    const run = (): void => {
      if (frame) return
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
    readColours()
    measure()
    redraw()
    run()

    const stopFill = useDockFill.subscribe(run)
    // A change of size wipes the canvas. This runs after the frame's own drawing but before it is shown, so drawing
    // again at once keeps blank or stretched frames from flashing while the library's edge is dragged.
    const sizes = new ResizeObserver(() => {
      measure()
      redraw()
    })
    sizes.observe(canvas, { box: 'device-pixel-content-box' })
    if (shell) sizes.observe(shell)
    if (beside) sizes.observe(beside)
    // Follow a change of colour, theme or writing direction.
    const colours = new MutationObserver(() => {
      readColours()
      measure()
      redraw()
    })
    colours.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent', 'data-look', 'style', 'dir'] })
    // The graphics card can be reset (sleep, a driver update): carry on once it is back.
    const lost = (event: Event): void => event.preventDefault()
    const restored = (): void => {
      at = prepare(gl)
      readColours()
      redraw()
      run()
    }
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', restored)
    reduced.addEventListener('change', run)
    return () => {
      cancelAnimationFrame(frame)
      host.classList.remove('backdrop-on')
      stopFill()
      sizes.disconnect()
      colours.disconnect()
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
      reduced.removeEventListener('change', run)
    }
  }, [look, shown, intro])

  if (!shown) return null
  // A canvas keeps its context for life, so each look gets a fresh one.
  return <canvas key={look} ref={canvasRef} className={`backdrop${look === 'ripple' ? ' ripple-rings' : ''}`} aria-hidden />
}
