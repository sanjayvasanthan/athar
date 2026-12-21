import { Node, mergeAttributes } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, Selection, TextSelection, type EditorState } from '@tiptap/pm/state'
import type { ComponentFrame, ComponentKind } from '@shared/types'

export interface IslamicBlockContent {
  arabic?: string
  translation?: string
  /** Reference line as ProseMirror inline JSON (plain text, or text with honorific marks). */
  reference?: Record<string, unknown>[]
  meta?: Record<string, unknown>
  frame?: ComponentFrame | null
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    islamic: {
      insertIslamicBlock: (kind: ComponentKind, content?: IslamicBlockContent) => ReturnType
      /** Replace the details of the block around the cursor (used by the "Edit details" dialog). */
      updateIslamicBlock: (content: IslamicBlockContent) => ReturnType
      setIslamicFrame: (frame: ComponentFrame | null) => ReturnType
      insertCallout: () => ReturnType
      setCalloutColor: (color: string) => ReturnType
      /** A line above and below the box, as for the author's text in many students' notes. */
      setCalloutRuled: (ruled: boolean) => ReturnType
      insertPageBreak: () => ReturnType
    }
  }
}

const PARTS = ['ibArabic', 'ibTranslation', 'ibRef'] as const

/** The Qur'an / ḥadīth / scholar block containing the selection. */
export function islamicBlockAround(state: EditorState): { pos: number; node: PMNode; partIndex: number } | null {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (node.type.name === 'islamicBlock') return { pos: $from.before(depth), node, partIndex: $from.index(depth) }
  }
  return null
}

export function calloutAround(state: EditorState): { pos: number; node: PMNode } | null {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (node.type.name === 'callout') return { pos: $from.before(depth), node }
  }
  return null
}

const textContent = (value?: string): Record<string, unknown>[] | undefined => (value ? [{ type: 'text', text: value }] : undefined)

/** The font chosen in the toolbar at the cursor (a font mark on the text there, or one waiting to be typed). */
export function cursorFontFamily(state: EditorState): string | null {
  const marks = state.storedMarks ?? state.selection.$from.marks()
  const style = marks.find((mark) => mark.type.name === 'textStyle' && mark.attrs.fontFamily)
  return (style?.attrs.fontFamily as string | undefined) ?? null
}

/** Give text items a font mark, keeping any marks they already have (honorifics in a reference). */
function withFont(items: Record<string, unknown>[] | undefined, font: string | null): Record<string, unknown>[] | undefined {
  if (!items || !font) return items
  return items.map((item) => {
    if (item.type !== 'text') return item
    const marks = ((item.marks as Record<string, unknown>[] | undefined) ?? []).filter((mark) => mark.type !== 'textStyle')
    return { ...item, marks: [...marks, { type: 'textStyle', attrs: { fontFamily: font } }] }
  })
}

function blockJson(kind: ComponentKind, content: IslamicBlockContent = {}, font: string | null = null): Record<string, unknown> {
  return {
    type: 'islamicBlock',
    attrs: { kind, frame: content.frame ?? null, meta: content.meta ?? {} },
    content: [
      { type: 'ibArabic', content: withFont(textContent(content.arabic), font) },
      { type: 'ibTranslation', content: withFont(textContent(content.translation), font) },
      { type: 'ibRef', content: content.reference?.length ? withFont(content.reference, font) : undefined }
    ]
  }
}

/** Start position of the content of part `index` inside the block at `pos`. */
function partStart(block: PMNode, pos: number, index: number): number {
  let offset = pos + 1
  for (let i = 0; i < index; i++) offset += block.child(i).nodeSize
  return offset + 1
}

/**
 * A structured quotation: Arabic text, its translation and a reference line.
 * One node type serves the Qur'an, ḥadīth and scholar components; `kind`
 * selects the styling, and `meta` keeps the structured details (sūrah, āyah,
 * collection, scholar …) that were entered when the block was created.
 * All three parts are ordinary rich text and stay fully editable.
 */
