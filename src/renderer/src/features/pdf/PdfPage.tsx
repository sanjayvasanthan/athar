import { findAll } from '@shared/text'
import type { InkElement } from '@shared/types'
import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { InkLayer } from '../ink/InkLayer'
import type { InkController } from '../ink/controller'
import { bindTextLayer, clearPageHighlights, pageTextContent, pdfjs, setPageHighlights, type PDFDocumentProxy } from './pdfjs'

/** A link in the book, in page units at 100 %. */
interface PageLink {
  x: number
  y: number
  w: number
  h: number
  url?: string
  dest?: unknown
}

interface PdfPageProps {
  pdf: PDFDocumentProxy
  viewerKey: string
  /** 1-based page number. */
  number: number
  /** Page size at 100 %. */
  width: number
  height: number
  top: number
  left: number
  zoom: number
  /** Zoom the bitmap should be rendered at (follows `zoom` after a short delay). */
  renderZoom: number
  elements: InkElement[]
  ctl: InkController
  annotating: boolean
  searchQuery: string
  /** Index of the highlighted match on this page, or -1. */
  currentHit: number
  flash: string
  onSize: (number: number, width: number, height: number) => void
  /** Follow a link: a web address, or a place in the book. */
  onLink: (link: { url?: string; dest?: unknown }) => void
}

const MAX_CANVAS_PIXELS = 20_000_000

/** Text of a text layer plus a way to turn character offsets back into DOM ranges. */
function indexTextLayer(container: HTMLElement): { text: string; rangeFor: (start: number, end: number) => Range | null } {
  const nodes: { node: Text; start: number }[] = []
  let text = ''
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    nodes.push({ node, start: text.length })
    text += node.data
  }
  const locate = (offset: number): { node: Text; offset: number } | null => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      if (nodes[i].start <= offset) return { node: nodes[i].node, offset: Math.min(offset - nodes[i].start, nodes[i].node.data.length) }
    }
    return null
  }
  return {
    text,
    rangeFor(start, end) {
      const from = locate(start)
      const to = locate(end)
      if (!from || !to) return null
      const range = document.createRange()
      range.setStart(from.node, from.offset)
      range.setEnd(to.node, to.offset)
      return range
    }
  }
}

