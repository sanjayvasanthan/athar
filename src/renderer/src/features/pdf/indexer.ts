import { useLibrary } from '../../state/library'
import { extractAllText, openPdf } from './pdfjs'

/**
 * Background text indexing for imported PDFs.
 *
 * Library-wide search reads each book's extracted text from disk. A book is
 * indexed when it is first opened in the reader; this queue does the same for
 * books that have been imported but not opened yet, one at a time and at low
 * priority, so search covers the whole library.
 */
const queue: string[] = []
const seen = new Set<string>()
let running = false

async function indexOne(id: string): Promise<void> {
  if ((await window.athar.api.loadPdfText(id)) !== null) return
  const task = openPdf(id)
  try {
    const pdf = await task.promise
    const pages = await extractAllText(pdf, () => false)
    if (pages) await window.athar.api.savePdfText(id, pages, pdf.numPages)
  } finally {
    await task.destroy()
  }
}

async function run(): Promise<void> {
  if (running) return
  running = true
  while (queue.length) {
    const id = queue.shift()!
    try {
      await indexOne(id)
    } catch (error) {
      // A damaged or password-protected PDF simply stays unsearchable.
      console.warn('Could not index PDF for search', id, error)
    }
    // Leave the interface some breathing room between books.
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  running = false
}

export function queuePdfIndexing(ids: string[]): void {
  for (const id of ids) {
    if (seen.has(id)) continue
    seen.add(id)
    queue.push(id)
  }
  void run()
}

/** Queue every PDF in the library that has never been indexed (it has no page count yet). */
export function indexUnindexedPdfs(): void {
  const { items } = useLibrary.getState()
  queuePdfIndexing(items.filter((item) => item.kind === 'pdf' && item.deletedAt === null && item.pageCount === undefined).map((item) => item.id))
}
