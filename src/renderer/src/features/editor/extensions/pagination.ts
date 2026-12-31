import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/**
 * Pagination for the note editor.
 *
 * The note is one continuous ProseMirror document. This plugin measures the
 * rendered blocks and inserts invisible spacer widgets wherever content would
 * cross the bottom of a page, pushing it to the top of the next page. Pages
 * therefore behave like a word processor's: text flows from page to page as
 * you type, long paragraphs split between lines, headings stay with the text
 * that follows them, and footnotes are placed at the bottom of the page that
 * holds their reference.
 *
 * Everything is expressed as decorations, so the saved document contains no
 * layout artefacts and the same code lays out the on-screen view and the
 * hidden window used for PDF export.
 */

export interface PaginationConfig {
  pageWidth: number
  pageHeight: number
  marginTop: number
  /** Top margin of the first page, when its header is taller than the others (defaults to marginTop). */
  firstMarginTop?: number
  marginRight: number
  marginBottom: number
  marginLeft: number
  /** Vertical gap between page sheets on screen (0 when printing). */
  gap: number
  footnoteNumbering: 'page' | 'continuous'
}

export interface PageInfo {
  index: number
  /** Document position where this page's content starts. */
  startPos: number
  /** True when the page starts on a top-level block boundary. */
  cleanStart: boolean
  /** Y offset (from the top of the page) of the footnote separator, or null when the page has no footnotes. */
  footnoteTop: number | null
}

export interface PaginationStorage {
  config: PaginationConfig
  pages: PageInfo[]
  onLayout: ((pages: PageInfo[]) => void) | null
  /** Called when a layout pass confirms that nothing needs to move. */
  onStable: (() => void) | null
  schedule: () => void
}

interface PluginState {
  decorations: DecorationSet
  /** The layout the decorations were built from, with positions kept up to date as the document changes. */
  layout: LayoutResult | null
  configKey: string
}

export const paginationKey = new PluginKey<PluginState>('athar-pagination')

const FOOTNOTE_GAP = 14
const CONTAINERS = new Set(['bulletList', 'orderedList', 'listItem', 'blockquote'])
const KEEP_TOGETHER = new Set(['islamicBlock', 'callout'])

type SpacerKind = 'block' | 'inline' | 'row'

interface SpacerSpec {
  pos: number
  height: number
  kind: SpacerKind
}

interface FootnoteRef {
  id: string
  pos: number
  size: number
  height: number
  marker: HTMLElement
}

interface Unit {
  pos: number
  node: PMNode
  dom: HTMLElement
  top: number
  bottom: number
  splittable: boolean
  heading: boolean
  footnotes: FootnoteRef[]
}

interface Line {
  /** Natural (spacer-free) coordinates, relative to the editor root. */
  top: number
  bottom: number
  /** Measured client Y of the top of the line, used to locate its first character. */
  clientTop: number
  footnotes: FootnoteRef[]
}

interface PlacedFootnote {
  ref: FootnoteRef
  page: number
}

interface LayoutResult {
  spacers: SpacerSpec[]
  footnotes: { pos: number; size: number; number: number; top: number }[]
  pages: PageInfo[]
}

/** requestAnimationFrame that still fires in a hidden window (used for PDF export). */
function nextFrame(callback: () => void): void {
  let done = false
  const run = (): void => {
    if (done) return
    done = true
    callback()
  }
  requestAnimationFrame(run)
  setTimeout(run, 70)
}

function spacerElement(kind: SpacerKind, height: number): HTMLElement {
  if (kind === 'row') {
    const row = document.createElement('tr')
    row.className = 'pg-spacer pg-row'
    const cell = document.createElement('td')
    cell.colSpan = 100
    cell.style.height = `${height}px`
    row.appendChild(cell)
    return row
  }
  const element = document.createElement(kind === 'inline' ? 'span' : 'div')
  element.className = `pg-spacer pg-${kind}`
  element.style.height = `${height}px`
  element.contentEditable = 'false'
  const mask = document.createElement('span')
  mask.className = 'pg-mask'
  element.appendChild(mask)
  return element
}

