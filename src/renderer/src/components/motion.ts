import { useCallback, useRef } from 'react'

/**
 * Leaving animations. React takes an element out of the page the moment it is no longer rendered, so nothing can
 * animate it away. Instead, just before it goes, a still copy of it is left in its place and that copy fades, slides
 * or folds away, then removes itself. The copy cannot be clicked, focused or read by a screen reader.
 */

export type Leave =
  /** Fades where it is. */
  | 'fade'
  /** Fades while rising a little: menus and bars that dropped in from above. */
  | 'lift'
  /** Fades while sinking a little: bars that rose in from below. */
  | 'sink'
  /** Slides back towards the start side (left, or right in a right-to-left interface). */
  | 'slide-start'
  /** Slides away towards the end side (right, or left in a right-to-left interface). */
  | 'slide-end'
  /** Shrinks away: small icons. */
  | 'pop'
  /** Folds its height away so what is below it moves up smoothly (only with place 'flow'). */
  | 'fold'

export interface LeaveOptions {
  how: Leave
  /** Milliseconds. */
  duration?: number
  /**
   * Where the copy is left:
   * - 'flow': exactly where the element was, still taking up its space (it is folded away with 'fold');
   * - 'over': in the same place, but on top of the layout, which closes up behind it at once;
   * - 'screen': at the same place on screen, above everything (for an element whose container goes with it).
   */
  place?: 'flow' | 'over' | 'screen'
  /** Asked as the element goes: return false to let it go without an animation. */
  when?: () => boolean
}

const EASE = 'cubic-bezier(0.4, 0, 0.2, 1)'
/** At most this many copies at once (closing a folder of hundreds of notes animates the first of them only). */
const MOST = 60
let live = 0

export function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('print-mode')
}

/** Copies what canvases show (cloning a canvas copies only its size, not its picture). */
function copyCanvases(from: Element, to: Element): void {
  const sources = from.querySelectorAll('canvas')
  if (!sources.length) return
  const targets = to.querySelectorAll('canvas')
  sources.forEach((source, index) => {
    const target = targets[index]
    if (!target || !source.width || !source.height) return
    try {
      target.width = source.width
      target.height = source.height
      target.getContext('2d')?.drawImage(source, 0, 0)
    } catch {
      // A canvas that cannot be read is left blank in the copy.
    }
  })
}

/** Makes the copy inert, and strips what would make it be mistaken for the real thing. */
function quieten(copy: Element): void {
  copy.setAttribute('data-leaving', '')
  copy.setAttribute('aria-hidden', 'true')
  copy.setAttribute('inert', '')
  for (const element of [copy, ...copy.querySelectorAll('[id], [data-flip], [data-tree-id], [role], [contenteditable]')]) {
    element.removeAttribute('id')
    element.removeAttribute('data-flip')
    element.removeAttribute('data-tree-id')
    element.removeAttribute('role')
    element.removeAttribute('contenteditable')
  }
  ;(copy as HTMLElement).style.pointerEvents = 'none'
}

function frames(how: Leave, element: Element, rtl: boolean): Keyframe[] {
  switch (how) {
    case 'fade':
      return [{ opacity: 1 }, { opacity: 0 }]
    case 'lift':
      return [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'translateY(-5px)' }
      ]
    case 'sink':
      return [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'translateY(6px)' }
      ]
    case 'slide-start':
      return [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: `translateX(${rtl ? 16 : -16}px)` }
      ]
    case 'slide-end':
      return [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: `translateX(${rtl ? -16 : 16}px)` }
      ]
    case 'pop':
      return [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'scale(0.3)' }
      ]
    case 'fold': {
      const style = getComputedStyle(element)
      return [
        {
          height: `${(element as HTMLElement).offsetHeight}px`,
          paddingTop: style.paddingTop,
          paddingBottom: style.paddingBottom,
          marginTop: style.marginTop,
          marginBottom: style.marginBottom,
          opacity: 1
        },
        { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', marginBottom: '0px', opacity: 0 }
      ]
    }
  }
}

