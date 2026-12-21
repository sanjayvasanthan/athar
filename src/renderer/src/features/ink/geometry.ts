import type { InkElement, InkShape, InkStroke } from '@shared/types'
import { getStroke } from 'perfect-freehand'

export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export type Point = { x: number; y: number }

// ───────────────────────── Paths ─────────────────────────

const average = (a: number, b: number): number => (a + b) / 2

function outlineToPath(points: number[][]): string {
  if (points.length < 3) return ''
  let d = `M${points[0][0].toFixed(2)},${points[0][1].toFixed(2)} Q`
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i]
    const [x1, y1] = points[(i + 1) % points.length]
    d += `${x0.toFixed(2)},${y0.toFixed(2)} ${average(x0, x1).toFixed(2)},${average(y0, y1).toFixed(2)} `
  }
  return `${d}Z`
}

/**
 * Filled outline of a freehand stroke. Pen strokes vary in width with stylus
 * pressure (simulated from speed for a mouse); pencil is thinner and more even;
 * the highlighter is a flat, constant-width band.
 */
export function strokeOptions(stroke: InkStroke): { size: number; thinning: number; smoothing: number; streamline: number; simulatePressure: boolean; last: true } {
  const realPressure = stroke.points.some((point) => point[2] !== 0.5)
  const options = stroke.even
    ? { size: stroke.width, thinning: 0, smoothing: 0.5, streamline: 0, simulatePressure: false }
    : stroke.tool === 'highlighter'
      ? { size: stroke.width, thinning: 0, smoothing: 0.5, streamline: 0.45, simulatePressure: false }
      : stroke.tool === 'pencil'
        ? { size: stroke.width, thinning: 0.25, smoothing: 0.4, streamline: 0.35, simulatePressure: !realPressure }
        : { size: stroke.width, thinning: 0.55, smoothing: 0.5, streamline: 0.5, simulatePressure: !realPressure }
  return { ...options, last: true }
}

export function strokePath(stroke: InkStroke): string {
  return outlineToPath(getStroke(stroke.points, strokeOptions(stroke)))
}

export function arrowHead(shape: InkShape): string {
  const angle = Math.atan2(shape.y2 - shape.y1, shape.x2 - shape.x1)
  const size = Math.max(9, shape.width * 3.2)
  const a = angle + Math.PI - 0.42
  const b = angle + Math.PI + 0.42
  return (
    `M${shape.x2 + Math.cos(a) * size},${shape.y2 + Math.sin(a) * size} ` +
    `L${shape.x2},${shape.y2} L${shape.x2 + Math.cos(b) * size},${shape.y2 + Math.sin(b) * size}`
  )
}

// ───────────────────────── Bounds ─────────────────────────

export function boundsOf(element: InkElement): Box {
  switch (element.type) {
    case 'stroke': {
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const [x, y] of element.points) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
      const pad = element.width / 2
      return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 }
    }
    case 'shape': {
      const x = Math.min(element.x1, element.x2)
      const y = Math.min(element.y1, element.y2)
      return { x, y, w: Math.abs(element.x2 - element.x1), h: Math.abs(element.y2 - element.y1) }
    }
    case 'text':
      return { x: element.x, y: element.y, w: element.w, h: element.h || element.fontSize * 1.5 }
    case 'markup': {
      const xs = element.rects.flatMap((rect) => [rect.x, rect.x + rect.w])
      const ys = element.rects.flatMap((rect) => [rect.y, rect.y + rect.h])
      const x = Math.min(...xs)
      const y = Math.min(...ys)
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
    }
  }
}

export function unionBounds(elements: InkElement[]): Box | null {
  if (!elements.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const element of elements) {
    const box = boundsOf(element)
    minX = Math.min(minX, box.x)
    minY = Math.min(minY, box.y)
    maxX = Math.max(maxX, box.x + box.w)
    maxY = Math.max(maxY, box.y + box.h)
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

export function boxesIntersect(a: Box, b: Box): boolean {
  return a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y
}

const inBox = (point: Point, box: Box, pad = 0): boolean =>
  point.x >= box.x - pad && point.x <= box.x + box.w + pad && point.y >= box.y - pad && point.y <= box.y + box.h + pad

// ───────────────────────── Hit testing ─────────────────────────

function distanceToSegment(p: Point, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / lengthSquared))
  return Math.hypot(p.x - (ax + t * dx), p.y - (ay + t * dy))
}

