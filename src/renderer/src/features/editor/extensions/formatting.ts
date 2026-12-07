import { Extension, Mark, mergeAttributes } from '@tiptap/core'
import type { Mark as PMMark } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import { TextStyle } from '@tiptap/extension-text-style'
import { runFontStack } from '../../../fonts/fonts'

export type TextDirection = 'ltr' | 'rtl' | null
export type TextCase = 'lower' | 'upper' | 'title'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    atharFormatting: {
      setFontSize: (size: string | null) => ReturnType
      /** Change the font size of the selection by `delta` points (Google Docs' − / + buttons). */
      stepFontSize: (delta: number, base: number) => ReturnType
      setFontFamily: (name: string | null) => ReturnType
      /** null = automatic (decided by the first strong character of each paragraph). */
      setDirection: (direction: TextDirection) => ReturnType
      setLineHeight: (value: number | null) => ReturnType
      setParagraphSpacing: (spacing: { before?: number | null; after?: number | null }) => ReturnType
      /** Paragraph indentation in points (left, first line, right). */
      setIndent: (indent: { left?: number | null; firstLine?: number | null; right?: number | null }) => ReturnType
      /** Indent or outdent: list items move a level, other paragraphs move by half an inch. */
      changeIndent: (direction: 1 | -1) => ReturnType
      setTextCase: (mode: TextCase) => ReturnType
      setListStyle: (style: string | null) => ReturnType
      insertHonorific: (text: string) => ReturnType
    }
  }
}

/** Inline font-family for a text run given a font chosen in the toolbar (see fonts.ts). */
export function fontFamilyStyle(name: string): string {
  return `font-family: ${runFontStack(name)}`
}

const BLOCK_TYPES = ['paragraph', 'heading']
const LIST_TYPES = ['bulletList', 'orderedList']
const INDENT_STEP = 36 // points = half an inch, as in Google Docs
const SIZE_STEPS = [6, 7, 8, 9, 10, 11, 12, 14, 18, 24, 30, 36, 48, 60, 72, 96]

