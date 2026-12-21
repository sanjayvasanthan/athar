import type { DrawCursor } from '@shared/types'

/**
 * Pointer shapes for drawing. Each is an SVG drawn on the fly so it can take the
 * current pen colour and size; the hotspot is the exact point where ink lands.
 */

const svgUrl = (svg: string): string => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`

function svgCursor(svg: string, hotX: number, hotY: number, fallback: string): string {
  return `url("${svgUrl(svg)}") ${Math.round(hotX)} ${Math.round(hotY)}, ${fallback}`
}

/** Light colours get a dark rim and dark colours a light one, so the dot shows on white paper and on dark highlights alike. */
function rim(color: string): string {
  const value = /^#([0-9a-f]{6})$/i.exec(color)?.[1]
  if (!value) return '#ffffff'
  const [r, g, b] = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b > 170 ? '#333333' : '#ffffff'
}

function dot(size: number, color: string): string {
  const box = Math.max(8, Math.ceil(size + 4))
  const c = box / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}"><circle cx="${c}" cy="${c}" r="${size / 2}" fill="${color}" stroke="${rim(color)}" stroke-width="1"/></svg>`
}

function ring(diameter: number, stroke = '#1a1a1a', dashed = false): string {
  const d = Math.max(6, Math.min(120, diameter))
  const box = Math.ceil(d + 4)
  const c = box / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}"><circle cx="${c}" cy="${c}" r="${d / 2}" fill="rgba(255,255,255,0.25)" stroke="#ffffff" stroke-width="2.5"/><circle cx="${c}" cy="${c}" r="${d / 2}" fill="none" stroke="${stroke}" stroke-width="1"${dashed ? ' stroke-dasharray="3 2"' : ''}/></svg>`
}

function pen(color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M3 21l1.2-4.6L16.6 4a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L7.6 19.8z" fill="#ffffff" stroke="#1a1a1a" stroke-width="1.3" stroke-linejoin="round"/><path d="M3 21l1.2-4.6 3.4 3.4z" fill="${color}" stroke="#1a1a1a" stroke-width="1"/></svg>`
}

/**
 * CSS cursor for a drawing tool.
 * @param zoom on-screen magnification, so outline and eraser circles match the real size
 */
export function drawCursor(style: DrawCursor, size: number, color: string, strokeWidth: number, tool: string, zoom: number): string {
  if (tool === 'select') return 'default'
  if (tool === 'text') return 'text'
  if (tool === 'eraser' || tool === 'rubber') {
    const d = strokeWidth * zoom
    // The stroke eraser, which takes whole marks, has a dashed ring.
    return svgCursor(ring(d, '#1a1a1a', tool === 'eraser'), Math.ceil(d + 4) / 2, Math.ceil(d + 4) / 2, 'cell')
  }
  switch (style) {
    case 'crosshair':
      return 'crosshair'
    case 'pen':
      return svgCursor(pen(color), 3, 21, 'crosshair')
    case 'outline': {
      const d = Math.max(4, strokeWidth * zoom)
      return svgCursor(ring(d, color), Math.ceil(Math.max(6, d) + 4) / 2, Math.ceil(Math.max(6, d) + 4) / 2, 'crosshair')
    }
    default: {
      const box = Math.max(8, Math.ceil(size + 4))
      return svgCursor(dot(size, color), box / 2, box / 2, 'crosshair')
    }
  }
}

/** Cursor (or, with asImage, an image URL) used by the preview cards in Settings. */
export function cursorPreview(style: DrawCursor, size: number, color: string, strokeWidth: number, asImage = false): string {
  if (!asImage) return drawCursor(style, size, color, strokeWidth, 'pen', 1)
  switch (style) {
    case 'crosshair':
      return svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><path d="M11 1v20M1 11h20" stroke="#1a1a1a" stroke-width="1.2"/></svg>')
    case 'pen':
      return svgUrl(pen(color))
    case 'outline':
      return svgUrl(ring(16, color))
    default:
      return svgUrl(dot(size, color))
  }
}
