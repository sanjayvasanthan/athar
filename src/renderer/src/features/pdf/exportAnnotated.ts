import type { InkElement, InkPages, InkText } from '@shared/types'
import { BlendMode, LineCapStyle, PDFDocument, rgb, type PDFPage } from 'pdf-lib'
import { t } from '../../i18n'
import { getStroke } from 'perfect-freehand'
import { arrowHead, strokeOptions } from '../ink/geometry'

/**
 * Build an annotated copy of a PDF.
 *
 * The original bytes are only read: annotations are drawn onto a new document
 * loaded from them, and the caller saves the result as a separate file.
 *
 * Annotation coordinates are stored in the reader's page space (top-left
 * origin, CSS pixels at 100 %, after page rotation), so each point is mapped
 * back into the PDF's own coordinate system before drawing.
 */

function color(hex: string): ReturnType<typeof rgb> {
  const value = /^#([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '000000'
  return rgb(parseInt(value.slice(0, 2), 16) / 255, parseInt(value.slice(2, 4), 16) / 255, parseInt(value.slice(4, 6), 16) / 255)
}

type Mapper = (x: number, y: number) => [number, number]

function mapperFor(page: PDFPage): Mapper {
  const crop = page.getCropBox()
  const rotation = ((page.getRotation().angle % 360) + 360) % 360
  const { x: x0, y: y0, width: w, height: h } = crop
  switch (rotation) {
    case 90:
      return (x, y) => [x0 + y, y0 + x]
    case 180:
      return (x, y) => [x0 + w - x, y0 + y]
    case 270:
      return (x, y) => [x0 + w - y, y0 + h - x]
    default:
      return (x, y) => [x0 + x, y0 + h - y]
  }
}

/** SVG path data in the convention pdf-lib expects (it flips the Y axis when drawing). */
function pathOf(points: [number, number][], map: Mapper, close: boolean): string {
  let d = ''
  points.forEach(([x, y], index) => {
    const [px, py] = map(x, y)
    d += `${index === 0 ? 'M' : 'L'}${px.toFixed(2)},${(-py).toFixed(2)} `
  })
  return close ? `${d}Z` : d
}

function ellipsePoints(cx: number, cy: number, rx: number, ry: number): [number, number][] {
  const points: [number, number][] = []
  for (let i = 0; i < 64; i++) {
    const angle = (i / 64) * Math.PI * 2
    points.push([cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry])
  }
  return points
}

/** Text notes are drawn to a canvas first so Arabic shaping and wrapping match what was on screen. */
async function rasterizeText(element: InkText): Promise<{ png: Uint8Array; width: number; height: number } | null> {
  const scale = 3
  const padding = 4
  const fontSize = element.fontSize
  const lineHeight = fontSize * 1.4
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) return null
  const font = `${fontSize * scale}px "Athar Noto Naskh Arabic 100", "Poppins", sans-serif`
  context.font = font
  const maxWidth = (element.w - padding * 2) * scale
  const lines: string[] = []
  for (const paragraph of element.text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/(\s+)/)) {
      if (line && context.measureText(line + word).width > maxWidth) {
        lines.push(line.trimEnd())
        line = word.trimStart()
      } else {
        line += word
      }
    }
    lines.push(line)
  }
  const height = Math.max(element.h, lines.length * lineHeight + padding * 2)
  canvas.width = Math.ceil(element.w * scale)
  canvas.height = Math.ceil(height * scale)
  context.fillStyle = 'rgba(255, 251, 214, 0.9)'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.font = font
  context.fillStyle = element.color
  context.textBaseline = 'top'
  lines.forEach((line, index) => {
    const rtl = /^[\s\d\p{P}]*[؀-ۿﭐ-﷿ﹰ-﻿]/u.test(line)
    context.direction = rtl ? 'rtl' : 'ltr'
    context.textAlign = rtl ? 'right' : 'left'
    context.fillText(line, rtl ? canvas.width - padding * scale : padding * scale, (padding + index * lineHeight + fontSize * 0.15) * scale)
  })
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) return null
  return { png: new Uint8Array(await blob.arrayBuffer()), width: element.w, height }
}

