import type { Editor } from '@tiptap/core'
import type { Mark as PMMark } from '@tiptap/pm/model'
import type { ComponentKind } from '@shared/types'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FileText,
  FolderInput,
  Highlighter,
  History,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Info,
  Italic,
  Languages,
  LayoutTemplate,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  ListTree,
  MessageSquarePlus,
  MessageSquareQuote,
  MessageSquareText,
  Minus,
  MoreVertical,
  Paintbrush,
  PanelTop,
  Pencil,
  PenLine,
  PilcrowLeft,
  PilcrowRight,
  Plus,
  Printer,
  Redo2,
  RemoveFormatting,
  Replace,
  ScrollText,
  Search,
  SeparatorHorizontal,
  Settings2,
  SpellCheck,
  Strikethrough,
  Subscript,
  Superscript,
  Table as TableIcon,
  Trash2,
  Type,
  Underline,
  Undo2,
  Unlink,
  WrapText,
  ExternalLink,
  Hash,
  Omega,
  FileType,
  Sigma,
  Scaling,
  PaintBucket
} from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Collapse, ColorGrid, Dropdown, HIGHLIGHT_COLORS, MenuList, PAGE_COLORS, Popover, TEXT_COLORS } from '../../components/ui'
import { mergeRefs, unfold, useLeaveRef } from '../../components/motion'
import { FONTS, isFontAvailable, runFontStack } from '../../fonts/fonts'
import { keyLabel, t, useT } from '../../i18n'
import { updateSettings, useSettings } from '../../state/settings'
import { openDialog, toast, type MenuEntry } from '../../state/ui'
import type { InkController } from '../ink/controller'
import { InkToolbar } from '../ink/InkToolbar'
import { insertHonorific } from '../islamic/honorifics'
import { editorNote, followLink } from '../links/links'
import { CustomSpacingDialog, SpecialCharactersDialog, TableGridPicker, TablePropertiesDialog, sortCurrentColumn } from './docDialogs'
import { IslamicBlockDialog, LinkDialog } from './dialogs'
import { calloutAround, cursorFontFamily } from './extensions/islamic'
import { headingsOf } from './extensions/docs'
import { MoreFontsDialog } from './MoreFonts'
import { canRedoNote, canUndoNote, redoNote, undoNote } from './pageHistory'

/** Re-render the calling component whenever the editor's state changes (at most once per frame). */
export function useEditorTick(editor: Editor | null): void {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!editor) return
    let frame = 0
    const bump = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setTick((n) => n + 1))
    }
    editor.on('transaction', bump)
    editor.on('focus', bump)
    editor.on('blur', bump)
    return () => {
      cancelAnimationFrame(frame)
      editor.off('transaction', bump)
      editor.off('focus', bump)
      editor.off('blur', bump)
    }
  }, [editor])
}

export type ExportKind = 'pdf' | 'docx' | 'markdown'
export type SaveState = 'saved' | 'dirty' | 'saving' | 'error'

/** Everything the File and Insert menus can do that needs the note around the editor. */
export interface DocActions {
  newNote: () => void
  newFromTemplate: () => void
  open: () => void
  makeCopy: () => void
  rename: () => void
  move: () => void
  trash: () => void
  versionHistory: () => void
  download: (kind: ExportKind) => void
  saveAsTemplate: () => void
  details: () => void
  language: () => void
  pageSetup: () => void
  documentStyles: () => void
  print: () => void
  find: (replace?: boolean) => void
  wordCount: () => void
  toggleOutline: () => void
  toggleComments: () => void
  addComment: () => void
  editHeader: (which: 'header' | 'footer') => void
  insertPageNumbers: (where: 'header' | 'footer', align: 'left' | 'center' | 'right') => void
  updateHeadingStyle: (level: number) => void
}

interface ToolbarProps {
  /** The editor commands go to: the note, or a header/footer while one is being edited. */
  editor: Editor
  /** True while a header or footer is being edited (a smaller set of tools applies). */
  limited: boolean
  ink: InkController
  drawMode: boolean
  setDrawMode: (value: boolean) => void
  saveState: SaveState
  zoom: number
  setZoom: (value: number | null) => void
  viewing: boolean
  setViewing: (value: boolean) => void
  compact: boolean
  setCompact: (value: boolean) => void
  outlineOpen: boolean
  commentsOpen: boolean
  commentCount: number
  defaultFontSize: number
  defaultFont: string
  defaultLineHeight: number
  /** The note's paper colour (missing = white). */
  pageColor?: string
  setPageColor: (color: string | null) => void
  actions: DocActions
}

/** Font, size and colour at the cursor. Right after a footnote, the text before it decides (what typing will use). */
function currentTextStyle(editor: Editor): { fontFamily?: string; fontSize?: string; color?: string } {
  const { state } = editor
  const { selection } = state
  const before = selection.empty && !state.storedMarks ? selection.$from.nodeBefore : null
  if (before?.type.name === 'footnote') {
    const mark = state.doc.resolve(selection.from - before.nodeSize).marks().find((entry) => entry.type.name === 'textStyle')
    return (mark?.attrs ?? {}) as { fontFamily?: string; fontSize?: string; color?: string }
  }
  return editor.getAttributes('textStyle') as { fontFamily?: string; fontSize?: string; color?: string }
}

/** Keep focus (and the text selection) in the editor when a toolbar control is clicked. */
const keepFocus = (event: React.MouseEvent): void => {
  if (!(event.target as HTMLElement).closest('input, select, textarea')) event.preventDefault()
}

async function readImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  if (file.size < 450_000) return dataUrl
  // Large photos are scaled down so notes stay small and quick to save.
  const image = new Image()
  await new Promise((resolve, reject) => {
    image.onload = resolve
    image.onerror = reject
    image.src = dataUrl
  })
  const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.naturalWidth * scale)
  canvas.height = Math.round(image.naturalHeight * scale)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.88)
}

const KIND_PREFIX: Record<ComponentKind, string> = { quran: 'q', hadith: 'h', scholar: 's' }

/**
 * The font the Arabic of a block appears in: the font on its text, else the one chosen in the toolbar
 * (a new block is written in it), else the note's style for this kind of block.
 */
export function blockArabicFont(editor: Editor, kind: ComponentKind, textFont?: string | null): string {
  const font = textFont ?? cursorFontFamily(editor.state)
  const style = getComputedStyle(editor.view.dom)
  if (!font) return style.getPropertyValue(`--${KIND_PREFIX[kind]}-ar-font`).trim()
  // The stack ends with the note's own fonts, named through CSS variables that only exist inside the note.
  return runFontStack(font).replace(/var\((--[\w-]+)\)/g, (_match, name: string) => style.getPropertyValue(name).trim())
}