export const IslamicBlock = Node.create({
  name: 'islamicBlock',
  group: 'block',
  content: 'ibArabic ibTranslation ibRef',
  defining: true,

  addAttributes() {
    return {
      kind: {
        default: 'quran',
        parseHTML: (element) => element.getAttribute('data-islamic') ?? 'quran',
        renderHTML: (attrs) => ({ 'data-islamic': attrs.kind })
      },
      frame: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-frame'),
        renderHTML: (attrs) => (attrs.frame ? { 'data-frame': attrs.frame } : {})
      },
      meta: {
        default: {},
        parseHTML: (element) => {
          try {
            return JSON.parse(element.getAttribute('data-meta') ?? '{}')
          } catch {
            return {}
          }
        },
        renderHTML: (attrs) => (attrs.meta && Object.keys(attrs.meta).length ? { 'data-meta': JSON.stringify(attrs.meta) } : {})
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-islamic]' }]
  },

  addProseMirrorPlugins() {
    return [islamicInputPlugin]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { class: 'ib' }), 0]
  },

  addCommands() {
    return {
      insertIslamicBlock:
        (kind, content) =>
        ({ chain, state }) => {
          const { $from } = state.selection
          // Reuse an empty paragraph instead of leaving a blank line above the block.
          const emptyParagraph = $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0 && $from.depth === 1
          const at = emptyParagraph ? { from: $from.before(), to: $from.after() } : state.selection.to
          const focusPart = content?.arabic ? (content.translation ? 2 : 1) : 0
          // The block is written in the font chosen in the toolbar, like any other text typed there.
          const font = cursorFontFamily(state)
          return chain()
            .focus()
            .insertContentAt(at, blockJson(kind, content, font))
            .command(({ tr, dispatch }) => {
              // Put the cursor in the first part that still needs typing.
              let found: { pos: number; node: PMNode } | null = null
              tr.doc.nodesBetween(Math.max(0, tr.selection.from - 400), tr.doc.content.size, (node, pos) => {
                if (node.type.name === 'islamicBlock' && pos <= tr.selection.from) found = { pos, node }
                return node.type.name !== 'islamicBlock'
              })
              const target = found as { pos: number; node: PMNode } | null
              if (target && dispatch) {
                const start = partStart(target.node, target.pos, focusPart)
                tr.setSelection(TextSelection.create(tr.doc, start + target.node.child(focusPart).content.size))
              }
              return true
            })
            .command(({ tr }) => {
              // Keep typing in that font in an empty part too.
              if (font) tr.setStoredMarks([state.schema.marks.textStyle.create({ fontFamily: font })])
              return true
            })
            .scrollIntoView()
            .run()
        },

      updateIslamicBlock:
        (content) =>
        ({ state, tr, dispatch }) => {
          const around = islamicBlockAround(state)
          if (!around) return false
          if (dispatch) {
            const schema = state.schema
            const fill = (type: string, json?: Record<string, unknown>[]): PMNode => schema.nodes[type].create(null, json?.length ? json.map((item) => schema.nodeFromJSON(item)) : undefined)
            const { node, pos } = around
            // Rewritten text keeps the font, size and colour the part had.
            const restyle = (part: PMNode, text?: string): Record<string, unknown>[] | undefined => {
              const style = part.firstChild?.marks.find((mark) => mark.type.name === 'textStyle')
              return text ? [{ type: 'text', text, ...(style ? { marks: [style.toJSON()] } : {}) }] : undefined
            }
            const next = node.type.create({ ...node.attrs, meta: content.meta ?? node.attrs.meta, frame: content.frame === undefined ? node.attrs.frame : content.frame }, [
              content.arabic === undefined ? node.child(0) : fill('ibArabic', restyle(node.child(0), content.arabic)),
              content.translation === undefined ? node.child(1) : fill('ibTranslation', restyle(node.child(1), content.translation)),
              content.reference === undefined ? node.child(2) : fill('ibRef', content.reference)
            ])
            tr.replaceWith(pos, pos + node.nodeSize, next)
            tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 2)))
            dispatch(tr)
          }
          return true
        },

      setIslamicFrame:
        (frame) =>
        ({ state, tr, dispatch }) => {
          const around = islamicBlockAround(state)
          if (!around) return false
          if (dispatch) dispatch(tr.setNodeAttribute(around.pos, 'frame', frame))
          return true
        },

      insertCallout:
        () =>
        ({ commands }) =>
          commands.wrapIn('callout'),

      setCalloutRuled:
        (ruled) =>
        ({ state, tr, dispatch }) => {
          const around = calloutAround(state)
          if (!around) return false
          if (dispatch) dispatch(tr.setNodeAttribute(around.pos, 'ruled', ruled))
          return true
        },

      setCalloutColor:
        (color) =>
        ({ state, tr, dispatch }) => {
          const around = calloutAround(state)
          if (!around) return false
          if (dispatch) dispatch(tr.setNodeAttribute(around.pos, 'color', color))
          return true
        },

      insertPageBreak:
        () =>
        ({ state, tr, dispatch }) => {
          // Page breaks live between top-level blocks: put one after the current block.
          const { $to } = state.selection
          const after = $to.depth === 0 ? $to.pos : $to.after(1)
          if (dispatch) {
            const breakNode = state.schema.nodes.pageBreak.create()
            tr.insert(after, breakNode)
            const next = after + breakNode.nodeSize
            if (next >= tr.doc.content.size) tr.insert(next, state.schema.nodes.paragraph.create())
            tr.setSelection(Selection.near(tr.doc.resolve(next + 1)))
            dispatch(tr.scrollIntoView())
          }
          return true
        }
    }
  },

  addKeyboardShortcuts() {
    const moveToPart = (index: number, atEnd: boolean): boolean => {
      const { state, view } = this.editor
      const around = islamicBlockAround(state)
      if (!around) return false
      const start = partStart(around.node, around.pos, index)
      const pos = atEnd ? start + around.node.child(index).content.size : start
      view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, pos)).scrollIntoView())
      return true
    }
    const exitBelow = (): boolean => {
      const { state, view } = this.editor
      const around = islamicBlockAround(state)
      if (!around) return false
      const after = around.pos + around.node.nodeSize
      const tr = state.tr
      const next = tr.doc.nodeAt(after)
      if (!next || !next.isTextblock) tr.insert(after, state.schema.nodes.paragraph.create())
      tr.setSelection(TextSelection.create(tr.doc, after + 1))
      view.dispatch(tr.scrollIntoView())
      return true
    }
    const next = (): boolean => {
      const around = islamicBlockAround(this.editor.state)
      if (!around) return false
      return around.partIndex < PARTS.length - 1 ? moveToPart(around.partIndex + 1, true) : exitBelow()
    }
    const previous = (): boolean => {
      const around = islamicBlockAround(this.editor.state)
      if (!around || around.partIndex === 0) return false
      return moveToPart(around.partIndex - 1, true)
    }
    return {
      'Mod-Alt-q': () => this.editor.commands.insertIslamicBlock('quran'),
      'Mod-Alt-h': () => this.editor.commands.insertIslamicBlock('hadith'),
      'Mod-Alt-s': () => this.editor.commands.insertIslamicBlock('scholar'),
      'Mod-Enter': () => this.editor.commands.insertPageBreak(),
      Enter: next,
      Tab: next,
      'Shift-Tab': previous,
      Backspace: () => {
        const { state, view } = this.editor
        const { selection } = state
        const around = islamicBlockAround(state)
        if (!around || !selection.empty || selection.$from.parentOffset !== 0) return false
        if (around.node.textContent === '' && around.node.child(0).content.size === 0) {
          // An entirely empty block is removed with one Backspace.
          const tr = state.tr.replaceWith(around.pos, around.pos + around.node.nodeSize, state.schema.nodes.paragraph.create())
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, around.pos + 1)))
          return true
        }
        // Otherwise step to the previous part rather than merging parts together.
        return around.partIndex === 0 ? true : moveToPart(around.partIndex - 1, true)
      },
      Delete: () => {
        const { state } = this.editor
        const { selection } = state
        const around = islamicBlockAround(state)
        if (!around || !selection.empty) return false
        const { $from } = selection
        if ($from.parentOffset !== $from.parent.content.size) return false
        return around.partIndex === PARTS.length - 1 ? true : moveToPart(around.partIndex + 1, false)
      }
    }
  }
})