/** The first family named in a CSS font-family value (used when pasting from Google Docs or Word). */
function firstFamily(value: string): string | null {
  const first = value.split(',')[0]?.trim().replace(/^["']|["']$/g, '')
  if (!first || /^(var\(|inherit|initial|serif|sans-serif|monospace|system-ui|Athar )/.test(first)) return null
  return first
}

const pt = (value: string | null | undefined): number | null => {
  if (!value) return null
  const number = parseFloat(value)
  if (!Number.isFinite(number)) return null
  return value.endsWith('px') ? Math.round(number * 0.75 * 10) / 10 : value.endsWith('in') ? number * 72 : number
}

/** Font size / family on text runs; direction, spacing and indentation on paragraphs. */
export const Formatting = Extension.create({
  name: 'atharFormatting',

  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => {
              const size = pt(element.style.fontSize)
              return size ? `${size}pt` : null
            },
            renderHTML: (attrs) => (attrs.fontSize ? { style: `font-size: ${attrs.fontSize}` } : {})
          },
          fontFamily: {
            default: null,
            parseHTML: (element) => element.getAttribute('data-font') ?? (element.style.fontFamily ? firstFamily(element.style.fontFamily) : null),
            renderHTML: (attrs) => (attrs.fontFamily ? { 'data-font': attrs.fontFamily, style: fontFamilyStyle(attrs.fontFamily) } : {})
          }
        }
      },
      {
        types: [...BLOCK_TYPES, ...LIST_TYPES],
        attributes: {
          dir: {
            default: null,
            parseHTML: (element) => {
              const dir = element.getAttribute('dir')
              return dir === 'rtl' || dir === 'ltr' ? dir : null
            },
            // "auto" lets a paragraph that starts with Arabic flow right-to-left by itself.
            renderHTML: (attrs) => ({ dir: attrs.dir ?? 'auto' })
          }
        }
      },
      {
        types: LIST_TYPES,
        attributes: {
          listStyle: {
            default: null,
            parseHTML: (element) => element.getAttribute('data-list-style') ?? (element.style.listStyleType || null),
            renderHTML: (attrs) => (attrs.listStyle ? { 'data-list-style': attrs.listStyle, style: `list-style-type: ${attrs.listStyle}` } : {})
          }
        }
      },
      {
        types: BLOCK_TYPES,
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) => (element.style.lineHeight ? Number(element.style.lineHeight) || null : null),
            renderHTML: (attrs) => (attrs.lineHeight ? { style: `line-height: ${attrs.lineHeight}` } : {})
          },
          spaceBefore: {
            default: null,
            parseHTML: (element) => (element.dataset.spaceBefore ? Number(element.dataset.spaceBefore) : null),
            renderHTML: (attrs) => (attrs.spaceBefore != null ? { 'data-space-before': attrs.spaceBefore, style: `margin-top: ${attrs.spaceBefore}pt` } : {})
          },
          spaceAfter: {
            default: null,
            parseHTML: (element) => (element.dataset.spaceAfter ? Number(element.dataset.spaceAfter) : null),
            renderHTML: (attrs) => (attrs.spaceAfter != null ? { 'data-space-after': attrs.spaceAfter, style: `margin-bottom: ${attrs.spaceAfter}pt` } : {})
          },
          // Indents are stored in points and laid out with logical properties, so they follow the paragraph direction.
          indent: {
            default: null,
            parseHTML: (element) => (element.dataset.indent ? Number(element.dataset.indent) : pt(element.style.marginLeft)),
            renderHTML: (attrs) => (attrs.indent ? { 'data-indent': attrs.indent, style: `margin-inline-start: ${attrs.indent}pt` } : {})
          },
          firstLine: {
            default: null,
            parseHTML: (element) => (element.dataset.firstLine ? Number(element.dataset.firstLine) : pt(element.style.textIndent)),
            renderHTML: (attrs) => (attrs.firstLine ? { 'data-first-line': attrs.firstLine, style: `text-indent: ${attrs.firstLine}pt` } : {})
          },
          rightIndent: {
            default: null,
            parseHTML: (element) => (element.dataset.rightIndent ? Number(element.dataset.rightIndent) : null),
            renderHTML: (attrs) => (attrs.rightIndent ? { 'data-right-indent': attrs.rightIndent, style: `margin-inline-end: ${attrs.rightIndent}pt` } : {})
          }
        }
      }
    ]
  },

  addCommands() {
    return {
      setFontSize:
        (size) =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontSize: size }).removeEmptyTextStyle().run(),
      stepFontSize:
        (delta, base) =>
        ({ chain, editor }) => {
          const current = parseFloat(editor.getAttributes('textStyle').fontSize ?? '') || base
          // Like Google Docs: step by one point, clamped to 1–400.
          const next = Math.max(1, Math.min(400, Math.round(current) + delta))
          return chain().setMark('textStyle', { fontSize: `${next}pt` }).run()
        },
      setFontFamily:
        (name) =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontFamily: name }).removeEmptyTextStyle().run(),
      setDirection:
        (direction) =>
        ({ commands }) => {
          for (const type of [...BLOCK_TYPES, ...LIST_TYPES]) commands.updateAttributes(type, { dir: direction })
          return true
        },
      setLineHeight:
        (value) =>
        ({ commands }) => {
          for (const type of BLOCK_TYPES) commands.updateAttributes(type, { lineHeight: value })
          return true
        },
      setParagraphSpacing:
        (spacing) =>
        ({ commands }) => {
          const attrs: Record<string, number | null> = {}
          if (spacing.before !== undefined) attrs.spaceBefore = spacing.before
          if (spacing.after !== undefined) attrs.spaceAfter = spacing.after
          for (const type of BLOCK_TYPES) commands.updateAttributes(type, attrs)
          return true
        },
      setIndent:
        (indent) =>
        ({ commands }) => {
          const attrs: Record<string, number | null> = {}
          if (indent.left !== undefined) attrs.indent = indent.left && indent.left > 0 ? Math.round(indent.left * 10) / 10 : null
          if (indent.firstLine !== undefined) attrs.firstLine = indent.firstLine ? Math.round(indent.firstLine * 10) / 10 : null
          if (indent.right !== undefined) attrs.rightIndent = indent.right && indent.right > 0 ? Math.round(indent.right * 10) / 10 : null
          for (const type of BLOCK_TYPES) commands.updateAttributes(type, attrs)
          return true
        },
      changeIndent:
        (direction) =>
        ({ editor, commands, state, tr, dispatch }) => {
          if (editor.isActive('listItem') || editor.isActive('taskItem')) {
            const item = editor.isActive('taskItem') ? 'taskItem' : 'listItem'
            return direction > 0 ? commands.sinkListItem(item) : commands.liftListItem(item)
          }
          const { from, to } = state.selection
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (!BLOCK_TYPES.includes(node.type.name)) return true
            const current = Number(node.attrs.indent) || 0
            const next = Math.max(0, current + direction * INDENT_STEP)
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next || null })
            return false
          })
          if (dispatch) dispatch(tr)
          return true
        },
      setTextCase:
        (mode) =>
        ({ state, tr, dispatch }) => {
          const { from, to, empty } = state.selection
          if (empty) return false
          const convert = (text: string, atWordStart: boolean): string => {
            if (mode === 'lower') return text.toLocaleLowerCase()
            if (mode === 'upper') return text.toLocaleUpperCase()
            let start = atWordStart
            let out = ''
            for (const ch of text.toLocaleLowerCase()) {
              out += start ? ch.toLocaleUpperCase() : ch
              start = /\s/.test(ch)
            }
            return out
          }
          // Replace text node by node so formatting (bold, colours, fonts) is kept.
          const pieces: { from: number; to: number; text: string; marks: readonly PMMark[] }[] = []
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (!node.isText || !node.text) return true
            const start = Math.max(from, pos)
            const end = Math.min(to, pos + node.text.length)
            const before = state.doc.textBetween(Math.max(0, start - 1), start, '\n', '\n')
            pieces.push({ from: start, to: end, text: convert(node.text.slice(start - pos, end - pos), start === from ? /^\s?$/.test(before) : /\s$/.test(before)), marks: node.marks })
            return false
          })
          for (const piece of pieces.reverse()) tr.replaceWith(piece.from, piece.to, state.schema.text(piece.text, piece.marks))
          tr.setSelection(TextSelection.create(tr.doc, from, to))
          if (dispatch) dispatch(tr)
          return true
        },
      setListStyle:
        (style) =>
        ({ editor, commands }) => {
          const type = editor.isActive('orderedList') ? 'orderedList' : 'bulletList'
          return commands.updateAttributes(type, { listStyle: style })
        },
      insertHonorific:
        (text) =>
        ({ state, chain }) => {
          // Insert at the end of the selection so that nothing is ever replaced,
          // with a separating space when the preceding character needs one.
          const { to, $to } = state.selection
          const before = $to.parent.isTextblock ? $to.parent.textBetween(Math.max(0, $to.parentOffset - 1), $to.parentOffset, undefined, '￼') : ''
          const needsSpace = before !== '' && !/[\s(\[“"‘'«]/.test(before)
          // Keep the formatting at the cursor (font, size, colour, bold…) so the honorific matches its sentence.
          const carried = (state.storedMarks ?? $to.marks())
            .filter((mark) => !['link', 'comment', 'honorific'].includes(mark.type.name))
            .map((mark) => mark.toJSON() as { type: string; attrs?: Record<string, unknown> })
          return chain()
            .focus()
            .setTextSelection(to)
            .insertContent([
              ...(needsSpace ? [{ type: 'text', text: ' ', ...(carried.length ? { marks: carried } : {}) }] : []),
              { type: 'text', text, marks: [...carried, { type: 'honorific' }] }
            ])
            .unsetMark('honorific')
            .run()
        }
    }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Alt-r': () => this.editor.commands.setDirection('rtl'),
      'Mod-Alt-l': () => this.editor.commands.setDirection('ltr'),
      // Google Docs: Ctrl+Shift+. and Ctrl+Shift+, change the font size.
      'Mod-Shift-.': () => this.editor.commands.stepFontSize(1, 11),
      'Mod-Shift-,': () => this.editor.commands.stepFontSize(-1, 11),
      'Mod-]': () => this.editor.commands.changeIndent(1),
      'Mod-[': () => this.editor.commands.changeIndent(-1)
    }
  }
})

