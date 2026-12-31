import { SCHEMA_VERSION } from '@shared/defaults'
import { findAll } from '@shared/text'
import type { InkElement, InkMarkup, PdfBookmark, PdfState } from '@shared/types'
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  FileDown,
  Highlighter,
  Link2,
  ListTree,
  Maximize2,
  Minimize2,
  PanelLeft,
  PenLine,
  Pencil,
  Search,
  Strikethrough,
  Trash2,
  Underline,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Popover, promptDialog } from '../../components/ui'
import { easeZoom, useLeaveRef } from '../../components/motion'
import { useLibrary } from '../../state/library'
import { reportError, toast } from '../../state/ui'
import { flushSession, useAutosave } from '../../state/autosave'
import { listenForNavigation } from '../../state/workspace'
import { InkToolbar } from '../ink/InkToolbar'
import { useInkController } from '../ink/controller'
import { newInkId } from '../ink/geometry'
import { copyLink } from '../links/links'
import { buildAnnotatedPdf } from './exportAnnotated'
import { PdfPage } from './PdfPage'
import { normalizeForms } from './arabic'
import { extractAllText, openPdf, PDF_TEXT_VERSION, type PDFDocumentProxy } from './pdfjs'
import { t } from '../../i18n'

const GAP = 14
const PADDING = 18
const EMPTY: InkElement[] = []
const MARK_COLORS = ['#ffe14d', '#a8e6a1', '#9fd4ff', '#ffb3d1', '#ffc48a']

interface Size {
  w: number
  h: number
}

export function PdfViewer({ itemId }: { itemId: string }): ReactNode {
  const [loaded, setLoaded] = useState<{ pdf: PDFDocumentProxy; state: PdfState; measured: Measured } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const task = openPdf(itemId)
    void (async () => {
      try {
        // If this book was closed a moment ago, let that finish saving first.
        const [pdf, state] = await Promise.all([task.promise, flushSession(`pdf:${itemId}`).then(() => window.athar.api.loadPdfState(itemId))])
        const measured = await measurePages(pdf, state.lastPage)
        if (!cancelled) setLoaded({ pdf, state, measured })
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason))
      }
    })()
    return () => {
      cancelled = true
      void task.destroy()
    }
  }, [itemId])

  if (error) {
    return (
      <div className="empty-state">
        <h2>{t('This PDF could not be opened')}</h2>
        <p>{error}</p>
      </div>
    )
  }
  if (!loaded) {
    return (
      <div className="empty-state note-loading">
        <div className="spinner" />
        <p>{t('Opening book…')}</p>
      </div>
    )
  }
  return <LoadedPdf key={itemId} itemId={itemId} pdf={loaded.pdf} initial={loaded.state} measured={loaded.measured} />
}

/** Page sizes known before the book is shown, and the size "Fit width" and "Fit page" are worked out from. */
interface Measured {
  sizes: Size[]
  fit: Size
}

/**
 * Measure some of the pages: the first, the one being opened, and others spread through the book. The rest are taken
 * to be like most of those until they come into view.
 *
 * The size to fit is settled here once. If it followed the page in view, a book with pages of different sizes would
 * change its zoom while scrolling, which moves another page into view, which changes the zoom again, without end.
 */
async function measurePages(pdf: PDFDocumentProxy, opening: number): Promise<Measured> {
  const count = pdf.numPages
  const numbers = new Set([1, Math.min(count, Math.max(1, opening))])
  const step = Math.max(1, count / 30)
  for (let at = 1; at <= count; at += step) numbers.add(Math.floor(at))
  const known = new Map<number, Size>()
  await Promise.all(
    [...numbers].map(async (number) => {
      try {
        const { width, height } = (await pdf.getPage(number)).getViewport({ scale: 1 })
        known.set(number, { w: width, h: height })
      } catch {
        // One page that cannot be read does not keep the others from opening.
      }
    })
  )
  const seen = new Map<string, { size: Size; times: number }>()
  for (const size of known.values()) {
    const key = `${Math.round(size.w)}x${Math.round(size.h)}`
    const entry = seen.get(key) ?? { size, times: 0 }
    entry.times++
    seen.set(key, entry)
  }
  const kinds = [...seen.values()].sort((a, b) => b.times - a.times)
  const usual = kinds[0]?.size ?? { w: 595, h: 842 }
  // Fit the largest size that is a real part of the book; an odd cover or fold-out does not make every page smaller.
  const real = kinds.filter((kind) => kind.times >= known.size * 0.2)
  const fit = { w: Math.max(usual.w, ...real.map((kind) => kind.size.w)), h: Math.max(usual.h, ...real.map((kind) => kind.size.h)) }
  return { sizes: Array.from({ length: count }, (_, index) => known.get(index + 1) ?? usual), fit }
}

interface SelectionInfo {
  anchor: { left: number; right: number; top: number; bottom: number }
  text: string
  byPage: Map<number, { x: number; y: number; w: number; h: number }[]>
}

type Rect = { x: number; y: number; w: number; h: number }

