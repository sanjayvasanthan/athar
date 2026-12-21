import { PDF_PROTOCOL } from '@shared/ipc'
import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { TextContent, TextItem } from 'pdfjs-dist/types/src/display/api'
import { fixArabicItems, normalizeForms } from './arabic'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export { pdfjs }
export type { PDFDocumentProxy, PDFPageProxy }

/**
 * Open an imported PDF. The file is streamed from the main process with HTTP
 * range requests, so only the parts of a large book that are actually viewed
 * are read from disk.
 */
export function openPdf(id: string): PDFDocumentLoadingTask {
  return pdfjs.getDocument({
    url: `${PDF_PROTOCOL}://doc/${id}`,
    cMapUrl: `${PDF_PROTOCOL}://assets/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${PDF_PROTOCOL}://assets/standard_fonts/`,
    disableAutoFetch: true,
    disableStream: true,
    rangeChunkSize: 262144,
    isEvalSupported: false
  })
}

/** A page's text with its Arabic put into reading order (see arabic.ts). */
export async function pageTextContent(page: PDFPageProxy): Promise<TextContent> {
  const content = await page.getTextContent({ disableNormalization: true })
  const items = content.items.filter((item): item is TextItem => 'str' in item)
  return { ...content, items: fixArabicItems(items) }
}

/** Bumped when the way page text is extracted changes, so books are indexed again. */
export const PDF_TEXT_VERSION = 2

export async function pageText(page: PDFPageProxy): Promise<string> {
  const content = await pageTextContent(page)
  let out = ''
  for (const item of content.items) {
    if (!('str' in item)) continue
    out += item.str
    if (item.hasEOL) out += '\n'
  }
  return out
}

/** Extract the text of every page (used for search). Yields to the UI between pages. */
export async function extractAllText(pdf: PDFDocumentProxy, isCancelled: () => boolean, onProgress?: (done: number) => void): Promise<string[] | null> {
  const pages: string[] = []
  for (let number = 1; number <= pdf.numPages; number++) {
    if (isCancelled()) return null
    try {
      const page = await pdf.getPage(number)
      pages.push(await pageText(page))
      page.cleanup()
    } catch {
      pages.push('')
    }
    if (number % 5 === 0) {
      onProgress?.(number)
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }
  return pages
}

// ───────────────────────── Search highlighting ─────────────────────────
//
// Matches are painted with the CSS Custom Highlight API: ranges over the text
// layer are registered under a name and styled with ::highlight(), so no extra
// elements are added to the page.

type HighlightKind = 'hit' | 'current' | 'flash'
const registry: Record<HighlightKind, Map<string, Range[]>> = { hit: new Map(), current: new Map(), flash: new Map() }

function publish(kind: HighlightKind): void {
  const highlights = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights
  const HighlightCtor = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight
  if (!highlights || !HighlightCtor) return
  const ranges = [...registry[kind].values()].flat()
  if (ranges.length) highlights.set(`athar-pdf-${kind}`, new HighlightCtor(...ranges))
  else highlights.delete(`athar-pdf-${kind}`)
}

export function setPageHighlights(key: string, kind: HighlightKind, ranges: Range[]): void {
  if (ranges.length) registry[kind].set(key, ranges)
  else if (!registry[kind].delete(key)) return
  publish(kind)
}

export function clearPageHighlights(key: string): void {
  for (const kind of Object.keys(registry) as HighlightKind[]) setPageHighlights(key, kind, [])
}

// ───────────────────────── Steady selection ─────────────────────────
//
// As in pdf.js's own viewer: each text layer ends with an empty block. While a
// selection is being dragged that block is moved to just after the end of the
// selection and stretched over the page, so the pointer passing over the gaps
// between lines does not make the selection jump to the far end of the page.

const ends = new Map<HTMLElement, HTMLElement>()
let listening: AbortController | null = null

function resetEnd(end: HTMLElement, layer: HTMLElement): void {
  layer.append(end)
  end.style.width = ''
  end.style.height = ''
  layer.classList.remove('selecting')
}

function listen(): void {
  if (listening) return
  listening = new AbortController()
  const { signal } = listening
  let pointerDown = false
  let previous: Range | null = null
  document.addEventListener('pointerdown', () => (pointerDown = true), { signal })
  document.addEventListener(
    'pointerup',
    () => {
      pointerDown = false
      ends.forEach(resetEnd)
    },
    { signal }
  )
  window.addEventListener(
    'blur',
    () => {
      pointerDown = false
      ends.forEach(resetEnd)
    },
    { signal }
  )
  document.addEventListener('keyup', () => !pointerDown && ends.forEach(resetEnd), { signal })
  document.addEventListener(
    'selectionchange',
    () => {
      const selection = document.getSelection()
      if (!selection || selection.rangeCount === 0) {
        ends.forEach(resetEnd)
        previous = null
        return
      }
      const range = selection.getRangeAt(0)
      for (const [layer, end] of ends) {
        if (range.intersectsNode(layer)) layer.classList.add('selecting')
        else resetEnd(end, layer)
      }
      if (!pointerDown) {
        previous = range.cloneRange()
        return
      }
      const movingStart = !!previous && (range.compareBoundaryPoints(Range.END_TO_END, previous) === 0 || range.compareBoundaryPoints(Range.START_TO_END, previous) === 0)
      let anchor: Node | null = movingStart ? range.startContainer : range.endContainer
      if (anchor?.nodeType === Node.TEXT_NODE) anchor = anchor.parentNode
      const layer = (anchor as Element | null)?.parentElement?.closest<HTMLElement>('.textLayer')
      const end = layer ? ends.get(layer) : undefined
      if (layer && end && anchor && anchor.parentElement) {
        end.style.width = layer.style.width
        end.style.height = layer.style.height
        anchor.parentElement.insertBefore(end, movingStart ? anchor : anchor.nextSibling)
      }
      previous = range.cloneRange()
    },
    { signal }
  )
}

/** Give a rendered text layer its end block, steady selection and clean copying. Returns a function that undoes it. */
export function bindTextLayer(layer: HTMLElement): () => void {
  const end = document.createElement('div')
  end.className = 'endOfContent'
  layer.append(end)
  const onDown = (): void => layer.classList.add('selecting')
  // Copy plain text, with any presentation forms and ligatures as ordinary letters.
  const onCopy = (event: ClipboardEvent): void => {
    const text = document.getSelection()?.toString()
    if (!text || !event.clipboardData) return
    event.clipboardData.setData('text/plain', normalizeForms(text))
    event.preventDefault()
  }
  layer.addEventListener('mousedown', onDown)
  layer.addEventListener('copy', onCopy)
  ends.set(layer, end)
  listen()
  return () => {
    layer.removeEventListener('mousedown', onDown)
    layer.removeEventListener('copy', onCopy)
    ends.delete(layer)
    end.remove()
    if (!ends.size) {
      listening?.abort()
      listening = null
    }
  }
}
