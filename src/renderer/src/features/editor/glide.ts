import type { EditorView } from '@tiptap/pm/view'
import { reducedMotion } from '../../components/motion'

/**
 * Glides the note to a place in it instead of jumping there (ProseMirror's own scrolling into view is instant).
 * 'center' leaves the page where it is when the place is already comfortably in view, the way a search moving to
 * the next match does in Google Docs.
 */
export function glideTo(view: EditorView, pos: number, block: 'center' | 'start' = 'center'): void {
  if (view.isDestroyed) return
  const scroller = view.dom.closest('.note-scroll') as HTMLElement | null
  if (!scroller) {
    view.dispatch(view.state.tr.scrollIntoView())
    return
  }
  let coords: { top: number; bottom: number }
  try {
    coords = view.coordsAtPos(Math.max(0, Math.min(pos, view.state.doc.content.size)))
  } catch {
    return
  }
  const box = scroller.getBoundingClientRect()
  const margin = 48
  if (block === 'center' && coords.top >= box.top + margin && coords.bottom <= box.bottom - margin) return
  const offset = block === 'center' ? box.height / 2 - (coords.bottom - coords.top) / 2 : 24
  scroller.scrollTo({ top: scroller.scrollTop + coords.top - box.top - offset, behavior: reducedMotion() ? 'auto' : 'smooth' })
}