/** Join the many small boxes of a text selection into one box per line. */
function mergeRects(rects: Rect[]): Rect[] {
  const sorted = [...rects].sort((a, b) => a.y - b.y || a.x - b.x)
  const out: Rect[] = []
  for (const rect of sorted) {
    const line = out.find((candidate) => {
      const sameLine = Math.abs(candidate.y + candidate.h / 2 - (rect.y + rect.h / 2)) < Math.min(candidate.h, rect.h) * 0.55
      const touching = rect.x <= candidate.x + candidate.w + rect.h * 0.7 && rect.x + rect.w >= candidate.x - rect.h * 0.7
      return sameLine && touching
    })
    if (line) {
      const right = Math.max(line.x + line.w, rect.x + rect.w)
      const bottom = Math.max(line.y + line.h, rect.y + rect.h)
      line.x = Math.min(line.x, rect.x)
      line.y = Math.min(line.y, rect.y)
      line.w = right - line.x
      line.h = bottom - line.y
    } else {
      out.push({ ...rect })
    }
  }
  return out
}

/** The page (1-based) a named or explicit destination in the book points to. */
async function destinationPage(pdf: PDFDocumentProxy, target: unknown): Promise<number | null> {
  const dest = typeof target === 'string' ? await pdf.getDestination(target) : (target as unknown[] | null)
  if (!dest?.[0] && dest?.[0] !== 0) return null
  const index = typeof dest[0] === 'number' ? dest[0] : await pdf.getPageIndex(dest[0] as Parameters<PDFDocumentProxy['getPageIndex']>[0])
  return index + 1
}

