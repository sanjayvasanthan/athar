import { useEffect, useRef, type ReactNode } from 'react'
import { useSettings } from '../state/settings'
import { COVER, glProgram, glUniforms, NOISE } from './gl'

/*
 * The Galaxy look: the window sits among the stars. Behind the introduction and the Welcome screen a field of
 * stars twinkles and drifts slowly past a faint band of starlight, with now and then a shooting star (StarField).
 * A click sends a faint ripple of star specks outwards (ClickStars). There are stars only, no planets. Note and
 * PDF pages stay crisp and still: a click on them does nothing, and no speck is drawn over them.
 *
 * The stars are drawn by the graphics card at the screen's full resolution, all of them in one go, so they keep up
 * with a screen of any refresh rate. All movement follows the clock, not the number of frames. Without a graphics
 * card the sky simply has no stars.
 */

/** Clicks here do nothing: the pages being read or written, and places where text is typed or selected. */
const STILL = '.page-stack, .pdf-page, .note-content, input, textarea, select, [contenteditable="true"], .ink-layer, .ink-text-layer, .sidebar-resizer, .dv-sash'
/** Things drawn over the pages (a click on them may draw over where the pages are). */
const COVERS = '.onboarding, .dialog-backdrop, .popover, .menu, .context-menu'

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const dark = (): boolean => document.documentElement.dataset.theme === 'black'

/** The accent colours as "r, g, b". */
function accentColours(): { accent: string; deep: string } {
  const style = getComputedStyle(document.documentElement)
  return {
    accent: style.getPropertyValue('--accent-rgb').trim() || '91, 184, 245',
    deep: style.getPropertyValue('--accent-deep-rgb').trim() || '47, 116, 208'
  }
}

/** A small, repeatable random number generator, so the stars are in the same places each time. */
function seeded(seed: number): () => number {
  let value = seed
  return () => {
    value = (value * 16807) % 2147483647
    return (value - 1) / 2147483646
  }
}

// ───────────────────────── The field of stars ─────────────────────────

/** The faint band of starlight, and the shooting star when there is one. */
const SKY_VERTEX = `attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }`
const SKY = `
precision highp float;
uniform vec2 size;       // CSS pixels
uniform float scale;     // screen pixels to a CSS pixel
uniform float isDark, turn;
uniform vec3 accent, deep;
uniform vec4 shot;       // the shooting star's head, and its tail's end
uniform float shotAlpha;
${NOISE}
void main() {
  vec2 p = vec2(gl_FragCoord.x / scale, size.y - gl_FragCoord.y / scale);
  vec2 q = p - size * 0.5;
  q = vec2(cos(turn) * q.x + sin(turn) * q.y, (cos(turn) * q.y - sin(turn) * q.x) / 0.32);
  float t = length(q) / (max(size.x, size.y) * 0.75);
  float inner = 1.0 - smoothstep(0.0, 0.55, t);
  float outer = 1.0 - smoothstep(0.1, 1.0, t);
  vec4 c = vec4(deep, 1.0) * outer * mix(0.08, 0.11, isDark);
  c += vec4(accent, 1.0) * inner * mix(0.05, 0.07, isDark);
  if (shotAlpha > 0.0) {
    vec2 tail = shot.zw - shot.xy;
    float along = clamp(dot(p - shot.xy, tail) / dot(tail, tail), 0.0, 1.0);
    float a = shotAlpha * (1.0 - along) * clamp((0.7 - distance(p, shot.xy + tail * along)) * scale + 0.5, 0.0, 1.0);
    c += vec4(mix(mix(deep, vec3(1.0), isDark), accent, along), 1.0) * a;
  }
  float noise = noiseAt(0.0) / 255.0;
  float a = clamp(c.a + noise, 0.0, 1.0);
  gl_FragColor = vec4(clamp(c.rgb + noise, 0.0, a), a);
}`