export { SIZE_STEPS }

/**
 * Marks an inserted honorific (رحمه اللّٰه, ﷺ …). The phrase is isolated as a
 * right-to-left run so it keeps its word order inside English sentences. It
 * takes the font of the surrounding text unless the note pins honorifics to a
 * particular font (the --honorific-font variable).
 */
export const Honorific = Mark.create({
  name: 'honorific',
  inclusive: false,
  // Lower priority than textStyle, so the honorific span sits inside the font span and can override it when pinned.
  priority: 90,
  parseHTML() {
    return [{ tag: 'span.honorific' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'honorific', dir: 'rtl', lang: 'ar' }), 0]
  }
})

/**
 * Tiptap's text style, with a corrected "remove empty text style" step.
 *
 * The original checks every node in the selection, including the blocks around
 * it, and treats a list, table, shaded box or Qur'an/ḥadīth block (none of which
 * carry text styles themselves) as "empty", removing the text style from
 * everything inside it. Changing the font or size of a few words in a list or a
 * quotation then wiped out their colour, font and size. Only text is checked here.
 */
export const SafeTextStyle = TextStyle.extend({
  addCommands() {
    return {
      ...this.parent?.(),
      removeEmptyTextStyle:
        () =>
        ({ tr }) => {
          const { from, to } = tr.selection
          tr.doc.nodesBetween(from, to, (node, pos) => {
            if (!node.isInline) return true
            const styled = node.marks.some((mark) => mark.type === this.type && Object.values(mark.attrs).some((value) => !!value))
            if (!styled && node.marks.some((mark) => mark.type === this.type)) tr.removeMark(pos, pos + node.nodeSize, this.type)
            return false
          })
          return true
        }
    }
  }
})
