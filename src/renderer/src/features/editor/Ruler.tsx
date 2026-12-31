import type { Editor } from '@tiptap/core'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../../i18n'
import { useEditorTick } from './Toolbar'

const PX_PER_INCH = 96
const PT_TO_PX = 96 / 72

interface RulerProps {
  editor: Editor
  /** Page width and margins in CSS px at 100 %. */
  width: number
  marginLeft: number
  marginRight: number
  zoom: number
  scrollRef: React.RefObject<HTMLDivElement>
  onMargins: (left: number, right: number) => void
  disabled?: boolean
}

type Drag = { kind: 'marginLeft' | 'marginRight' | 'indent' | 'firstLine' | 'rightIndent'; startX: number; startValue: number; extra?: number } | null

/**
 * The horizontal ruler above the pages, working as in Google Docs: the grey areas are the margins (drag their
 * edges to change them), and the markers show the current paragraph's left indent (triangle), first-line
 * indent (bar) and right indent. While something is dragged, a line runs down the page where it will land and
 * a label shows its value; everything snaps to eighths of an inch, Escape puts it back, and Ctrl+Z undoes a
 * change once it is made (pageHistory.ts).
 */
export function Ruler({ editor, width, marginLeft, marginRight, zoom, scrollRef, onMargins, disabled }: RulerProps): ReactNode {
  useEditorTick(editor)
  const t = useT()
  const [offset, setOffset] = useState(0)
  const [drag, setDrag] = useState<Drag>(null)
  const [preview, setPreview] = useState<{ marginLeft?: number; marginRight?: number; indent?: number; firstLine?: number; rightIndent?: number }>({})
  const latest = useRef({ marginLeft, marginRight })
  latest.current = { marginLeft, marginRight }

  // Keep the ruler lined up with the page as the view scrolls, resizes or zooms.
  // (A plain effect: it must run after the page's scroll area has been mounted.)
  const rulerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const scroller = scrollRef.current
    const ruler = rulerRef.current
    if (!scroller || !ruler) return
    let frame = 0
    const update = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const page = scroller.querySelector('.note-zoom')
        if (page) setOffset(page.getBoundingClientRect().left - ruler.getBoundingClientRect().left)
      })
    }
    update()
    scroller.addEventListener('scroll', update)
    const observer = new ResizeObserver(update)
    observer.observe(scroller)
    observer.observe(ruler)
    return () => {
      cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [scrollRef, width, zoom])

  const attrs = editor.isActive('heading') ? editor.getAttributes('heading') : editor.getAttributes('paragraph')
  const indent = (preview.indent ?? (Number(attrs.indent) || 0)) * PT_TO_PX
  const firstLine = (preview.firstLine ?? (Number(attrs.firstLine) || 0)) * PT_TO_PX
  const rightIndent = (preview.rightIndent ?? (Number(attrs.rightIndent) || 0)) * PT_TO_PX
  const left = preview.marginLeft ?? marginLeft
  const right = preview.marginRight ?? marginRight

  // A right-to-left paragraph indents from the right edge.
  let rtl = false
  try {
    const dom = editor.view.domAtPos(editor.state.selection.from).node
    const element = (dom.nodeType === 1 ? dom : dom.parentElement) as HTMLElement | null
    rtl = !!element && getComputedStyle(element).direction === 'rtl'
  } catch {
    // Selection outside the document (e.g. during a reload).
  }
  const startEdge = (value: number): number => (rtl ? width - right - value : left + value)
  const endEdge = (value: number): number => (rtl ? left + value : width - right - value)
  const contentWidth = width - left - right

  useEffect(() => {
    if (!drag) return
    const onMove = (event: PointerEvent): void => {
      const delta = (event.clientX - drag.startX) / zoom
      const signed = rtl && (drag.kind === 'indent' || drag.kind === 'firstLine') ? -delta : rtl && drag.kind === 'rightIndent' ? delta : drag.kind === 'rightIndent' ? -delta : delta
      const snap = (value: number): number => Math.round(value / (PX_PER_INCH / 8)) * (PX_PER_INCH / 8)
      if (drag.kind === 'marginLeft') setPreview({ marginLeft: Math.max(0, Math.min(width - latest.current.marginRight - 72, snap(drag.startValue + delta))) })
      else if (drag.kind === 'marginRight') setPreview({ marginRight: Math.max(0, Math.min(width - latest.current.marginLeft - 72, snap(drag.startValue - delta))) })
      else if (drag.kind === 'indent') {
        // Moving the left-indent triangle moves the first line with it, as in Docs.
        setPreview({ indent: Math.max(0, Math.min(contentWidth - rightIndent - 36, snap(drag.startValue + signed))) / PT_TO_PX, firstLine: (drag.extra ?? 0) / PT_TO_PX })
      } else if (drag.kind === 'firstLine') setPreview({ firstLine: snap(drag.startValue + signed) / PT_TO_PX })
      else setPreview({ rightIndent: Math.max(0, Math.min(contentWidth - indent - 36, snap(drag.startValue + signed))) / PT_TO_PX })
    }
    const onUp = (): void => {
      setDrag(null)
      setPreview((current) => {
        if (current.marginLeft !== undefined || current.marginRight !== undefined) onMargins(current.marginLeft ?? latest.current.marginLeft, current.marginRight ?? latest.current.marginRight)
        else if (current.indent !== undefined || current.firstLine !== undefined || current.rightIndent !== undefined) {
          editor.chain().focus().setIndent({ left: current.indent, firstLine: current.firstLine, right: current.rightIndent }).run()
        }
        return {}
      })
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setDrag(null)
      setPreview({})
    }
    window.addEventListener('pointermove', onMove)
    // Taken away by the system (another window coming to the front, a touch turned into a scroll): put it back.
    const onCancel = (): void => {
      setDrag(null)
      setPreview({})
    }
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('blur', onCancel)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', onCancel)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [drag, zoom, width, rtl, editor, onMargins])

  const start = (kind: NonNullable<Drag>['kind'], value: number, extra?: number) => (event: React.PointerEvent): void => {
    if (disabled || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    setDrag({ kind, startX: event.clientX, startValue: value, extra })
  }

  // Ticks every eighth of an inch, numbered every inch from the left margin.
  const ticks: ReactNode[] = []
  const eighth = PX_PER_INCH / 8
  for (let x = left % eighth; x <= width; x += eighth) {
    const fromMargin = Math.round((x - left) / eighth)
    const whole = fromMargin % 8 === 0
    const half = fromMargin % 4 === 0
    ticks.push(
      whole && fromMargin !== 0 ? (
        <span key={x} className="ruler-num" style={{ left: x * zoom }}>
          {Math.abs(fromMargin / 8)}
        </span>
      ) : (
        <span key={x} className={`ruler-tick ${half ? 'half' : ''}`} style={{ left: x * zoom }} />
      )
    )
  }

  return (
    <div ref={rulerRef} className={`ruler ${disabled ? 'disabled' : ''} ${drag ? 'dragging' : ''}`}>
      <div className="ruler-page" style={{ transform: `translateX(${offset}px)`, width: width * zoom }}>
        <div className="ruler-margin" style={{ left: 0, width: left * zoom }} />
        <div className="ruler-margin" style={{ right: 0, width: right * zoom }} />
        {ticks}
        <div className="ruler-handle margin" style={{ left: left * zoom }} onPointerDown={start('marginLeft', left)} title={t('Left margin')} />
        <div className="ruler-handle margin right" style={{ left: (width - right) * zoom }} onPointerDown={start('marginRight', right)} title={t('Right margin')} />
        <div className="ruler-marker first-line" style={{ left: startEdge(indent + firstLine) * zoom }} onPointerDown={start('firstLine', firstLine)} title={t('First line indent')} />
        <div className="ruler-marker indent" style={{ left: startEdge(indent) * zoom }} onPointerDown={start('indent', indent, firstLine)} title={t('Left indent')} />
        <div className="ruler-marker indent" style={{ left: endEdge(rightIndent) * zoom }} onPointerDown={start('rightIndent', rightIndent)} title={t('Right indent')} />
      </div>
      {drag && <RulerGuide ruler={rulerRef.current} scroller={scrollRef.current} x={offset + guideX() * zoom} label={guideLabel()} />}
    </div>
  )

  /** Where the thing being dragged is, across the page at 100 %. */
  function guideX(): number {
    switch (drag?.kind) {
      case 'marginLeft':
        return left
      case 'marginRight':
        return width - right
      case 'firstLine':
        return startEdge(indent + firstLine)
      case 'indent':
        return startEdge(indent)
      default:
        return endEdge(rightIndent)
    }
  }

  /** "Left margin: 1.00", as Google Docs labels it. */
  function guideLabel(): string {
    const inches = (px: number): string => (px / PX_PER_INCH).toFixed(2)
    switch (drag?.kind) {
      case 'marginLeft':
        return `${t('Left margin')}: ${inches(left)}`
      case 'marginRight':
        return `${t('Right margin')}: ${inches(right)}`
      case 'firstLine':
        return `${t('First line indent')}: ${inches(firstLine)}`
      case 'indent':
        return `${t('Left indent')}: ${inches(indent)}`
      default:
        return `${t('Right indent')}: ${inches(rightIndent)}`
    }
  }
}

/**
 * While a margin or indent is dragged: a line down the visible page where it will land, and its value in a
 * small label under the ruler. Drawn over the whole window, so the ruler's own edges do not cut them off.
 */
function RulerGuide({ ruler, scroller, x, label }: { ruler: HTMLElement | null; scroller: HTMLElement | null; x: number; label: string }): ReactNode {
  if (!ruler || !scroller) return null
  const rulerBox = ruler.getBoundingClientRect()
  const scrollBox = scroller.getBoundingClientRect()
  const left = rulerBox.left + x
  return createPortal(
    <>
      <div className="ruler-guide-line" style={{ left, top: rulerBox.bottom, height: Math.max(0, scrollBox.bottom - rulerBox.bottom) }} />
      <div className="ruler-guide-label" style={{ left, top: rulerBox.bottom + 6 }}>
        {label}
      </div>
    </>,
    document.body
  )
}