function LoadedPdf({ itemId, pdf, initial, measured }: { itemId: string; pdf: PDFDocumentProxy; initial: PdfState; measured: Measured }): ReactNode {
  const name = useLibrary((state) => state.byId.get(itemId)?.name) ?? t('Document')
  const pageCount = pdf.numPages
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const viewerKey = useMemo(() => `pdf-${itemId}-${Math.random().toString(36).slice(2, 7)}`, [itemId])

  const [sizes, setSizes] = useState<Size[]>(measured.sizes)
  const [container, setContainer] = useState({ w: 0, h: 0 })
  const [fitMode, setFitMode] = useState<PdfState['fitMode']>(initial.fitMode)
  const [customZoom, setCustomZoom] = useState(initial.zoom || 1)
  const [range, setRange] = useState({ first: 0, last: 1 })
  const [currentPage, setCurrentPage] = useState(Math.min(pageCount, Math.max(1, initial.lastPage)))
  const [panel, setPanel] = useState<'thumbs' | 'bookmarks' | 'outline' | null>(null)
  // Panels and bars go the way they came instead of vanishing.
  const sideLeave = useLeaveRef<HTMLDivElement>({ how: 'slide-start', place: 'over', duration: 200 })
  const findLeave = useLeaveRef<HTMLDivElement>({ how: 'lift', duration: 150 })
  const annotateLeave = useLeaveRef<HTMLDivElement>({ how: 'lift', place: 'over', duration: 160 })
  const [annotating, setAnnotating] = useState(false)
  const [bookmarks, setBookmarks] = useState<PdfBookmark[]>(initial.bookmarks)
  const [fullscreen, setFullscreen] = useState(false)
  const [selection, setSelection] = useState<SelectionInfo | null>(null)
  const [flash, setFlash] = useState<{ page: number; text: string } | null>(null)

  // Search
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [pageTexts, setPageTexts] = useState<string[] | null>(null)
  const [indexed, setIndexed] = useState(0)
  const [matchIndex, setMatchIndex] = useState(0)
  const searchInput = useRef<HTMLInputElement>(null)

  // ───────────────────────── Persistence ─────────────────────────
  const latest = useRef({ annotations: initial.annotations, bookmarks, currentPage, fitMode, customZoom })
  latest.current.bookmarks = bookmarks
  latest.current.currentPage = currentPage
  latest.current.fitMode = fitMode
  latest.current.customZoom = customZoom

  const autosave = useAutosave({
    key: `pdf:${itemId}`,
    title: () => name,
    delay: () => 700,
    write: () => {
      const value = latest.current
      return window.athar.api.savePdfState({ schemaVersion: SCHEMA_VERSION, id: itemId, annotations: value.annotations, bookmarks: value.bookmarks, lastPage: value.currentPage, zoom: value.customZoom, fitMode: value.fitMode, updatedAt: Date.now() })
    },
    failed: () => t('Could not save annotations')
  })
  const markDirty = useCallback(() => autosave.markDirty(), [autosave])

  const ctl = useInkController(initial.annotations, (next) => {
    latest.current.annotations = next
    markDirty()
  })

  // Reading position, zoom and bookmarks are saved too (skip the very first render).
  const mounted = useRef(false)
  useEffect(() => {
    if (mounted.current) markDirty()
    mounted.current = true
  }, [currentPage, fitMode, customZoom, bookmarks, markDirty])

  // ───────────────────────── Layout ─────────────────────────
  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const observer = new ResizeObserver(() => setContainer({ w: element.clientWidth, h: element.clientHeight }))
    observer.observe(element)
    setContainer({ w: element.clientWidth, h: element.clientHeight })
    return () => observer.disconnect()
  }, [])

  const { fit } = measured
  const zoom = useMemo(() => {
    if (!container.w) return customZoom
    const fitWidth = (container.w - PADDING * 2) / fit.w
    if (fitMode === 'width') return Math.max(0.2, fitWidth)
    if (fitMode === 'page') return Math.max(0.2, Math.min(fitWidth, (container.h - PADDING * 2) / fit.h))
    return customZoom
  }, [container, fitMode, customZoom, fit])

  const [renderZoom, setRenderZoom] = useState(zoom)
  useEffect(() => {
    const timer = setTimeout(() => setRenderZoom(zoom), 140)
    return () => clearTimeout(timer)
  }, [zoom])

  const layout = useMemo(() => {
    const tops: number[] = new Array(pageCount)
    let y = PADDING
    let widest = 0
    for (let i = 0; i < pageCount; i++) {
      tops[i] = y
      y += sizes[i].h * zoom + GAP
      widest = Math.max(widest, sizes[i].w * zoom)
    }
    return { tops, height: y - GAP + PADDING, width: Math.max(container.w, widest + PADDING * 2) }
  }, [sizes, zoom, pageCount, container.w])

  const pageAt = useCallback(
    (y: number): number => {
      let low = 0
      let high = pageCount - 1
      while (low < high) {
        const middle = (low + high + 1) >> 1
        if (layout.tops[middle] <= y) low = middle
        else high = middle - 1
      }
      return low
    },
    [layout.tops, pageCount]
  )

  // Keep the same spot in view when the zoom changes.
  const anchor = useRef({ page: currentPage - 1, fraction: 0 })
  const restoring = useRef(true)
  const updateVisible = useCallback(() => {
    const element = scrollRef.current
    if (!element) return
    const first = pageAt(element.scrollTop)
    const last = pageAt(element.scrollTop + element.clientHeight)
    setRange((previous) => (previous.first === first && previous.last === last ? previous : { first, last }))
    const focus = pageAt(element.scrollTop + element.clientHeight * 0.35)
    setCurrentPage(focus + 1)
    const height = sizes[first].h * zoom
    anchor.current = { page: first, fraction: height > 0 ? (element.scrollTop - layout.tops[first]) / height : 0 }
  }, [pageAt, sizes, zoom, layout.tops])

  const scrollFrame = useRef(0)
  const onScroll = (): void => {
    if (restoring.current) return
    cancelAnimationFrame(scrollFrame.current)
    scrollFrame.current = requestAnimationFrame(updateVisible)
    if (selection) setSelection(null)
  }

  useLayoutEffect(() => {
    const element = scrollRef.current
    if (!element || !container.w) return
    restoring.current = true
    const { page, fraction } = anchor.current
    element.scrollTop = layout.tops[page] + fraction * sizes[page].h * zoom
    restoring.current = false
    updateVisible()
    // Only when the scale or viewport changes; scrolling itself is handled by onScroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, container.w, container.h])

  /** The page a gliding jump is heading for. */
  const heading = useRef<number | null>(null)
  useEffect(() => {
    const element = scrollRef.current
    const arrived = (): void => void (heading.current = null)
    element?.addEventListener('scrollend', arrived)
    return () => element?.removeEventListener('scrollend', arrived)
  }, [])

  // A page turned out to be another size than expected once it came near: if it is above, everything in view would
  // move, so scroll by as much. The view stays still.
  const laidOut = useRef({ layout, zoom, width: container.w })
  useLayoutEffect(() => {
    const before = laidOut.current
    laidOut.current = { layout, zoom, width: container.w }
    const element = scrollRef.current
    if (!element) return
    // Pages are centred across the widest one, so that is what sideways scrolling is measured from.
    if (before.layout.width !== layout.width && element.scrollWidth > element.clientWidth) element.scrollLeft += (layout.width - before.layout.width) / 2
    if (before.layout.tops === layout.tops || before.zoom !== zoom || before.width !== container.w) return
    if (heading.current !== null) {
      element.scrollTo({ top: layout.tops[heading.current] - 6, behavior: 'smooth' })
      return
    }
    let page = 0
    while (page < pageCount - 1 && before.layout.tops[page + 1] <= element.scrollTop) page++
    const moved = layout.tops[page] - before.layout.tops[page]
    if (Math.abs(moved) > 0.01) {
      restoring.current = true
      element.scrollTop += moved
      restoring.current = false
    }
    updateVisible()
  }, [layout, zoom, container.w, pageCount, updateVisible])

  // A zoom chosen with the buttons, keys or fit menu eases into place; one that follows the window's size does not.
  const pagesRef = useRef<HTMLDivElement>(null)
  const shownZoom = useRef(zoom)
  const zoomChoice = useRef({ fitMode, customZoom })
  useLayoutEffect(() => {
    const chosen = zoomChoice.current
    if (chosen.fitMode !== fitMode || chosen.customZoom !== customZoom) easeZoom(pagesRef.current, scrollRef.current, shownZoom.current, zoom)
    zoomChoice.current = { fitMode, customZoom }
    shownZoom.current = zoom
  }, [zoom, fitMode, customZoom])

  // Always read the newest layout, so a jump requested before the pane has been measured still lands correctly.
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const goToPage = useCallback(
    (number: number, smooth = false) => {
      const index = Math.max(0, Math.min(pageCount - 1, number - 1))
      anchor.current = { page: index, fraction: 0 }
      heading.current = smooth ? index : null
      scrollRef.current?.scrollTo({ top: layoutRef.current.tops[index] - 6, behavior: smooth ? 'smooth' : 'auto' })
    },
    [pageCount]
  )

  const onSize = useCallback((number: number, w: number, h: number) => {
    setSizes((current) => {
      const existing = current[number - 1]
      if (Math.abs(existing.w - w) < 0.5 && Math.abs(existing.h - h) < 0.5) return current
      const next = current.slice()
      next[number - 1] = { w, h }
      return next
    })
  }, [])

  // Links in the book: web addresses open in the browser, links to another page scroll there.
  const onLink = useCallback(
    (link: { url?: string; dest?: unknown }) => {
      if (link.url) {
        void window.athar.api.openExternal(link.url)
        return
      }
      void destinationPage(pdf, link.dest)
        .then((page) => page && goToPage(page, true))
        .catch(() => toast(t('That link does not point to a page.'), 'error'))
    },
    [pdf, goToPage]
  )

  const setZoom = (value: number): void => {
    setFitMode('custom')
    setCustomZoom(Math.max(0.2, Math.min(5, Math.round(value * 100) / 100)))
  }

  // ───────────────────────── Text index (search) ─────────────────────────
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const stored = await window.athar.api.loadPdfText(itemId)
      if (cancelled) return
      if (stored && stored.version >= PDF_TEXT_VERSION && stored.pages.length === pageCount) {
        setPageTexts(stored.pages)
        return
      }
      const pages = await extractAllText(pdf, () => cancelled, (done) => !cancelled && setIndexed(done))
      if (!pages || cancelled) return
      setPageTexts(pages)
      await window.athar.api.savePdfText(itemId, pages, pageCount, PDF_TEXT_VERSION).catch(() => undefined)
    })()
    return () => {
      cancelled = true
    }
  }, [itemId, pdf, pageCount])

  const matches = useMemo(() => {
    if (!pageTexts || query.trim().length < 2) return []
    const out: { page: number; index: number }[] = []
    for (let page = 0; page < pageTexts.length && out.length < 5000; page++) {
      const count = findAll(pageTexts[page], query, 500).length
      for (let index = 0; index < count; index++) out.push({ page: page + 1, index })
    }
    return out
  }, [pageTexts, query])

  const activeMatch = matches.length ? matches[Math.min(matchIndex, matches.length - 1)] : null

  const stepMatch = (direction: 1 | -1): void => {
    if (!matches.length) return
    const next = (Math.min(matchIndex, matches.length - 1) + direction + matches.length) % matches.length
    setMatchIndex(next)
    goToPage(matches[next].page)
  }

  const runSearch = useCallback(
    (value: string) => {
      setQuery(value)
      setMatchIndex(0)
    },
    []
  )

  // Jump to the first match at or after the current page whenever the result set changes.
  useEffect(() => {
    if (!matches.length) return
    const index = matches.findIndex((match) => match.page >= latest.current.currentPage)
    const start = index >= 0 ? index : 0
    setMatchIndex(start)
    goToPage(matches[start].page)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matches])

  const openSearch = useCallback(
    (value?: string) => {
      setSearchOpen(true)
      if (value !== undefined) runSearch(value)
      setTimeout(() => {
        searchInput.current?.focus()
        searchInput.current?.select()
      }, 0)
    },
    [runSearch]
  )

  // Links and search results that point into this book.
  useEffect(
    () =>
      listenForNavigation(itemId, (target) => {
        if (target.page) setTimeout(() => goToPage(target.page!), 60)
        if (target.find) setTimeout(() => openSearch(target.find), 120)
        if (target.quote && target.page) {
          setFlash({ page: target.page, text: target.quote })
          setTimeout(() => setFlash(null), 6000)
        }
      }),
    [itemId, goToPage, openSearch]
  )

  // ───────────────────────── Text selection ─────────────────────────
  const readSelection = (): void => {
    if (annotating) return
    const scroller = scrollRef.current
    const current = window.getSelection()
    if (!scroller || !current || current.isCollapsed || !current.rangeCount || !scroller.contains(current.anchorNode)) {
      setSelection(null)
      return
    }
    const text = current.toString().replace(/\s+/g, ' ').trim()
    if (!text) {
      setSelection(null)
      return
    }
    const pagesInView = Array.from(scroller.querySelectorAll<HTMLElement>('.pdf-page')).map((element) => ({ number: Number(element.dataset.page), box: element.getBoundingClientRect() }))
    const byPage = new Map<number, Rect[]>()
    let last: DOMRect | null = null
    for (const rect of Array.from(current.getRangeAt(0).getClientRects())) {
      if (rect.width < 1 || rect.height < 1) continue
      const centerX = rect.left + rect.width / 2
      const centerY = rect.top + rect.height / 2
      const page = pagesInView.find(({ box }) => centerX >= box.left && centerX <= box.right && centerY >= box.top && centerY <= box.bottom)
      // Ignore the boxes of whole layers that a long selection also reports.
      if (!page || rect.height > page.box.height * 0.2) continue
      const list = byPage.get(page.number) ?? []
      list.push({ x: (rect.left - page.box.left) / zoom, y: (rect.top - page.box.top) / zoom, w: rect.width / zoom, h: rect.height / zoom })
      byPage.set(page.number, list)
      last = rect
    }
    if (!last || !byPage.size) {
      setSelection(null)
      return
    }
    for (const [page, rects] of byPage) byPage.set(page, mergeRects(rects))
    setSelection({ anchor: { left: last.left, right: last.right, top: last.top, bottom: last.bottom }, text, byPage })
  }

  const addMarkup = (markup: InkMarkup['markup'], color: string): void => {
    if (!selection) return
    // Over several pages it is still one highlight, taken back by one Ctrl+Z.
    const changes = new Map<number, InkElement[]>()
    for (const [page, rects] of selection.byPage) {
      const element: InkMarkup = { id: newInkId(), type: 'markup', markup, color, rects, text: selection.text }
      changes.set(page - 1, [...(latest.current.annotations[page - 1] ?? []), element])
    }
    ctl.commitPages(changes)
    // The menu that was clicked is going away; keep the keyboard in the book, so Ctrl+Z works straight after.
    rootRef.current?.focus({ preventScroll: true })
    window.getSelection()?.removeAllRanges()
    setSelection(null)
  }

  // ───────────────────────── Bookmarks ─────────────────────────
  const bookmarked = bookmarks.some((bookmark) => bookmark.page === currentPage)
  const toggleBookmark = (): void => {
    if (bookmarked) setBookmarks(bookmarks.filter((bookmark) => bookmark.page !== currentPage))
    else {
      setBookmarks([...bookmarks, { id: newInkId(), page: currentPage, title: t('Page {currentPage}', { currentPage: currentPage }), createdAt: Date.now() }].sort((a, b) => a.page - b.page))
      toast(t('Bookmarked page {currentPage}', { currentPage: currentPage }), 'success')
    }
  }

  // ───────────────────────── Other commands ─────────────────────────
  useEffect(() => {
    const onChange = (): void => setFullscreen(document.fullscreenElement === rootRef.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggleFullscreen = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void rootRef.current?.requestFullscreen().catch(() => toast(t('Full-screen mode is not available.'), 'error'))
  }

  const exportAnnotated = async (): Promise<void> => {
    try {
      toast(t('Preparing the annotated copy…'))
      const original = await window.athar.api.readPdf(itemId)
      const bytes = await buildAnnotatedPdf(original, latest.current.annotations)
      const result = await window.athar.api.saveFile(`${t('{name} (annotated)', { name })}.pdf`, [{ name: t('PDF document'), extensions: ['pdf'] }], bytes)
      if (result.ok && result.path) {
        const path = result.path
        toast(t('Annotated copy saved to {path}', { path: path }), 'success', { label: t('Show in folder'), run: () => void window.athar.api.showItemInFolder(path) })
      } else if (result.error) toast(t('Export failed: {error}', { error: result.error }), 'error')
    } catch (error) {
      reportError(error, t('Could not export the annotated PDF'))
    }
  }

  const setAnnotateMode = (value: boolean): void => {
    setAnnotating(value)
    setSelection(null)
    if (value) window.getSelection()?.removeAllRanges()
    rootRef.current?.focus()
  }

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const mod = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    const inField = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
    if (mod && key === 'f') {
      event.preventDefault()
      openSearch()
    } else if (mod && (key === '=' || key === '+')) {
      event.preventDefault()
      setZoom(zoom * 1.15)
    } else if (mod && key === '-') {
      event.preventDefault()
      setZoom(zoom / 1.15)
    } else if (mod && key === '0') {
      event.preventDefault()
      setFitMode('width')
    } else if (mod && key === 'd') {
      event.preventDefault()
      setAnnotateMode(!annotating)
    } else if (inField) {
      return
    } else if (event.key === 'Escape') {
      if (searchOpen) setSearchOpen(false)
      else if (annotating) setAnnotateMode(false)
    } else if (mod && key === 'z' && !event.shiftKey) {
      event.preventDefault()
      ctl.undo()
    } else if (mod && (key === 'y' || (key === 'z' && event.shiftKey))) {
      event.preventDefault()
      ctl.redo()
    } else if (annotating && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault()
      ctl.deleteSelection()
    } else if (event.key === 'ArrowRight' || event.key === 'PageDown') {
      if (fitMode === 'page' || event.key === 'ArrowRight') {
        event.preventDefault()
        goToPage(currentPage + 1)
      }
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      if (fitMode === 'page' || event.key === 'ArrowLeft') {
        event.preventDefault()
        goToPage(currentPage - 1)
      }
    } else if (event.key === 'Home') {
      goToPage(1)
    } else if (event.key === 'End') {
      goToPage(pageCount)
    } else if (event.key === 'F11') {
      event.preventDefault()
      toggleFullscreen()
    }
  }

  const visible: number[] = []
  for (let index = Math.max(0, range.first - 1); index <= Math.min(pageCount - 1, range.last + 1); index++) visible.push(index)

  return (
    <div className={`pdf-pane ${fullscreen ? 'fullscreen' : ''}`} ref={rootRef} tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="toolbar">
        <button className={`icon-btn ${panel === 'thumbs' ? 'active' : ''}`} title={t('Page thumbnails')} onClick={() => setPanel(panel === 'thumbs' ? null : 'thumbs')}>
          <PanelLeft size={16} />
        </button>
        <button className={`icon-btn ${panel === 'bookmarks' ? 'active' : ''}`} title={t('Bookmarks')} onClick={() => setPanel(panel === 'bookmarks' ? null : 'bookmarks')}>
          <Bookmark size={16} />
        </button>
        <button className={`icon-btn ${panel === 'outline' ? 'active' : ''}`} title={t('Table of contents')} onClick={() => setPanel(panel === 'outline' ? null : 'outline')}>
          <ListTree size={16} />
        </button>
        <span className="tb-sep" />
        <button className="icon-btn" title={t('Previous page')} disabled={currentPage <= 1} onClick={() => goToPage(currentPage - 1)}>
          <ChevronLeft size={16} />
        </button>
        <input
          className="field compact"
          style={{ width: 52, textAlign: 'center' }}
          key={currentPage}
          defaultValue={currentPage}
          title={t('Go to page')}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              const value = Number((event.target as HTMLInputElement).value)
              if (value > 0) goToPage(value)
              ;(event.target as HTMLInputElement).blur()
            }
          }}
        />
        <span className="hint">{t('of')} {pageCount}</span>
        <button className="icon-btn" title={t('Next page')} disabled={currentPage >= pageCount} onClick={() => goToPage(currentPage + 1)}>
          <ChevronRight size={16} />
        </button>
        <span className="tb-sep" />
        <button className="icon-btn" title={t('Zoom out (Ctrl+−)')} onClick={() => setZoom(zoom / 1.15)}>
          <ZoomOut size={16} />
        </button>
        <span className="tb-value" style={{ textAlign: 'center', minWidth: 40 }}>
          {Math.round(zoom * 100)}%
        </span>
        <button className="icon-btn" title={t('Zoom in (Ctrl+=)')} onClick={() => setZoom(zoom * 1.15)}>
          <ZoomIn size={16} />
        </button>
        <button className={`icon-btn ${fitMode === 'width' ? 'active' : ''}`} title={t('Fit to width')} onClick={() => setFitMode('width')}>
          <span className="label">{t('Fit width')}</span>
        </button>
        <button className={`icon-btn ${fitMode === 'page' ? 'active' : ''}`} title={t('Fit whole page')} onClick={() => setFitMode('page')}>
          <span className="label">{t('Fit page')}</span>
        </button>
        <span className="tb-sep" />
        <button className={`icon-btn ${searchOpen ? 'active' : ''}`} title={t('Search in this book (Ctrl+F)')} onClick={() => (searchOpen ? setSearchOpen(false) : openSearch())}>
          <Search size={16} />
        </button>
        <span className="tb-spacer" />
        <button className={`icon-btn ${annotating ? 'active' : ''}`} title={t('Annotate: draw, write, shapes and text notes (Ctrl+D)')} onClick={() => setAnnotateMode(!annotating)}>
          <PenLine size={16} />
          <span className="label">{t('Annotate')}</span>
        </button>
        <button className={`icon-btn ${bookmarked ? 'active' : ''}`} title={bookmarked ? t('Remove bookmark from this page') : t('Bookmark this page')} onClick={toggleBookmark}>
          {bookmarked ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
        </button>
        <button className="icon-btn" title={t('Copy a link to this page (paste it into a note)')} onClick={() => void copyLink({ itemId, page: currentPage })}>
          <Link2 size={16} />
        </button>
        <button className="icon-btn" title={t('Export an annotated copy (the original is never changed)')} onClick={() => void exportAnnotated()}>
          <FileDown size={16} />
        </button>
        <button className="icon-btn" title={fullscreen ? t('Exit full screen (Esc)') : t('Full-screen reading (F11)')} onClick={toggleFullscreen}>
          {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>
      {annotating && (
        <div ref={annotateLeave} className="toolbar secondary">
          <InkToolbar ctl={ctl} withText />
          <span className="tb-spacer" />
          <button className="btn small primary" onClick={() => setAnnotateMode(false)}>
            {t('Done annotating')}
          </button>
        </div>
      )}

      <div className="pdf-body">
        {panel && (
          <div ref={sideLeave} className="pdf-side">
            {panel === 'thumbs' && <Thumbnails pdf={pdf} sizes={sizes} current={currentPage} onPick={(page) => goToPage(page)} />}
            {panel === 'bookmarks' && (
              <BookmarkList
                bookmarks={bookmarks}
                current={currentPage}
                onPick={(page) => goToPage(page)}
                onAdd={toggleBookmark}
                bookmarked={bookmarked}
                onRename={async (bookmark) => {
                  const title = await promptDialog({ title: t('Rename bookmark'), initial: bookmark.title })
                  if (title) setBookmarks(bookmarks.map((entry) => (entry.id === bookmark.id ? { ...entry, title } : entry)))
                }}
                onDelete={(bookmark) => setBookmarks(bookmarks.filter((entry) => entry.id !== bookmark.id))}
              />
            )}
            {panel === 'outline' && <Outline pdf={pdf} onPick={(page) => goToPage(page)} />}
          </div>
        )}
        <div
          className="pdf-scroll"
          ref={scrollRef}
          onScroll={onScroll}
          onWheel={() => void (heading.current = null)}
          onMouseUp={(event) => event.button === 0 && setTimeout(readSelection, 0)}
          onKeyUp={(event) => event.shiftKey && readSelection()}
          // Right-click opens the menu with Copy: put the highlight bar away so it does not cover the menu.
          onContextMenu={() => setSelection(null)}
        >
          <div ref={pagesRef} style={{ position: 'relative', width: layout.width, height: layout.height }}>
            {visible.map((index) => (
              <PdfPage
                key={index}
                pdf={pdf}
                viewerKey={viewerKey}
                number={index + 1}
                width={sizes[index].w}
                height={sizes[index].h}
                top={layout.tops[index]}
                left={(layout.width - sizes[index].w * zoom) / 2}
                zoom={zoom}
                renderZoom={renderZoom}
                elements={ctl.pages[index] ?? EMPTY}
                ctl={ctl}
                annotating={annotating}
                searchQuery={searchOpen && query.trim().length >= 2 ? query : ''}
                currentHit={searchOpen && activeMatch?.page === index + 1 ? activeMatch.index : -1}
                flash={flash?.page === index + 1 ? flash.text : ''}
                onSize={onSize}
                onLink={onLink}
              />
            ))}
          </div>
        </div>
        {searchOpen && (
          <div ref={findLeave} className="find-bar" onKeyDown={(event) => event.stopPropagation()}>
            <input
              ref={searchInput}
              className="field compact"
              dir="auto"
              placeholder={t('Search in this book')}
              style={{ width: 200 }}
              value={query}
              onChange={(event) => runSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') stepMatch(event.shiftKey ? -1 : 1)
                else if (event.key === 'Escape') setSearchOpen(false)
              }}
            />
            <span className="count">
              {!pageTexts ? t('Indexing {indexed}/{pageCount}…', { indexed: indexed, pageCount: pageCount }) : query.trim().length < 2 ? '' : matches.length ? t('{value} of {count}{value2}', { value: Math.min(matchIndex, matches.length - 1) + 1, count: matches.length, value2: matches.length >= 5000 ? '+' : '' }) : t('No results')}
            </span>
            <button className="icon-btn" title={t('Previous (Shift+Enter)')} disabled={!matches.length} onClick={() => stepMatch(-1)}>
              <ChevronUp size={15} />
            </button>
            <button className="icon-btn" title={t('Next (Enter)')} disabled={!matches.length} onClick={() => stepMatch(1)}>
              <ChevronDown size={15} />
            </button>
            <button className="icon-btn" title={t('Close (Esc)')} onClick={() => setSearchOpen(false)}>
              <X size={15} />
            </button>
          </div>
        )}
      </div>

      {selection && (
        <Popover anchor={selection.anchor} onClose={() => setSelection(null)} className="pdf-selection-menu">
          <div className="row" style={{ gap: 3 }} onMouseDown={(event) => event.preventDefault()}>
            <Highlighter size={15} style={{ margin: '0 3px', color: 'var(--text-dim)' }} />
            {MARK_COLORS.map((color) => (
              <button key={color} className="color-swatch" style={{ background: color, borderRadius: '50%' }} title={t('Highlight')} onClick={() => addMarkup('highlight', color)} />
            ))}
            <span className="tb-sep" />
            <button className="icon-btn" title={t('Underline')} onClick={() => addMarkup('underline', '#cc0000')}>
              <Underline size={15} />
            </button>
            <button className="icon-btn" title={t('Strikethrough')} onClick={() => addMarkup('strike', '#cc0000')}>
              <Strikethrough size={15} />
            </button>
            <span className="tb-sep" />
            <button
              className="icon-btn"
              title={t('Copy text')}
              onClick={() => {
                void navigator.clipboard.writeText(normalizeForms(window.getSelection()?.toString() || selection.text))
                toast(t('Copied'), 'success')
                setSelection(null)
              }}
            >
              <Copy size={15} />
            </button>
            <button
              className="icon-btn"
              title={t('Copy a link to this passage (paste it into a note)')}
              onClick={() => {
                const page = [...selection.byPage.keys()][0]
                void copyLink({ itemId, page, quote: selection.text.slice(0, 240) }, t('{name}, p. {page}', { name, page }))
                setSelection(null)
              }}
            >
              <Link2 size={15} />
            </button>
          </div>
        </Popover>
      )}
    </div>
  )
}

