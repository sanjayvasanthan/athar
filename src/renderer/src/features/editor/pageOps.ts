import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Fragment } from '@tiptap/pm/model'
import { Selection } from '@tiptap/pm/state'
import type { InkPages } from '@shared/types'
import { toast } from '../../state/ui'
import type { PageInfo } from './extensions/pagination'

/**
 * Whole-page operations. Pages are produced by flowing text, so each operation
 * is expressed as an edit to the document (inserting page breaks, deleting or
 * swapping the content that currently sits on a page) plus the matching
 * re-indexing of handwriting, which is stored per page.
 */

function shiftInk(ink: InkPages, fromPage: number, by: number): InkPages {
  const out: InkPages = {}
  for (const [key, elements] of Object.entries(ink)) {
    const index = Number(key)
    out[index >= fromPage ? index + by : index] = elements
  }
  return out
}

const endOf = (editor: Editor): number => editor.state.doc.content.size

/** Position of the boundary between page `index` and the next one, rounded to a top-level block. */
function boundaryAfter(editor: Editor, pages: PageInfo[], index: number): number {
  const next = pages[index + 1]
  if (!next) return endOf(editor)
  const resolved = editor.state.doc.resolve(next.startPos)
  return resolved.depth === 0 ? next.startPos : resolved.after(1)
}

export function addPageAfter(editor: Editor, pages: PageInfo[], index: number, ink: InkPages): InkPages {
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
  return shiftInk(ink, index + 1, 1)
}

export function deletePage(editor: Editor, pages: PageInfo[], index: number, ink: InkPages): InkPages {
  const { state } = editor
  const from = pages[index]?.startPos ?? 0
  const to = pages[index + 1]?.startPos ?? endOf(editor)
  const tr = state.tr
  try {
    if (from <= 0 && to >= endOf(editor)) tr.replaceWith(0, endOf(editor), state.schema.nodes.paragraph.create())
    else if (to > from) tr.deleteRange(from, to)
  } catch {
    toast('This page could not be removed. Try deleting its content instead.', 'error')
    return ink
  }
  // A page break left dangling at the very end would only create an empty page.
  const last = tr.doc.lastChild
  if (last?.type.name === 'pageBreak' && tr.doc.childCount > 1) tr.delete(tr.doc.content.size - last.nodeSize, tr.doc.content.size)
  tr.setSelection(Selection.near(tr.doc.resolve(Math.min(from, tr.doc.content.size))))
  editor.view.dispatch(tr.scrollIntoView())
  const remaining: InkPages = {}
  for (const [key, elements] of Object.entries(ink)) {
    const page = Number(key)
    if (page === index) continue
    remaining[page > index ? page - 1 : page] = elements
  }
  return remaining
}

/** Swap page `index` with its neighbour. Returns the re-indexed ink, or null if the pages cannot be moved cleanly. */
export function movePage(editor: Editor, pages: PageInfo[], index: number, direction: -1 | 1, ink: InkPages): InkPages | null {
  const first = Math.min(index, index + direction)
  const second = first + 1
  if (first < 0 || second >= pages.length) return null
  const following = pages[second + 1]
  if (!pages[first].cleanStart || !pages[second].cleanStart || (following && !following.cleanStart)) {
    toast('These pages share a paragraph, list or table that runs across the page boundary. Add a page break (Ctrl+Enter) where the page should end, then move it.')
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
  const next: InkPages = { ...ink }
  const a = ink[first]
  const b = ink[second]
  delete next[first]
  delete next[second]
  if (b) next[first] = b
  if (a) next[second] = a
  return next
}