/** Every star is a point: the graphics card works out where it has drifted to and how bright it is just now. */
const STAR_VERTEX = `
attribute vec4 star;     // x, y, radius, brightness
attribute vec4 way;      // twinkles a second, where in the twinkle it starts, nearness, tint
uniform vec2 size;
uniform float scale, seconds, moving, isDark;
uniform vec3 accent, deep;
varying vec4 colour;
varying float radius, reach;
void main() {
  float x = mod(star.x - seconds * (2.0 + way.z * 7.0), size.x);
  float twinkle = mix(1.0, 0.6 + 0.4 * sin(way.y + seconds * way.x * 6.2831853), moving);
  vec3 plain = mix(deep, vec3(1.0), isDark);
  vec3 tint = way.w > 1.5 ? vec3(1.0, 0.84, 0.67) : way.w > 0.5 ? accent : plain;
  // A star smaller than a pixel is drawn a pixel wide and fainter, so it neither flickers nor vanishes as it drifts.
  radius = max(star.z * scale, 0.75);
  float small = star.z * scale / radius;
  colour = vec4(tint, star.w * twinkle * mix(0.55, 1.0, isDark) * small * small);
  // The brightest stars carry a soft halo.
  reach = star.z > 1.25 ? star.z * 5.0 * scale : 0.0;
  gl_PointSize = 2.0 * max(radius, reach) + 2.0;
  gl_Position = vec4(x / size.x * 2.0 - 1.0, 1.0 - star.y / size.y * 2.0, 0.0, 1.0);
}`
const STAR = `
precision highp float;
varying vec4 colour;
varying float radius, reach;
void main() {
  float away = length(gl_PointCoord - 0.5) * (2.0 * max(radius, reach) + 2.0);
  float a = clamp(radius - away + 0.5, 0.0, 1.0);
  if (reach > 0.0) a += 0.35 * max(0.0, 1.0 - away / reach) * (1.0 - a);
  a *= colour.a;
  gl_FragColor = vec4(colour.rgb * a, a);
}`

/** Everything the graphics card needs; null if it cannot draw this. */
function prepareSky(gl: WebGLRenderingContext) {
  const sky = glProgram(gl, SKY_VERTEX, SKY)
  const stars = glProgram(gl, STAR_VERTEX, STAR)
  if (!sky || !stars) return null
  const cover = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, cover)
  gl.bufferData(gl.ARRAY_BUFFER, COVER, gl.STATIC_DRAW)
  gl.enable(gl.BLEND)
  return {
    sky,
    stars,
    cover,
    field: gl.createBuffer(),
    skyAt: glUniforms(gl, sky, ['size', 'scale', 'isDark', 'turn', 'accent', 'deep', 'shot', 'shotAlpha']),
    starAt: glUniforms(gl, stars, ['size', 'scale', 'seconds', 'moving', 'isDark', 'accent', 'deep'])
  }
}