/**
 * When the reference is shown on the same line as the translation, the two
 * parts are adjacent inline boxes, and the browser would put text typed at the
 * very start of the reference into the end of the translation instead. Insert
 * that text through the editor state so it always lands in the right part.
 */
export const islamicInputPlugin = new Plugin({
  key: new PluginKey('athar-islamic-input'),
  props: {
    handleTextInput(view, _from, _to, text) {
      const { $from, from, to } = view.state.selection
      const name = $from.parent.type.name
      if ((name !== 'ibRef' && name !== 'ibTranslation') || $from.parentOffset !== 0) return false
      // Use the editor's own selection: the positions reported from the DOM may already point into the neighbouring part.
      view.dispatch(view.state.tr.insertText(text, from, to).scrollIntoView())
      return true
    }
  }
})

const part = (name: (typeof PARTS)[number], className: string, attrs: Record<string, string>): Node =>
  Node.create({
    name,
    content: 'inline*',
    defining: true,
    parseHTML() {
      return [{ tag: `p.${className}`, priority: 60 }]
    },
    renderHTML({ HTMLAttributes }) {
      return ['p', mergeAttributes(HTMLAttributes, { class: className, ...attrs }), 0]
    }
  })

export const IbArabic = part('ibArabic', 'ib-arabic', { dir: 'rtl', lang: 'ar' })
export const IbTranslation = part('ibTranslation', 'ib-translation', { dir: 'auto' })
export const IbRef = part('ibRef', 'ib-ref', { dir: 'auto' })

/** A shaded box for asides, clarifications and teacher's comments. */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      color: {
        default: '#f3f3f3',
        parseHTML: (element) => element.getAttribute('data-color') ?? '#f3f3f3',
        renderHTML: (attrs) => ({ 'data-color': attrs.color, style: `--callout-bg: ${attrs.color}` })
      },
      ruled: {
        default: false,
        parseHTML: (element) => element.hasAttribute('data-ruled'),
        renderHTML: (attrs) => (attrs.ruled ? { 'data-ruled': '' } : {})
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-callout]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '', class: 'callout' }), 0]
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Alt-c': () => this.editor.commands.insertCallout(),
      // Backspace in an empty first paragraph unwraps the callout.
      Backspace: () => {
        const { state } = this.editor
        const { selection } = state
        const around = calloutAround(state)
        if (!around || !selection.empty || selection.$from.parentOffset !== 0) return false
        if (selection.$from.parent.content.size !== 0 || around.node.childCount !== 1) return false
        return this.editor.commands.lift('callout')
      }
    }
  }
})

/** A manual page break. The pagination plugin starts a new page after it. */
export const PageBreak = Node.create({
  name: 'pageBreak',
  atom: true,
  selectable: true,
  draggable: false,

  parseHTML() {
    return [{ tag: 'div[data-page-break]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-page-break': '', class: 'page-break' })]
  },

  renderText() {
    return '\n'
  }
})