async function draw(document: PDFDocument, page: PDFPage, element: InkElement): Promise<void> {
  const map = mapperFor(page)
  switch (element.type) {
    case 'stroke': {
      const outline = getStroke(element.points, strokeOptions(element)) as [number, number][]
      if (outline.length < 3) return
      page.drawSvgPath(pathOf(outline, map, true), {
        x: 0,
        y: 0,
        color: color(element.color),
        opacity: element.opacity,
        borderWidth: 0,
        blendMode: element.tool === 'highlighter' ? BlendMode.Multiply : BlendMode.Normal
      })
      return
    }
    case 'shape': {
      const stroke = { x: 0, y: 0, borderColor: color(element.color), borderWidth: element.width, borderOpacity: element.opacity, borderLineCap: LineCapStyle.Round }
      const left = Math.min(element.x1, element.x2)
      const top = Math.min(element.y1, element.y2)
      const right = Math.max(element.x1, element.x2)
      const bottom = Math.max(element.y1, element.y2)
      if (element.shape === 'rect') {
        page.drawSvgPath(pathOf([[left, top], [right, top], [right, bottom], [left, bottom]], map, true), stroke)
      } else if (element.shape === 'ellipse') {
        page.drawSvgPath(pathOf(ellipsePoints((left + right) / 2, (top + bottom) / 2, (right - left) / 2, (bottom - top) / 2), map, true), stroke)
      } else {
        page.drawSvgPath(pathOf([[element.x1, element.y1], [element.x2, element.y2]], map, false), stroke)
        if (element.shape === 'arrow') {
          const head = arrowHead(element)
            .split(/[ML]/)
            .filter(Boolean)
            .map((pair) => pair.trim().split(',').map(Number) as [number, number])
          page.drawSvgPath(pathOf(head, map, false), stroke)
        }
      }
      return
    }
    case 'markup': {
      for (const rect of element.rects) {
        if (element.markup === 'highlight') {
          page.drawSvgPath(pathOf([[rect.x, rect.y], [rect.x + rect.w, rect.y], [rect.x + rect.w, rect.y + rect.h], [rect.x, rect.y + rect.h]], map, true), {
            x: 0,
            y: 0,
            color: color(element.color),
            opacity: 0.42,
            borderWidth: 0,
            blendMode: BlendMode.Multiply
          })
        } else {
          const y = element.markup === 'underline' ? rect.y + rect.h - 1 : rect.y + rect.h * 0.55
          page.drawSvgPath(pathOf([[rect.x, y], [rect.x + rect.w, y]], map, false), { x: 0, y: 0, borderColor: color(element.color), borderWidth: Math.max(1, rect.h * 0.08) })
        }
      }
      return
    }
    case 'text': {
      const image = await rasterizeText(element)
      if (!image) return
      const embedded = await document.embedPng(image.png)
      // Bottom-left corner of the note in PDF space (rotation of the note itself is not applied).
      const [x, y] = map(element.x, element.y + image.height)
      page.drawImage(embedded, { x, y, width: image.width, height: image.height })
    }
  }
}

export async function buildAnnotatedPdf(original: Uint8Array, annotations: InkPages): Promise<Uint8Array> {
  let document: PDFDocument
  try {
    document = await PDFDocument.load(original, { updateMetadata: false })
  } catch (error) {
    // Writing into a protected book would give pages that open blank, so say so instead.
    if (/encrypted/i.test(String((error as Error)?.message))) throw new Error(t('This book is protected against changes, so a copy with your annotations cannot be made. Your annotations are safe in Athar.'))
    throw error
  }
  const pages = document.getPages()
  for (const [key, elements] of Object.entries(annotations)) {
    const page = pages[Number(key)]
    if (!page) continue
    for (const element of elements) await draw(document, page, element)
  }
  return document.save()
}