export function StarField(): ReactNode {
  const look = useSettings((state) => state.settings.look)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (look !== 'galaxy' || !canvas) return
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, failIfMajorPerformanceCaveat: true })
    let gpu = gl && prepareSky(gl)
    if (!gl || !gpu) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const triple = (value: string): [number, number, number] => value.split(',').map((part) => Number(part) / 255) as [number, number, number]
    let isDark = dark()
    let accent = triple(accentColours().accent)
    let deep = triple(accentColours().deep)
    let width = 0
    let height = 0
    let scale = 1
    let count = 0

    const makeStars = (): void => {
      if (!gpu) return
      const random = seeded(7)
      count = Math.round(Math.min(900, Math.max(160, (width * height) / 2600)))
      const field = new Float32Array(count * 8)
      for (let i = 0; i < count; i++) {
        const depth = random()
        const x = random() * width
        const y = random() * height
        const alpha = 0.35 + random() * 0.65
        const speed = 0.15 + random() * 0.9
        const phase = random() * Math.PI * 2
        // 0 white, 1 the accent, 2 warm. Nearer stars are bigger and drift faster.
        const tint = random() < 0.2 ? 1 : random() < 0.12 ? 2 : 0
        field.set([x, y, 0.35 + depth * depth * 1.35, alpha, speed, phase, depth, tint], i * 8)
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.field)
      gl.bufferData(gl.ARRAY_BUFFER, field, gl.STATIC_DRAW)
    }
    const measure = (): void => {
      const box = canvas.getBoundingClientRect()
      const same = box.width === width && box.height === height
      width = box.width
      height = box.height
      scale = window.devicePixelRatio || 1
      const w = Math.max(1, Math.round(width * scale))
      const h = Math.max(1, Math.round(height * scale))
      if (w !== canvas.width || h !== canvas.height) {
        canvas.width = w
        canvas.height = h
      }
      if (!same) makeStars()
    }
    measure()

    /** A shooting star now and then: where it starts, its direction, and when it began. */
    let shooting: { x: number; y: number; dx: number; dy: number; start: number } | null = null
    let nextShooting = 4 + Math.random() * 5

    const draw = (seconds: number, moving: boolean): void => {
      // Not laid out yet (or hidden): nothing to draw on.
      if (!gpu || gl.isContextLost() || !width || !height) return
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)

      gl.useProgram(gpu.sky)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.uniform2f(gpu.skyAt.size, width, height)
      gl.uniform1f(gpu.skyAt.scale, scale)
      gl.uniform1f(gpu.skyAt.isDark, isDark ? 1 : 0)
      // The band turns very slowly to and fro.
      gl.uniform1f(gpu.skyAt.turn, -0.5 + (moving ? Math.sin((seconds / 240) * Math.PI * 2) * 0.06 : 0))
      gl.uniform3fv(gpu.skyAt.accent, accent)
      gl.uniform3fv(gpu.skyAt.deep, deep)
      if (moving && !shooting && seconds > nextShooting) {
        const angle = Math.PI * (0.15 + Math.random() * 0.2)
        shooting = { x: width * (0.2 + Math.random() * 0.6), y: height * (0.05 + Math.random() * 0.3), dx: Math.cos(angle), dy: Math.sin(angle), start: seconds }
      }
      const age = shooting ? (seconds - shooting.start) / 1.1 : 1
      if (shooting && age >= 1) {
        shooting = null
        nextShooting = seconds + 7 + Math.random() * 9
      }
      if (shooting) {
        const travel = age * Math.max(width, height) * 0.45
        const headX = shooting.x + shooting.dx * travel
        const headY = shooting.y + shooting.dy * travel
        const tail = 90 * (1 - age * 0.5)
        gl.uniform4f(gpu.skyAt.shot, headX, headY, headX - shooting.dx * tail, headY - shooting.dy * tail)
      }
      gl.uniform1f(gpu.skyAt.shotAlpha, shooting ? 0.85 * (age < 0.15 ? age / 0.15 : 1 - (age - 0.15) / 0.85) : 0)
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.cover)
      const at = gl.getAttribLocation(gpu.sky, 'at')
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.disableVertexAttribArray(at)

      gl.useProgram(gpu.stars)
      // Light adds up on a dark sky.
      if (isDark) gl.blendFunc(gl.ONE, gl.ONE)
      gl.uniform2f(gpu.starAt.size, width, height)
      gl.uniform1f(gpu.starAt.scale, scale)
      gl.uniform1f(gpu.starAt.seconds, moving ? seconds : 0)
      gl.uniform1f(gpu.starAt.moving, moving ? 1 : 0)
      gl.uniform1f(gpu.starAt.isDark, isDark ? 1 : 0)
      gl.uniform3fv(gpu.starAt.accent, accent)
      gl.uniform3fv(gpu.starAt.deep, deep)
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.field)
      const star = gl.getAttribLocation(gpu.stars, 'star')
      const way = gl.getAttribLocation(gpu.stars, 'way')
      gl.enableVertexAttribArray(star)
      gl.enableVertexAttribArray(way)
      gl.vertexAttribPointer(star, 4, gl.FLOAT, false, 32, 0)
      gl.vertexAttribPointer(way, 4, gl.FLOAT, false, 32, 16)
      gl.drawArrays(gl.POINTS, 0, count)
      gl.disableVertexAttribArray(star)
      gl.disableVertexAttribArray(way)
    }

    let frame = 0
    const start = performance.now()
    const redraw = (): void => {
      if (reduced.matches) draw(0, false)
      else draw((performance.now() - start) / 1000, true)
    }
    const tick = (now: number): void => {
      draw(Math.max(0, now - start) / 1000, true)
      frame = requestAnimationFrame(tick)
    }
    const run = (): void => {
      cancelAnimationFrame(frame)
      // With reduced motion the stars stay still and none shoot.
      if (reduced.matches) draw(0, false)
      else frame = requestAnimationFrame(tick)
    }
    run()

    // A resize wipes the canvas, so it is drawn again at once (see Backdrop).
    const sizes = new ResizeObserver(() => {
      measure()
      redraw()
    })
    sizes.observe(canvas, { box: 'device-pixel-content-box' })
    const colourWatch = new MutationObserver(() => {
      accent = triple(accentColours().accent)
      deep = triple(accentColours().deep)
      isDark = dark()
      redraw()
    })
    colourWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent', 'style'] })
    // The graphics card can be reset (sleep, a driver update): carry on once it is back.
    const lost = (event: Event): void => event.preventDefault()
    const restored = (): void => {
      gpu = prepareSky(gl)
      makeStars()
      redraw()
    }
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', restored)
    reduced.addEventListener('change', run)
    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
      colourWatch.disconnect()
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
      reduced.removeEventListener('change', run)
    }
  }, [look])

  if (look !== 'galaxy') return null
  return <canvas ref={canvasRef} className="star-field" aria-hidden />
}

