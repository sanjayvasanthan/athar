import type { Editor } from '@tiptap/core'
import type { ComponentFrame, ComponentKind } from '@shared/types'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  BookOpen,
  ChevronDown,
  ExternalLink,
  FileDown,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  LayoutTemplate,
  Link2,
  List,
  ListOrdered,
  MessageSquareQuote,
  Minus,
  PanelTop,
  PenLine,
  PilcrowLeft,
  PilcrowRight,
  Redo2,
  RemoveFormatting,
  ScrollText,
  Search,
  SeparatorHorizontal,
  Settings2,
  Strikethrough,
  Subscript,
  Superscript,
  Table as TableIcon,
  Trash2,
  Underline,
  Undo2,
  Unlink,
  WrapText
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ColorGrid, Dropdown, HIGHLIGHT_COLORS, MenuList, TEXT_COLORS } from '../../components/ui'
import { ARABIC_FONTS, ENGLISH_FONTS } from '../../fonts/fonts'
import { useSettings } from '../../state/settings'
import { openDialog, toast, type MenuEntry } from '../../state/ui'
import type { InkController } from '../ink/controller'
import { InkToolbar } from '../ink/InkToolbar'
import { insertHonorific } from '../islamic/honorifics'
import { followLink } from '../links/links'
import { IslamicBlockDialog, LinkDialog } from './dialogs'
import { calloutAround, islamicBlockAround } from './extensions/islamic'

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

const SIZES = [8, 9, 10, 10.5, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36, 48]
const BLOCK_STYLES = [
  { value: 'p', label: 'Normal text' },
  { value: 'h1', label: 'Title' },
  { value: 'h2', label: 'Heading 1' },
  { value: 'h3', label: 'Heading 2' },
  { value: 'h4', label: 'Heading 3' }
]
const CALLOUT_COLORS = ['#f3f3f3', '#eaf4fd', '#e9f5ea', '#fff8e1', '#fdecea', '#f3e9fb']

export type ExportKind = 'pdf' | 'docx' | 'markdown'
export type SaveState = 'saved' | 'dirty' | 'saving' | 'error'