export function openIslamicDialog(editor: Editor, kind: ComponentKind): void {
  const arabicFont = blockArabicFont(editor, kind)
  openDialog((close) => <IslamicBlockDialog kind={kind} arabicFont={arabicFont} onClose={close} onSubmit={(content) => editor.commands.insertIslamicBlock(kind, content)} />)
}

export function openLinkDialog(editor: Editor): void {
  const { empty } = editor.state.selection
  const current: string = editor.getAttributes('link').href ?? ''
  openDialog((close) => (
    <LinkDialog
      initialHref={current}
      needsText={empty && !current}
      noteId={editorNote(editor)}
      noteHeadings={headingsOf(editor.state.doc)}
      onClose={close}
      onRemove={current ? () => editor.chain().focus().extendMarkRange('link').unsetLink().run() : undefined}
      onSubmit={(href, text) => {
        if (current) editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
        else if (empty) editor.chain().focus().insertContent({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] }).run()
        else editor.chain().focus().setLink({ href }).run()
      }}
    />
  ))
}

export function openSpecialCharacters(editor: Editor): void {
  openDialog((close) => <SpecialCharactersDialog onClose={close} onInsert={(text) => editor.chain().focus().insertContent(text).run()} />)
}

const ZOOMS = [0.5, 0.75, 0.9, 1, 1.25, 1.5, 2]
const SIZES = [8, 9, 10, 11, 12, 14, 18, 24, 30, 36, 48, 60, 72, 96]
const BULLET_STYLES: { value: string | null; preview: string }[] = [
  { value: null, preview: '●  ○  ■' },
  { value: '"❖  "', preview: '❖  ➢  ■' },
  { value: '"➢  "', preview: '➢  ➢  ➢' },
  { value: '"✓  "', preview: '✓  ✓  ✓' },
  { value: '"–  "', preview: '–  –  –' },
  { value: '"★  "', preview: '★  ★  ★' },
  { value: 'circle', preview: '○  ○  ○' },
  { value: 'square', preview: '■  ■  ■' }
]
const NUMBER_STYLES: { value: string | null; preview: string }[] = [
  { value: null, preview: '1.  a.  i.' },
  { value: 'decimal-leading-zero', preview: '01.  02.  03.' },
  { value: 'upper-alpha', preview: 'A.  B.  C.' },
  { value: 'lower-alpha', preview: 'a.  b.  c.' },
  { value: 'upper-roman', preview: 'I.  II.  III.' },
  { value: 'lower-roman', preview: 'i.  ii.  iii.' },
  { value: 'arabic-indic', preview: '١.  ٢.  ٣.' }
]

/** Flatten nested menus into "Download › PDF" style commands for the menu search. */
function flatten(items: MenuEntry[], prefix = ''): { label: string; run: () => void; disabled?: boolean }[] {
  const out: { label: string; run: () => void; disabled?: boolean }[] = []
  for (const item of items) {
    if ('separator' in item || 'heading' in item) continue
    if ('submenu' in item) out.push(...flatten(item.submenu, `${prefix}${item.label} › `))
    else out.push({ label: prefix + item.label, run: item.onSelect, disabled: item.disabled })
  }
  return out
}

function MenuSearch({ commands, onDone }: { commands: { label: string; run: () => void; disabled?: boolean }[]; onDone: () => void }): ReactNode {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return commands.filter((command) => !command.disabled && (!needle || command.label.toLowerCase().includes(needle))).slice(0, 12)
  }, [commands, query])
  const run = (position: number): void => {
    const command = results[position]
    if (!command) return
    onDone()
    command.run()
  }
  return (
    <div className="menu-search" style={{ width: 320 }}>
      <input
        className="field"
        autoFocus
        style={{ width: '100%' }}
        placeholder={t('Search the menus (Alt+/)')}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setIndex(0)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') setIndex((current) => Math.min(results.length - 1, current + 1))
          else if (event.key === 'ArrowUp') setIndex((current) => Math.max(0, current - 1))
          else if (event.key === 'Enter') run(index)
          else return
          event.preventDefault()
        }}
      />
      <div className="menu" style={{ marginTop: 4 }}>
        {results.map((command, position) => (
          <button key={command.label} className={`menu-item ${position === index ? 'focused' : ''}`} onMouseEnter={() => setIndex(position)} onClick={() => run(position)}>
            <span>{command.label}</span>
          </button>
        ))}
        {!results.length && <div className="hint" style={{ padding: 8 }}>{t('No matching commands')}</div>}
      </div>
    </div>
  )
}

/** The font menu, as in Google Docs: "More fonts", your added fonts, then the standard list, each shown in its own typeface. */
function FontMenu({ current, onPick, onDone }: { current: string; onPick: (name: string) => void; onDone: () => void }): ReactNode {
  const myFonts = useSettings((state) => state.settings.myFonts)
  const standard = FONTS.filter((font) => font.latin && isFontAvailable(font.name)).map((font) => font.name)
  const arabicOnly = FONTS.filter((font) => !font.latin).map((font) => font.name)
  const item = (name: string): ReactNode => (
    <button
      key={name}
      className="menu-item font-item"
      onClick={() => {
        onDone()
        onPick(name)
      }}
    >
      <span style={{ width: 16 }}>{current === name ? '✓' : ''}</span>
      <span style={{ fontFamily: `"${name === 'Calibri' ? 'Athar Calibri' : name}", "Athar ${name} 100", sans-serif`, fontSize: 14 }}>{name}</span>
    </button>
  )
  return (
    <div className="menu font-menu">
      <button
        className="menu-item"
        onClick={() => {
          onDone()
          openDialog((close) => <MoreFontsDialog onClose={close} onPick={onPick} />)
        }}
      >
        <Type size={15} />
        <span>{t('More fonts…')}</span>
      </button>
      {myFonts.length > 0 && (
        <>
          <div className="menu-sep" />
          {myFonts.map(item)}
        </>
      )}
      <div className="menu-sep" />
      {standard.map(item)}
      <div className="menu-heading">{t('Arabic')}</div>
      {arabicOnly.map(item)}
    </div>
  )
}

