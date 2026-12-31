import { Extension, type Extensions } from '@tiptap/core'
import { Color } from '@tiptap/extension-color'
import { Document } from '@tiptap/extension-document'
import { Highlight } from '@tiptap/extension-highlight'
import { Image } from '@tiptap/extension-image'
import { Link } from '@tiptap/extension-link'
import { Placeholder } from '@tiptap/extension-placeholder'
import { Subscript } from '@tiptap/extension-subscript'
import { Superscript } from '@tiptap/extension-superscript'
import { TableRow } from '@tiptap/extension-table-row'
import { TaskItem } from '@tiptap/extension-task-item'
import { TaskList } from '@tiptap/extension-task-list'
import { TextAlign } from '@tiptap/extension-text-align'
import { Underline } from '@tiptap/extension-underline'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { StarterKit } from '@tiptap/starter-kit'
import { t } from '../../../i18n'
import { toast } from '../../../state/ui'
import { pasteWithAllahMarks } from '../../islamic/arabic'
import { followLink } from '../../links/links'
import { insertPicture, pastedPictures, pictureFiles, readImage, withoutRemoteImages } from '../images'
import { redoNote, undoNote } from '../pageHistory'
import { Find } from './find'
import { Footnote } from './footnote'
import { Formatting, Honorific, SafeTextStyle } from './formatting'
import { CommentMark, PageNumber, TableOfContents } from './docs'
import { Callout, IbArabic, IbRef, IbTranslation, IslamicBlock, PageBreak } from './islamic'
import { LineCaretExtension } from './lineCaret'
import { Pagination } from './pagination'
import { AtharTable, TableCell, TableCommands, TableHeader } from './tables'

async function insertPictures(view: EditorView, files: File[], at?: number): Promise<void> {
  for (const file of files) {
    let src: string
    try {
      src = await readImage(file)
    } catch {
      toast(t('That image could not be read.'), 'error')
      continue
    }
    // The note may have been closed while a large photo was being read.
    if (view.isDestroyed) return
    insertPicture(view, src, at)
    at = undefined
  }
  view.focus()
}

const PLACEHOLDERS: Record<string, string> = {
  ibArabic: 'النص العربي',
  ibTranslation: 'Translation',
  // Bracketed so an empty reference reads as a separate field from the translation before it.
  ibRef: '(Reference)'
}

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

/** Lines inside a text selection are highlighted with it (the browser does not do this for <hr>). Notes and headers. */
const LineSelection = Extension.create({
  name: 'lineSelection',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('athar-line-selection'),
        props: {
          decorations: (state) => {
            const { from, to, empty } = state.selection
            if (empty) return null
            const lines: Decoration[] = []
            state.doc.nodesBetween(from, to, (node, pos) => {
              if (node.type.name === 'horizontalRule') lines.push(Decoration.node(pos, pos + node.nodeSize, { class: 'in-selection' }))
              return !node.isTextblock
            })
            return lines.length ? DecorationSet.create(state.doc, lines) : null
          }
        }
      })
    ]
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
          handleDOMEvents: {
            // The browser reports caret moves asynchronously. When keys arrive in quick succession (End, then
            // Enter) the second one could act on the old selection and delete it, so read the caret first.
            keydown: (view) => {
              if (!view.composing) (view as unknown as { domObserver: { flush(): void } }).domObserver.flush()
              return false
            },
            // Find can move the selection while its box has focus. Forget where the caret was last seen, so that
            // clicking back in exactly that place counts as a change instead of leaving the match selected.
            // Only when the focus comes from a click in the text: focus coming back from a toolbar menu must keep
            // the selection as it is (after a triple-click the browser's own selection can still be a single word).
            focus: (view) => {
              const internals = view as unknown as { input: { mouseDown: unknown }; domObserver: { currentSelection: { clear(): void } } }
              if (!view.composing && internals.input.mouseDown && view.state.selection instanceof TextSelection) internals.domObserver.currentSelection.clear()
              return false
            }
          },
          // A triple-click on a paragraph that is already selected would leave the editor's selection as it is
          // while the browser's own selection shrinks to the word clicked (from the double-click before it); the
          // next toolbar action then applied to that word only. Collapsing first makes the selection be set again.
          handleTripleClick: (view, pos) => {
            const $pos = view.state.doc.resolve(pos)
            if (!$pos.parent.inlineContent) return false
            const { from, to } = view.state.selection
            if (from === $pos.start() && to === $pos.end()) view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, $pos.start())))
            return false
          },
          // Ctrl+click (or a plain click in read-only views) follows links.
          handleClick: (view, _pos, event) => {
            const anchor = (event.target as HTMLElement).closest('a[href]')
            if (!anchor || !view.dom.contains(anchor)) return false
            if (!(event.ctrlKey || event.metaKey) && view.editable) return false
            followLink(anchor.getAttribute('href') ?? '')
            return true
          },
          // Images that point at the web are dropped on paste: Athar works offline and never fetches remote content.
          transformPastedHTML: withoutRemoteImages,
          // A screenshot or a copied picture, and picture files dropped on the page.
          handlePaste: (view, event) => {
            const files = pastedPictures(event.clipboardData)
            if (!files.length) return false
            void insertPictures(view, files)
            return true
          },
          handleDrop: (view, event, _slice, moved) => {
            const files = moved ? [] : pictureFiles(event.dataTransfer)
            if (!files.length) return false
            event.preventDefault()
            void insertPictures(view, files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos)
            return true
          },
          // Text copied from Google Docs often has the name of Allah without its marks, which the font there drew by itself.
          transformPasted: (slice) => pasteWithAllahMarks(slice)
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

export function buildHeaderExtensions(): Extensions {
  return [
    Document,
    StarterKit.configure({
      document: false,
      heading: false,
      codeBlock: false,
      code: false,
      blockquote: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      history: { depth: 100 }
    }),
    Underline,
    SafeTextStyle,
    Color,
    Highlight.configure({ multicolor: true }),
    Subscript,
    Superscript,
    TextAlign.configure({ types: ['paragraph'], alignments: ['left', 'center', 'right', 'justify'] }),
    Link.configure({ openOnClick: false, autolink: true, protocols: ['athar'], HTMLAttributes: { rel: null, target: null } }),
    Formatting,
    Honorific,
    PageNumber,
    LineSelection,
    LineCaretExtension
  ]
}

/** Ctrl+Z and Ctrl+Y also step through changes to the page (margins, page colour), as in Google Docs. */
const PageAwareUndo = Extension.create({
  name: 'pageAwareUndo',
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      'Mod-z': () => undoNote(this.editor),
      'Shift-Mod-z': () => redoNote(this.editor),
      'Mod-y': () => redoNote(this.editor)
    }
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
      dropcursor: { color: 'var(--accent)', width: 2 },
      history: { depth: 300, newGroupDelay: 600 }
    }),
    Underline,
    SafeTextStyle,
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
    AtharTable,
    TableRow,
    TableHeader,
    TableCell,
    TableCommands,
    TaskList,
    TaskItem.configure({ nested: true }),
    CommentMark,
    TableOfContents,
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
    // configure() makes a new instance: Tiptap keeps extension storage on the instance, and every
    // open note needs its own page list (a shared one let a short note hide a long note's pages).
    Pagination.configure(),
    Find,
    LineSelection,
    LineCaretExtension,
    EditorBehaviour,
    PageAwareUndo
  ]
}
