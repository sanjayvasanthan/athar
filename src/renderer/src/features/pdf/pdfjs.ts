import { PDF_PROTOCOL } from '@shared/ipc'
import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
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

export async function pageText(page: PDFPageProxy): Promise<string> {
  const content = await page.getTextContent()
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
