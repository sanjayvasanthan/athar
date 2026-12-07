import { Extension } from '@tiptap/core'
import { Slice, type Node as PMNode, type ResolvedPos } from '@tiptap/pm/model'
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection, type Transaction } from '@tiptap/pm/state'
import type { Mappable } from '@tiptap/pm/transform'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

type Side = 'before' | 'after'

const isLine = (node: PMNode | null | undefined): boolean => node?.type.name === 'horizontalRule'

/**
 * A caret standing beside a horizontal line, as in Google Docs: at its start ("before") or its end
 * ("after"). The browser cannot put its own caret next to an <hr>, so this selection is drawn by the
 * editor (see .line-caret-* in editor.css) and typing, Enter, Backspace and Delete are handled here.
 */
export class LineCaret extends Selection {
  readonly side: Side

  constructor($pos: ResolvedPos, side: Side) {
    super($pos, $pos)
    this.side = side
  }

  /** Position of the line itself. */
  get line(): number {
    return this.side === 'before' ? this.head : this.head - 1
  }

  static valid($pos: ResolvedPos, side: Side): boolean {
    return side === 'before' ? isLine($pos.nodeAfter) : isLine($pos.nodeBefore)
  }

  map(doc: PMNode, mapping: Mappable): Selection {
    const $pos = doc.resolve(mapping.map(this.head, this.side === 'before' ? 1 : -1))
    return LineCaret.valid($pos, this.side) ? new LineCaret($pos, this.side) : Selection.near($pos)
  }

  content(): Slice {
    return Slice.empty
  }

  eq(other: Selection): boolean {
    return other instanceof LineCaret && other.head === this.head && other.side === this.side
  }

  toJSON(): { type: string; pos: number; side: Side } {
    return { type: 'athar-line-caret', pos: this.head, side: this.side }
  }

  static fromJSON(doc: PMNode, json: { pos: number; side: Side }): Selection {
    const $pos = doc.resolve(json.pos)
    return LineCaret.valid($pos, json.side) ? new LineCaret($pos, json.side) : Selection.near($pos)
  }

  getBookmark(): { map: (mapping: Mappable) => ReturnType<LineCaret['getBookmark']>; resolve: (doc: PMNode) => Selection } {
    const { head, side } = this
    const bookmark = (pos: number): ReturnType<LineCaret['getBookmark']> => ({
      map: (mapping) => bookmark(mapping.map(pos)),
      resolve: (doc) => LineCaret.fromJSON(doc, { pos, side })
    })
    return bookmark(head)
  }
}
// The editor draws this caret itself, so the browser's caret is hidden while it is shown.
;(LineCaret.prototype as { visible: boolean }).visible = false
try {
  Selection.jsonID('athar-line-caret', LineCaret as unknown as Parameters<typeof Selection.jsonID>[1])
} catch {
  // Already registered (the module was loaded twice during development).
}

/** Whether the line is laid out right to left, where "before" is on the right. */
function lineIsRtl(view: EditorView, linePos: number): boolean {
  const dom = view.nodeDOM(linePos)
  return dom instanceof HTMLElement && getComputedStyle(dom).direction === 'rtl'
}

function caretAt(tr: Transaction, pos: number, side: Side): Transaction {
  return tr.setSelection(new LineCaret(tr.doc.resolve(pos), side))
}

/** Leave the line for the text before (-1) or after (1) it. */
function leave(view: EditorView, caret: LineCaret, direction: -1 | 1): boolean {
  const { state } = view
  const from = direction < 0 ? caret.line : caret.line + 1
  view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(from), direction)).scrollIntoView())
  return true
}

