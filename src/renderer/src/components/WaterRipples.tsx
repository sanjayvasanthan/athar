import { useEffect, useRef, type ReactNode } from 'react'
import { useSettings } from '../state/settings'

/** Clicks here never ripple: the pages being read or written, and places where text is typed or selected. */
const STILL = '.page-stack, .pdf-page, .note-content, input, textarea, select, [contenteditable="true"], .ink-layer, .ink-text-layer, .sidebar-resizer, .dv-sash'
const MOST = 6

/**
 * The Water look: a click sends a faint ring out from where it landed, like touching the surface of a pool.
 * The rings are blended into what is under them (darkening light surfaces, lightening dark ones), so text and
 * icons stay as they are and the ripple reads as passing beneath them.
 */
export function WaterRipples(): ReactNode {
  const look = useSettings((state) => state.settings.look)
  const layer = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (look !== 'water') return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onDown = (event: PointerEvent): void => {
      const host = layer.current
      if (!host || event.button !== 0 || reduced.matches) return
      const target = event.target instanceof Element ? event.target : null
      if (!target || target.closest(STILL)) return
      const ripple = document.createElement('span')
      ripple.className = target.closest('.onboarding, .welcome-pane') ? 'water-ripple wide' : 'water-ripple'
      ripple.style.left = `${event.clientX}px`
      ripple.style.top = `${event.clientY}px`
      // Keep the rings off the pages being read or written: cut the visible pages out of the layer.
      const pages = [...document.querySelectorAll('.page-sheet, .pdf-page')]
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

  if (look !== 'water') return null
  return <div ref={layer} className="water-ripples" aria-hidden />
}