/** Is `point` on (or within `tolerance` of) the element? */
export function hitTest(element: InkElement, point: Point, tolerance = 4): boolean {
  if (!inBox(point, boundsOf(element), tolerance + 2)) return false
  switch (element.type) {
    case 'stroke': {
      const reach = tolerance + element.width / 2
      const points = element.points
      if (points.length === 1) return Math.hypot(point.x - points[0][0], point.y - points[0][1]) <= reach
      for (let i = 1; i < points.length; i++) {
        if (distanceToSegment(point, points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]) <= reach) return true
      }
      return false
    }
    case 'shape': {
      const reach = tolerance + element.width / 2
      if (element.shape === 'line' || element.shape === 'arrow') {
        return distanceToSegment(point, element.x1, element.y1, element.x2, element.y2) <= reach
      }
      const box = boundsOf(element)
      if (element.shape === 'rect') {
        const inner = { x: box.x + reach, y: box.y + reach, w: box.w - reach * 2, h: box.h - reach * 2 }
        return inBox(point, box, reach) && !(inner.w > 0 && inner.h > 0 && inBox(point, inner))
      }
      // Ellipse: compare the normalised radius with 1.
      const rx = box.w / 2
      const ry = box.h / 2
      if (rx < 1 || ry < 1) return true
      const nx = (point.x - (box.x + rx)) / rx
      const ny = (point.y - (box.y + ry)) / ry
      const radius = Math.hypot(nx, ny)
      return Math.abs(radius - 1) * Math.min(rx, ry) <= reach
    }
    case 'text':
      return true
    case 'markup':
      return element.rects.some((rect) => inBox(point, rect, 1))
  }
}

// ───────────────────────── Transforms ─────────────────────────

export function translate<T extends InkElement>(element: T, dx: number, dy: number): T {
  switch (element.type) {
    case 'stroke':
      return { ...element, points: element.points.map(([x, y, p]) => [x + dx, y + dy, p] as [number, number, number]) }
    case 'shape':
      return { ...element, x1: element.x1 + dx, y1: element.y1 + dy, x2: element.x2 + dx, y2: element.y2 + dy }
    case 'text':
      return { ...element, x: element.x + dx, y: element.y + dy }
    case 'markup':
      return element
  }
}

/** Map an element from one bounding box to another (used when resizing a selection). */
export function rescale<T extends InkElement>(element: T, from: Box, to: Box): T {
  const sx = from.w > 0.01 ? to.w / from.w : 1
  const sy = from.h > 0.01 ? to.h / from.h : 1
  const mx = (x: number): number => to.x + (x - from.x) * sx
  const my = (y: number): number => to.y + (y - from.y) * sy
  switch (element.type) {
    case 'stroke':
      return {
        ...element,
        width: Math.max(0.5, element.width * Math.sqrt(Math.abs(sx * sy))),
        points: element.points.map(([x, y, p]) => [mx(x), my(y), p] as [number, number, number])
      }
    case 'shape':
      return { ...element, x1: mx(element.x1), y1: my(element.y1), x2: mx(element.x2), y2: my(element.y2) }
    case 'text':
      return { ...element, x: mx(element.x), y: my(element.y), w: Math.max(40, element.w * sx) }
    case 'markup':
      return element
  }
}

// ───────────────────────── Rubbing out ─────────────────────────

type InkPoint = [number, number, number]

/** Where (as fractions 0–1 along a→b) the segment is inside the circle, or null. */
function insideSpan(a: InkPoint, b: InkPoint, center: Point, radius: number): [number, number] | null {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const fx = a[0] - center.x
  const fy = a[1] - center.y
  const qa = dx * dx + dy * dy
  const qc = fx * fx + fy * fy - radius * radius
  if (qa < 1e-9) return qc <= 0 ? [0, 1] : null
  const qb = 2 * (fx * dx + fy * dy)
  const disc = qb * qb - 4 * qa * qc
  if (disc <= 0) return null
  const root = Math.sqrt(disc)
  const t1 = (-qb - root) / (2 * qa)
  const t2 = (-qb + root) / (2 * qa)
  if (t2 <= 0 || t1 >= 1) return null
  return [Math.max(0, t1), Math.min(1, t2)]
}

const lerp = (a: InkPoint, b: InkPoint, t: number): InkPoint => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

const runLength = (run: InkPoint[]): number => {
  let length = 0
  for (let i = 1; i < run.length; i++) length += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1])
  return length
}

