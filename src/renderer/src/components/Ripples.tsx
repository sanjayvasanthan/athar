import { useEffect, useRef, type ReactNode } from 'react'
import { useSettings } from '../state/settings'

/** Clicks here never ripple: the pages being read or written, and places where text is typed or selected. */
const STILL = '.page-stack, .pdf-page, .note-content, input, textarea, select, [contenteditable="true"], .ink-layer, .ink-text-layer, .sidebar-resizer, .dv-sash'
const MOST = 6
/** Things drawn over the pages. */
const COVERS = '.onboarding, .dialog-backdrop, .popover, .menu, .context-menu'

/**
 * The Ripple look: a click sends a faint ring out from where it landed, like touching the surface of a pool.
 * The rings are blended into what is under them (darkening light surfaces, lightening dark ones), so text and
 * icons stay as they are and the ripple reads as passing beneath them.
 */
export function Ripples(): ReactNode {
  const look = useSettings((state) => state.settings.look)
  const layer = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (look !== 'ripple') return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onDown = (event: PointerEvent): void => {
      const host = layer.current
      if (!host || event.button !== 0 || reduced.matches) return
      const target = event.target instanceof Element ? event.target : null
      if (!target || target.closest(STILL)) return
      const ripple = document.createElement('span')
      ripple.className = target.closest('.onboarding, .welcome-pane') ? 'click-ripple wide' : 'click-ripple'
      ripple.style.left = `${event.clientX}px`
      ripple.style.top = `${event.clientY}px`
      // Keep the rings off the pages being read or written: cut the visible pages out of the layer. Not when the
      // click is on something covering the pages (the introduction, a dialog, a menu): the pages are hidden
      // under it, and cutting them out would leave a box the ripple cannot cross.
      const covered = !!target.closest(COVERS)
      const pages = (covered ? [] : [...document.querySelectorAll('.page-sheet, .pdf-page')])
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth)
      const holes = pages.map((rect) => `M${rect.left} ${rect.top}H${rect.right}V${rect.bottom}H${rect.left}Z`).join('')
      host.style.clipPath = holes ? `path(evenodd, "M0 0H${window.innerWidth}V${window.innerHeight}H0Z${holes}")` : ''
      host.appendChild(ripple)
      while (host.childElementCount > MOST) host.firstElementChild?.remove()
      setTimeout(() => ripple.remove(), 1600)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [look])

  if (look !== 'ripple') return null
  return <div ref={layer} className="click-ripples" aria-hidden />
}

/** The two layers of soft light, as [x, y, opacity, deep colour?] within a square 1.5 × the window's longer side. */
const LIGHT_A: [number, number, number, boolean][] = [
  [0.3, 0.34, 0.22, false],
  [0.68, 0.62, 0.17, true],
  [0.44, 0.74, 0.13, false]
]
const LIGHT_B: [number, number, number, boolean][] = [
  [0.7, 0.3, 0.14, false],
  [0.36, 0.6, 0.1, true]
]
/** Seconds for one turn of each layer of light, and for one ring to spread out and fade. */
const TURN_A = 140
const TURN_B = 190
const SPREAD = 18
const RINGS = 4
/** Everything drawn is soft, so it is drawn at half resolution and stretched: it looks the same, for a quarter
    of the work. */
const RESOLUTION = 0.5

/** A ring's opacity through its spread: in quickly, then slowly out (as the old keyframes: 0, 1 at 18 %, 0.55 at
    70 %, 0 at the end). */
function ringOpacity(p: number): number {
  if (p < 0.18) return p / 0.18
  if (p < 0.7) return 1 - ((p - 0.18) / 0.52) * 0.45
  return 0.55 * (1 - (p - 0.7) / 0.3)
}

/**
 * The Ripple look's background on the introduction and the Welcome screen: light drifting as under water, and
 * slow rings spreading from the middle. It is drawn on one canvas the size of the screen rather than built from
 * huge animated layers: on a high-resolution screen those layers needed more graphics memory than Chromium
 * allows, and it dropped parts of the window (blocky patches, the logo vanishing).
 */
