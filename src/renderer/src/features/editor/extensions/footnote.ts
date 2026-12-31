import { Node, mergeAttributes } from '@tiptap/core'
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'
import { t } from '../../../i18n'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    footnote: {
      /** Insert a footnote at the cursor, or jump back to the text when already inside one. */
      insertFootnote: () => ReturnType
    }
  }
}

const newId = (): string => 'fn' + Math.random().toString(36).slice(2, 10)

/** Position and node of the footnote containing the selection, if any. */
export function footnoteAround(state: EditorState): { pos: number; size: number } | null {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (node.type.name === 'footnote') return { pos: $from.before(depth), size: node.nodeSize }
  }
  return null
}

/**
 * A footnote is an inline node that lives at its reference point in the text
 * and holds the footnote text as real, editable content. On screen the content
 * is lifted out of the line and placed at the bottom of whichever page the
 * reference falls on (positions and numbers come from the pagination plugin),
 * so footnotes follow their reference as text reflows.
 */
export const Footnote = Node.create({
  name: 'footnote',
  // Higher priority so keys pressed inside a footnote are handled here before any enclosing block.
  priority: 200,
  group: 'inline',
  inline: true,
  content: 'text*',
  isolating: true,
  defining: true,
  selectable: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-footnote'),
        renderHTML: (attrs) => ({ 'data-footnote': attrs.id })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-footnote]', contentElement: '.fn-content' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'fn' }), ['span', { class: 'fn-content', dir: 'auto' }, 0]]
  },

  renderText({ node }) {
    return ` [${node.textContent}] `
  },

  addCommands() {
    return {
      insertFootnote:
        () =>
        ({ state, tr, dispatch }) => {
          const inside = footnoteAround(state)
          if (inside) {
            // Already in a footnote: return to the reference in the main text.
            if (dispatch) dispatch(tr.setSelection(TextSelection.create(tr.doc, inside.pos + inside.size)).scrollIntoView())
            return true
          }
          const { $to } = state.selection
          if (!$to.parent.isTextblock || !$to.parent.type.spec.content?.includes('inline')) return false
          if (dispatch) {
            const placeholder = t('Footnote')
            // The footnote is written in the same font as the text it belongs to (its size stays the footnote size).
            const textStyle = state.schema.marks.textStyle
            const marks = (state.storedMarks ?? $to.marks())
              .filter((mark) => mark.type === textStyle && mark.attrs.fontFamily)
              .map((mark) => textStyle.create({ ...mark.attrs, fontSize: null }))
            const node = this.type.create({ id: newId() }, state.schema.text(placeholder, marks))
            const pos = state.selection.to
            tr.insert(pos, node)
            // Select the placeholder so typing replaces it straight away.
            tr.setSelection(TextSelection.create(tr.doc, pos + 1, pos + 1 + placeholder.length))
            dispatch(tr.scrollIntoView())
          }
          return true
        }
    }
  },

  addKeyboardShortcuts() {
    const exitAfter = (): boolean => {
      const { state, view } = this.editor
      const inside = footnoteAround(state)
      if (!inside) return false
      view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, inside.pos + inside.size)).scrollIntoView())
      return true
    }
    return {
      'Mod-Alt-f': () => this.editor.commands.insertFootnote(),
      Enter: exitAfter,
      Escape: exitAfter,
      Backspace: () => {
        const { state, view } = this.editor
        const { selection } = state
        if (!selection.empty) return false
        const inside = footnoteAround(state)
        if (inside) {
          // At the very start of a footnote: never merge it into the surrounding text.
          return selection.$from.parentOffset === 0 && selection.$from.parent.type.name === 'footnote'
        }
        const before = selection.$from.nodeBefore
        if (before?.type.name === 'footnote') {
          // First Backspace selects the footnote, the second deletes it.
          view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, selection.from - before.nodeSize)))
          return true
        }
        return false
      },
      Delete: () => {
        const { state, view } = this.editor
        const { selection } = state
        if (!selection.empty) return false
        if (footnoteAround(state)) {
          const { $from } = selection
          return $from.parent.type.name === 'footnote' && $from.parentOffset === $from.parent.content.size
        }
        const after = selection.$from.nodeAfter
        if (after?.type.name === 'footnote') {
          view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, selection.from)))
          return true
        }
        return false
      },
      // Arrow keys step over a footnote instead of wandering into its text.
      ArrowLeft: () => {
        const { state, view } = this.editor
        const { selection } = state
        if (!selection.empty || footnoteAround(state)) return false
        const before = selection.$from.nodeBefore
        if (before?.type.name !== 'footnote') return false
        view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, selection.from - before.nodeSize)))
        return true
      },
      ArrowRight: () => {
        const { state, view } = this.editor
        const { selection } = state
        if (!selection.empty || footnoteAround(state)) return false
        const after = selection.$from.nodeAfter
        if (after?.type.name !== 'footnote') return false
        view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, selection.from + after.nodeSize)))
        return true
      }
    }
  },

  addProseMirrorPlugins() {
    const type = this.type
    return [
      new Plugin({
        key: new PluginKey('footnoteIntegrity'),
        // Keep ids unique (pasting a copy duplicates them) and drop footnotes whose text was deleted.
        appendTransaction(transactions, _old, state) {
          if (!transactions.some((transaction) => transaction.docChanged)) return null
          const seen = new Set<string>()
          const fixes: { pos: number; size: number; action: 'renumber' | 'remove' }[] = []
          state.doc.descendants((node, pos) => {
            if (node.type !== type) return true
            if (node.content.size === 0) fixes.push({ pos, size: node.nodeSize, action: 'remove' })
            else if (!node.attrs.id || seen.has(node.attrs.id)) fixes.push({ pos, size: node.nodeSize, action: 'renumber' })
            else seen.add(node.attrs.id)
            return false
          })
          if (!fixes.length) return null
          const tr = state.tr
          for (const fix of fixes.reverse()) {
            if (fix.action === 'remove') tr.delete(fix.pos, fix.pos + fix.size)
            else tr.setNodeAttribute(fix.pos, 'id', newId())
          }
          return tr
        },
        props: {
          // Right after a footnote at the end of a line the browser shows the caret inside the footnote text,
          // so typed characters would land in the footnote. Insert them in the main text ourselves.
          handleKeyDown(view, event) {
            if (view.composing || event.key.length !== 1 || event.metaKey || (event.ctrlKey && !event.altKey)) return false
            const { state } = view
            const { selection } = state
            if (!selection.empty || footnoteAround(state)) return false
            const before = selection.$from.nodeBefore
            if (before?.type !== type) return false
            const marks = state.storedMarks ?? state.doc.resolve(selection.from - before.nodeSize).marks()
            view.dispatch(state.tr.insert(selection.from, state.schema.text(event.key, marks)).scrollIntoView())
            return true
          },
          handleClickOn(view, _pos, node, nodePos, event) {
            if (node.type !== type) return false
            const target = event.target as HTMLElement
            const content = target.closest('.fn-content')
            if (!content) {
              // Clicked the reference number in the text: go to the footnote.
              const end = nodePos + node.nodeSize - 1
              view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)).scrollIntoView())
              view.focus()
              return true
            }
            // Clicked the number in front of the footnote text: go back to the reference.
            const rect = content.getBoundingClientRect()
            const first = view.coordsAtPos(nodePos + 1)
            const rtl = getComputedStyle(content).direction === 'rtl'
            const onNumber = event.clientY < first.bottom + 2 && (rtl ? event.clientX > first.right + 1 && event.clientX <= rect.right : event.clientX < first.left - 1 && event.clientX >= rect.left)
            if (onNumber) {
              view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, nodePos + node.nodeSize)).scrollIntoView())
              view.focus()
              return true
            }
            return false
          }
        }
      })
    ]
  }
})