export function Toolbar(props: ToolbarProps): ReactNode {
  const { editor, limited, ink, drawMode, setDrawMode, zoom, setZoom, viewing, setViewing, compact, setCompact, outlineOpen, commentsOpen, commentCount, defaultFontSize, defaultFont, defaultLineHeight, pageColor, setPageColor, actions } = props
  useEditorTick(editor)
  const tr = useT()
  // The row of link, table and picture tools unfolds when the cursor goes into one and folds away after, so the
  // page moves down and back up smoothly instead of jumping.
  const contextLeave = useLeaveRef<HTMLDivElement>({ how: 'fold', duration: 180 })
  const contextRef = useMemo(() => mergeRefs<HTMLDivElement>((element) => element && unfold(element, 180), contextLeave), [contextLeave])
  // Switching to the drawing tools and back: the new row drops in while the old one fades over it. (Not when the
  // note first opens.)
  const lastDrawMode = useRef(drawMode)
  const swapped = useRef(false)
  if (lastDrawMode.current !== drawMode) {
    lastDrawMode.current = drawMode
    swapped.current = true
  }
  const swapIn = swapped.current ? ' tb-swap-in' : ''
  const inkLeave = useLeaveRef<HTMLDivElement>({ how: 'fade', place: 'over', duration: 160 })
  // The study tools sit in a fold that goes with them, so their copy is left on the screen itself.
  const studyLeave = useLeaveRef<HTMLDivElement>({ how: 'fade', place: 'screen', duration: 160 })
  const honorifics = useSettings((state) => state.settings.honorifics)
  const spellcheck = useSettings((state) => state.settings.spellcheck)
  const fileInput = useRef<HTMLInputElement>(null)
  const [painting, setPainting] = useState<{ marks: PMMark[]; block: Record<string, unknown> } | null>(null)
  const [sizeText, setSizeText] = useState('')

  const chain = (): ReturnType<Editor['chain']> => editor.chain().focus()
  const textStyle = currentTextStyle(editor)
  const highlight = editor.getAttributes('highlight') as { color?: string }
  const headingLevel = editor.isActive('heading') ? Number(editor.getAttributes('heading').level) : 0
  const blockAttrs = editor.isActive('heading') ? editor.getAttributes('heading') : editor.getAttributes('paragraph')
  const direction: string | null = blockAttrs.dir ?? null
  const inTable = editor.isActive('table')
  const inLink = editor.isActive('link')
  const callout = limited ? null : calloutAround(editor.state)
  const inImage = editor.isActive('image')
  const currentSize = textStyle.fontSize ? parseFloat(textStyle.fontSize) : defaultFontSize
  const currentFont = textStyle.fontFamily ?? defaultFont
  const disabled = viewing

  useEffect(() => setSizeText(String(Math.round(currentSize * 10) / 10)), [currentSize])

  // Paint format: copy the formatting at the cursor, then apply it to the next selection.
  useEffect(() => {
    if (!painting) return
    const root = editor.view.dom as HTMLElement
    root.classList.add('painting')
    const apply = (): void => {
      const { empty } = editor.state.selection
      if (empty) return
      const run = editor.chain().focus().unsetAllMarks()
      for (const mark of painting.marks) run.setMark(mark.type.name, mark.attrs)
      for (const type of ['paragraph', 'heading']) if (editor.isActive(type)) run.updateAttributes(type, painting.block)
      run.run()
      setPainting(null)
    }
    root.addEventListener('mouseup', apply)
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPainting(null)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      root.classList.remove('painting')
      root.removeEventListener('mouseup', apply)
      window.removeEventListener('keydown', onKey)
    }
  }, [painting, editor])

  const button = (title: string, icon: ReactNode, onClick: () => void, active = false, isDisabled = false): ReactNode => (
    <button className={`icon-btn ${active ? 'active' : ''}`} title={title} disabled={isDisabled || disabled} onClick={onClick}>
      {icon}
    </button>
  )

  // ── Menus ──
  const downloadMenu: MenuEntry[] = [
    { label: tr('PDF document (.pdf)'), onSelect: () => actions.download('pdf') },
    { label: tr('Microsoft Word (.docx)'), onSelect: () => actions.download('docx') },
    { label: tr('Markdown (.md)'), onSelect: () => actions.download('markdown') }
  ]

  const fileMenu: MenuEntry[] = [
    {
      label: tr('New'),
      icon: <FilePlus2 size={15} />,
      submenu: [
        { label: tr('Blank note'), shortcut: keyLabel('Ctrl+N'), onSelect: actions.newNote },
        { label: tr('From a template'), onSelect: actions.newFromTemplate }
      ]
    },
    { label: tr('Open'), icon: <FileText size={15} />, shortcut: keyLabel('Ctrl+O'), onSelect: actions.open },
    { label: tr('Make a copy'), icon: <Copy size={15} />, onSelect: actions.makeCopy },
    { separator: true },
    { label: tr('Rename'), icon: <Pencil size={15} />, onSelect: actions.rename },
    { label: tr('Move'), icon: <FolderInput size={15} />, onSelect: actions.move },
    { label: tr('Move to trash'), icon: <Trash2 size={15} />, onSelect: actions.trash },
    { separator: true },
    { label: tr('Version history'), icon: <History size={15} />, shortcut: keyLabel('Ctrl+Alt+Shift+H'), onSelect: actions.versionHistory },
    { label: tr('Download'), icon: <Download size={15} />, submenu: downloadMenu },
    { label: tr('Save as template'), icon: <LayoutTemplate size={15} />, onSelect: actions.saveAsTemplate },
    { separator: true },
    { label: tr('Details'), icon: <Info size={15} />, onSelect: actions.details },
    { label: tr('Language'), icon: <Languages size={15} />, onSelect: actions.language },
    { label: tr('Page setup'), icon: <Scaling size={15} />, onSelect: actions.pageSetup },
    { label: tr('Document styles'), icon: <Settings2 size={15} />, onSelect: actions.documentStyles },
    { separator: true },
    { label: tr('Print'), icon: <Printer size={15} />, shortcut: keyLabel('Ctrl+P'), onSelect: actions.print }
  ]

  const insertMenu: MenuEntry[] = limited
    ? [
        { label: tr('Page number'), icon: <Hash size={15} />, onSelect: () => chain().insertPageNumber('page').run() },
        { label: tr('Page count'), icon: <Hash size={15} />, onSelect: () => chain().insertPageNumber('total').run() },
        { label: tr('Special characters'), icon: <Omega size={15} />, onSelect: () => openSpecialCharacters(editor) }
      ]
    : [
        { label: tr('Image'), icon: <ImageIcon size={15} />, onSelect: () => fileInput.current?.click() },
        { label: tr('Link'), icon: <Link2 size={15} />, shortcut: keyLabel('Ctrl+K'), onSelect: () => openLinkDialog(editor) },
        { label: tr('Drawing'), icon: <PenLine size={15} />, shortcut: keyLabel('Ctrl+D'), onSelect: () => setDrawMode(true) },
        { separator: true },
        { label: tr('Horizontal line'), icon: <Minus size={15} />, onSelect: () => chain().setHorizontalRule().run() },
        { label: tr('Page break'), icon: <SeparatorHorizontal size={15} />, shortcut: keyLabel('Ctrl+Enter'), onSelect: () => chain().insertPageBreak().run() },
        { label: tr('Footnote'), icon: <Sigma size={15} />, shortcut: keyLabel('Ctrl+Alt+F'), onSelect: () => !chain().insertFootnote().run() && toast(tr('Place the cursor in a paragraph to add a footnote.')) },
        { label: tr('Special characters'), icon: <Omega size={15} />, onSelect: () => openSpecialCharacters(editor) },
        { separator: true },
        {
          label: tr('Headers & footers'),
          icon: <PanelTop size={15} />,
          submenu: [
            { label: tr('Header'), shortcut: keyLabel('Ctrl+Alt+O Ctrl+Alt+H'), onSelect: () => actions.editHeader('header') },
            { label: tr('Footer'), onSelect: () => actions.editHeader('footer') }
          ]
        },
        {
          label: tr('Page numbers'),
          icon: <Hash size={15} />,
          submenu: [
            { label: tr('Bottom right'), onSelect: () => actions.insertPageNumbers('footer', 'right') },
            { label: tr('Bottom centre'), onSelect: () => actions.insertPageNumbers('footer', 'center') },
            { label: tr('Bottom left'), onSelect: () => actions.insertPageNumbers('footer', 'left') },
            { label: tr('Top right'), onSelect: () => actions.insertPageNumbers('header', 'right') },
            { label: tr('Top centre'), onSelect: () => actions.insertPageNumbers('header', 'center') }
          ]
        },
        {
          label: tr('Table of contents'),
          icon: <ListTree size={15} />,
          submenu: [
            { label: tr('With page numbers'), onSelect: () => chain().insertTableOfContents('numbers').run() },
            { label: tr('With links'), onSelect: () => chain().insertTableOfContents('links').run() }
          ]
        },
        { separator: true },
        { label: tr('Comment'), icon: <MessageSquarePlus size={15} />, shortcut: keyLabel('Ctrl+Alt+M'), onSelect: actions.addComment },
        { label: tr('Qur’an quotation'), icon: <BookOpen size={15} />, onSelect: () => openIslamicDialog(editor, 'quran') },
        { label: tr('Ḥadīth quotation'), icon: <ScrollText size={15} />, onSelect: () => openIslamicDialog(editor, 'hadith') },
        { label: tr('Scholar quotation'), icon: <MessageSquareQuote size={15} />, onSelect: () => openIslamicDialog(editor, 'scholar') },
        { label: tr('Shaded box'), icon: <PanelTop size={15} />, onSelect: () => chain().insertCallout().run() }
      ]

  const styleNames = [tr('Normal text'), tr('Title'), tr('Heading 1'), tr('Heading 2'), tr('Heading 3')]
  const styleMenu: MenuEntry[] = [
    ...styleNames.map((name, level) => ({
      label: name,
      checked: headingLevel === level,
      onSelect: () => (level === 0 ? chain().setParagraph().run() : chain().setHeading({ level: level as 1 | 2 | 3 | 4 }).run())
    })),
    { separator: true },
    {
      label: tr('Options'),
      submenu: [
        ...(headingLevel > 0 ? [{ label: tr('Update “{style}” to match', { style: styleNames[headingLevel] }), onSelect: () => actions.updateHeadingStyle(headingLevel) }] : []),
        { label: tr('Document styles…'), onSelect: actions.documentStyles }
      ]
    }
  ]

  const spacingMenu: MenuEntry[] = [
    ...[
      [1, tr('Single')],
      [1.15, '1.15'],
      [1.5, '1.5'],
      [2, tr('Double')]
    ].map(([value, label]) => ({ label: String(label), checked: (blockAttrs.lineHeight ?? defaultLineHeight) === value, onSelect: () => chain().setLineHeight(value as number).run() })),
    { separator: true },
    blockAttrs.spaceBefore ? { label: tr('Remove space before paragraph'), onSelect: () => chain().setParagraphSpacing({ before: null }).run() } : { label: tr('Add space before paragraph'), onSelect: () => chain().setParagraphSpacing({ before: 10 }).run() },
    blockAttrs.spaceAfter ? { label: tr('Remove space after paragraph'), onSelect: () => chain().setParagraphSpacing({ after: null }).run() } : { label: tr('Add space after paragraph'), onSelect: () => chain().setParagraphSpacing({ after: 10 }).run() },
    { separator: true },
    { label: tr('Custom spacing…'), onSelect: () => openDialog((close) => <CustomSpacingDialog editor={editor} defaultLineHeight={defaultLineHeight} onClose={close} />) }
  ]

  const alignMenu: MenuEntry[] = [
    { label: tr('Left align'), icon: <AlignLeft size={15} />, shortcut: keyLabel('Ctrl+Shift+L'), checked: editor.isActive({ textAlign: 'left' }), onSelect: () => chain().setTextAlign('left').run() },
    { label: tr('Centre align'), icon: <AlignCenter size={15} />, shortcut: keyLabel('Ctrl+Shift+E'), checked: editor.isActive({ textAlign: 'center' }), onSelect: () => chain().setTextAlign('center').run() },
    { label: tr('Right align'), icon: <AlignRight size={15} />, shortcut: keyLabel('Ctrl+Shift+R'), checked: editor.isActive({ textAlign: 'right' }), onSelect: () => chain().setTextAlign('right').run() },
    { label: tr('Justify'), icon: <AlignJustify size={15} />, shortcut: keyLabel('Ctrl+Shift+J'), checked: editor.isActive({ textAlign: 'justify' }), onSelect: () => chain().setTextAlign('justify').run() }
  ]
  const alignIcon = editor.isActive({ textAlign: 'center' }) ? <AlignCenter size={16} /> : editor.isActive({ textAlign: 'right' }) ? <AlignRight size={16} /> : editor.isActive({ textAlign: 'justify' }) ? <AlignJustify size={16} /> : <AlignLeft size={16} />

  // Text direction has its own buttons on the bar; these entries keep it in the menu search.
  const directionMenu: MenuEntry[] = [
    { label: tr('Left-to-right text'), icon: <PilcrowRight size={15} />, shortcut: keyLabel('Ctrl+Alt+L'), checked: direction === 'ltr', onSelect: () => chain().setDirection(direction === 'ltr' ? null : 'ltr').run() },
    { label: tr('Right-to-left text'), icon: <PilcrowLeft size={15} />, shortcut: keyLabel('Ctrl+Alt+R'), checked: direction === 'rtl', onSelect: () => chain().setDirection(direction === 'rtl' ? null : 'rtl').run() }
  ]

  const overflowMenu: MenuEntry[] = [
    { label: tr('Decrease indent'), icon: <IndentDecrease size={15} />, shortcut: keyLabel('Ctrl+['), onSelect: () => chain().changeIndent(-1).run() },
    { label: tr('Increase indent'), icon: <IndentIncrease size={15} />, shortcut: keyLabel('Ctrl+]'), onSelect: () => chain().changeIndent(1).run() },
    { label: tr('Clear formatting'), icon: <RemoveFormatting size={15} />, shortcut: keyLabel('Ctrl+\\'), onSelect: () => chain().unsetAllMarks().run() },
    { separator: true },
    { label: tr('Strikethrough'), icon: <Strikethrough size={15} />, shortcut: keyLabel('Alt+Shift+5'), checked: editor.isActive('strike'), onSelect: () => chain().toggleStrike().run() },
    { label: tr('Superscript'), icon: <Superscript size={15} />, shortcut: keyLabel('Ctrl+.'), checked: editor.isActive('superscript'), onSelect: () => chain().toggleSuperscript().run() },
    { label: tr('Subscript'), icon: <Subscript size={15} />, shortcut: keyLabel('Ctrl+,'), checked: editor.isActive('subscript'), onSelect: () => chain().toggleSubscript().run() },
    {
      label: tr('Capitalisation'),
      icon: <FileType size={15} />,
      submenu: [
        { label: tr('lowercase'), onSelect: () => chain().setTextCase('lower').run() },
        { label: tr('UPPERCASE'), onSelect: () => chain().setTextCase('upper').run() },
        { label: tr('Title Case'), onSelect: () => chain().setTextCase('title').run() }
      ]
    },
    { separator: true },
    { label: tr('Find and replace'), icon: <Replace size={15} />, shortcut: keyLabel('Ctrl+H'), onSelect: () => actions.find(true) },
    { label: tr('Word count'), icon: <Hash size={15} />, shortcut: keyLabel('Ctrl+Shift+C'), onSelect: actions.wordCount }
  ]

  const allCommands = useMemo(
    () => flatten([...fileMenu, ...insertMenu, ...styleMenu, ...alignMenu, ...spacingMenu, ...directionMenu, ...overflowMenu]),
    // The menus are rebuilt every render; the search only needs the current set when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor.state, limited]
  )

  const quick = honorifics.filter((entry) => entry.quick)
  const honorificMenu: MenuEntry[] = [
    ...honorifics.map((entry) => ({ label: `${entry.arabic}  —  ${entry.transliteration}`, arabic: true, shortcut: entry.shortcut ? keyLabel(entry.shortcut) : undefined, onSelect: () => void insertHonorific(entry, editor) })),
    { separator: true },
    { label: tr('Manage honorifics…'), icon: <Settings2 size={15} />, onSelect: () => window.dispatchEvent(new CustomEvent('athar:open-settings', { detail: 'honorifics' })) }
  ]

  const applySize = (value: number): void => {
    if (Number.isFinite(value) && value >= 1 && value <= 400) chain().setFontSize(`${value}pt`).run()
  }


  const viewControls = (
    <>
          <Dropdown
            align="end"
            trigger={({ onClick }) => (
              <button className="tb-mode" title={tr('Editing mode')} onClick={onClick}>
                {viewing ? <Eye size={15} /> : <Pencil size={15} />}
                <ChevronDown size={11} />
              </button>
            )}
          >
            {(close) => (
              <MenuList
                items={[
                  { label: tr('Editing — edit the note directly'), icon: <Pencil size={15} />, checked: !viewing, onSelect: () => setViewing(false) },
                  { label: tr('Viewing — read without changing anything'), icon: <Eye size={15} />, checked: viewing, onSelect: () => setViewing(true) }
                ]}
                onDone={close}
              />
            )}
          </Dropdown>
          <button className="icon-btn" title={compact ? tr('Show the Islamic tools and ruler') : tr('Hide the Islamic tools and ruler')} onClick={() => setCompact(!compact)}>
            {compact ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
    </>
  )

  // The right-hand part of the toolbar, in groups. Groups that do not fit move into the ⋮ menu, as in Google Docs.
  const groups: { id: string; node: ReactNode }[] = [
    { id: 'size', node: (
      <>
        {button(`${tr('Decrease font size')} (${keyLabel('Ctrl+Shift+,')})`, <Minus size={14} />, () => chain().stepFontSize(-1, defaultFontSize).run())}
        <Dropdown
          trigger={({ onClick }) => (
            <input
              className="tb-size"
              value={sizeText}
              disabled={disabled}
              title={tr('Font size')}
              onClick={onClick}
              onChange={(event) => setSizeText(event.target.value.replace(/[^\d.]/g, ''))}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  applySize(Number(sizeText))
                  editor.commands.focus()
                }
                event.stopPropagation()
              }}
              onBlur={() => setSizeText(String(Math.round(currentSize * 10) / 10))}
            />
          )}
        >
          {(close) => <MenuList items={SIZES.map((size) => ({ label: String(size), checked: currentSize === size, onSelect: () => applySize(size) }))} onDone={close} />}
        </Dropdown>
        {button(`${tr('Increase font size')} (${keyLabel('Ctrl+Shift+.')})`, <Plus size={14} />, () => chain().stepFontSize(1, defaultFontSize).run())}
      </>
    ) },
    { id: 'format', node: (
      <>
        {button(`${tr('Bold')} (${keyLabel('Ctrl+B')})`, <Bold size={16} />, () => chain().toggleBold().run(), editor.isActive('bold'))}
        {button(`${tr('Italic')} (${keyLabel('Ctrl+I')})`, <Italic size={16} />, () => chain().toggleItalic().run(), editor.isActive('italic'))}
        {button(`${tr('Underline')} (${keyLabel('Ctrl+U')})`, <Underline size={16} />, () => chain().toggleUnderline().run(), editor.isActive('underline'))}
        <Dropdown
          trigger={({ onClick }) => (
            <button className="icon-btn" title={tr('Text colour')} disabled={disabled} onClick={onClick}>
              <span className="tb-stack">
                <Baseline size={15} />
                <span className="tb-color-bar" style={{ background: textStyle.color ?? '#000000' }} />
              </span>
            </button>
          )}
        >
          {(close) => (
            <ColorGrid
              colors={TEXT_COLORS}
              value={textStyle.color}
              allowNone
              noneLabel={tr('Automatic')}
              onPick={(color, custom) => {
                // While a custom colour is being dragged, the picker keeps focus; the text takes each colour as it changes.
                if (color) (custom ? editor.chain() : chain()).setColor(color).run()
                else chain().unsetColor().run()
                if (!custom) close()
              }}
            />
          )}
        </Dropdown>
        <Dropdown
          trigger={({ onClick }) => (
            <button className={`icon-btn ${editor.isActive('highlight') ? 'active' : ''}`} title={tr('Highlight colour')} disabled={disabled} onClick={onClick}>
              <span className="tb-stack">
                <Highlighter size={15} />
                <span className="tb-color-bar" style={{ background: highlight.color ?? '#fff59d' }} />
              </span>
            </button>
          )}
        >
          {(close) => (
            <ColorGrid
              colors={HIGHLIGHT_COLORS}
              value={highlight.color}
              allowNone
              noneLabel={tr('None')}
              onPick={(color, custom) => {
                if (color) (custom ? editor.chain() : chain()).setHighlight({ color }).run()
                else chain().unsetHighlight().run()
                if (!custom) close()
              }}
            />
          )}
        </Dropdown>
      </>
    ) },
    { id: 'insert', node: (
      <>
        {button(`${tr('Insert link')} (${keyLabel('Ctrl+K')})`, <Link2 size={16} />, () => openLinkDialog(editor), inLink)}
        {!limited && button(`${tr('Add comment')} (${keyLabel('Ctrl+Alt+M')})`, <MessageSquarePlus size={16} />, actions.addComment)}
        {!limited && button(tr('Insert image'), <ImageIcon size={16} />, () => fileInput.current?.click())}
      </>
    ) },
    { id: 'paragraph', node: (
      <>
        <Dropdown
          trigger={({ onClick }) => (
            <button className="icon-btn" title={tr('Align')} disabled={disabled} onClick={onClick}>
              {alignIcon}
              <ChevronDown size={11} />
            </button>
          )}
        >
          {(close) => <MenuList items={alignMenu} onDone={close} />}
        </Dropdown>
        <Dropdown
          trigger={({ onClick }) => (
            <button className="icon-btn" title={tr('Line & paragraph spacing')} disabled={disabled} onClick={onClick}>
              <WrapText size={16} />
            </button>
          )}
        >
          {(close) => <MenuList items={spacingMenu} onDone={close} />}
        </Dropdown>
        {button(`${tr('Left-to-right text')} (${keyLabel('Ctrl+Alt+L')})`, <PilcrowRight size={16} />, () => chain().setDirection(direction === 'ltr' ? null : 'ltr').run(), direction === 'ltr')}
        {button(`${tr('Right-to-left text')} (${keyLabel('Ctrl+Alt+R')})`, <PilcrowLeft size={16} />, () => chain().setDirection(direction === 'rtl' ? null : 'rtl').run(), direction === 'rtl')}
      </>
    ) },
    { id: 'lists', node: !limited && (
      <>
        {button(`${tr('Checklist')} (${keyLabel('Ctrl+Shift+9')})`, <ListChecks size={16} />, () => chain().toggleTaskList().run(), editor.isActive('taskList'))}
        <span className="split-btn">
          {button(`${tr('Bulleted list')} (${keyLabel('Ctrl+Shift+8')})`, <List size={16} />, () => chain().toggleBulletList().run(), editor.isActive('bulletList'))}
          <Dropdown
            trigger={({ onClick }) => (
              <button className="icon-btn caret" title={tr('Bullet styles')} disabled={disabled} onClick={onClick}>
                <ChevronDown size={11} />
              </button>
            )}
          >
            {(close) => (
              <div className="list-styles">
                {BULLET_STYLES.map((style) => (
                  <button
                    key={style.preview}
                    className="list-style"
                    onClick={() => {
                      close()
                      if (!editor.isActive('bulletList')) chain().toggleBulletList().run()
                      chain().setListStyle(style.value).run()
                    }}
                  >
                    {style.preview}
                  </button>
                ))}
              </div>
            )}
          </Dropdown>
        </span>
        <span className="split-btn">
          {button(`${tr('Numbered list')} (${keyLabel('Ctrl+Shift+7')})`, <ListOrdered size={16} />, () => chain().toggleOrderedList().run(), editor.isActive('orderedList'))}
          <Dropdown
            trigger={({ onClick }) => (
              <button className="icon-btn caret" title={tr('Numbering styles')} disabled={disabled} onClick={onClick}>
                <ChevronDown size={11} />
              </button>
            )}
          >
            {(close) => (
              <div className="list-styles">
                {NUMBER_STYLES.map((style) => (
                  <button
                    key={style.preview}
                    className="list-style"
                    onClick={() => {
                      close()
                      if (!editor.isActive('orderedList')) chain().toggleOrderedList().run()
                      chain().setListStyle(style.value).run()
                    }}
                  >
                    {style.preview}
                  </button>
                ))}
              </div>
            )}
          </Dropdown>
        </span>
      </>
    ) },
  ].filter((entry) => entry.node)

  // Fit the toolbar on one line: measure what is fixed, then show as many groups as there is room for.
  const rowRef = useRef<HTMLDivElement>(null)
  const groupWidths = useRef<Record<string, number>>({})
  const [visibleGroups, setVisibleGroups] = useState(99)
  const fitRef = useRef<() => void>(() => undefined)
  fitRef.current = () => {
    const row = rowRef.current
    if (!row || !row.offsetParent) return
    // Widths include margins (the separators have some).
    const outer = (element: HTMLElement): number => {
      const style = getComputedStyle(element)
      return element.getBoundingClientRect().width + parseFloat(style.marginLeft) + parseFloat(style.marginRight)
    }
    let fixed = 0
    for (const child of Array.from(row.children) as HTMLElement[]) {
      if (child.classList.contains('tb-group')) groupWidths.current[child.dataset.group ?? ''] = outer(child)
      else if (!child.classList.contains('tb-spacer')) fixed += outer(child)
    }
    const style = getComputedStyle(row)
    let room = row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - fixed - 2
    let count = 0
    for (const entry of groups) {
      const width = groupWidths.current[entry.id]
      if (width === undefined || width > room) break
      room -= width
      count++
    }
    // Groups not measured yet are shown so they can be measured.
    if (count < groups.length && groupWidths.current[groups[count].id] === undefined) count = groups.length
    setVisibleGroups((current) => (current === count ? current : count))
  }
  // Re-fit when the row or anything in it changes size, including when a font finishes loading
  // (the labels of some languages are wider once their font is in).
  const fitObserver = useRef<ResizeObserver | null>(null)
  useLayoutEffect(() => {
    fitRef.current()
    const row = rowRef.current
    if (row && fitObserver.current) for (const child of Array.from(row.children)) fitObserver.current.observe(child)
  })
  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    const refit = (): void => fitRef.current()
    const observer = new ResizeObserver(refit)
    fitObserver.current = observer
    observer.observe(row)
    for (const child of Array.from(row.children)) observer.observe(child)
    document.fonts.addEventListener('loadingdone', refit)
    void document.fonts.ready.then(refit)
    return () => {
      observer.disconnect()
      fitObserver.current = null
      document.fonts.removeEventListener('loadingdone', refit)
    }
  }, [])

  return (
    <div className={`docs-toolbar ${viewing ? 'viewing' : ''}`} onMouseDown={keepFocus}>
      {/* ── The Google Docs–style toolbar ── */}
      <div className="toolbar main-row" ref={rowRef}>
        <Dropdown
          trigger={({ onClick, open }) => (
            <button className={`tb-file ${open ? 'open' : ''}`} onClick={onClick}>
              {tr('File')}
              <ChevronDown size={12} />
            </button>
          )}
        >
          {(close) => <MenuList items={fileMenu} onDone={close} />}
        </Dropdown>
        <Dropdown
          trigger={({ onClick, open }) => (
            <button className={`icon-btn tb-insert ${open ? 'active' : ''}`} title={tr('Insert')} disabled={disabled} onClick={onClick}>
              <Plus size={17} />
            </button>
          )}
        >
          {(close) => (
            <div>
              {!limited && (
                <div className="insert-table">
                  <div className="menu-heading">
                    <TableIcon size={12} /> {tr('Table')}
                  </div>
                  <TableGridPicker
                    onPick={(rows, cols) => {
                      close()
                      chain().insertTableBlock(rows, cols).run()
                    }}
                  />
                  <button
                    className="menu-item"
                    onClick={() => {
                      close()
                      chain().insertTableBlock(1, 2, { borderless: true }).run()
                    }}
                  >
                    {tr('Two-column layout (no borders)')}
                  </button>
                  <div className="menu-sep" />
                </div>
              )}
              <MenuList items={insertMenu} onDone={close} />
            </div>
          )}
        </Dropdown>
        <span className="tb-sep" />
        <Dropdown
          trigger={({ onClick }) => (
            <button className="icon-btn" title={tr('Search the menus (Alt+/)')} onClick={onClick} data-menu-search>
              <Search size={16} />
            </button>
          )}
        >
          {(close) => <MenuSearch commands={allCommands} onDone={close} />}
        </Dropdown>
        {button(`${tr('Undo')} (${keyLabel('Ctrl+Z')})`, <Undo2 size={16} />, () => undoNote(editor), false, !canUndoNote(editor))}
        {button(`${tr('Redo')} (${keyLabel('Ctrl+Y')})`, <Redo2 size={16} />, () => redoNote(editor), false, !canRedoNote(editor))}
        <button className="icon-btn" title={`${tr('Print')} (${keyLabel('Ctrl+P')})`} onClick={actions.print}>
          <Printer size={16} />
        </button>
        <button className={`icon-btn ${spellcheck ? 'active' : ''}`} title={spellcheck ? tr('Spell check is on — click to turn it off') : tr('Spell check is off — click to turn it on')} onClick={() => updateSettings({ spellcheck: !spellcheck })}>
          <SpellCheck size={16} />
        </button>
        {button(tr('Paint format'), <Paintbrush size={16} />, () => setPainting(painting ? null : { marks: [...(editor.state.storedMarks ?? editor.state.selection.$from.marks())], block: { textAlign: blockAttrs.textAlign, lineHeight: blockAttrs.lineHeight, spaceBefore: blockAttrs.spaceBefore, spaceAfter: blockAttrs.spaceAfter, indent: blockAttrs.indent, firstLine: blockAttrs.firstLine, dir: blockAttrs.dir } }), !!painting)}
        <Dropdown
          trigger={({ onClick }) => (
            <button className="tb-select tb-dd tb-zoom" title={tr('Zoom')} onClick={onClick}>
              {Math.round(zoom * 100)}%<ChevronDown size={12} />
            </button>
          )}
        >
          {(close) => <MenuList items={[{ label: tr('Fit'), onSelect: () => setZoom(null) }, { separator: true }, ...ZOOMS.map((value) => ({ label: `${Math.round(value * 100)}%`, checked: Math.abs(zoom - value) < 0.005, onSelect: () => setZoom(value) }))]} onDone={close} />}
        </Dropdown>
        {!limited && (
          <Dropdown
            trigger={({ onClick }) => (
              <button className="icon-btn" title={tr('Page colour')} onClick={onClick}>
                <span className="tb-stack">
                  <PaintBucket size={15} />
                  <span className="tb-color-bar page-color-bar" style={{ background: pageColor ?? '#ffffff' }} />
                </span>
              </button>
            )}
          >
            {(close) => (
              <div className="page-color-menu">
                <div className="menu-label">{tr('Page colour')}</div>
                <ColorGrid
                  colors={PAGE_COLORS}
                  value={pageColor ?? null}
                  allowNone
                  noneLabel={tr('White')}
                  onPick={(color, custom) => {
                    setPageColor(color)
                    if (!custom) close()
                  }}
                />
              </div>
            )}
          </Dropdown>
        )}
        <span className="tb-sep" />
        {!limited && (
          <Dropdown
            trigger={({ onClick }) => (
              <button className="tb-select tb-dd tb-style" title={tr('Styles')} disabled={disabled} onClick={onClick}>
                <span className="truncate">{styleNames[headingLevel]}</span>
                <ChevronDown size={12} />
              </button>
            )}
          >
            {(close) => <MenuList items={styleMenu} onDone={close} />}
          </Dropdown>
        )}
        <span className="tb-sep" />
        <Dropdown
          trigger={({ onClick }) => (
            <button className="tb-select tb-dd tb-font" title={tr('Font')} disabled={disabled} onClick={onClick}>
              <span className="truncate">{currentFont}</span>
              <ChevronDown size={12} />
            </button>
          )}
        >
          {(close) => <FontMenu current={currentFont} onDone={close} onPick={(name) => chain().setFontFamily(name).run()} />}
        </Dropdown>
        {groups.slice(0, visibleGroups).map((entry) => (
          <span key={entry.id} className="tb-group" data-group={entry.id}>
            <span className="tb-sep" />
            {entry.node}
          </span>
        ))}
        <Dropdown
          align="end"
          trigger={({ onClick }) => (
            <button className="icon-btn" title={tr('More')} disabled={disabled} onClick={onClick}>
              <MoreVertical size={16} />
            </button>
          )}
        >
          {(close) => (
            <div>
              {visibleGroups < groups.length && (
                <div className="tb-overflow-strip">
                  {groups.slice(visibleGroups).map((entry) => (
                    <span key={entry.id} className="tb-group">
                      {entry.node}
                    </span>
                  ))}
                </div>
              )}
              <MenuList items={overflowMenu} onDone={close} />
            </div>
          )}
        </Dropdown>
        {(compact || limited) && (
          <>
            <span className="tb-spacer" />
            {viewControls}
          </>
        )}
      </div>

      {/* ── Islamic study tools, or the drawing tools ── */}
      {drawMode ? (
        <div ref={inkLeave} className={`toolbar secondary${swapIn}`}>
          <InkToolbar ctl={ink} />
          <span className="tb-spacer" />
          <button className="btn small primary" onClick={() => setDrawMode(false)} title={tr('Return to typing (Esc)')}>
            {tr('Done drawing')}
          </button>
        </div>
      ) : (
        <Collapse open={!compact && !limited}>
          <div ref={studyLeave} className={`toolbar secondary islamic-row${swapIn}`}>
            <button className="icon-btn" title={`${tr('Qur’an quotation')} (${keyLabel('Ctrl+Alt+Q')})`} disabled={disabled} onClick={() => openIslamicDialog(editor, 'quran')}>
              <BookOpen size={16} />
              <span className="label">{tr('Qur’an')}</span>
            </button>
            <button className="icon-btn" title={`${tr('Ḥadīth quotation')} (${keyLabel('Ctrl+Alt+H')})`} disabled={disabled} onClick={() => openIslamicDialog(editor, 'hadith')}>
              <ScrollText size={16} />
              <span className="label">{tr('Ḥadīth')}</span>
            </button>
            <button className="icon-btn" title={`${tr('Scholar quotation')} (${keyLabel('Ctrl+Alt+S')})`} disabled={disabled} onClick={() => openIslamicDialog(editor, 'scholar')}>
              <MessageSquareQuote size={16} />
              <span className="label">{tr('Scholar')}</span>
            </button>
            <button className={`icon-btn ${callout ? 'active' : ''}`} title={`${tr('Shaded box')} (${keyLabel('Ctrl+Alt+C')})`} disabled={disabled} onClick={() => (callout ? chain().lift('callout').run() : chain().insertCallout().run())}>
              <PanelTop size={16} />
              <span className="label">{tr('Box')}</span>
            </button>
            <button className="icon-btn" title={`${tr('Footnote')} (${keyLabel('Ctrl+Alt+F')})`} disabled={disabled} onClick={() => !chain().insertFootnote().run() && toast(tr('Place the cursor in a paragraph to add a footnote.'))}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>
                x<sup style={{ fontSize: 9 }}>1</sup>
              </span>
              <span className="label">{tr('Footnote')}</span>
            </button>
            <span className="tb-sep" />
            {quick.map((entry) => (
              <button key={entry.id} className="tb-honorific" disabled={disabled} title={`${entry.transliteration}${entry.shortcut ? ` (${keyLabel(entry.shortcut)})` : ''}`} onClick={() => insertHonorific(entry, editor)}>
                {entry.arabic}
              </button>
            ))}
            <Dropdown
              trigger={({ onClick }) => (
                <button className="icon-btn" title={tr('All honorifics')} disabled={disabled} onClick={onClick}>
                  <span className="honorific-glyph">ﷺ</span>
                  <ChevronDown size={11} />
                </button>
              )}
            >
              {(close) => <MenuList items={honorificMenu} onDone={close} />}
            </Dropdown>
            <span className="tb-spacer" />
            <button className={`icon-btn ${outlineOpen ? 'active' : ''}`} title={tr('Document outline')} onClick={actions.toggleOutline}>
              <ListTree size={16} />
            </button>
            <button className={`icon-btn ${commentsOpen ? 'active' : ''}`} title={tr('Comments')} onClick={actions.toggleComments}>
              <MessageSquareText size={16} />
              {commentCount > 0 && <span className="label">{commentCount}</span>}
            </button>
            <button className="icon-btn" title={`${tr('Handwriting and drawing')} (${keyLabel('Ctrl+D')})`} disabled={disabled} onClick={() => setDrawMode(true)}>
              <PenLine size={16} />
              <span className="label">{tr('Draw')}</span>
            </button>
            <span className="tb-sep" />
            {!compact && !limited && viewControls}
          </div>
        </Collapse>
      )}

      {/* ── Tools for whatever the cursor is in ── */}
      {/* Qur’an / ḥadīth / scholar blocks and shaded boxes have their options in a panel on the right (BlockPanel). */}
      {!drawMode && !viewing && (inLink || inTable || inImage) && (
        <div ref={contextRef} className="toolbar secondary context">
          {inLink && (
            <>
              <span className="tb-label">{tr('Link')}</span>
              <button className="icon-btn" title={tr('Open link (Ctrl+click)')} onClick={() => followLink(editor.getAttributes('link').href ?? '')}>
                <ExternalLink size={15} />
                <span className="label">{tr('Open')}</span>
              </button>
              <button className="icon-btn" onClick={() => openLinkDialog(editor)}>
                <span className="label">{tr('Edit')}</span>
              </button>
              <button className="icon-btn" onClick={() => chain().extendMarkRange('link').unsetLink().run()}>
                <Unlink size={15} />
                <span className="label">{tr('Remove')}</span>
              </button>
              <span className="tb-sep" />
            </>
          )}
          {inTable && (
            <>
              <span className="tb-label">{tr('Table')}</span>
              <button className="icon-btn" onClick={() => chain().addRowAfter().run()}>
                <span className="label">{tr('+ Row')}</span>
              </button>
              <button className="icon-btn" onClick={() => chain().addColumnAfter().run()}>
                <span className="label">{tr('+ Column')}</span>
              </button>
              <Dropdown
                trigger={({ onClick }) => (
                  <button className="icon-btn" onClick={onClick}>
                    <span className="label">{tr('Table options')}</span>
                    <ChevronDown size={11} />
                  </button>
                )}
              >
                {(close) => <MenuList items={tableMenuItems(editor)} onDone={close} />}
              </Dropdown>
              <span className="tb-sep" />
            </>
          )}
          {inImage && (
            <>
              <span className="tb-label">{tr('Image')}</span>
              {['25%', '50%', '75%', '100%'].map((width) => (
                <button key={width} className={`icon-btn ${editor.getAttributes('image').width === width ? 'active' : ''}`} onClick={() => chain().updateAttributes('image', { width }).run()}>
                  <span className="label">{width}</span>
                </button>
              ))}
              <button className="icon-btn" title={tr('Delete image')} onClick={() => chain().deleteSelection().run()}>
                <Trash2 size={15} />
              </button>
            </>
          )}
        </div>
      )}
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
        hidden
        onChange={async (event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          try {
            editor.chain().focus().setImage({ src: await readImage(file) }).run()
          } catch {
            toast(tr('That image could not be read.'), 'error')
          }
        }}
      />
    </div>
  )
}