// ───────────────────────── Side panels ─────────────────────────

const Thumb = memo(function Thumb({ pdf, number, size, active, onPick }: { pdf: PDFDocumentProxy; number: number; size: Size; active: boolean; onPick: (page: number) => void }): ReactNode {
  const holder = useRef<HTMLButtonElement>(null)
  const [visible, setVisible] = useState(false)
  const width = 118
  const height = Math.round((width * size.h) / size.w)

  useEffect(() => {
    const element = holder.current
    if (!element) return
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setVisible(true), { rootMargin: '300px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (active) holder.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null
    void (async () => {
      try {
        const page = await pdf.getPage(number)
        if (cancelled) return
        const viewport = page.getViewport({ scale: (width * 1.5) / page.getViewport({ scale: 1 }).width })
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        const context = canvas.getContext('2d', { alpha: false })
        if (!context) return
        task = page.render({ canvasContext: context, viewport })
        await task.promise
        if (!cancelled) holder.current?.querySelector('.thumb-canvas')?.replaceChildren(canvas)
      } catch {
        // Thumbnail simply stays blank.
      }
    })()
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [visible, pdf, number])

  return (
    <button ref={holder} className={`pdf-thumb ${active ? 'active' : ''}`} onClick={() => onPick(number)}>
      <div className="thumb-canvas" style={{ width, height }} />
      <span>{number}</span>
    </button>
  )
})

function Thumbnails({ pdf, sizes, current, onPick }: { pdf: PDFDocumentProxy; sizes: Size[]; current: number; onPick: (page: number) => void }): ReactNode {
  return (
    <div className="pdf-thumbs">
      {sizes.map((size, index) => (
        <Thumb key={index} pdf={pdf} number={index + 1} size={size} active={current === index + 1} onPick={onPick} />
      ))}
    </div>
  )
}

function BookmarkList({ bookmarks, current, bookmarked, onPick, onAdd, onRename, onDelete }: { bookmarks: PdfBookmark[]; current: number; bookmarked: boolean; onPick: (page: number) => void; onAdd: () => void; onRename: (bookmark: PdfBookmark) => void; onDelete: (bookmark: PdfBookmark) => void }): ReactNode {
  return (
    <div className="pdf-list">
      <div className="pdf-list-head">
        <span>{t('Bookmarks')}</span>
        <button className="btn small" onClick={onAdd}>
          {bookmarked ? t('Remove from this page') : t('Add page {current}', { current: current })}
        </button>
      </div>
      {bookmarks.length === 0 && <p className="hint" style={{ padding: '4px 12px' }}>{t('No bookmarks yet. Bookmark a page to return to it quickly.')}</p>}
      {bookmarks.map((bookmark) => (
        <div key={bookmark.id} className={`pdf-list-row ${bookmark.page === current ? 'active' : ''}`} onClick={() => onPick(bookmark.page)}>
          <Bookmark size={14} />
          <span className="grow truncate" dir="auto">
            {bookmark.title}
          </span>
          <span className="hint">{bookmark.page}</span>
          <button className="icon-btn" title={t('Rename')} onClick={(event) => (event.stopPropagation(), onRename(bookmark))}>
            <Pencil size={13} />
          </button>
          <button className="icon-btn" title={t('Delete bookmark')} onClick={(event) => (event.stopPropagation(), onDelete(bookmark))}>
            <Trash2 size={13} />
          </button>
        </div>
      ))}
    </div>
  )
}

interface OutlineNode {
  title: string
  dest: unknown
  depth: number
}

function Outline({ pdf, onPick }: { pdf: PDFDocumentProxy; onPick: (page: number) => void }): ReactNode {
  const [nodes, setNodes] = useState<OutlineNode[] | null>(null)
  useEffect(() => {
    let cancelled = false
    void pdf
      .getOutline()
      .then((outline) => {
        if (cancelled) return
        const flat: OutlineNode[] = []
        const walk = (items: { title: string; dest: unknown; items?: unknown[] }[], depth: number): void => {
          for (const item of items) {
            flat.push({ title: item.title, dest: item.dest, depth })
            if (item.items?.length) walk(item.items as typeof items, depth + 1)
          }
        }
        walk((outline ?? []) as { title: string; dest: unknown; items?: unknown[] }[], 0)
        setNodes(flat)
      })
      .catch(() => !cancelled && setNodes([]))
    return () => {
      cancelled = true
    }
  }, [pdf])

  const open = async (node: OutlineNode): Promise<void> => {
    try {
      const page = await destinationPage(pdf, node.dest)
      if (page) onPick(page)
    } catch {
      toast(t('That entry does not point to a page.'), 'error')
    }
  }

  return (
    <div className="pdf-list">
      <div className="pdf-list-head">
        <span>{t('Contents')}</span>
      </div>
      {nodes === null && <div className="spinner" style={{ margin: 16 }} />}
      {nodes?.length === 0 && <p className="hint" style={{ padding: '4px 12px' }}>{t('This PDF has no table of contents.')}</p>}
      {nodes?.map((node, index) => (
        <div key={index} className="pdf-list-row" style={{ paddingInlineStart: 12 + node.depth * 14 }} onClick={() => void open(node)}>
          <span className="grow truncate" dir="auto" title={node.title}>
            {node.title}
          </span>
        </div>
      ))}
    </div>
  )
}