const NO_FOOTNOTES: FootnoteRef[] = []
/** Whether a block holds a footnote; blocks never change, a changed one is a new block. */
const footnoteBlocks = new WeakMap<PMNode, boolean>()
function hasFootnote(node: PMNode): boolean {
  let found = footnoteBlocks.get(node)
  if (found === undefined) {
    found = false
    node.descendants((child) => {
      if (child.type.name === 'footnote') found = true
      return !found
    })
    footnoteBlocks.set(node, found)
  }
  return found
}

/**
 * The element of every top-level block, by position. Asking the editor for them one at a time makes it count from the
 * start of the note each time, which is slow in a long one; this goes through its list once.
 */
function topLevelDom(view: EditorView): Map<number, Node> {
  const found = new Map<number, Node>()
  const root = (view as unknown as { docView?: { children?: { node?: PMNode; nodeDOM?: Node | null; size: number }[] } }).docView
  let pos = 0
  for (const child of root?.children ?? []) {
    if (child.node && child.nodeDOM && child.size) found.set(pos, child.nodeDOM)
    pos += child.size
  }
  return found
}

function computeLayout(view: EditorView, config: PaginationConfig): LayoutResult {
  const root = view.dom as HTMLElement
  const doc = view.state.doc
  const rootRect = root.getBoundingClientRect()
  // Ratio between on-screen and layout pixels (the page stack is zoomed with a CSS transform).
  // The exact page width from the config is used: offsetWidth is rounded to whole pixels, and
  // even a 0.04 % error would add up to several pixels over a long document.
  const scale = rootRect.width / config.pageWidth || 1
  const localY = (clientY: number): number => (clientY - rootRect.top) / scale

  const step = config.pageHeight + config.gap
  const contentTop = (page: number): number => page * step + (page === 0 ? (config.firstMarginTop ?? config.marginTop) : config.marginTop)
  const contentBottom = (page: number): number => page * step + config.pageHeight - config.marginBottom
  const contentHeight = config.pageHeight - config.marginTop - config.marginBottom

  // Spacers from the previous pass are still in the DOM; subtracting them gives each
  // block's "natural" position, which is what the layout below is computed from.
  const existing = Array.from(root.querySelectorAll<HTMLElement>('.pg-spacer'))
    .map((element) => {
      const rect = element.getBoundingClientRect()
      return { top: localY(rect.top), height: rect.height / scale }
    })
    .sort((a, b) => a.top - b.top)
  // Height of all spacers before each one, so a long note does not add them up again for every block.
  const heightBefore = [0]
  for (const spacer of existing) heightBefore.push(heightBefore[heightBefore.length - 1] + spacer.height)
  const natural = (y: number): number => {
    let low = 0
    let high = existing.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (existing[middle].top < y - 0.01) low = middle + 1
      else high = middle
    }
    return y - heightBefore[low]
  }
  const blockDom = topLevelDom(view)

  // ── 1. Collect the units that may be moved to another page ──
  const units: (Unit | 'break')[] = []

  const footnotesIn = (node: PMNode, pos: number): FootnoteRef[] => {
    if (!hasFootnote(node)) return NO_FOOTNOTES
    const found: FootnoteRef[] = []
    node.descendants((child, offset) => {
      if (child.type.name !== 'footnote') return true
      const at = pos + 1 + offset
      const marker = view.nodeDOM(at) as HTMLElement | null
      const content = marker?.querySelector<HTMLElement>('.fn-content')
      if (marker && content) found.push({ id: child.attrs.id ?? String(at), pos: at, size: child.nodeSize, height: content.offsetHeight, marker })
      return false
    })
    return found
  }

  const pushUnit = (node: PMNode, pos: number, dom: HTMLElement, splittable: boolean): void => {
    const rect = dom.getBoundingClientRect()
    units.push({
      pos,
      node,
      dom,
      top: natural(localY(rect.top)),
      bottom: natural(localY(rect.bottom)),
      splittable,
      heading: node.type.name === 'heading',
      footnotes: footnotesIn(node, pos)
    })
  }

  const visit = (node: PMNode, pos: number): void => {
    const name = node.type.name
    if (name === 'pageBreak') {
      units.push('break')
      return
    }
    const dom = blockDom.get(pos) ?? view.nodeDOM(pos)
    if (!(dom instanceof HTMLElement)) return
    if (CONTAINERS.has(name)) {
      node.forEach((child, offset) => visit(child, pos + 1 + offset))
      return
    }
    if (KEEP_TOGETHER.has(name)) {
      // Quotation blocks and callouts stay in one piece unless they are nearly a page tall.
      const rect = dom.getBoundingClientRect()
      if (natural(localY(rect.bottom)) - natural(localY(rect.top)) > contentHeight * 0.85) {
        node.forEach((child, offset) => visit(child, pos + 1 + offset))
      } else {
        pushUnit(node, pos, dom, false)
      }
      return
    }
    if (name === 'table') {
      node.forEach((row, offset) => {
        const rowDom = view.nodeDOM(pos + 1 + offset)
        if (rowDom instanceof HTMLElement) pushUnit(row, pos + 1 + offset, rowDom, false)
      })
      return
    }
    pushUnit(node, pos, dom, node.isTextblock)
  }
  doc.forEach((child, offset) => visit(child, offset))

  // ── 2. Flow the units onto pages ──
  const spacers: SpacerSpec[] = []
  const placed: PlacedFootnote[] = []
  const pageStarts: { pos: number; clean: boolean }[] = [{ pos: 0, clean: true }]
  let page = 0
  let shift = 0
  let footnoteSpace = 0
  let footnotesOnPage = 0
  let unitsOnPage = 0
  let forceBreak = false

  const footnoteCost = (refs: FootnoteRef[], alreadyOnPage: number): number =>
    refs.reduce((sum, ref) => sum + ref.height, 0) + (refs.length && alreadyOnPage === 0 ? FOOTNOTE_GAP : 0)

  const fits = (bottom: number, refs: FootnoteRef[]): boolean =>
    bottom + shift <= contentBottom(page) - footnoteSpace - footnoteCost(refs, footnotesOnPage) + 0.5

  const accept = (refs: FootnoteRef[]): void => {
    footnoteSpace += footnoteCost(refs, footnotesOnPage)
    footnotesOnPage += refs.length
    for (const ref of refs) placed.push({ ref, page })
    unitsOnPage++
  }

  const startPage = (naturalTop: number, pos: number, kind: SpacerKind): void => {
    const height = contentTop(page + 1) - (naturalTop + shift)
    if (height > 0.25) {
      spacers.push({ pos, height, kind })
      shift += height
    }
    page++
    footnoteSpace = 0
    footnotesOnPage = 0
    unitsOnPage = 0
    pageStarts.push({ pos, clean: kind === 'block' && doc.resolve(pos).depth === 0 })
  }

  /** Where to put a spacer so that `pos` — and any list bullet or wrapper that starts with it — moves down. */
  const breakPoint = (pos: number): { pos: number; kind: SpacerKind } => {
    let resolved = doc.resolve(pos)
    while (resolved.depth > 0 && resolved.index() === 0) {
      pos = resolved.before()
      resolved = doc.resolve(pos)
    }
    return { pos, kind: resolved.parent.type.name === 'table' ? 'row' : 'block' }
  }

  const measureLines = (unit: Unit): Line[] => {
    const rects: { top: number; bottom: number }[] = []
    const markers = new Map<HTMLElement, number>()
    const walker = document.createTreeWalker(unit.dom, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node instanceof HTMLElement) {
          if (node.classList.contains('fn-content') || node.classList.contains('pg-spacer')) return NodeFilter.FILTER_REJECT
          return node.tagName === 'IMG' || node.tagName === 'BR' || node.classList.contains('fn') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
        }
        return NodeFilter.FILTER_ACCEPT
      }
    })
    const range = document.createRange()
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      let list: DOMRectList
      if (node instanceof HTMLElement) {
        list = node.getClientRects()
        if (node.classList.contains('fn') && list.length) markers.set(node, (list[0].top + list[0].bottom) / 2)
      } else {
        range.selectNodeContents(node)
        list = range.getClientRects()
      }
      for (const rect of Array.from(list)) if (rect.height > 0) rects.push({ top: rect.top, bottom: rect.bottom })
    }
    rects.sort((a, b) => a.top - b.top)
    const lines: { top: number; bottom: number }[] = []
    for (const rect of rects) {
      const current = lines[lines.length - 1]
      const middle = (rect.top + rect.bottom) / 2
      if (current && middle < current.bottom) {
        current.top = Math.min(current.top, rect.top)
        current.bottom = Math.max(current.bottom, rect.bottom)
      } else {
        lines.push({ ...rect })
      }
    }
    // Each footnote belongs to the line that carries its reference number.
    const lineOf = (ref: FootnoteRef): number => {
      const middle = markers.get(ref.marker)
      if (middle === undefined) return 0
      let index = 0
      for (let i = 0; i < lines.length; i++) if (lines[i].top <= middle + 1) index = i
      return index
    }
    return lines.map((line, index) => ({
      top: natural(localY(line.top)),
      bottom: natural(localY(line.bottom)),
      clientTop: line.top,
      footnotes: unit.footnotes.filter((ref) => lineOf(ref) === index)
    }))
  }

  /** Document position of the first character on a line (found by bisecting on rendered coordinates). */
  const lineStart = (unit: Unit, line: Line): number => {
    const skip = unit.footnotes.map((ref) => [ref.pos, ref.pos + ref.size] as const)
    const outside = (pos: number): number => {
      for (const [from, to] of skip) if (pos > from && pos < to) return from
      return pos
    }
    const onOrAfter = (pos: number): boolean => {
      const coords = view.coordsAtPos(outside(pos), 1)
      return (coords.top + coords.bottom) / 2 >= line.clientTop - 1
    }
    let low = unit.pos + 1
    let high = unit.pos + unit.node.nodeSize - 1
    while (low < high) {
      const middle = (low + high) >> 1
      if (onOrAfter(middle)) high = middle
      else low = middle + 1
    }
    return outside(low)
  }

  /** Split a paragraph across pages between lines. Returns false if it should move as a whole instead. */
  const placeLines = (unit: Unit): boolean => {
    const lines = measureLines(unit)
    if (lines.length < 2) return false
    // Count the lines that fit on the current page.
    let count = 0
    let space = footnoteSpace
    let notes = footnotesOnPage
    while (count < lines.length) {
      const cost = footnoteCost(lines[count].footnotes, notes)
      if (lines[count].bottom + shift > contentBottom(page) - space - cost + 0.5) break
      space += cost
      notes += lines[count].footnotes.length
      count++
    }
    if (count >= lines.length) {
      accept(unit.footnotes)
      return true
    }
    // Avoid leaving a single line alone at the bottom or top of a page.
    if (lines.length - count < 2) count = lines.length - 2
    if (count < 2) {
      if (unitsOnPage > 0) return false
      count = Math.max(1, count)
    }
    for (let i = 0; i < count; i++) accept(lines[i].footnotes)
    let index = count
    while (index < lines.length) {
      startPage(lines[index].top, lineStart(unit, lines[index]), 'inline')
      let taken = 0
      while (index < lines.length && (taken === 0 || fits(lines[index].bottom, lines[index].footnotes))) {
        accept(lines[index].footnotes)
        index++
        taken++
      }
    }
    return true
  }

  let previous: Unit | null = null
  let previousWasFirstOnPage = false
  for (const unit of units) {
    if (unit === 'break') {
      forceBreak = true
      continue
    }
    const moveToNextPage = (): void => {
      // Keep a heading on the same page as the block that follows it.
      if (previous?.heading && !previousWasFirstOnPage && previous.footnotes.length === 0 && unitsOnPage > 1) {
        const point = breakPoint(previous.pos)
        startPage(previous.top, point.pos, point.kind)
        accept([])
      } else {
        const point = breakPoint(unit.pos)
        startPage(unit.top, point.pos, point.kind)
      }
    }

    const firstOnPage = unitsOnPage === 0
    if (forceBreak) {
      forceBreak = false
      const point = breakPoint(unit.pos)
      startPage(unit.top, point.pos, point.kind)
      if (fits(unit.bottom, unit.footnotes) || !unit.splittable || !placeLines(unit)) accept(unit.footnotes)
    } else if (fits(unit.bottom, unit.footnotes)) {
      accept(unit.footnotes)
    } else if (unit.splittable && placeLines(unit)) {
      // Split between lines.
    } else if (unitsOnPage > 0) {
      moveToNextPage()
      if (fits(unit.bottom, unit.footnotes) || !unit.splittable || !placeLines(unit)) accept(unit.footnotes)
    } else {
      // Taller than a page and cannot be split (e.g. a very large image): let it overflow.
      accept(unit.footnotes)
    }
    previous = unit
    previousWasFirstOnPage = firstOnPage
  }

  // ── 3. Footnote numbers and positions ──
  const footnotes: LayoutResult['footnotes'] = []
  const footnoteTops: (number | null)[] = pageStarts.map(() => null)
  let running = 0
  for (let index = 0; index < pageStarts.length; index++) {
    const onPage = placed.filter((entry) => entry.page === index)
    if (!onPage.length) continue
    const total = onPage.reduce((sum, entry) => sum + entry.ref.height, 0)
    let y = contentBottom(index) - total
    footnoteTops[index] = y - index * step - FOOTNOTE_GAP / 2
    onPage.forEach((entry, order) => {
      running++
      footnotes.push({ pos: entry.ref.pos, size: entry.ref.size, number: config.footnoteNumbering === 'page' ? order + 1 : running, top: y })
      y += entry.ref.height
    })
  }

  return {
    spacers,
    footnotes,
    pages: pageStarts.map((start, index) => ({ index, startPos: start.pos, cleanStart: start.clean, footnoteTop: footnoteTops[index] }))
  }
}