export const PdfPage = memo(function PdfPage(props: PdfPageProps): ReactNode {
  const { pdf, viewerKey, number, width, height, top, left, zoom, renderZoom, elements, ctl, annotating, searchQuery, currentHit, flash, onSize, onLink } = props
  const canvasHolder = useRef<HTMLDivElement>(null)
  const textLayer = useRef<HTMLDivElement>(null)
  const [textVersion, setTextVersion] = useState(0)
  const [links, setLinks] = useState<PageLink[]>([])
  const highlightKey = `${viewerKey}:${number}`

  // Bitmap
  useEffect(() => {
    let cancelled = false
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null
    void (async () => {
      try {
        const page = await pdf.getPage(number)
        if (cancelled) return
        const base = page.getViewport({ scale: 1 })
        onSize(number, base.width, base.height)
        let scale = renderZoom * Math.min(window.devicePixelRatio || 1, 2)
        const pixels = base.width * base.height * scale * scale
        if (pixels > MAX_CANVAS_PIXELS) scale *= Math.sqrt(MAX_CANVAS_PIXELS / pixels)
        const viewport = page.getViewport({ scale })
        // Render off-screen and swap in when finished so zooming never flashes a blank page.
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        const context = canvas.getContext('2d', { alpha: false })
        if (!context) return
        task = page.render({ canvasContext: context, viewport })
        await task.promise
        if (cancelled) return
        canvasHolder.current?.replaceChildren(canvas)
      } catch (error) {
        if ((error as Error)?.name !== 'RenderingCancelledException') console.warn(`Could not render page ${number}`, error)
      }
    })()
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [pdf, number, renderZoom, onSize])

  // Text layer (laid out once; it scales with the --scale-factor variable)
  useEffect(() => {
    let cancelled = false
    const container = textLayer.current
    if (!container) return
    let unbind: (() => void) | null = null
    void (async () => {
      try {
        const page = await pdf.getPage(number)
        // Arabic is put into reading order first, so selecting and copying it work (see arabic.ts).
        const content = await pageTextContent(page)
        if (cancelled) return
        container.replaceChildren()
        const layer = new pdfjs.TextLayer({ textContentSource: content, container, viewport: page.getViewport({ scale: 1 }) })
        await layer.render()
        if (cancelled) return
        unbind = bindTextLayer(container)
        setTextVersion((value) => value + 1)
      } catch {
        // A page without extractable text simply has no selectable layer.
      }
    })()
    return () => {
      cancelled = true
      unbind?.()
    }
  }, [pdf, number])

  // Links
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const page = await pdf.getPage(number)
        const viewport = page.getViewport({ scale: 1 })
        const annotations = (await page.getAnnotations({ intent: 'display' })) as { subtype: string; rect: number[]; url?: string; unsafeUrl?: string; dest?: unknown }[]
        if (cancelled) return
        const found: PageLink[] = []
        for (const annotation of annotations) {
          if (annotation.subtype !== 'Link') continue
          const url = annotation.url ?? (annotation.unsafeUrl && /^(https?|mailto):/i.test(annotation.unsafeUrl) ? annotation.unsafeUrl : undefined)
          if (!url && !annotation.dest) continue
          const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(annotation.rect)
          found.push({ x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), url, dest: annotation.dest })
        }
        setLinks(found)
      } catch {
        // No links then.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [pdf, number])

  // Search and link highlights
  useEffect(() => {
    const container = textLayer.current
    if (!container || textVersion === 0) return
    const hits: Range[] = []
    const current: Range[] = []
    const flashes: Range[] = []
    if (searchQuery.trim().length > 0 || flash) {
      const index = indexTextLayer(container)
      if (searchQuery.trim()) {
        findAll(index.text, searchQuery, 500).forEach((hit, order) => {
          const range = index.rangeFor(hit.start, hit.end)
          if (range) (order === currentHit ? current : hits).push(range)
        })
      }
      if (flash) {
        // Match on the opening words so small differences in spacing do not prevent a hit.
        const probe = flash.replace(/\s+/g, ' ').trim().split(' ').slice(0, 8).join(' ')
        const hit = findAll(index.text.replace(/\s+/g, ' '), probe, 1)[0] ?? findAll(index.text, probe.split(' ').slice(0, 3).join(' '), 1)[0]
        if (hit) {
          const range = index.rangeFor(hit.start, Math.min(index.text.length, hit.start + Math.max(flash.length, hit.end - hit.start)))
          if (range) flashes.push(range)
        }
      }
    }
    setPageHighlights(highlightKey, 'hit', hits)
    setPageHighlights(highlightKey, 'current', current)
    setPageHighlights(highlightKey, 'flash', flashes)
    const target = current[0] ?? flashes[0]
    if (target) target.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [searchQuery, currentHit, flash, textVersion, highlightKey])

  useEffect(() => () => clearPageHighlights(highlightKey), [highlightKey])

  return (
    <div className="pdf-page" data-page={number} style={{ top, left, width: width * zoom, height: height * zoom, ['--scale-factor' as string]: zoom }}>
      <div className="pdf-canvas" ref={canvasHolder} />
      <div className={`textLayer ${annotating ? 'inactive' : ''}`} ref={textLayer} />
      {links.length > 0 && (
        <div className={`pdf-links ${annotating ? 'inactive' : ''}`}>
          {links.map((link, index) => (
            <a
              key={index}
              className="pdf-link"
              href={link.url ?? '#'}
              title={link.url ?? undefined}
              draggable={false}
              style={{ left: link.x * zoom, top: link.y * zoom, width: link.w * zoom, height: link.h * zoom }}
              onClick={(event) => {
                event.preventDefault()
                onLink(link)
              }}
            />
          ))}
        </div>
      )}
      <InkLayer page={number - 1} elements={elements} width={width} height={height} scale={zoom} zoom={zoom} ctl={ctl} active={annotating} />
    </div>
  )
})
