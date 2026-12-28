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
}

interface Stacks {
  done: Entry[]
  undone: Entry[]
}

const stacks = new WeakMap<Editor, Stacks>()
const LIMIT = 100
const MERGE_MS = 800

function stacksOf(editor: Editor): Stacks {
  let found = stacks.get(editor)
  if (!found) {
    found = { done: [], undone: [] }
    stacks.set(editor, found)
    const created = found
    // A new text edit (not an undo or redo, nor a change the editor makes by itself, such as re-flowing the
    // pages) means the page changes that were undone can no longer be redone.
    editor.on('transaction', ({ transaction }) => {
      const fromHistory = !!transaction.getMeta('history$')
      if (transaction.docChanged && !fromHistory && transaction.getMeta('addToHistory') !== false) created.undone = []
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
    top.undo()
    own.undone.push({ ...top, depth: redoDepth(editor.state) })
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
    top.redo()
    own.done.push({ ...top, depth: undoDepth(editor.state), at: 0 })
    return true
  }
  return editor.commands.redo()
}