/** Leaves an animated copy of `element` behind. Call it while the element is still in the page, as it is removed. */
export function leaveBehind(element: Element | null, options: LeaveOptions): void {
  if (!element || !element.isConnected || reducedMotion()) return
  // Already inside something that is animating away (a closing document or dialog, or another copy).
  if (element.closest('.panel-closing, .dialog-slot.closing, [data-leaving]')) return
  if (options.when && !options.when()) return
  const rect = element.getBoundingClientRect()
  if (!rect.width && !rect.height) return
  if (live >= MOST) return
  // Off screen (a row scrolled out of sight): nothing to see go.
  if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) return
  const rtl = getComputedStyle(element).direction === 'rtl'
  const keyframes = frames(options.how, element, rtl)
  const copy = element.cloneNode(true) as HTMLElement
  copyCanvases(element, copy)
  quieten(copy)
  const place = options.place ?? 'flow'
  if (options.how === 'fold') copy.style.overflow = 'hidden'

  // The copy goes in beside the element now; React takes the element out straight after, before the window is
  // next drawn, so the two are never seen together. (Put in now, rows that go together keep their order.)
  if (place === 'screen') {
    Object.assign(copy.style, {
      position: 'fixed',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      margin: '0',
      transform: 'none',
      boxSizing: 'border-box',
      zIndex: '900'
    })
    document.body.appendChild(copy)
  } else {
    element.before(copy)
    if (place === 'over') {
      Object.assign(copy.style, {
        position: 'absolute',
        left: '0px',
        top: '0px',
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        margin: '0',
        boxSizing: 'border-box',
        zIndex: '30'
      })
      // Wherever 0, 0 turned out to be, move it onto the spot the element was.
      const at = copy.getBoundingClientRect()
      copy.style.left = `${rect.left - at.left}px`
      copy.style.top = `${rect.top - at.top}px`
    }
  }
  const duration = options.duration ?? 180
  const animation = copy.animate(keyframes, { duration, easing: EASE, fill: 'forwards' })
  live++
  let removed = false
  const remove = (): void => {
    if (removed) return
    removed = true
    live--
    copy.remove()
  }
  animation.onfinish = remove
  animation.oncancel = remove
  setTimeout(remove, duration + 200)
}

/**
 * A ref for an element that should animate away when it is removed. React calls a ref with null just before it
 * takes the element out of the page, which is the moment to leave the copy.
 */
export function useLeaveRef<T extends Element>(options: LeaveOptions): (element: T | null) => void {
  const latest = useRef(options)
  latest.current = options
  const current = useRef<T | null>(null)
  return useCallback((element: T | null) => {
    if (element) current.current = element
    else {
      leaveBehind(current.current, latest.current)
      current.current = null
    }
  }, [])
}

/** Unfolds an element's height as it arrives, so what is below it moves down smoothly instead of jumping. */
export function unfold(element: HTMLElement | null, duration = 200): void {
  if (!element || reducedMotion()) return
  const style = getComputedStyle(element)
  const height = element.offsetHeight
  if (!height) return
  element.animate(
    [
      { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0, overflow: 'hidden' },
      { height: `${height}px`, paddingTop: style.paddingTop, paddingBottom: style.paddingBottom, opacity: 1, overflow: 'hidden' }
    ],
    { duration, easing: EASE }
  )
}

/** Combines refs (for an element that needs more than one). */
export function mergeRefs<T>(...refs: (((value: T | null) => void) | { current: T | null } | null | undefined)[]): (value: T | null) => void {
  return (value) => {
    for (const ref of refs) {
      if (typeof ref === 'function') ref(value)
      else if (ref) ref.current = value
    }
  }
}

/**
 * Eases a change of zoom: the content is redrawn at its new size at once, then shown starting from its old size and
 * growing or shrinking into place around the middle of the view.
 */
export function easeZoom(content: HTMLElement | null, viewport: HTMLElement | null, from: number, to: number): void {
  if (!content || !viewport || reducedMotion() || !from || !to || Math.abs(from - to) < 0.001) return
  const box = content.getBoundingClientRect()
  const view = viewport.getBoundingClientRect()
  const x = view.left + view.width / 2 - box.left
  const y = view.top + view.height / 2 - box.top
  const ratio = from / to
  content.animate([{ transform: `scale(${ratio})`, transformOrigin: `${x}px ${y}px` }, { transform: 'none', transformOrigin: `${x}px ${y}px` }], {
    duration: 220,
    easing: EASE
  })
}