function handleKey(view: EditorView, event: KeyboardEvent): boolean {
  const caret = view.state.selection
  if (!(caret instanceof LineCaret) || event.ctrlKey || event.metaKey || event.altKey) return false
  const { state } = view
  const { tr, schema } = state
  const pos = caret.head
  const $pos = caret.$head
  const emptyBlock = (node: PMNode | null | undefined): boolean => !!node && node.isTextblock && node.content.size === 0

  switch (event.key) {
    case 'Backspace':
      if (caret.side === 'after') {
        // Like Backspace after a character: the line goes.
        tr.delete(caret.line, caret.line + 1)
        view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(caret.line), -1)).scrollIntoView())
        return true
      }
      if (emptyBlock($pos.nodeBefore)) {
        const before = $pos.nodeBefore as PMNode
        tr.delete(pos - before.nodeSize, pos)
        view.dispatch(caretAt(tr, pos - before.nodeSize, 'before').scrollIntoView())
        return true
      }
      return leave(view, caret, -1)

    case 'Delete':
      if (caret.side === 'before') {
        tr.delete(caret.line, caret.line + 1)
        view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(caret.line), 1)).scrollIntoView())
        return true
      }
      if (emptyBlock($pos.nodeAfter)) {
        tr.delete(pos, pos + ($pos.nodeAfter as PMNode).nodeSize)
        view.dispatch(caretAt(tr, pos, 'after').scrollIntoView())
        return true
      }
      return leave(view, caret, 1)

    case 'Enter': {
      if (event.shiftKey) return false
      const paragraph = schema.nodes.paragraph.create()
      tr.insert(pos, paragraph)
      // Before the line: the line moves down and the caret stays with it. After it: a new line to type on.
      if (caret.side === 'before') caretAt(tr, pos + paragraph.nodeSize, 'before')
      else tr.setSelection(TextSelection.create(tr.doc, pos + 1))
      view.dispatch(tr.scrollIntoView())
      return true
    }

    case 'ArrowLeft':
    case 'ArrowRight': {
      const towardsStart = (event.key === 'ArrowLeft') !== lineIsRtl(view, caret.line)
      if (event.shiftKey) {
        // Shift+arrow across the line selects it.
        if ((caret.side === 'after') === towardsStart) view.dispatch(tr.setSelection(NodeSelection.create(state.doc, caret.line)))
        return true
      }
      if (caret.side === 'before') return towardsStart ? leave(view, caret, -1) : (view.dispatch(caretAt(tr, caret.line + 1, 'after')), true)
      return towardsStart ? (view.dispatch(caretAt(tr, caret.line, 'before')), true) : leave(view, caret, 1)
    }

    case 'ArrowUp':
      return event.shiftKey ? false : leave(view, caret, -1)
    case 'ArrowDown':
      return event.shiftKey ? false : leave(view, caret, 1)
    case 'Home':
      view.dispatch(caretAt(tr, caret.line, 'before'))
      return true
    case 'End':
      view.dispatch(caretAt(tr, caret.line + 1, 'after'))
      return true
    default:
      return false
  }
}

/** Notes and headers: click beside a horizontal line to put the caret at its start or end. */
export const LineCaretExtension = Extension.create({
  name: 'lineCaret',
  // Before the other keyboard handlers, which do not know this kind of selection.
  priority: 1000,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('athar-line-caret'),
        props: {
          decorations: (state) => {
            const caret = state.selection
            if (!(caret instanceof LineCaret)) return null
            return DecorationSet.create(state.doc, [Decoration.node(caret.line, caret.line + 1, { class: caret.side === 'before' ? 'line-caret-before' : 'line-caret-after' })])
          },

          handleClick: (view, _pos, event) => {
            const line = (event.target as HTMLElement | null)?.closest?.('hr')
            if (!line || !view.dom.contains(line) || event.shiftKey || !view.editable) return false
            const linePos = view.posAtDOM(line, 0)
            if (!isLine(view.state.doc.nodeAt(linePos))) return false
            // The half that was clicked decides the side, as in Google Docs.
            const rect = line.getBoundingClientRect()
            const leftHalf = event.clientX < rect.left + rect.width / 2
            const side: Side = leftHalf !== lineIsRtl(view, linePos) ? 'before' : 'after'
            view.dispatch(caretAt(view.state.tr, side === 'before' ? linePos : linePos + 1, side))
            view.focus()
            return true
          },

          // Double-click selects the line itself (to copy or delete it).
          handleDoubleClick: (view, _pos, event) => {
            const line = (event.target as HTMLElement | null)?.closest?.('hr')
            if (!line || !view.dom.contains(line)) return false
            const linePos = view.posAtDOM(line, 0)
            if (!isLine(view.state.doc.nodeAt(linePos))) return false
            view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, linePos)))
            return true
          },

          handleKeyDown: (view, event) => handleKey(view, event),

          // Typing beside a line starts a new paragraph on that side of it.
          handleTextInput: (view, _from, _to, text) => {
            const caret = view.state.selection
            if (!(caret instanceof LineCaret)) return false
            const { tr, schema } = view.state
            const marks = view.state.storedMarks ?? undefined
            tr.insert(caret.head, schema.nodes.paragraph.create(null, schema.text(text, marks)))
            view.dispatch(tr.setSelection(TextSelection.create(tr.doc, caret.head + 1 + text.length)).scrollIntoView())
            return true
          }
        }
      })
    ]
  }
})
