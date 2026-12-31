import type { Editor } from '@tiptap/core'
import { closeHistory, redoDepth, undoDepth } from '@tiptap/pm/history'

/**
 * Undo and redo for changes that live outside the text, such as the page margins dragged on the ruler, the
 * page colour and Page setup. As in Google Docs, Ctrl+Z steps back through these and through text edits in
 * the order they were made.
 *
 * Each change is remembered with how deep the text's own undo history was at that moment. Undo takes back
 * the newest page change when no text edit has been made since it (the text history is at that same depth);
 * otherwise it undoes the text. Redo works the same way the other way round.
 */
interface Entry {
  undo: () => void
  redo: () => void
  depth: number
  /** Changes of the same kind made in quick succession (dragging round a colour picker) merge into one step. */
  kind: string
  at: number
  /** It belongs to the text edit made at the same moment (deleting a page, with the drawings on it): both go together. */
  linked?: boolean
}

interface Stacks {
  done: Entry[]
  undone: Entry[]
  /** How deep the text's undo history was after the last change. */
  depth: number
}

const stacks = new WeakMap<Editor, Stacks>()
const LIMIT = 100
const MERGE_MS = 800

function stacksOf(editor: Editor): Stacks {
  let found = stacks.get(editor)
  if (!found) {
    found = { done: [], undone: [], depth: undoDepth(editor.state) }
    stacks.set(editor, found)
    const created = found
    // A new text edit (not an undo or redo, nor a change the editor makes by itself, such as re-flowing the
    // pages) means the page changes that were undone can no longer be redone.
    editor.on('transaction', ({ transaction }) => {
      const fromHistory = !!transaction.getMeta('history$')
      if (transaction.docChanged && !fromHistory && transaction.getMeta('addToHistory') !== false) created.undone = []
      const depth = undoDepth(editor.state)
      // The text's history keeps a limited number of steps and drops the oldest together. Count the page changes
      // from the same new beginning, or they would be undone at the wrong moment from then on.
      if (!fromHistory && depth < created.depth) {
        const dropped = created.depth + 1 - depth
        created.done = created.done.map((entry) => ({ ...entry, depth: entry.depth - dropped })).filter((entry) => entry.depth >= (entry.linked ? 1 : 0))
      }
      created.depth = depth
    })
  }
  return found
}

/** Remember a change made outside the text so that Ctrl+Z can take it back. */
export function recordPageChange(editor: Editor | null | undefined, kind: string, undo: () => void, redo: () => void): void {
  if (!editor || editor.isDestroyed) return
  const own = stacksOf(editor)
  const now = Date.now()
  const top = own.done[own.done.length - 1]
  // Start a fresh text-undo step, so typing straight after this change is undone separately from it.
  editor.view.dispatch(closeHistory(editor.state.tr))
  const depth = undoDepth(editor.state)
  if (top && top.kind === kind && top.depth === depth && now - top.at < MERGE_MS) {
    top.redo = redo
    top.at = now
  } else {
    own.done.push({ undo, redo, depth, kind, at: now })
    if (own.done.length > LIMIT) own.done.shift()
  }
  own.undone = []
}

/**
 * Make a change to the text and to something outside it as one step. `change` edits the text and returns how to take
 * back and repeat the rest of it, or null if nothing was done.
 */
export function recordLinkedChange(editor: Editor, change: () => { undo: () => void; redo: () => void } | null): boolean {
  const own = stacksOf(editor)
  editor.view.dispatch(closeHistory(editor.state.tr))
  const before = editor.state.doc
  const other = change()
  if (!other) return false
  const linked = editor.state.doc !== before
  editor.view.dispatch(closeHistory(editor.state.tr))
  own.done.push({ ...other, depth: undoDepth(editor.state), kind: 'pages', at: Date.now(), linked })
  if (own.done.length > LIMIT) own.done.shift()
  own.undone = []
  return true
}

/** When the change to whole pages that would be undone (or redone) next was made (or undone); 0 if another comes first. */
export function newestLinkedChange(editor: Editor, way: 'undo' | 'redo'): number {
  const own = stacks.get(editor)
  const list = way === 'undo' ? own?.done : own?.undone
  const top = list?.[list.length - 1]
  if (!top || top.kind !== 'pages') return 0
  return top.depth === (way === 'undo' ? undoDepth(editor.state) : redoDepth(editor.state)) ? top.at : 0
}

export function canUndoNote(editor: Editor): boolean {
  const own = stacks.get(editor)
  const top = own?.done[own.done.length - 1]
  return (!!top && top.depth === undoDepth(editor.state)) || editor.can().undo()
}

export function canRedoNote(editor: Editor): boolean {
  const own = stacks.get(editor)
  const top = own?.undone[own.undone.length - 1]
  return (!!top && top.depth === redoDepth(editor.state)) || editor.can().redo()
}

/** Undo the newest change, whether to the text or to the page. */
export function undoNote(editor: Editor): boolean {
  const own = stacksOf(editor)
  const top = own.done[own.done.length - 1]
  if (top && top.depth === undoDepth(editor.state)) {
    own.done.pop()
    if (top.linked) editor.commands.undo()
    top.undo()
    own.undone.push({ ...top, depth: redoDepth(editor.state), at: Date.now() })
    return true
  }
  return editor.commands.undo()
}

/** Redo the change most recently undone, whether to the text or to the page. */
export function redoNote(editor: Editor): boolean {
  const own = stacksOf(editor)
  const top = own.undone[own.undone.length - 1]
  if (top && top.depth === redoDepth(editor.state)) {
    own.undone.pop()
    if (top.linked) editor.commands.redo()
    top.redo()
    own.done.push({ ...top, depth: undoDepth(editor.state), at: top.kind === 'pages' ? Date.now() : 0 })
    return true
  }
  return editor.commands.redo()
}
