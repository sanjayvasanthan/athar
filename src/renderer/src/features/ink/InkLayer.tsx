import type { InkElement, InkShape, InkStroke, InkText } from '@shared/types'
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { t } from '../../i18n'
import { useSettings } from '../../state/settings'
import type { InkController } from './controller'
import { drawCursor } from './cursor'
import { arrowHead, boundsOf, boxesIntersect, hitTest, newInkId, rescale, rubOut, strokePath, translate, unionBounds, type Box, type Point } from './geometry'

interface InkLayerProps {
  page: number
  elements: InkElement[]
  /** Page size in page units (CSS px at 100 %). */
  width: number
  height: number
  /** CSS scale between page units and this layer's own layout size (1 inside an already-scaled page). */
  scale: number
  /** Total on-screen magnification, used to keep handles a constant size. */
  zoom: number
  ctl: InkController
  /** When false the layer is display-only and lets pointer events through. */
  active: boolean
}

type Handle = 'nw' | 'ne' | 'sw' | 'se'

/** When a pen was last near or on a page. */
let penSeen = 0

type Gesture =
  | { kind: 'stroke'; points: [number, number, number][] }
  | { kind: 'shape'; start: Point; current: Point; constrain: boolean }
  | { kind: 'erase'; erased: Set<string> }
  /** The partial eraser: the page as it looks so far, and where the eraser last was. */
  | { kind: 'rub'; working: InkElement[]; last: Point; changed: boolean }
  | { kind: 'move'; start: Point; current: Point }
  | { kind: 'resize'; handle: Handle; origin: Box; current: Point }
  | { kind: 'marquee'; start: Point; current: Point }

const isDrawTool = (tool: string): tool is 'pen' | 'pencil' | 'highlighter' => tool === 'pen' || tool === 'pencil' || tool === 'highlighter'
const isShapeTool = (tool: string): tool is InkShape['shape'] => tool === 'rect' || tool === 'ellipse' || tool === 'line' || tool === 'arrow'