export function RippleRings(): ReactNode {
  const look = useSettings((state) => state.settings.look)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (look !== 'ripple' || !canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let accent = '91, 184, 245'
    let deep = '42, 120, 200'
    const readColours = (): void => {
      const style = getComputedStyle(document.documentElement)
      accent = style.getPropertyValue('--accent-rgb').trim() || accent
      deep = style.getPropertyValue('--accent-deep-rgb').trim() || deep
    }
    readColours()
    let width = 0
    let height = 0
    /** Matches the canvas to its size on screen. Says whether it changed: changing a canvas's size wipes it. */
    const resize = (): boolean => {
      width = canvas.clientWidth
      height = canvas.clientHeight
      const w = Math.max(1, Math.round(width * RESOLUTION))
      const h = Math.max(1, Math.round(height * RESOLUTION))
      if (w === canvas.width && h === canvas.height) return false
      canvas.width = w
      canvas.height = h
      return true
    }
    resize()

    const spot = (x: number, y: number, radius: number, rgb: string, alpha: number): void => {
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius)
      gradient.addColorStop(0, `rgba(${rgb}, ${alpha})`)
      gradient.addColorStop(1, `rgba(${rgb}, 0)`)
      context.fillStyle = gradient
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    }
    const light = (spots: [number, number, number, boolean][], angle: number, size: number, cx: number, cy: number): void => {
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      for (const [px, py, alpha, isDeep] of spots) {
        const dx = (px - 0.5) * size
        const dy = (py - 0.5) * size
        const radius = Math.min(px, 1 - px, py, 1 - py) * size
        spot(cx + dx * cos - dy * sin, cy + dx * sin + dy * cos, radius, isDeep ? deep : accent, alpha)
      }
    }
    const draw = (seconds: number, rings: boolean): void => {
      context.setTransform(RESOLUTION, 0, 0, RESOLUTION, 0, 0)
      context.clearRect(0, 0, width, height)
      const vmax = Math.max(window.innerWidth, window.innerHeight)
      const cx = width / 2
      const cy = height / 2
      light(LIGHT_A, (seconds / TURN_A) * Math.PI * 2, 1.5 * vmax, cx, cy)
      light(LIGHT_B, -(seconds / TURN_B) * Math.PI * 2, 1.5 * vmax, cx, cy)
      if (!rings) return
      for (let i = 0; i < RINGS; i++) {
        // Evenly spaced through the cycle, so one ring is always on its way and the spreading never jumps.
        const p = (seconds / SPREAD + i / RINGS) % 1
        const radius = 0.65 * vmax * (0.08 + 0.92 * p)
        const reach = radius * Math.SQRT2
        const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, reach)
        gradient.addColorStop(0.5, `rgba(${accent}, 0)`)
        gradient.addColorStop(0.58, `rgba(${accent}, 0.07)`)
        gradient.addColorStop(0.62, `rgba(${accent}, 0.12)`)
        gradient.addColorStop(0.66, `rgba(${accent}, 0.07)`)
        gradient.addColorStop(0.72, `rgba(${accent}, 0)`)
        context.globalAlpha = ringOpacity(p)
        context.fillStyle = gradient
        context.beginPath()
        context.arc(cx, cy, radius, 0, Math.PI * 2)
        context.fill()
        context.globalAlpha = 1
      }
    }

    let frame = 0
    const start = performance.now()
    /** Draws the background as it is now. */
    const redraw = (): void => {
      if (reduced.matches) draw(0, false)
      else draw((performance.now() - start) / 1000, true)
    }
    const tick = (now: number): void => {
      draw((now - start) / 1000, true)
      frame = requestAnimationFrame(tick)
    }
    const run = (): void => {
      cancelAnimationFrame(frame)
      // With reduced motion the light stays where it is and no rings spread.
      if (reduced.matches) draw(0, false)
      else frame = requestAnimationFrame(tick)
    }
    run()

    // While the library's edge is dragged the canvas changes size every frame. Each change wipes it, and this runs
    // after the frame's drawing but before it is shown, so draw it again at once: otherwise blank or stretched frames
    // flash on screen.
    const sizes = new ResizeObserver(() => {
      if (resize()) redraw()
    })
    sizes.observe(canvas)
    // Follow a change of colour or theme.
    const colours = new MutationObserver(() => {
      readColours()
      redraw()
    })
    colours.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent', 'style'] })
    reduced.addEventListener('change', run)
    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
      colours.disconnect()
      reduced.removeEventListener('change', run)
    }
  }, [look])

  if (look !== 'ripple') return null
  return <canvas ref={canvasRef} className="ripple-rings" aria-hidden />
}
