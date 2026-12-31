import { Mark, Node, mergeAttributes, type Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { t } from '../../../i18n'
import { TextSelection } from '@tiptap/pm/state'
import { pageOfPos, type PaginationStorage } from './pagination'

/**
 * Google Docs–style document features that live in the content:
 * comment highlights, a table of contents, and the page-number field used in
 * headers and footers.
 */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    atharDocs: {
      setComment: (id: string) => ReturnType
      unsetComment: (id: string) => ReturnType
      insertTableOfContents: (style: 'numbers' | 'links') => ReturnType
      insertPageNumber: (kind?: 'page' | 'total') => ReturnType
    }
  }
}

// ───────────────────────── Comments ─────────────────────────

/** Highlights the text a comment is attached to. The comment itself is stored in the note's comment list. */
export const CommentMark = Mark.create({
  name: 'comment',
  inclusive: false,
  excludes: '',
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-comment'),
        renderHTML: (attrs) => ({ 'data-comment': attrs.id })
      }
    }
  },
  parseHTML() {
    return [{ tag: 'span[data-comment]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'comment-mark' }), 0]
  },
  addCommands() {
    return {
      setComment:
        (id) =>
        ({ commands }) =>
          commands.setMark(this.name, { id }),
      unsetComment:
        (id) =>
        ({ state, tr, dispatch }) => {
          const type = state.schema.marks.comment
          state.doc.descendants((node, pos) => {
            if (!node.isText) return true
            const mark = node.marks.find((candidate) => candidate.type === type && candidate.attrs.id === id)
            if (mark) tr.removeMark(pos, pos + node.nodeSize, mark)
            return false
          })
          if (dispatch) dispatch(tr)
          return true
        }
    }
  }
})

/** Positions of each comment's highlighted text, in document order. */
export function commentRanges(doc: PMNode): Map<string, { from: number; to: number; text: string }> {
  const out = new Map<string, { from: number; to: number; text: string }>()
  doc.descendants((node, pos) => {
    if (!node.isText) return true
    for (const mark of node.marks) {
      if (mark.type.name !== 'comment' || !mark.attrs.id) continue
      const existing = out.get(mark.attrs.id)
      if (existing) {
        existing.to = pos + node.nodeSize
        existing.text += node.text
      } else out.set(mark.attrs.id, { from: pos, to: pos + node.nodeSize, text: node.text ?? '' })
    }
    return false
  })
  return out
}

// ───────────────────────── Table of contents ─────────────────────────

export interface HeadingEntry {
  level: number
  text: string
  pos: number
}

export function headingsOf(doc: PMNode): HeadingEntry[] {
  const out: HeadingEntry[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      const text = node.textContent.trim()
      if (text) out.push({ level: Number(node.attrs.level) || 1, text, pos })
      return false
    }
    return node.type.name !== 'tableOfContents'
  })
  return out
}

export function goToPosition(editor: Editor, pos: number): void {
  const { state, view } = editor
  // Not scrolled into view straight away (that jumps): it glides there instead, below.
  view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(Math.min(pos + 1, state.doc.content.size)))))
  view.focus()
  // Glide the heading to the top of the visible area, like Google Docs.
  requestAnimationFrame(() => {
    const dom = view.domAtPos(Math.min(pos + 1, state.doc.content.size)).node as HTMLElement
    const element = dom.nodeType === 1 ? dom : dom.parentElement
    element?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  })
}

/**
 * A table of contents built from the note's headings. It updates itself as
 * headings change and, in the "numbers" style, shows the page each heading is on.
 */
export const TableOfContents = Node.create({
  name: 'tableOfContents',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      style: {
        default: 'numbers',
        parseHTML: (element) => element.getAttribute('data-toc') || 'numbers',
        renderHTML: (attrs) => ({ 'data-toc': attrs.style })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-toc]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { class: 'toc' })]
  },

  addNodeView() {
    return ({ editor, node }) => {
      const dom = document.createElement('div')
      dom.className = 'toc'
      dom.contentEditable = 'false'
      let style = node.attrs.style as string
      let last = ''

      const render = (): void => {
        const headings = headingsOf(editor.state.doc)
        const pages = (editor.storage.pagination as PaginationStorage | undefined)?.pages ?? []
        const entries = headings.map((heading) => ({ ...heading, page: pageOfPos(pages, heading.pos) + 1 }))
        const key = JSON.stringify([style, entries.map((entry) => [entry.level, entry.text, entry.page])])
        if (key === last) return
        last = key
        dom.replaceChildren()
        if (!entries.length) {
          const empty = document.createElement('p')
          empty.className = 'toc-empty'
          empty.textContent = t('Add headings (Format → Title or Heading) and they will appear here.')
          dom.appendChild(empty)
          return
        }
        for (const entry of entries) {
          const row = document.createElement('a')
          row.className = `toc-entry toc-level-${entry.level}`
          row.dir = 'auto'
          const text = document.createElement('span')
          text.className = 'toc-text'
          text.textContent = entry.text
          row.appendChild(text)
          if (style === 'numbers') {
            const leader = document.createElement('span')
            leader.className = 'toc-leader'
            const number = document.createElement('span')
            number.className = 'toc-page'
            number.textContent = String(entry.page)
            row.append(leader, number)
          }
          row.addEventListener('mousedown', (event) => {
            event.preventDefault()
            goToPosition(editor, entry.pos)
          })
          dom.appendChild(row)
        }
      }

      const onUpdate = (): void => render()
      editor.on('update', onUpdate)
      window.addEventListener('athar:layout', onUpdate)
      render()
      return {
        dom,
        update(updated) {
          if (updated.type.name !== 'tableOfContents') return false
          style = updated.attrs.style
          render()
          return true
        },
        ignoreMutation: () => true,
        destroy() {
          editor.off('update', onUpdate)
          window.removeEventListener('athar:layout', onUpdate)
        }
      }
    }
  },

  addCommands() {
    return {
      insertTableOfContents:
        (style) =>
        ({ chain }) =>
          chain().insertContent([{ type: 'tableOfContents', attrs: { style } }, { type: 'paragraph' }]).run()
    }
  }
})

// ───────────────────────── Page numbers ─────────────────────────

/** A field in a header or footer that shows the page number (or total page count) on each page. */
export const PageNumber = Node.create({
  name: 'pageNumber',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      kind: {
        default: 'page',
        parseHTML: (element) => element.getAttribute('data-page-number') || 'page',
        renderHTML: (attrs) => ({ 'data-page-number': attrs.kind })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-page-number]' }]
  },

  renderHTML({ HTMLAttributes, node }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'page-number-field' }), node.attrs.kind === 'total' ? '#' : '#']
  },

  renderText({ node }) {
    return node.attrs.kind === 'total' ? '{pages}' : '{page}'
  },

  addCommands() {
    return {
      insertPageNumber:
        (kind = 'page') =>
        ({ commands }) =>
          commands.insertContent({ type: 'pageNumber', attrs: { kind } })
    }
  }
})