interface ToolbarProps {
  editor: Editor
  ink: InkController
  drawMode: boolean
  setDrawMode: (value: boolean) => void
  saveState: SaveState
  onOpenSetup: () => void
  onFind: () => void
  onExport: (kind: ExportKind) => void
  onSaveAsTemplate?: () => void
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

export function openIslamicDialog(editor: Editor, kind: ComponentKind): void {
  openDialog((close) => <IslamicBlockDialog kind={kind} onClose={close} onSubmit={(content) => editor.commands.insertIslamicBlock(kind, content)} />)
}

export function openLinkDialog(editor: Editor): void {
  const { empty } = editor.state.selection
  const current: string = editor.getAttributes('link').href ?? ''
  openDialog((close) => (
    <LinkDialog
      initialHref={current}
      needsText={empty && !current}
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

export function Toolbar({ editor, ink, drawMode, setDrawMode, saveState, onOpenSetup, onFind, onExport, onSaveAsTemplate }: ToolbarProps): ReactNode {
  useEditorTick(editor)
  const honorifics = useSettings((state) => state.settings.honorifics)
  const fileInput = useRef<HTMLInputElement>(null)

  const chain = (): ReturnType<Editor['chain']> => editor.chain().focus()
  const textStyle = editor.getAttributes('textStyle') as { fontFamily?: string; fontSize?: string; color?: string }
  const highlight = editor.getAttributes('highlight') as { color?: string }
  const blockStyle = editor.isActive('heading') ? `h${editor.getAttributes('heading').level}` : 'p'
  const blockAttrs = editor.isActive('heading') ? editor.getAttributes('heading') : editor.getAttributes('paragraph')
  const direction: string | null = blockAttrs.dir ?? null
  const inTable = editor.isActive('table')
  const inLink = editor.isActive('link')
  const islamic = islamicBlockAround(editor.state)
  const callout = calloutAround(editor.state)
  const inImage = editor.isActive('image')

  const button = (title: string, icon: ReactNode, onClick: () => void, active = false, disabled = false): ReactNode => (
    <button className={`icon-btn ${active ? 'active' : ''}`} title={title} disabled={disabled} onClick={onClick}>
      {icon}
    </button>
  )

  const spacingMenu: MenuEntry[] = [
    { heading: 'Line spacing' },
    ...[1, 1.15, 1.5, 2].map((value) => ({ label: value.toFixed(2).replace(/0$/, ''), checked: blockAttrs.lineHeight === value, onSelect: () => chain().setLineHeight(value).run() })),
    { label: 'Use note default', checked: !blockAttrs.lineHeight, onSelect: () => chain().setLineHeight(null).run() },
    { separator: true },
    { heading: 'Paragraph spacing' },
    { label: 'Add space before paragraph', onSelect: () => chain().setParagraphSpacing({ before: 8 }).run() },
    { label: 'Add space after paragraph', onSelect: () => chain().setParagraphSpacing({ after: 8 }).run() },
    { label: 'Remove extra paragraph spacing', onSelect: () => chain().setParagraphSpacing({ before: null, after: null }).run() }
  ]

  const tableMenu: MenuEntry[] = [
    { label: 'Table (3 × 3)', onSelect: () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { label: 'Table (2 × 4)', onSelect: () => chain().insertTable({ rows: 4, cols: 2, withHeaderRow: true }).run() },
    { separator: true },
    { heading: 'Column layout (no borders)' },
    { label: 'Two columns', onSelect: () => chain().insertTable({ rows: 1, cols: 2, withHeaderRow: false }).updateAttributes('table', { borderless: true }).run() },
    { label: 'Three columns', onSelect: () => chain().insertTable({ rows: 1, cols: 3, withHeaderRow: false }).updateAttributes('table', { borderless: true }).run() }
  ]

  const exportMenu: MenuEntry[] = [
    { label: 'Export as PDF…', icon: <FileDown size={15} />, shortcut: 'Ctrl+Shift+E', onSelect: () => onExport('pdf') },
    { label: 'Export as Word document (.docx)…', icon: <FileDown size={15} />, onSelect: () => onExport('docx') },
    { label: 'Export as Markdown (.md)…', icon: <FileDown size={15} />, onSelect: () => onExport('markdown') },
    ...(onSaveAsTemplate ? [{ separator: true } as MenuEntry, { label: 'Save as template…', icon: <LayoutTemplate size={15} />, onSelect: onSaveAsTemplate } as MenuEntry] : [])
  ]

  const quick = honorifics.filter((entry) => entry.quick)
  const honorificMenu: MenuEntry[] = [
    ...honorifics.map((entry) => ({ label: `${entry.arabic}  —  ${entry.transliteration}`, shortcut: entry.shortcut || undefined, onSelect: () => void insertHonorific(entry) })),
    { separator: true },
    { label: 'Manage honorifics…', icon: <Settings2 size={15} />, onSelect: () => window.dispatchEvent(new CustomEvent('athar:open-settings', { detail: 'honorifics' })) }
  ]

  const editIslamic = (): void => {
    if (!islamic) return
    const { node } = islamic
    openDialog((close) => (
      <IslamicBlockDialog
        kind={node.attrs.kind}
        existing={{ arabic: node.child(0).textContent, translation: node.child(1).textContent, meta: node.attrs.meta ?? {} }}
        onClose={close}
        onSubmit={(content) => editor.chain().focus().updateIslamicBlock(content).run()}
      />
    ))
  }

  const frameMenu: MenuEntry[] = ([null, 'plain', 'bar', 'box'] as (ComponentFrame | null)[]).map((frame) => ({
    label: frame === null ? 'Use note default' : frame === 'plain' ? 'No frame' : frame === 'bar' ? 'Side bar' : 'Shaded box',
    checked: (islamic?.node.attrs.frame ?? null) === frame,
    onSelect: () => chain().setIslamicFrame(frame).run()
  }))

  return (
    <div onMouseDown={keepFocus}>
      {/* ── Row 1: text formatting ── */}
      <div className="toolbar">
        {button('Undo (Ctrl+Z)', <Undo2 size={16} />, () => chain().undo().run(), false, !editor.can().undo())}
        {button('Redo (Ctrl+Y)', <Redo2 size={16} />, () => chain().redo().run(), false, !editor.can().redo())}
        <span className="tb-sep" />
        <select
          className="tb-select"
          title="Paragraph style"
          value={blockStyle}
          onChange={(event) => {
            const value = event.target.value
            if (value === 'p') chain().setParagraph().run()
            else chain().setHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 | 4 }).run()
          }}
        >
          {BLOCK_STYLES.map((style) => (
            <option key={style.value} value={style.value}>
              {style.label}
            </option>
          ))}
        </select>
        <select className="tb-select" title="Font" value={textStyle.fontFamily ?? ''} onChange={(event) => chain().setFontFamily(event.target.value || null).run()}>
          <option value="">Default font</option>
          <optgroup label="English">
            {ENGLISH_FONTS.map((font) => (
              <option key={font.name} value={font.name}>
                {font.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Arabic">
            {ARABIC_FONTS.map((font) => (
              <option key={font.name} value={font.name}>
                {font.name}
              </option>
            ))}
          </optgroup>
        </select>
        <select className="tb-select" title="Font size" style={{ maxWidth: 74 }} value={textStyle.fontSize?.replace('pt', '') ?? ''} onChange={(event) => chain().setFontSize(event.target.value ? `${event.target.value}pt` : null).run()}>
          <option value="">Size</option>
          {SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
        <span className="tb-sep" />
        {button('Bold (Ctrl+B)', <Bold size={16} />, () => chain().toggleBold().run(), editor.isActive('bold'))}
        {button('Italic (Ctrl+I)', <Italic size={16} />, () => chain().toggleItalic().run(), editor.isActive('italic'))}
        {button('Underline (Ctrl+U)', <Underline size={16} />, () => chain().toggleUnderline().run(), editor.isActive('underline'))}
        {button('Strikethrough (Ctrl+Shift+S)', <Strikethrough size={16} />, () => chain().toggleStrike().run(), editor.isActive('strike'))}
        <Dropdown
          trigger={({ onClick }) => (
            <button className="icon-btn" title="Text colour" onClick={onClick}>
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
              noneLabel="Automatic"
              onPick={(color) => {
                if (color) chain().setColor(color).run()
                else chain().unsetColor().run()
                close()
              }}
            />
          )}
        </Dropdown>
        <Dropdown
          trigger={({ onClick }) => (
            <button className={`icon-btn ${editor.isActive('highlight') ? 'active' : ''}`} title="Highlight" onClick={onClick}>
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
              noneLabel="No highlight"
              onPick={(color) => {
                if (color) chain().setHighlight({ color }).run()
                else chain().unsetHighlight().run()
                close()
              }}
            />
          )}
        </Dropdown>
        {button('Superscript', <Superscript size={16} />, () => chain().toggleSuperscript().run(), editor.isActive('superscript'))}
        {button('Subscript', <Subscript size={16} />, () => chain().toggleSubscript().run(), editor.isActive('subscript'))}
        {button('Clear formatting', <RemoveFormatting size={16} />, () => chain().unsetAllMarks().run())}
        <span className="tb-sep" />
        {button('Align left (Ctrl+Shift+L)', <AlignLeft size={16} />, () => chain().setTextAlign('left').run(), editor.isActive({ textAlign: 'left' }))}
        {button('Centre (Ctrl+Shift+E)', <AlignCenter size={16} />, () => chain().setTextAlign('center').run(), editor.isActive({ textAlign: 'center' }))}
        {button('Align right (Ctrl+Shift+R)', <AlignRight size={16} />, () => chain().setTextAlign('right').run(), editor.isActive({ textAlign: 'right' }))}
        {button('Justify (Ctrl+Shift+J)', <AlignJustify size={16} />, () => chain().setTextAlign('justify').run(), editor.isActive({ textAlign: 'justify' }))}
        {button('Left-to-right text (Ctrl+Alt+L) — click again for automatic', <PilcrowRight size={16} />, () => chain().setDirection(direction === 'ltr' ? null : 'ltr').run(), direction === 'ltr')}
        {button('Right-to-left text (Ctrl+Alt+R) — click again for automatic', <PilcrowLeft size={16} />, () => chain().setDirection(direction === 'rtl' ? null : 'rtl').run(), direction === 'rtl')}
        <span className="tb-sep" />
        {button('Bulleted list', <List size={16} />, () => chain().toggleBulletList().run(), editor.isActive('bulletList'))}
        {button('Numbered list', <ListOrdered size={16} />, () => chain().toggleOrderedList().run(), editor.isActive('orderedList'))}
        {button('Decrease indent (Shift+Tab)', <IndentDecrease size={16} />, () => chain().liftListItem('listItem').run(), false, !editor.can().liftListItem('listItem'))}
        {button('Increase indent (Tab)', <IndentIncrease size={16} />, () => chain().sinkListItem('listItem').run(), false, !editor.can().sinkListItem('listItem'))}
        <Dropdown
          trigger={({ onClick }) => (
            <button className="icon-btn" title="Line and paragraph spacing" onClick={onClick}>
              <WrapText size={16} />
              <ChevronDown size={11} />
            </button>
          )}
        >
          {(close) => <MenuList items={spacingMenu} onDone={close} />}
        </Dropdown>
        <span className="tb-spacer" />
        <span className={`save-state ${saveState}`} title="Notes are saved automatically">
          {saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Not saved' : 'Unsaved changes'}
        </span>
        {button('Find in note (Ctrl+F)', <Search size={16} />, onFind)}
        {button('Document setup — page, fonts, headings, components', <Settings2 size={16} />, onOpenSetup)}
        <Dropdown
          align="end"
          trigger={({ onClick }) => (
            <button className="icon-btn" title="Export" onClick={onClick}>
              <FileDown size={16} />
              <span className="label">Export</span>
              <ChevronDown size={11} />
            </button>
          )}
        >
          {(close) => <MenuList items={exportMenu} onDone={close} />}
        </Dropdown>
      </div>

      {/* ── Row 2: insert, honorifics, handwriting ── */}
      <div className="toolbar secondary">
        {drawMode ? (
          <>
            <InkToolbar ctl={ink} />
            <span className="tb-spacer" />
            <button className="btn small primary" onClick={() => setDrawMode(false)} title="Return to typing (Esc)">
              Done drawing
            </button>
          </>
        ) : (
          <>
            <button className="icon-btn" title="Qur’an quotation (Ctrl+Alt+Q inserts an empty one)" onClick={() => openIslamicDialog(editor, 'quran')}>
              <BookOpen size={16} />
              <span className="label">Qur’an</span>
            </button>
            <button className="icon-btn" title="Ḥadīth quotation (Ctrl+Alt+H inserts an empty one)" onClick={() => openIslamicDialog(editor, 'hadith')}>
              <ScrollText size={16} />
              <span className="label">Ḥadīth</span>
            </button>
            <button className="icon-btn" title="Scholar quotation (Ctrl+Alt+S inserts an empty one)" onClick={() => openIslamicDialog(editor, 'scholar')}>
              <MessageSquareQuote size={16} />
              <span className="label">Scholar</span>
            </button>
            <button className={`icon-btn ${callout ? 'active' : ''}`} title="Shaded box (Ctrl+Alt+C)" onClick={() => (callout ? chain().lift('callout').run() : chain().insertCallout().run())}>
              <PanelTop size={16} />
              <span className="label">Box</span>
            </button>
            <button
              className="icon-btn"
              title="Footnote (Ctrl+Alt+F)"
              onClick={() => {
                if (!chain().insertFootnote().run()) toast('Place the cursor in a paragraph to add a footnote.')
              }}
            >
              <span style={{ fontWeight: 600, fontSize: 13 }}>
                x<sup style={{ fontSize: 9 }}>1</sup>
              </span>
              <span className="label">Footnote</span>
            </button>
            <span className="tb-sep" />
            {button('Link to a note, a PDF page or a web address (Ctrl+K)', <Link2 size={16} />, () => openLinkDialog(editor), inLink)}
            {button('Image', <ImageIcon size={16} />, () => fileInput.current?.click())}
            <Dropdown
              trigger={({ onClick }) => (
                <button className={`icon-btn ${inTable ? 'active' : ''}`} title="Table or columns" onClick={onClick}>
                  <TableIcon size={16} />
                  <ChevronDown size={11} />
                </button>
              )}
            >
              {(close) => <MenuList items={tableMenu} onDone={close} />}
            </Dropdown>
            {button('Horizontal line', <Minus size={16} />, () => chain().setHorizontalRule().run())}
            {button('Page break (Ctrl+Enter)', <SeparatorHorizontal size={16} />, () => chain().insertPageBreak().run())}
            <span className="tb-sep" />
            {quick.map((entry) => (
              <button key={entry.id} className="tb-honorific" title={`${entry.transliteration}${entry.shortcut ? ` (${entry.shortcut})` : ''}`} onClick={() => insertHonorific(entry)}>
                {entry.arabic}
              </button>
            ))}
            <Dropdown
              trigger={({ onClick }) => (
                <button className="icon-btn" title="All honorifics" onClick={onClick}>
                  <span className="arabic" style={{ fontSize: 15 }}>
                    ﷺ
                  </span>
                  <ChevronDown size={11} />
                </button>
              )}
            >
              {(close) => <MenuList items={honorificMenu} onDone={close} />}
            </Dropdown>
            <span className="tb-spacer" />
            <button className="icon-btn" title="Handwriting and drawing (Ctrl+D)" onClick={() => setDrawMode(true)}>
              <PenLine size={16} />
              <span className="label">Draw</span>
            </button>
          </>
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
              toast('That image could not be read.', 'error')
            }
          }}
        />
      </div>

      {/* ── Row 3: tools for whatever the cursor is in ── */}
      {!drawMode && (inLink || islamic || callout || inTable || inImage) && (
        <div className="toolbar secondary context">
          {inLink && (
            <>
              <span className="tb-label">Link</span>
              <button className="icon-btn" title="Open link (Ctrl+click)" onClick={() => followLink(editor.getAttributes('link').href ?? '')}>
                <ExternalLink size={15} />
                <span className="label">Open</span>
              </button>
              <button className="icon-btn" onClick={() => openLinkDialog(editor)}>
                <span className="label">Edit</span>
              </button>
              <button className="icon-btn" onClick={() => chain().extendMarkRange('link').unsetLink().run()}>
                <Unlink size={15} />
                <span className="label">Remove</span>
              </button>
              <span className="tb-sep" />
            </>
          )}
          {islamic && (
            <>
              <span className="tb-label">{islamic.node.attrs.kind === 'quran' ? 'Qur’an' : islamic.node.attrs.kind === 'hadith' ? 'Ḥadīth' : 'Scholar'}</span>
              <button className="icon-btn" onClick={editIslamic}>
                <span className="label">Edit details…</span>
              </button>
              <Dropdown
                trigger={({ onClick }) => (
                  <button className="icon-btn" onClick={onClick}>
                    <span className="label">Frame</span>
                    <ChevronDown size={11} />
                  </button>
                )}
              >
                {(close) => <MenuList items={frameMenu} onDone={close} />}
              </Dropdown>
              <button className="icon-btn" title="Style every block of this kind in the note" onClick={onOpenSetup}>
                <span className="label">Style all…</span>
              </button>
              <button className="icon-btn" title="Delete this block" onClick={() => chain().deleteRange({ from: islamic.pos, to: islamic.pos + islamic.node.nodeSize }).run()}>
                <Trash2 size={15} />
              </button>
              <span className="tb-sep" />
            </>
          )}
          {callout && (
            <>
              <span className="tb-label">Box</span>
              {CALLOUT_COLORS.map((color) => (
                <button key={color} className={`color-swatch ${callout.node.attrs.color === color ? 'selected' : ''}`} style={{ background: color }} title="Box colour" onClick={() => chain().setCalloutColor(color).run()} />
              ))}
              <button className="icon-btn" onClick={() => chain().lift('callout').run()}>
                <span className="label">Remove box</span>
              </button>
              <span className="tb-sep" />
            </>
          )}
          {inTable && (
            <>
              <span className="tb-label">Table</span>
              <button className="icon-btn" onClick={() => chain().addRowAfter().run()}>
                <span className="label">+ Row</span>
              </button>
              <button className="icon-btn" onClick={() => chain().addColumnAfter().run()}>
                <span className="label">+ Column</span>
              </button>
              <button className="icon-btn" onClick={() => chain().deleteRow().run()}>
                <span className="label">− Row</span>
              </button>
              <button className="icon-btn" onClick={() => chain().deleteColumn().run()}>
                <span className="label">− Column</span>
              </button>
              <button className="icon-btn" onClick={() => chain().toggleHeaderRow().run()}>
                <span className="label">Header row</span>
              </button>
              <button className={`icon-btn ${editor.getAttributes('table').borderless ? 'active' : ''}`} onClick={() => chain().updateAttributes('table', { borderless: !editor.getAttributes('table').borderless }).run()}>
                <span className="label">No borders</span>
              </button>
              <button className="icon-btn" title="Delete table" onClick={() => chain().deleteTable().run()}>
                <Trash2 size={15} />
              </button>
              <span className="tb-sep" />
            </>
          )}
          {inImage && (
            <>
              <span className="tb-label">Image</span>
              {['25%', '50%', '75%', '100%'].map((width) => (
                <button key={width} className={`icon-btn ${editor.getAttributes('image').width === width ? 'active' : ''}`} onClick={() => chain().updateAttributes('image', { width }).run()}>
                  <span className="label">{width}</span>
                </button>
              ))}
              <button className="icon-btn" title="Delete image" onClick={() => chain().deleteSelection().run()}>
                <Trash2 size={15} />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