/**
 * Layout is deterministic, so two passes over an unchanged page agree to a tiny
 * fraction of a pixel. The tolerance must stay that small: accepting larger
 * differences page after page would let positions drift over a long document.
 */
const LAYOUT_TOLERANCE = 0.05

function sameLayout(a: LayoutResult | null, b: LayoutResult): boolean {
  if (!a || a.spacers.length !== b.spacers.length || a.footnotes.length !== b.footnotes.length || a.pages.length !== b.pages.length) return false
  for (let i = 0; i < a.spacers.length; i++) {
    const x = a.spacers[i]
    const y = b.spacers[i]
    if (x.pos !== y.pos || x.kind !== y.kind || Math.abs(x.height - y.height) > LAYOUT_TOLERANCE) return false
  }
  for (let i = 0; i < a.footnotes.length; i++) {
    const x = a.footnotes[i]
    const y = b.footnotes[i]
    if (x.pos !== y.pos || x.number !== y.number || Math.abs(x.top - y.top) > LAYOUT_TOLERANCE) return false
  }
  return true
}

class PaginationView {
  private pending = false
  private passes = 0
  private destroyed = false
  private observer: ResizeObserver
  private forcePublish = false
  private onFonts = (): void => this.schedule()

  constructor(
    private view: EditorView,
    private storage: PaginationStorage
  ) {
    storage.schedule = () => {
      this.passes = 0
      // Whoever asked for a layout pass may have started listening after the last one,
      // so the next result is delivered even if it has not changed.
      this.forcePublish = true
      this.schedule()
    }
    this.observer = new ResizeObserver(() => this.schedule())
    this.observer.observe(view.dom)
    document.fonts.addEventListener('loadingdone', this.onFonts)
    this.schedule()
  }

