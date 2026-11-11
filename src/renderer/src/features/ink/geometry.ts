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
export function strokePath(stroke: InkStroke): string {
  const realPressure = stroke.points.some((point) => point[2] !== 0.5)
  const options =
    stroke.tool === 'highlighter'
      ? { size: stroke.width, thinning: 0, smoothing: 0.5, streamline: 0.45, simulatePressure: false }
      : stroke.tool === 'pencil'
        ? { size: stroke.width, thinning: 0.25, smoothing: 0.4, streamline: 0.35, simulatePressure: !realPressure }
        : { size: stroke.width, thinning: 0.55, smoothing: 0.5, streamline: 0.5, simulatePressure: !realPressure }
  return outlineToPath(getStroke(stroke.points, { ...options, last: true }))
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

export const newInkId = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
