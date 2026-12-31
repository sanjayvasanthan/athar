import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Fragment } from '@tiptap/pm/model'
import { Selection } from '@tiptap/pm/state'
import type { InkElement, InkPages } from '@shared/types'
import { t } from '../../i18n'
import { toast } from '../../state/ui'
import type { PageInfo } from './extensions/pagination'

/**
 * Whole-page operations. Pages are produced by flowing text, so each operation
 * is expressed as an edit to the document (inserting page breaks, deleting or
 * swapping the content that currently sits on a page) plus the matching
 * re-indexing of handwriting, which is stored per page.
 *
 * The re-indexing is described as a change and its reverse rather than as a
 * before-and-after picture, so undoing it keeps anything drawn in between.
 */
export interface PageChange {
  apply: (ink: InkPages) => InkPages
  revert: (ink: InkPages) => InkPages
}

/** Take page `at` away (later pages move up), and put it back with what was drawn on it. */
function removal(at: number): PageChange {
  // What was on the page, for each state it was removed from: the drawing history holds several.
  const removed = new WeakMap<InkPages, InkElement[] | undefined>()
  let latest: InkElement[] | undefined
  return {
    apply(ink) {
      const out: InkPages = {}
      for (const [key, elements] of Object.entries(ink)) {
        const page = Number(key)
        if (page !== at) out[page > at ? page - 1 : page] = elements
      }
      removed.set(out, ink[at])
      latest = ink[at]
      return out
    },
    revert(ink) {
      const out: InkPages = {}
      for (const [key, elements] of Object.entries(ink)) {
        const page = Number(key)
        out[page >= at ? page + 1 : page] = elements
      }
      const back = removed.has(ink) ? removed.get(ink) : latest
      if (back) out[at] = back
      return out
    }
  }
}

/** Make room for a new page `at`. */
function insertion(at: number): PageChange {
  const taken = removal(at)
  return { apply: taken.revert, revert: taken.apply }
}

function swap(a: number, b: number): PageChange {
  const swapped = (ink: InkPages): InkPages => {
    const { [a]: first, [b]: second, ...rest } = ink
    const out: InkPages = rest
    if (second) out[a] = second
    if (first) out[b] = first
    return out
  }
  return { apply: swapped, revert: swapped }
}

const endOf = (editor: Editor): number => editor.state.doc.content.size

/** Position of the boundary between page `index` and the next one, rounded to a top-level block. */
function boundaryAfter(editor: Editor, pages: PageInfo[], index: number): number {
  const next = pages[index + 1]
  if (!next) return endOf(editor)
  const resolved = editor.state.doc.resolve(next.startPos)
  return resolved.depth === 0 ? next.startPos : resolved.after(1)
}

export function addPageAfter(editor: Editor, pages: PageInfo[], index: number): PageChange {
  const { state } = editor
  const { pageBreak, paragraph } = state.schema.nodes
  const at = boundaryAfter(editor, pages, index)
  const atEnd = at >= endOf(editor)
  const precededByBreak = state.doc.resolve(at).nodeBefore?.type === pageBreak
  const nodes: PMNode[] = []
  if (!precededByBreak) nodes.push(pageBreak.create())
  nodes.push(paragraph.create())
  if (!atEnd) nodes.push(pageBreak.create())
  const tr = state.tr.insert(at, Fragment.fromArray(nodes))
  const cursor = at + (precededByBreak ? 0 : 1) + 1
  tr.setSelection(Selection.near(tr.doc.resolve(Math.min(cursor, tr.doc.content.size))))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  return insertion(index + 1)
}

export function deletePage(editor: Editor, pages: PageInfo[], index: number): PageChange | null {
  // A page past the end of the text holds only drawings.
  if (index >= pages.length) return removal(index)
  const { state } = editor
  const from = pages[index]?.startPos ?? 0
  const to = pages[index + 1]?.startPos ?? endOf(editor)
  const tr = state.tr
  try {
    if (from <= 0 && to >= endOf(editor)) tr.replaceWith(0, endOf(editor), state.schema.nodes.paragraph.create())
    else if (to > from) tr.deleteRange(from, to)
  } catch {
    toast(t('This page could not be removed. Try deleting its content instead.'), 'error')
    return null
  }
  // A page break left dangling at the very end would only create an empty page.
  const last = tr.doc.lastChild
  if (last?.type.name === 'pageBreak' && tr.doc.childCount > 1) tr.delete(tr.doc.content.size - last.nodeSize, tr.doc.content.size)
  tr.setSelection(Selection.near(tr.doc.resolve(Math.min(from, tr.doc.content.size))))
  editor.view.dispatch(tr.scrollIntoView())
  return removal(index)
}

/** Swap page `index` with its neighbour. Returns null if the pages cannot be moved cleanly. */
export function movePage(editor: Editor, pages: PageInfo[], index: number, direction: -1 | 1): PageChange | null {
  const first = Math.min(index, index + direction)
  const second = first + 1
  if (first < 0 || second >= pages.length) return null
  const following = pages[second + 1]
  if (!pages[first].cleanStart || !pages[second].cleanStart || (following && !following.cleanStart)) {
    toast(t('These pages share a paragraph, list or table that runs across the page boundary. Add a page break (Ctrl+Enter) where the page should end, then move it.'))
    return null
  }
  const { state } = editor
  const { pageBreak } = state.schema.nodes
  const start = pages[first].startPos
  const middle = pages[second].startPos
  const end = following ? following.startPos : endOf(editor)
  const children = (from: number, to: number): PMNode[] => {
    const nodes: PMNode[] = []
    state.doc.slice(from, to).content.forEach((node) => nodes.push(node))
    return nodes
  }
  const strip = (nodes: PMNode[]): PMNode[] => (nodes[nodes.length - 1]?.type === pageBreak ? nodes.slice(0, -1) : nodes)
  const firstNodes = strip(children(start, middle))
  const secondNodes = strip(children(middle, end))
  const swapped = [...secondNodes, pageBreak.create(), ...firstNodes, ...(following ? [pageBreak.create()] : [])]
  const tr = state.tr.replaceWith(start, end, Fragment.fromArray(swapped))
  tr.setSelection(Selection.near(tr.doc.resolve(Math.min(start + 1, tr.doc.content.size))))
  editor.view.dispatch(tr)
  return swap(first, second)
}