function resizedBox(origin: Box, handle: Handle, point: Point): Box {
  const right = origin.x + origin.w
  const bottom = origin.y + origin.h
  const x1 = handle.includes('w') ? Math.min(point.x, right - 6) : origin.x
  const x2 = handle.includes('e') ? Math.max(point.x, origin.x + 6) : right
  const y1 = handle.includes('n') ? Math.min(point.y, bottom - 6) : origin.y
  const y2 = handle.includes('s') ? Math.max(point.y, origin.y + 6) : bottom
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

function constrainShape(shape: InkShape['shape'], start: Point, current: Point): Point {
  const dx = current.x - start.x
  const dy = current.y - start.y
  if (shape === 'line' || shape === 'arrow') {
    // Snap to multiples of 45°.
    const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
    const length = Math.hypot(dx, dy)
    return { x: start.x + Math.cos(angle) * length, y: start.y + Math.sin(angle) * length }
  }
  const side = Math.max(Math.abs(dx), Math.abs(dy))
  return { x: start.x + Math.sign(dx || 1) * side, y: start.y + Math.sign(dy || 1) * side }
}

// ───────────────────────── Element rendering ─────────────────────────

const StrokeView = memo(function StrokeView({ stroke }: { stroke: InkStroke }) {
  const d = useMemo(() => strokePath(stroke), [stroke])
  return <path d={d} fill={stroke.color} opacity={stroke.opacity} style={stroke.tool === 'highlighter' ? { mixBlendMode: 'multiply' } : undefined} />
})

const ElementView = memo(function ElementView({ element }: { element: InkElement }): ReactNode {
  switch (element.type) {
    case 'stroke':
      return <StrokeView stroke={element} />
    case 'shape': {
      const common = { fill: 'none', stroke: element.color, strokeWidth: element.width, opacity: element.opacity, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
      const box = boundsOf(element)
      if (element.shape === 'rect') return <rect x={box.x} y={box.y} width={box.w} height={box.h} {...common} />
      if (element.shape === 'ellipse') return <ellipse cx={box.x + box.w / 2} cy={box.y + box.h / 2} rx={box.w / 2} ry={box.h / 2} {...common} />
      return (
        <g {...common}>
          <line x1={element.x1} y1={element.y1} x2={element.x2} y2={element.y2} />
          {element.shape === 'arrow' && <path d={arrowHead(element)} />}
        </g>
      )
    }
    case 'markup':
      return (
        <g>
          {element.rects.map((rect, index) =>
            element.markup === 'highlight' ? (
              <rect key={index} x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill={element.color} opacity={0.42} style={{ mixBlendMode: 'multiply' }} />
            ) : (
              <line
                key={index}
                x1={rect.x}
                x2={rect.x + rect.w}
                y1={element.markup === 'underline' ? rect.y + rect.h - 1 : rect.y + rect.h * 0.55}
                y2={element.markup === 'underline' ? rect.y + rect.h - 1 : rect.y + rect.h * 0.55}
                stroke={element.color}
                strokeWidth={Math.max(1, rect.h * 0.08)}
              />
            )
          )}
        </g>
      )
    case 'text':
      return null
  }
})

// ───────────────────────── Layer ─────────────────────────

export const InkLayer = memo(function InkLayer({ page, elements, width, height, scale, zoom, ctl, active }: InkLayerProps): ReactNode {
  const svgRef = useRef<SVGSVGElement>(null)
  const gesture = useRef<Gesture | null>(null)
  /** The pen, finger or mouse the gesture belongs to: any other that touches the page meanwhile is ignored. */
  const pointer = useRef<{ id: number; type: string } | null>(null)
  const frame = useRef(0)
  const [, redraw] = useState(0)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftText, setDraftText] = useState<InkText | null>(null)

  const drawing = useSettings((state) => state.settings.drawing)
  const selectedIds = ctl.selection?.page === page ? ctl.selection.ids : []
  const chrome = 1 / Math.max(0.2, zoom)

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const requestRedraw = (): void => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => redraw((n) => n + 1))
  }

  const toPage = (event: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current!.getBoundingClientRect()
    return { x: ((event.clientX - rect.left) / rect.width) * width, y: ((event.clientY - rect.top) / rect.height) * height }
  }

  // Elements as they should currently be drawn, including any in-progress move, resize or erase.
  const g = gesture.current
  let shown = elements
  if (g?.kind === 'erase' && g.erased.size) shown = elements.filter((element) => !g.erased.has(element.id))
  else if (g?.kind === 'rub') shown = g.working
  const selected = shown.filter((element) => selectedIds.includes(element.id))
  const baseBox = unionBounds(selected)
  if (g?.kind === 'move' && selected.length) {
    const dx = g.current.x - g.start.x
    const dy = g.current.y - g.start.y
    shown = shown.map((element) => (selectedIds.includes(element.id) ? translate(element, dx, dy) : element))
  } else if (g?.kind === 'resize' && selected.length) {
    const target = resizedBox(g.origin, g.handle, g.current)
    shown = shown.map((element) => (selectedIds.includes(element.id) ? rescale(element, g.origin, target) : element))
  }
  const selectionBox = selectedIds.length ? unionBounds(shown.filter((element) => selectedIds.includes(element.id))) : null

  const handleAt = (point: Point): Handle | null => {
    if (!baseBox) return null
    const reach = 9 * chrome
    const corners: [Handle, number, number][] = [
      ['nw', baseBox.x, baseBox.y],
      ['ne', baseBox.x + baseBox.w, baseBox.y],
      ['sw', baseBox.x, baseBox.y + baseBox.h],
      ['se', baseBox.x + baseBox.w, baseBox.y + baseBox.h]
    ]
    return corners.find(([, x, y]) => Math.abs(point.x - x) <= reach && Math.abs(point.y - y) <= reach)?.[0] ?? null
  }

  const topElementAt = (point: Point): InkElement | undefined => {
    for (let i = elements.length - 1; i >= 0; i--) if (hitTest(elements[i], point, 5 * chrome)) return elements[i]
    return undefined
  }

  /** Rub out along the path from the eraser's last spot to `to`, in steps small enough to leave no gaps. */
  const rubTo = (current: Extract<Gesture, { kind: 'rub' }>, to: Point): void => {
    const radius = ctl.style.width / 2
    const distance = Math.hypot(to.x - current.last.x, to.y - current.last.y)
    const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius * 0.5)))
    for (let i = 1; i <= steps; i++) {
      const point = { x: current.last.x + ((to.x - current.last.x) * i) / steps, y: current.last.y + ((to.y - current.last.y) * i) / steps }
      const next = rubOut(current.working, point, radius)
      if (next) {
        current.working = next
        current.changed = true
      }
    }
    current.last = to
  }

  const finishText = (element: InkText, value: string, measuredHeight: number): void => {
    setEditingId(null)
    setDraftText(null)
    const text = value.replace(/\s+$/, '')
    const exists = elements.some((candidate) => candidate.id === element.id)
    if (!text) {
      if (exists) ctl.commit(page, elements.filter((candidate) => candidate.id !== element.id))
      return
    }
    const updated: InkText = { ...element, text, h: measuredHeight }
    if (exists) {
      if (updated.text !== element.text || Math.abs(updated.h - element.h) > 1) {
        ctl.commit(page, elements.map((candidate) => (candidate.id === element.id ? updated : candidate)))
      }
    } else {
      ctl.commit(page, [...elements, updated])
    }
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!active || event.button !== 0) return
    if (event.pointerType === 'touch' && !ctl.fingerDraws) return
    if ((event.target as HTMLElement).closest('.ink-text-edit')) return
    if (event.pointerType === 'pen') penSeen = Date.now()
    if (gesture.current && pointer.current) {
      // A hand resting on the page while writing: not for drawing. But a pen that follows it takes over.
      if (event.pointerType !== 'pen' || pointer.current.type !== 'touch') {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      gesture.current = null
    }
    // The side of the hand often touches the screen just before or after the pen does.
    if (event.pointerType === 'touch' && Date.now() - penSeen < 700) {
      event.preventDefault()
      return
    }
    event.preventDefault()
    event.stopPropagation()
    const point = toPage(event)
    const tool = ctl.tool

    if (tool === 'text') {
      const hit = topElementAt(point)
      if (hit?.type === 'text') {
        setEditingId(hit.id)
        return
      }
      const fresh: InkText = { id: newInkId(), type: 'text', x: point.x, y: point.y - ctl.style.width * 0.7, w: Math.min(260, width - point.x - 8), h: 0, text: '', color: ctl.style.color, fontSize: ctl.style.width }
      setDraftText(fresh)
      setEditingId(fresh.id)
      return
    }

    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = { id: event.pointerId, type: event.pointerType }
    if (isDrawTool(tool)) {
      gesture.current = { kind: 'stroke', points: [[point.x, point.y, event.pressure || 0.5]] }
    } else if (isShapeTool(tool)) {
      gesture.current = { kind: 'shape', start: point, current: point, constrain: event.shiftKey }
    } else if (tool === 'rubber') {
      const rub: Gesture = { kind: 'rub', working: elements, last: point, changed: false }
      const next = rubOut(elements, point, ctl.style.width / 2)
      if (next) {
        rub.working = next
        rub.changed = true
      }
      gesture.current = rub
    } else if (tool === 'eraser') {
      const erased = new Set<string>()
      for (const element of elements) if (hitTest(element, point, ctl.style.width / 2)) erased.add(element.id)
      gesture.current = { kind: 'erase', erased }
    } else if (tool === 'select') {
      const handle = handleAt(point)
      const movable = selected.some((element) => element.type !== 'markup')
      if (handle && baseBox && movable) {
        gesture.current = { kind: 'resize', handle, origin: baseBox, current: point }
      } else if (baseBox && movable && point.x >= baseBox.x && point.x <= baseBox.x + baseBox.w && point.y >= baseBox.y && point.y <= baseBox.y + baseBox.h) {
        gesture.current = { kind: 'move', start: point, current: point }
      } else {
        const hit = topElementAt(point)
        if (hit) {
          const ids = event.shiftKey ? [...new Set([...selectedIds, hit.id])] : [hit.id]
          ctl.setSelection({ page, ids })
          gesture.current = hit.type === 'markup' ? null : { kind: 'move', start: point, current: point }
        } else {
          ctl.setSelection(null)
          gesture.current = { kind: 'marquee', start: point, current: point }
        }
      }
    }
    requestRedraw()
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.pointerType === 'pen') penSeen = Date.now()
    const current = gesture.current
    if (!current || pointer.current?.id !== event.pointerId) return
    const native = event.nativeEvent
    if (current.kind === 'stroke') {
      const samples = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []
      for (const sample of samples.length ? samples : [native]) {
        const point = toPage(sample)
        const last = current.points[current.points.length - 1]
        if (Math.hypot(point.x - last[0], point.y - last[1]) < 0.35) continue
        current.points.push([point.x, point.y, sample.pressure || 0.5])
      }
    } else if (current.kind === 'erase') {
      const point = toPage(event)
      for (const element of elements) {
        if (!current.erased.has(element.id) && hitTest(element, point, ctl.style.width / 2)) current.erased.add(element.id)
      }
    } else if (current.kind === 'rub') {
      const samples = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []
      for (const sample of samples.length ? samples : [native]) rubTo(current, toPage(sample))
    } else if (current.kind === 'shape') {
      current.current = toPage(event)
      current.constrain = event.shiftKey
    } else {
      current.current = toPage(event)
    }
    requestRedraw()
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = gesture.current
    if (!current || pointer.current?.id !== event.pointerId) return
    gesture.current = null
    pointer.current = null
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // Capture may already be gone.
    }
    const tool = ctl.tool
    if (current.kind === 'stroke' && isDrawTool(tool)) {
      const stroke: InkStroke = { id: newInkId(), type: 'stroke', tool, color: ctl.style.color, width: ctl.style.width, opacity: ctl.style.opacity, points: current.points }
      ctl.commit(page, [...elements, stroke])
    } else if (current.kind === 'shape' && isShapeTool(tool)) {
      const end = current.constrain ? constrainShape(tool, current.start, current.current) : current.current
      if (Math.hypot(end.x - current.start.x, end.y - current.start.y) > 3) {
        const shape: InkShape = { id: newInkId(), type: 'shape', shape: tool, color: ctl.style.color, width: ctl.style.width, opacity: ctl.style.opacity, x1: current.start.x, y1: current.start.y, x2: end.x, y2: end.y }
        ctl.commit(page, [...elements, shape])
      }
    } else if (current.kind === 'rub') {
      if (current.changed) ctl.commit(page, current.working)
    } else if (current.kind === 'erase') {
      if (current.erased.size) ctl.commit(page, elements.filter((element) => !current.erased.has(element.id)))
    } else if (current.kind === 'move') {
      const dx = current.current.x - current.start.x
      const dy = current.current.y - current.start.y
      if (Math.hypot(dx, dy) > 0.5) ctl.commit(page, elements.map((element) => (selectedIds.includes(element.id) ? translate(element, dx, dy) : element)))
    } else if (current.kind === 'resize') {
      const target = resizedBox(current.origin, current.handle, current.current)
      ctl.commit(page, elements.map((element) => (selectedIds.includes(element.id) ? rescale(element, current.origin, target) : element)))
    } else if (current.kind === 'marquee') {
      const box: Box = {
        x: Math.min(current.start.x, current.current.x),
        y: Math.min(current.start.y, current.current.y),
        w: Math.abs(current.current.x - current.start.x),
        h: Math.abs(current.current.y - current.start.y)
      }
      const ids = box.w > 2 || box.h > 2 ? elements.filter((element) => boxesIntersect(boundsOf(element), box)).map((element) => element.id) : []
      ctl.setSelection(ids.length ? { page, ids } : null)
    }
    requestRedraw()
  }

  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>): void => {
    if (!active || ctl.tool !== 'select') return
    const hit = topElementAt(toPage(event))
    if (hit?.type === 'text') setEditingId(hit.id)
  }

  // In-progress drawing
  let draft: ReactNode = null
  if (g?.kind === 'stroke' && isDrawTool(ctl.tool)) {
    draft = <StrokeView stroke={{ id: 'draft', type: 'stroke', tool: ctl.tool, color: ctl.style.color, width: ctl.style.width, opacity: ctl.style.opacity, points: [...g.points] }} />
  } else if (g?.kind === 'shape' && isShapeTool(ctl.tool)) {
    const end = g.constrain ? constrainShape(ctl.tool, g.start, g.current) : g.current
    draft = <ElementView element={{ id: 'draft', type: 'shape', shape: ctl.tool, color: ctl.style.color, width: ctl.style.width, opacity: ctl.style.opacity, x1: g.start.x, y1: g.start.y, x2: end.x, y2: end.y }} />
  }

  const texts = shown.filter((element): element is InkText => element.type === 'text')
  const editing = draftText && editingId === draftText.id ? draftText : texts.find((element) => element.id === editingId)
  // Pointer shape from Settings → Drawing (a dot by default); the eraser shows its real size.
  const cursor = !active ? undefined : drawCursor(drawing.cursor, drawing.cursorSize, ctl.style.color, ctl.style.width, ctl.tool, zoom)
  const hasContent = shown.length > 0 || draft !== null || editing !== undefined

  if (!active && !hasContent) return null

  return (
    <div
      className={`ink-layer ${active ? 'active' : ''}`}
      style={{ cursor, touchAction: active && ctl.fingerDraws ? 'none' : 'auto' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
    >
      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} width="100%" height="100%" preserveAspectRatio="none">
        {shown.map((element) => (
          <ElementView key={element.id} element={element} />
        ))}
        {draft}
        {selectionBox && active && (
          <g className="ink-selection">
            <rect x={selectionBox.x - 3 * chrome} y={selectionBox.y - 3 * chrome} width={selectionBox.w + 6 * chrome} height={selectionBox.h + 6 * chrome} style={{ fill: 'rgba(var(--accent-rgb), 0.08)', stroke: 'var(--accent-strong)' }} strokeWidth={1.2 * chrome} strokeDasharray={`${5 * chrome} ${3 * chrome}`} />
            {selected.some((element) => element.type !== 'markup') &&
              [
                [selectionBox.x, selectionBox.y],
                [selectionBox.x + selectionBox.w, selectionBox.y],
                [selectionBox.x, selectionBox.y + selectionBox.h],
                [selectionBox.x + selectionBox.w, selectionBox.y + selectionBox.h]
              ].map(([x, y], index) => <rect key={index} x={x - 4.5 * chrome} y={y - 4.5 * chrome} width={9 * chrome} height={9 * chrome} rx={2 * chrome} fill="#ffffff" strokeWidth={1.4 * chrome} style={{ stroke: 'var(--accent-strong)', cursor: index === 0 || index === 3 ? 'nwse-resize' : 'nesw-resize' }} />)}
          </g>
        )}
        {g?.kind === 'marquee' && (
          <rect x={Math.min(g.start.x, g.current.x)} y={Math.min(g.start.y, g.current.y)} width={Math.abs(g.current.x - g.start.x)} height={Math.abs(g.current.y - g.start.y)} style={{ fill: 'rgba(var(--accent-rgb), 0.12)', stroke: 'var(--accent-strong)' }} strokeWidth={chrome} />
        )}
      </svg>
      {(texts.length > 0 || editing) && (
        <div className="ink-text-layer" style={{ width, height, transform: scale === 1 ? undefined : `scale(${scale})` }}>
          {texts
            .filter((element) => element.id !== editingId)
            .map((element) => (
              <div key={element.id} className="ink-text" dir="auto" style={{ left: element.x, top: element.y, width: element.w, color: element.color, fontSize: element.fontSize }}>
                {element.text}
              </div>
            ))}
          {editing && <TextEditor key={editing.id} element={editing} onDone={(value, measured) => finishText(editing, value, measured)} />}
        </div>
      )}
    </div>
  )
})

function TextEditor({ element, onDone }: { element: InkText; onDone: (value: string, height: number) => void }): ReactNode {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [value, setValue] = useState(element.text)
  const fit = (): void => {
    const area = ref.current
    if (!area) return
    area.style.height = 'auto'
    area.style.height = `${area.scrollHeight}px`
  }
  useEffect(() => {
    fit()
    ref.current?.focus()
    ref.current?.setSelectionRange(value.length, value.length)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <textarea
      ref={ref}
      className="ink-text ink-text-edit"
      dir="auto"
      placeholder={t('Type a note…')}
      value={value}
      style={{ left: element.x, top: element.y, width: element.w, color: element.color, fontSize: element.fontSize }}
      onChange={(event) => {
        setValue(event.target.value)
        fit()
      }}
      onBlur={() => onDone(value, ref.current?.scrollHeight ?? element.fontSize * 1.5)}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape') ref.current?.blur()
      }}
    />
  )
}