/** The table options menu, reused by the right-click menu. */
export function tableMenuItems(editor: Editor): MenuEntry[] {
  const chain = (): ReturnType<Editor['chain']> => editor.chain().focus()
  return [
    { label: t('Insert row above'), onSelect: () => chain().addRowBefore().run() },
    { label: t('Insert row below'), onSelect: () => chain().addRowAfter().run() },
    { label: t('Insert column left'), onSelect: () => chain().addColumnBefore().run() },
    { label: t('Insert column right'), onSelect: () => chain().addColumnAfter().run() },
    { separator: true },
    { label: t('Delete row'), onSelect: () => chain().deleteRow().run() },
    { label: t('Delete column'), onSelect: () => chain().deleteColumn().run() },
    { label: t('Delete table'), danger: true, onSelect: () => chain().deleteTable().run() },
    { separator: true },
    { label: t('Merge cells'), disabled: !editor.can().mergeCells(), onSelect: () => chain().mergeCells().run() },
    { label: t('Unmerge cells'), disabled: !editor.can().splitCell(), onSelect: () => chain().splitCell().run() },
    { label: t('Distribute columns'), onSelect: () => chain().distributeColumns().run() },
    { label: t('Sort table ascending'), onSelect: () => sortCurrentColumn(editor, 'asc') },
    { label: t('Sort table descending'), onSelect: () => sortCurrentColumn(editor, 'desc') },
    { separator: true },
    { label: t('Table properties…'), onSelect: () => openDialog((close) => <TablePropertiesDialog editor={editor} onClose={close} />) }
  ]
}

export { Popover }