  update(view: EditorView, previous: { doc: PMNode }): void {
    this.view = view
    if (previous.doc !== view.state.doc) {
      this.passes = 0
      this.schedule()
    }
  }

  destroy(): void {
    this.destroyed = true
    this.observer.disconnect()
    document.fonts.removeEventListener('loadingdone', this.onFonts)
  }

  private schedule(): void {
    if (this.pending || this.destroyed) return
    this.pending = true
    nextFrame(() => {
      this.pending = false
      this.run()
    })
  }

  private run(): void {
    // A hidden tab has no layout to measure; pagination resumes when it is shown again.
    if (this.destroyed || !this.view.dom.isConnected || (this.view.dom as HTMLElement).offsetWidth === 0) return
    const config = this.storage.config
    const configKey = JSON.stringify(config)
    let layout: LayoutResult
    try {
      layout = computeLayout(this.view, config)
    } catch (error) {
      console.error('Pagination failed', error)
      return
    }
    const current = paginationKey.getState(this.view.state)
    if (current && configKey === current.configKey && sameLayout(current.layout, layout)) {
      this.passes = 0
      this.publish(layout.pages)
      this.storage.onStable?.()
      return
    }
    // Guard against oscillation: after a few corrective passes, keep what we have.
    if (this.passes++ > 10) {
      this.storage.onStable?.()
      return
    }
    const contentWidth = config.pageWidth - config.marginLeft - config.marginRight
    const decorations: Decoration[] = layout.spacers.map((spacer) =>
      Decoration.widget(spacer.pos, () => spacerElement(spacer.kind, spacer.height), {
        side: -1,
        marks: [],
        ignoreSelection: true,
        key: `pg-${spacer.kind}-${Math.round(spacer.height * 64)}`
      })
    )
    for (const note of layout.footnotes) {
      decorations.push(
        Decoration.node(note.pos, note.pos + note.size, {
          class: 'fn-placed',
          style: `--fn-num:"${note.number}";--fn-top:${note.top.toFixed(2)}px;--fn-left:${config.marginLeft}px;--fn-width:${contentWidth}px`
        })
      )
    }
    const tr = this.view.state.tr
      .setMeta(paginationKey, { decorations: DecorationSet.create(this.view.state.doc, decorations), layout, configKey } satisfies PluginState)
      .setMeta('addToHistory', false)
    this.view.dispatch(tr)
    this.publish(layout.pages)
    // Measure again to confirm the new spacers produced the intended layout.
    this.schedule()
  }

