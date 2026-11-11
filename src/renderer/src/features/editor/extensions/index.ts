import { Extension, type Extensions } from '@tiptap/core'
import { Color } from '@tiptap/extension-color'
import { Document } from '@tiptap/extension-document'
import { Highlight } from '@tiptap/extension-highlight'
import { Image } from '@tiptap/extension-image'
import { Link } from '@tiptap/extension-link'
import { Placeholder } from '@tiptap/extension-placeholder'
import { Subscript } from '@tiptap/extension-subscript'
import { Superscript } from '@tiptap/extension-superscript'
import { Table } from '@tiptap/extension-table'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import { TableRow } from '@tiptap/extension-table-row'
import { TextAlign } from '@tiptap/extension-text-align'
import { TextStyle } from '@tiptap/extension-text-style'
import { Underline } from '@tiptap/extension-underline'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { StarterKit } from '@tiptap/starter-kit'
import { followLink } from '../../links/links'
import { Find } from './find'
import { Footnote } from './footnote'
import { Formatting, Honorific } from './formatting'
import { Callout, IbArabic, IbRef, IbTranslation, IslamicBlock, PageBreak } from './islamic'
import { Pagination } from './pagination'

const PLACEHOLDERS: Record<string, string> = {
  ibArabic: 'النص العربي',
  ibTranslation: 'Translation',
  ibRef: 'Reference'
}

/** Tables can be shown without borders to lay text out in columns. */
const AtharTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      borderless: {
        default: false,
        parseHTML: (element) => element.hasAttribute('data-borderless'),
        renderHTML: (attrs) => (attrs.borderless ? { 'data-borderless': '' } : {})
      }
    }
  }
})

const AtharImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-width'),
        renderHTML: (attrs) => (attrs.width ? { 'data-width': attrs.width, style: `width: ${attrs.width}` } : {})
      }
    }
  }
})

/** Small behaviours that do not belong to a specific node. */
const EditorBehaviour = Extension.create({
  name: 'atharBehaviour',
  // Low priority: these shortcuts only apply when no node-specific handler took the key.
  priority: 50,

  addKeyboardShortcuts() {
    return {
      // Tab indents list items; elsewhere it types a tab-sized gap instead of leaving the editor.
      Tab: () => {
        if (this.editor.commands.sinkListItem('listItem')) return true
        if (this.editor.isActive('table')) return false
        return this.editor.commands.insertContent(' ')
      },
      'Shift-Tab': () => this.editor.commands.liftListItem('listItem')
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('athar-behaviour'),
        props: {
          // Ctrl+click (or a plain click in read-only views) follows links.
          handleClick: (view, _pos, event) => {
            const anchor = (event.target as HTMLElement).closest('a[href]')
            if (!anchor || !view.dom.contains(anchor)) return false
            if (!(event.ctrlKey || event.metaKey) && view.editable) return false
            followLink(anchor.getAttribute('href') ?? '')
            return true
          },
          // Images that point at the web are dropped on paste: Athar works offline and never fetches remote content.
          transformPastedHTML: (html) => html.replace(/<img\b[^>]*\bsrc=["']?(?!data:)[^>]*>/gi, '')
        },
        // Always keep an empty paragraph at the end so there is somewhere to click after a block or page break.
        appendTransaction: (_transactions, _old, state) => {
          const last = state.doc.lastChild
          if (last && last.type.name === 'paragraph') return null
          return state.tr.insert(state.doc.content.size, state.schema.nodes.paragraph.create()).setMeta('addToHistory', false)
        }
      })
    ]
  }
})

export function buildExtensions(): Extensions {
  return [
    // Manual page breaks are allowed between top-level blocks only.
    Document.extend({ content: '(block | pageBreak)+' }),
    StarterKit.configure({
      document: false,
      heading: { levels: [1, 2, 3, 4] },
      codeBlock: false,
      code: false,
      dropcursor: { color: '#5bb8f5', width: 2 },
      history: { depth: 300, newGroupDelay: 600 }
    }),
    Underline,
    TextStyle,
    Color,
    Highlight.configure({ multicolor: true }),
    Subscript,
    Superscript,
    TextAlign.configure({ types: ['heading', 'paragraph', 'ibArabic', 'ibTranslation', 'ibRef'], alignments: ['left', 'center', 'right', 'justify'] }),
    Link.configure({
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      protocols: ['athar'],
      HTMLAttributes: { rel: null, target: null }
    }),
    AtharImage.configure({ inline: false, allowBase64: true }),
    AtharTable.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    Placeholder.configure({
      includeChildren: true,
      showOnlyCurrent: false,
      placeholder: ({ node }) => PLACEHOLDERS[node.type.name] ?? ''
    }),
    Formatting,
    Honorific,
    Footnote,
    IslamicBlock,
    IbArabic,
    IbTranslation,
    IbRef,
    Callout,
    PageBreak,
    Pagination,
    Find,
    EditorBehaviour
  ]
}