/** The parts of a line of points that lie outside the circle. */
function cutRuns(points: InkPoint[], center: Point, radius: number): InkPoint[][] {
  if (points.length === 1) {
    return Math.hypot(points[0][0] - center.x, points[0][1] - center.y) <= radius ? [] : [points]
  }
  const runs: InkPoint[][] = []
  let run: InkPoint[] = []
  const startsInside = Math.hypot(points[0][0] - center.x, points[0][1] - center.y) <= radius
  let touched = startsInside
  if (!startsInside) run.push(points[0])
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const span = insideSpan(a, b, center, radius)
    if (!span) {
      run.push(b)
      continue
    }
    touched = true
    const [t1, t2] = span
    if (t1 > 0) run.push(lerp(a, b, t1))
    if (run.length) runs.push(run)
    run = []
    if (t2 < 1) run.push(lerp(a, b, t2), b)
  }
  if (run.length) runs.push(run)
  if (!touched) return [points]
  // A closed outline (rectangle, ellipse) cut somewhere: its first and last pieces meet at the start point, so join them.
  const last = points[points.length - 1]
  const closed = last[0] === points[0][0] && last[1] === points[0][1]
  if (closed && runs.length > 1 && runs[0][0] === points[0] && runs[runs.length - 1].at(-1) === last) {
    const tail = runs.pop()!
    runs[0] = [...tail, ...runs[0].slice(1)]
  }
  return runs.filter((piece) => piece.length > 1 && runLength(piece) > 0.4)
}

/** A shape as the lines that draw it, so part of it can be rubbed out. */
function shapeLines(shape: InkShape): InkPoint[][] {
  const p = (x: number, y: number): InkPoint => [x, y, 0.5]
  const box = boundsOf(shape)
  if (shape.shape === 'rect') {
    const { x, y, w, h } = box
    return [[p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h), p(x, y)]]
  }
  if (shape.shape === 'ellipse') {
    const rx = box.w / 2
    const ry = box.h / 2
    const steps = Math.max(24, Math.min(160, Math.round((Math.PI * (rx + ry)) / 3)))
    return [Array.from({ length: steps + 1 }, (_, i) => p(box.x + rx + Math.cos((i / steps) * Math.PI * 2) * rx, box.y + ry + Math.sin((i / steps) * Math.PI * 2) * ry))]
  }
  const lines: InkPoint[][] = [[p(shape.x1, shape.y1), p(shape.x2, shape.y2)]]
  if (shape.shape === 'arrow') {
    const angle = Math.atan2(shape.y2 - shape.y1, shape.x2 - shape.x1)
    const size = Math.max(9, shape.width * 3.2)
    for (const side of [-0.42, 0.42]) {
      const a = angle + Math.PI + side
      lines.push([p(shape.x2, shape.y2), p(shape.x2 + Math.cos(a) * size, shape.y2 + Math.sin(a) * size)])
    }
  }
  return lines
}

/**
 * Rub out whatever ink lies under a round eraser, like a real eraser: strokes and
 * shapes are cut where it passes and the pieces either side stay. Highlights over
 * PDF text lose the part it covers; typed text boxes are left alone.
 * Returns null when nothing was touched.
 */
export function rubOut(elements: InkElement[], center: Point, eraserRadius: number): InkElement[] | null {
  let changed = false
  const next: InkElement[] = []
  for (const element of elements) {
    if (element.type === 'text') {
      next.push(element)
      continue
    }
    if (element.type === 'markup') {
      const rects = element.rects.flatMap((rect) => {
        const dy = center.y < rect.y ? rect.y - center.y : center.y > rect.y + rect.h ? center.y - rect.y - rect.h : 0
        if (dy >= eraserRadius) return [rect]
        const half = Math.sqrt(eraserRadius * eraserRadius - dy * dy)
        const from = center.x - half
        const to = center.x + half
        if (to <= rect.x || from >= rect.x + rect.w) return [rect]
        const pieces = []
        if (from > rect.x + 0.5) pieces.push({ ...rect, w: from - rect.x })
        if (to < rect.x + rect.w - 0.5) pieces.push({ ...rect, x: to, w: rect.x + rect.w - to })
        return pieces
      })
      if (rects.length === element.rects.length && rects.every((rect, i) => rect === element.rects[i])) {
        next.push(element)
      } else {
        changed = true
        if (rects.length) next.push({ ...element, rects })
      }
      continue
    }
    // Strokes and shapes: cut the centre line where the ink would touch the eraser.
    if (!hitTest(element, center, eraserRadius)) {
      next.push(element)
      continue
    }
    const reach = eraserRadius + element.width / 2
    const lines = element.type === 'stroke' ? [element.points] : shapeLines(element)
    const pieces = lines.flatMap((line) => cutRuns(line, center, reach))
    if (pieces.length === lines.length && pieces.every((piece, i) => piece === lines[i])) {
      next.push(element)
      continue
    }
    changed = true
    const base: Omit<InkStroke, 'id' | 'points'> =
      element.type === 'stroke'
        ? { type: 'stroke', tool: element.tool, color: element.color, width: element.width, opacity: element.opacity, ...(element.even ? { even: true } : {}) }
        : { type: 'stroke', tool: 'pen', color: element.color, width: element.width, opacity: element.opacity, even: true }
    pieces.forEach((points, index) => next.push({ ...base, id: index === 0 ? element.id : newInkId(), points }))
  }
  return changed ? next : null
}

export const newInkId = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