// ───────────────────────── A ripple of star specks where you click ─────────────────────────

interface Speck {
  /** Where the click was, the way the speck drifts, and how far it goes. */
  x: number
  y: number
  angle: number
  from: number
  to: number
  /** A dot the size of the background's own stars. */
  r: number
  alpha: number
  tinted: boolean
  /** When it sets out, and how long it lasts, in seconds. */
  born: number
  life: number
  /** The pages to keep it off, as screen rectangles. */
  holes: DOMRect[]
}

/** Specks on screen at once, so quick clicking never fills the window with them. */
const MOST = 120

/**
 * A click sends out a loose ring of tiny dots, as a ripple would spread, and a fainter one behind it. They are as
 * small and dim as the stars in the background, so they seem to be some of those stars stirring.
 */
export function ClickStars(): ReactNode {
  const look = useSettings((state) => state.settings.look)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (look !== 'galaxy' || !canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    let specks: Speck[] = []
    let frame = 0
    let scale = 1

    const fit = (): void => {
      scale = Math.min(window.devicePixelRatio || 1, 2)
      const w = Math.round(window.innerWidth * scale)
      const h = Math.round(window.innerHeight * scale)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
    }

    const draw = (now: number): void => {
      const seconds = now / 1000
      context.setTransform(scale, 0, 0, scale, 0, 0)
      context.clearRect(0, 0, window.innerWidth, window.innerHeight)
      specks = specks.filter((speck) => seconds < speck.born + speck.life)
      const { accent, deep } = accentColours()
      const isDark = dark()
      for (const speck of specks) {
        const t = (seconds - speck.born) / speck.life
        if (t <= 0) continue
        // Quick at first and slowing, like a ripple; it comes in softly and is gone before it stops.
        const distance = speck.from + (speck.to - speck.from) * (1 - (1 - t) ** 2.4)
        const x = speck.x + Math.cos(speck.angle) * distance
        const y = speck.y + Math.sin(speck.angle) * distance
        if (speck.holes.some((hole) => x > hole.left - 2 && x < hole.right + 2 && y > hole.top - 2 && y < hole.bottom + 2)) continue
        const alpha = speck.alpha * Math.min(1, t / 0.18) * (1 - t) ** 1.3
        context.fillStyle = `rgba(${!isDark ? deep : speck.tinted ? accent : '255, 255, 255'}, ${alpha})`
        context.beginPath()
        context.arc(x, y, speck.r, 0, Math.PI * 2)
        context.fill()
      }
      frame = specks.length ? requestAnimationFrame(draw) : 0
    }

    const onDown = (event: PointerEvent): void => {
      if (event.button !== 0 || reducedMotion()) return
      const target = event.target instanceof Element ? event.target : null
      if (!target || target.closest(STILL)) return
      fit()
      const covered = !!target.closest(COVERS)
      const holes = covered
        ? []
        : [...document.querySelectorAll('.page-sheet, .pdf-page')].map((element) => element.getBoundingClientRect()).filter((rect) => rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight)
      const wide = !!target.closest('.onboarding, .welcome-pane')
      const reach = wide ? 92 : 48
      const now = performance.now() / 1000
      const ring = (count: number, far: number, strength: number, delay: number): void => {
        const start = Math.random() * Math.PI * 2
        for (let i = 0; i < count; i++) {
          specks.push({
            x: event.clientX,
            y: event.clientY,
            angle: start + ((i + Math.random() * 0.8) / count) * Math.PI * 2,
            from: 3 + Math.random() * 5,
            to: far * (0.78 + Math.random() * 0.3),
            r: 0.45 + Math.random() * 0.5,
            alpha: strength * (0.55 + Math.random() * 0.45),
            tinted: Math.random() < 0.35,
            born: now + delay + Math.random() * 0.05,
            life: (wide ? 1.5 : 1.15) * (0.85 + Math.random() * 0.3),
            holes
          })
        }
      }
      ring(wide ? 22 : 16, reach, 0.55, 0)
      ring(wide ? 14 : 10, reach * 0.62, 0.38, 0.16)
      specks = specks.slice(-MOST)
      if (!frame) frame = requestAnimationFrame(draw)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      cancelAnimationFrame(frame)
    }
  }, [look])

  if (look !== 'galaxy') return null
  return <canvas ref={canvasRef} className="click-stars" aria-hidden />
}