  private publish(pages: PageInfo[]): void {
    const before = this.storage.pages
    const changed =
      before.length !== pages.length ||
      pages.some((page, index) => page.startPos !== before[index].startPos || page.footnoteTop !== before[index].footnoteTop || page.cleanStart !== before[index].cleanStart)
    const force = this.forcePublish && this.storage.onLayout !== null
    if (!changed && !force) return
    this.storage.pages = pages
    if (this.storage.onLayout) {
      this.forcePublish = false
      this.storage.onLayout(pages)
    }
  }
}

export const DEFAULT_PAGINATION: PaginationConfig = {
  pageWidth: 794,
  pageHeight: 1123,
  marginTop: 96,
  marginRight: 96,
  marginBottom: 96,
  marginLeft: 96,
  gap: 24,
  footnoteNumbering: 'page'
}

export const Pagination = Extension.create<Record<string, never>, PaginationStorage>({
  name: 'pagination',

  addStorage() {
    return {
      config: DEFAULT_PAGINATION,
      pages: [{ index: 0, startPos: 0, cleanStart: true, footnoteTop: null }],
      onLayout: null,
      onStable: null,
      schedule: () => undefined
    }
  },

  addProseMirrorPlugins() {
    const storage = this.storage
    return [
      new Plugin<PluginState>({
        key: paginationKey,
        state: {
          init: () => ({ decorations: DecorationSet.empty, layout: null, configKey: '' }),
          apply(tr, value) {
            const next = tr.getMeta(paginationKey) as PluginState | undefined
            if (next) return next
            if (!tr.docChanged) return value
            // Keep the remembered layout aligned with the mapped decorations.
            const layout = value.layout && {
              ...value.layout,
              spacers: value.layout.spacers.map((spacer) => ({ ...spacer, pos: tr.mapping.map(spacer.pos, -1) })),
              footnotes: value.layout.footnotes.map((note) => ({ ...note, pos: tr.mapping.map(note.pos, 1) }))
            }
            return { decorations: value.decorations.map(tr.mapping, tr.doc), layout, configKey: value.configKey }
          }
        },
        props: {
          decorations(state) {
            return paginationKey.getState(state)?.decorations
          }
        },
        view: (view) => new PaginationView(view, storage)
      })
    ]
  }
})

/** Zero-based index of the page that contains a document position. */
export function pageOfPos(pages: PageInfo[], pos: number): number {
  let index = 0
  for (const page of pages) {
    if (page.startPos <= pos) index = page.index
    else break
  }
  return index
}
