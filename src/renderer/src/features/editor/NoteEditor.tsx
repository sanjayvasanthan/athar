import type { Editor } from '@tiptap/core'
import { EditorContent, useEditor } from '@tiptap/react'
import { MM_TO_PX, SCHEMA_VERSION } from '@shared/defaults'
import { isRtlLanguage } from '@shared/languages'
import { notePlainText } from '@shared/plainText'
import type { HeaderFooter, NoteComment, NoteDoc, NoteFormat, PageSetup } from '@shared/types'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Replace, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Collapse, Dialog, Dropdown, MenuList, confirmDialog, promptDialog } from '../../components/ui'
import { easeZoom, useLeaveRef } from '../../components/motion'
import { fontsReady } from '../../fonts/fonts'
import { formatDate, formatNumber, keyLabel, t, useT } from '../../i18n'
import { folderPath, getItem, renameItem, trashItems } from '../../state/library'
import { useSettings } from '../../state/settings'
import { openDialog, reportError, toast, type MenuEntry } from '../../state/ui'
import { flushSession, useAutosave, type SaveState } from '../../state/autosave'
import { closeItemPanels, listenForNavigation } from '../../state/workspace'
import { toDocx } from '../export/docx'
import { toMarkdown, type PMJson } from '../export/markdown'
import { InkLayer } from '../ink/InkLayer'
import { useInkController, type InkController } from '../ink/controller'
import { clearActiveEditor, setActiveEditor } from '../islamic/honorifics'
import { MakeCopyDialog, MoveDialog, QuickOpenDialog } from '../library/dialogs'
import { newNoteAndOpen, openTemplates } from '../library/Sidebar'
import { DocumentSetupDialog } from './dialogs'
import { LanguageDialog, PageSetupDialog, VersionHistoryDialog, WordCountDialog, countText } from './docDialogs'
import { buildExtensions } from './extensions'
import { newestLinkedChange, recordLinkedChange, recordPageChange, redoNote, undoNote } from './pageHistory'
import { commentRanges, goToPosition, headingsOf } from './extensions/docs'
import { findKey } from './extensions/find'
import { pageOfPos, type PageInfo, type PaginationStorage } from './extensions/pagination'
import { HEADER_OFFSET, HeaderFooterLayer, pageNumberContent, type HFEditing } from './HeaderFooter'
import { PAGE_GAP, noteCssVars, noteDataAttrs, pageMetrics, paginationConfig } from './noteStyle'
import { addPageAfter, deletePage, movePage, type PageChange } from './pageOps'
import { sameHeading, setEditorNote } from '../links/links'
import { Ruler } from './Ruler'
import { BlockPanel } from './BlockPanel'
import { CommentsPanel, OutlinePanel } from './SidePanels'
import { Toolbar, openLinkDialog, useEditorTick, type DocActions, type ExportKind } from './Toolbar'

/** Where a note's content comes from and goes to (a library note, or a template being edited). */
export interface DocSource {
  /** Unique key for this editing session. */
  key: string
  title: string
  /** Library id when the document is a note in the library. */
  itemId: string | null
  load: () => Promise<NoteDoc>
  save: (doc: NoteDoc, plainText: string) => Promise<void>
}

interface NoteEditorProps {
  source: DocSource
  /** Render for PDF export: no interface, no gaps between pages, not editable. */
  printMode?: boolean
  onPrintReady?: (pageCount: number) => void
}

export function NoteEditor({ source, printMode = false, onPrintReady }: NoteEditorProps): ReactNode {
  const [doc, setDoc] = useState<NoteDoc | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [generation, setGeneration] = useState(0)

  useEffect(() => {
    let cancelled = false
    setDoc(null)
    setError(null)
    // If this note was closed a moment ago, let that finish saving first, so what opens is the newest.
    flushSession(source.key)
      .then(() => source.load())
      .then((loaded) => !cancelled && setDoc(loaded))
      .catch((reason) => !cancelled && setError(reason instanceof Error ? reason.message : String(reason)))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.key, generation])

  if (error) {
    return (
      <div className="empty-state">
        <h2>{t('This note could not be opened')}</h2>
        <p>{error}</p>
      </div>
    )
  }
  if (!doc) {
    return (
      <div className="empty-state note-loading">
        <div className="spinner" />
      </div>
    )
  }
  return <LoadedNote key={`${source.key}:${generation}`} source={source} initial={doc} printMode={printMode} onPrintReady={onPrintReady} onReload={() => setGeneration((value) => value + 1)} />
}

const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5]
const EMPTY: never[] = []

interface LoadedProps {
  source: DocSource
  initial: NoteDoc
  printMode: boolean
  onPrintReady?: (pageCount: number) => void
  onReload: () => void
}

function LoadedNote({ source, initial, printMode, onPrintReady, onReload }: LoadedProps): ReactNode {
  const tr = useT()
  const settings = useSettings((state) => state.settings)
  const [page, setPage] = useState<PageSetup>(initial.page)
  const [format, setFormat] = useState<NoteFormat>(initial.format)
  const [headerFooter, setHeaderFooter] = useState<HeaderFooter>(initial.headerFooter)
  const [comments, setComments] = useState<NoteComment[]>(initial.comments)
  const [languages, setLanguages] = useState<string[]>(initial.languages)
  const [pages, setPages] = useState<PageInfo[]>([{ index: 0, startPos: 0, cleanStart: true, footnoteTop: null }])
  const [manualZoom, setManualZoom] = useState<number | null>(null)
  const [viewportWidth, setViewportWidth] = useState(0)
  const [currentPage, setCurrentPage] = useState(0)
  const [drawMode, setDrawMode] = useState(false)
  /** The page whose text note is being written: its layer stays, however far the note is scrolled. */
  const [typingOn, setTypingOn] = useState<number | null>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [wordCount, setWordCount] = useState(0)
  const [viewing, setViewing] = useState(false)
  const [compact, setCompact] = useState(() => localStorage.getItem('athar.compactToolbar') === '1')
  const [outlineOpen, setOutlineOpen] = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [activeComment, setActiveComment] = useState<string | null>(null)
  const [draftComment, setDraftComment] = useState<string | null>(null)
  const [hfEditing, setHfEditing] = useState<HFEditing | null>(null)
  const [hfEditor, setHfEditor] = useState<Editor | null>(null)
  // Rendered header and footer heights: on the first page, and on the pages after it (they differ with "Different first page").
  const [hfHeights, setHfHeights] = useState({ firstHeader: 0, firstFooter: 0, header: 0, footer: 0 })
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const findInput = useRef<HTMLInputElement>(null)

  const gap = printMode ? 0 : PAGE_GAP

  // Headers and footers live in the margins; a tall one pushes the body text further in, as in Google Docs.
  const needed = (height: number): number => (height ? (HEADER_OFFSET + height + 8) / MM_TO_PX : 0)
  const layoutPage = useMemo<PageSetup>(() => {
    const top = Math.max(page.margins.top, needed(hfHeights.header))
    const bottom = Math.max(page.margins.bottom, needed(hfHeights.footer), needed(hfHeights.firstFooter))
    return { ...page, margins: { ...page.margins, top, bottom } }
  }, [page, hfHeights])
  const metrics = pageMetrics(layoutPage)
  // The first page has its own top margin when its header is taller (for example a title block shown only there).
  const firstMarginTop = pageMetrics({ ...layoutPage, margins: { ...layoutPage.margins, top: Math.max(page.margins.top, needed(hfHeights.firstHeader)) } }).marginTop
  const baseMetrics = pageMetrics(page)

  // ───────────────────────── Saving ─────────────────────────
  const latest = useRef({ page, format, ink: initial.ink, headerFooter, comments, languages })
  Object.assign(latest.current, { page, format, headerFooter, comments, languages })
  const editorRef = useRef<Editor | null>(null)
  /** Change the page setup as a step that Ctrl+Z can take back, as in Google Docs. */
  const changePage = useCallback((kind: string, update: (current: PageSetup) => PageSetup) => {
    const before = latest.current.page
    const after = update(before)
    if (JSON.stringify(after) === JSON.stringify(before)) return
    latest.current.page = after
    setPage(after)
    recordPageChange(
      editorRef.current,
      kind,
      () => setPage(before),
      () => setPage(after)
    )
  }, [])

  const snapshot = useCallback((): NoteDoc | null => {
    const editor = editorRef.current
    if (!editor) return null
    const value = latest.current
    return { schemaVersion: SCHEMA_VERSION, id: initial.id, content: editor.getJSON(), page: value.page, format: value.format, ink: value.ink, headerFooter: value.headerFooter, comments: value.comments, languages: value.languages, updatedAt: Date.now() }
  }, [initial.id])

  const autosave = useAutosave(
    {
      key: source.key,
      title: () => source.title,
      delay: () => useSettings.getState().settings.autosaveDelayMs,
      write: async () => {
        const editor = editorRef.current
        const doc = snapshot()
        if (!editor || !doc) return
        const text = editor.getText({ blockSeparator: '\n' })
        await source.save(doc, text)
        setWordCount(countText(text).words)
      },
      failed: () => t('Could not save the note'),
      onState: setSaveState
    },
    !printMode
  )
  const markDirty = useCallback(() => {
    if (!printMode) autosave.markDirty()
  }, [printMode, autosave])
  /** Make sure the file on disk is what is on screen (before printing, exporting or listing versions). */
  const saveFirst = useCallback(async (): Promise<boolean> => {
    if (await autosave.saveNow()) return true
    toast(t('Could not save the note'), 'error')
    return false
  }, [autosave])

  // Settings-like document state changes are saved like typing.
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    markDirty()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, format, headerFooter, comments, languages])

  const ink = useInkController(initial.ink, (next) => {
    latest.current.ink = next
    markDirty()
  })

  // ───────────────────────── Editor ─────────────────────────
  const extensions = useMemo(() => buildExtensions(), [])
  const primaryLanguage = languages[0] ?? 'en'
  const editor = useEditor({
    extensions,
    content: initial.content as object,
    editable: !printMode,
    shouldRerenderOnTransaction: false,
    editorProps: { attributes: { class: 'note-content', spellcheck: settings.spellcheck ? 'true' : 'false', lang: primaryLanguage } },
    onUpdate: () => markDirty(),
    onFocus: ({ editor: focused }) => {
      setActiveEditor(focused)
      void window.athar.api.setSpellcheckLanguages(latest.current.languages)
    },
    onCreate: ({ editor: created }) => setWordCount(countText(created.getText({ blockSeparator: '\n' })).words)
  })
  editorRef.current = editor

  useEffect(() => {
    if (!editor) return
    setActiveEditor(editor)
    setEditorNote(editor, source.itemId ?? undefined)
    return () => clearActiveEditor(editor)
  }, [editor, source.itemId])

  // Spell checking and the note's language follow the settings and File → Language, without reopening.
  useEffect(() => {
    if (!editor) return
    const dom = editor.view.dom as HTMLElement
    dom.spellcheck = settings.spellcheck
    dom.lang = primaryLanguage
    if (editor.isFocused) void window.athar.api.setSpellcheckLanguages(languages)
  }, [editor, settings.spellcheck, primaryLanguage, languages])

  useEffect(() => {
    editor?.setEditable(!printMode && !viewing)
  }, [editor, viewing, printMode])

  // ───────────────────────── Pagination ─────────────────────────
  const stableTimer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => {
    if (!editor) return
    const storage = editor.storage.pagination as PaginationStorage
    storage.config = paginationConfig(layoutPage, format, gap, firstMarginTop)
    storage.onLayout = (next) => {
      // Typing moves the positions pages start at all the time; the screen changes only with their number and their footnotes.
      setPages((current) => (current.length === next.length && current.every((entry, index) => entry.footnoteTop === next[index].footnoteTop) ? current : next))
      window.dispatchEvent(new Event('athar:layout'))
    }
    // The paginator may already have laid the note out before this listener existed.
    setPages(storage.pages)
    storage.onStable = () => {
      if (!printMode || !onPrintReady) return
      // Report readiness only after layout has stayed settled with all fonts loaded.
      clearTimeout(stableTimer.current)
      stableTimer.current = setTimeout(() => {
        void fontsReady().then(() => {
          const count = Math.max((editor.storage.pagination as PaginationStorage).pages.length, 1 + Math.max(-1, ...Object.keys(latest.current.ink).map(Number)))
          onPrintReady(count)
        })
      }, 450)
    }
    storage.schedule()
    void fontsReady().then(() => storage.schedule())
    return () => {
      storage.onLayout = null
      storage.onStable = null
    }
  }, [editor, layoutPage, firstMarginTop, format, gap, printMode, onPrintReady])

  const highestInkPage = Math.max(-1, ...Object.keys(ink.pages).map(Number))
  const sheetCount = Math.max(pages.length, highestInkPage + 1)
  const step = metrics.height + gap
  const totalHeight = sheetCount * step - gap

  // ───────────────────────── Zoom and scrolling ─────────────────────────
  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const observer = new ResizeObserver(() => setViewportWidth(element.clientWidth))
    observer.observe(element)
    setViewportWidth(element.clientWidth)
    return () => observer.disconnect()
  }, [])

  const fitZoom = viewportWidth > 0 ? Math.max(0.3, (viewportWidth - 44) / metrics.width) : 1
  const zoom = printMode ? 1 : (manualZoom ?? Math.min(1, fitZoom))

  // Zooming in or out (or back to fit) eases into place; the fit that follows the window's size does not.
  const zoomRef = useRef<HTMLDivElement>(null)
  const shownZoom = useRef(zoom)
  const lastManualZoom = useRef(manualZoom)
  useLayoutEffect(() => {
    if (lastManualZoom.current !== manualZoom && !printMode) easeZoom(zoomRef.current, scrollRef.current, shownZoom.current, zoom)
    lastManualZoom.current = manualZoom
    shownZoom.current = zoom
  }, [zoom, manualZoom, printMode])

  const onScroll = useCallback(() => {
    const element = scrollRef.current
    if (!element) return
    const index = Math.floor((element.scrollTop + element.clientHeight * 0.4) / (step * zoom))
    setCurrentPage(Math.max(0, Math.min(sheetCount - 1, index)))
  }, [step, zoom, sheetCount])

  const goToPage = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(sheetCount - 1, index))
      scrollRef.current?.scrollTo({ top: clamped * step * zoom, behavior: 'smooth' })
    },
    [sheetCount, step, zoom]
  )

  const stepZoom = (direction: 1 | -1): void => {
    const next = direction > 0 ? ZOOM_STEPS.find((value) => value > zoom + 0.01) : [...ZOOM_STEPS].reverse().find((value) => value < zoom - 0.01)
    if (next) setManualZoom(next)
  }

  // ───────────────────────── Find and replace ─────────────────────────
  const openFind = useCallback((query?: string, replace = false) => {
    setFindOpen(true)
    if (replace) setReplaceOpen(true)
    if (query !== undefined) {
      setFindQuery(query)
      editorRef.current?.commands.setFindQuery(query)
    }
    setTimeout(() => {
      findInput.current?.focus()
      findInput.current?.select()
    }, 0)
  }, [])

  const closeFind = useCallback(() => {
    setFindOpen(false)
    setReplaceOpen(false)
    editorRef.current?.commands.setFindQuery('')
    editorRef.current?.commands.focus()
  }, [])

  // Jump requests from search results and links.
  useEffect(() => {
    if (!source.itemId || printMode) return
    return listenForNavigation(source.itemId, (target) => {
      if (target.find) setTimeout(() => openFind(target.find), 150)
      if (target.heading) {
        const wanted = target.heading
        // The note may still be laying out its pages when it has just been opened.
        let tries = 0
        const jump = (): void => {
          const current = editorRef.current
          const match = current ? headingsOf(current.state.doc).find((heading) => sameHeading(heading.text, wanted)) : undefined
          if (current && match) goToPosition(current, match.pos)
          else if (++tries < 8) setTimeout(jump, 120)
          else toast(t('That heading could not be found. It may have been renamed or removed.'), 'error')
        }
        setTimeout(jump, 60)
      }
    })
  }, [source.itemId, printMode, openFind])

  // ───────────────────────── Comments ─────────────────────────
  const addComment = useCallback(() => {
    const current = editorRef.current
    if (!current) return
    const { from, to, empty } = current.state.selection
    if (empty) {
      toast(t('Select the text you want to comment on first.'))
      return
    }
    const id = crypto.randomUUID()
    const quote = current.state.doc.textBetween(from, to, ' ', ' ').slice(0, 300)
    current.chain().focus().setComment(id).run()
    const now = Date.now()
    setComments((existing) => [...existing, { id, text: '', quote, createdAt: now, updatedAt: now, resolved: false }])
    setCommentsOpen(true)
    setActiveComment(id)
    setDraftComment(id)
  }, [])

  // "Comment" from the right-click menu goes to the note that has the keyboard focus.
  useEffect(() => {
    const onAdd = (): void => {
      if (rootRef.current?.contains(document.activeElement)) addComment()
    }
    window.addEventListener('athar:add-comment', onAdd)
    return () => window.removeEventListener('athar:add-comment', onAdd)
  }, [addComment])

  // Clicking highlighted text activates its comment, like Google Docs.
  useEffect(() => {
    if (!editor) return
    const onClick = (event: MouseEvent): void => {
      const mark = (event.target as HTMLElement).closest?.('[data-comment]')
      if (!mark) return
      setActiveComment(mark.getAttribute('data-comment'))
      setCommentsOpen(true)
    }
    const dom = editor.view.dom as HTMLElement
    dom.addEventListener('click', onClick)
    return () => dom.removeEventListener('click', onClick)
  }, [editor])

  // Comments whose highlight was deleted with their text are dropped once they are empty drafts.
  const resolvedIds = comments.filter((comment) => comment.resolved).map((comment) => comment.id)
  const commentStyles = [
    ...resolvedIds.map((id) => `.note-content [data-comment="${id}"]{background:none;border:0}`),
    activeComment ? `.note-content [data-comment="${activeComment}"]{background:rgba(255,193,7,.55)}` : ''
  ].join('\n')

  // ───────────────────────── Headers and footers ─────────────────────────
  const startHeaderEdit = useCallback((editing: HFEditing) => {
    setDrawMode(false)
    setHfEditing(editing)
  }, [])
  const stopHeaderEdit = useCallback(() => {
    setHfEditing(null)
    setHfEditor(null)
    editorRef.current?.commands.focus()
  }, [])

  useEffect(() => {
    if (!hfEditing || !editor) return
    // Clicking back into the body text ends header/footer editing.
    const dom = editor.view.dom as HTMLElement
    const onDown = (event: MouseEvent): void => {
      if (!(event.target as HTMLElement).closest('.hf-zone')) stopHeaderEdit()
    }
    dom.addEventListener('mousedown', onDown)
    return () => dom.removeEventListener('mousedown', onDown)
  }, [hfEditing, editor, stopHeaderEdit])

  const insertPageNumbers = useCallback((where: 'header' | 'footer', align: 'left' | 'center' | 'right') => {
    setHeaderFooter((current) => ({ ...current, [where]: pageNumberContent(align) }))
    toast(t('Page numbers added'), 'success')
  }, [])

  // ───────────────────────── Commands ─────────────────────────
  const openDocumentStyles = useCallback(() => {
    openDialog((close) => (
      <DocumentSetupDialog
        page={latest.current.page}
        format={latest.current.format}
        onClose={close}
        onChange={(_nextPage, nextFormat) => setFormat(nextFormat)}
      />
    ))
  }, [])

  const openPageSetup = useCallback(() => {
    openDialog((close) => <PageSetupDialog page={latest.current.page} onClose={close} onApply={(next) => changePage('setup', () => next)} />)
  }, [changePage])

  const exportAs = useCallback(
    async (kind: ExportKind) => {
      const doc = snapshot()
      if (!doc) return
      try {
        let result
        if (kind === 'pdf') {
          if (!source.itemId) {
            toast(t('Create a note from this template first, then download that note as a PDF.'))
            return
          }
          if (!(await saveFirst())) return
          toast(t('Preparing the PDF…'))
          result = await window.athar.api.exportNotePdf(source.itemId, source.title)
        } else if (kind === 'docx') {
          result = await window.athar.api.saveFile(`${source.title}.docx`, [{ name: t('Word document'), extensions: ['docx'] }], await toDocx(doc, source.title))
        } else {
          result = await window.athar.api.saveFile(`${source.title}.md`, [{ name: 'Markdown', extensions: ['md'] }], toMarkdown(doc.content as PMJson, source.title))
        }
        if (result.ok && result.path) {
          const path = result.path
          toast(t('Saved to {path}', { path }), 'success', { label: t('Show in folder'), run: () => void window.athar.api.showItemInFolder(path) })
        } else if (result.error) {
          toast(t('Download failed: {error}', { error: result.error }), 'error')
        }
      } catch (error) {
        reportError(error, t('Download failed'))
      }
    },
    [snapshot, saveFirst, source.itemId, source.title]
  )

  const print = useCallback(async () => {
    if (!source.itemId) {
      toast(t('Templates cannot be printed. Create a note from the template first.'))
      return
    }
    if (!(await saveFirst())) return
    const result = await window.athar.api.printNote(source.itemId)
    if (result.error) toast(t('Printing failed: {error}', { error: result.error }), 'error')
  }, [saveFirst, source.itemId])

  const saveAsTemplate = useCallback(async () => {
    const doc = snapshot()
    if (!doc) return
    const name = await promptDialog({ title: t('Save as template'), label: t('Template name'), initial: source.title, confirmLabel: t('Save template') })
    if (!name) return
    try {
      await window.athar.api.saveTemplate({ id: crypto.randomUUID(), name, description: t('Custom template'), builtin: false, content: doc.content, page: doc.page, format: doc.format, headerFooter: doc.headerFooter, updatedAt: Date.now() })
      toast(t('Template “{name}” saved', { name }), 'success')
    } catch (error) {
      reportError(error, t('Could not save the template'))
    }
  }, [snapshot, source.title])

  const restoreVersion = useCallback(
    async (version: NoteDoc) => {
      const current = snapshot()
      if (!current || !source.itemId) return
      try {
        // Keep the version being replaced, so restoring can itself be undone from the history.
        await window.athar.api.saveNote({ ...current, updatedAt: Date.now() }, notePlainText(current.content))
        await window.athar.api.saveNote({ ...version, id: initial.id }, notePlainText(version.content))
        autosave.discard()
        toast(t('Version restored'), 'success')
        onReload()
      } catch (error) {
        reportError(error, t('Could not restore that version'))
      }
    },
    [snapshot, source.itemId, initial.id, onReload, autosave]
  )

  const updateHeadingStyle = useCallback((level: number) => {
    const current = editorRef.current
    if (!current) return
    const style = current.getAttributes('textStyle') as { fontSize?: string; color?: string }
    setFormat((existing) => {
      // Heading level 1 is the "Title" style (index 0), level 2 is "Heading 1", and so on.
      const headings = existing.headings.map((heading, index) =>
        index === level - 1
          ? {
              ...heading,
              bold: current.isActive('bold'),
              italic: current.isActive('italic'),
              underline: current.isActive('underline'),
              color: style.color ?? heading.color,
              sizePt: style.fontSize ? parseFloat(style.fontSize) : heading.sizePt
            }
          : heading
      ) as NoteFormat['headings']
      return { ...existing, headings }
    })
    toast(t('Heading style updated for this note'), 'success')
  }, [])

  const item = source.itemId ? getItem(source.itemId) : undefined
  const needsNote = (run: () => void) => () => (item ? run() : toast(t('This is available for notes in your library.')))

  const actions: DocActions = {
    newNote: () => void newNoteAndOpen(item?.parentId ?? null),
    newFromTemplate: () => openTemplates(item?.parentId ?? null),
    open: () => openDialog((close) => <QuickOpenDialog onClose={close} />),
    makeCopy: needsNote(() => openDialog((close) => <MakeCopyDialog item={item!} onClose={close} />)),
    rename: needsNote(async () => {
      const name = await promptDialog({ title: t('Rename'), initial: item!.name, confirmLabel: t('Rename') })
      if (name) await renameItem(item!.id, name)
    }),
    move: needsNote(() => openDialog((close) => <MoveDialog item={item!} onClose={close} />)),
    trash: needsNote(async () => {
      if (!(await confirmDialog({ title: t('Move to trash?'), message: t('“{name}” will be moved to the Trash. You can restore it from there.', { name: item!.name }), confirmLabel: t('Move to trash'), danger: true }))) return
      await autosave.flush()
      closeItemPanels([item!.id])
      await trashItems([item!.id])
    }),
    versionHistory: needsNote(async () => {
      await saveFirst()
      openDialog((close) => <VersionHistoryDialog itemId={item!.id} onClose={close} onRestore={(version) => void restoreVersion(version)} />)
    }),
    download: (kind) => void exportAs(kind),
    saveAsTemplate: () => void saveAsTemplate(),
    details: () => openDialog((close) => <DetailsDialog editor={editorRef.current!} pages={sheetCount} itemId={source.itemId} title={source.title} onClose={close} />),
    language: () => openDialog((close) => <LanguageDialog languages={latest.current.languages} onClose={close} onChange={setLanguages} />),
    pageSetup: openPageSetup,
    documentStyles: openDocumentStyles,
    print: () => void print(),
    find: (replace) => openFind(undefined, replace),
    wordCount: () => editorRef.current && openDialog((close) => <WordCountDialog editor={editorRef.current!} pages={sheetCount} onClose={close} />),
    toggleOutline: () => setOutlineOpen((open) => !open),
    toggleComments: () => setCommentsOpen((open) => !open),
    addComment,
    editHeader: (which) => startHeaderEdit({ kind: which, page: currentPage }),
    insertPageNumbers,
    updateHeadingStyle
  }

  const enterDrawMode = useCallback((value: boolean) => {
    setDrawMode(value)
    if (value) {
      editorRef.current?.commands.blur()
      // Keep keyboard focus in the pane so drawing shortcuts (undo, delete, Esc) work.
      setTimeout(() => rootRef.current?.focus(), 0)
    } else {
      editorRef.current?.commands.focus()
    }
  }, [])

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const mod = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    const inField = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
    const plain = mod && !event.shiftKey && !event.altKey
    if (plain && key === 'f') {
      event.preventDefault()
      openFind()
    } else if (plain && key === 'h') {
      event.preventDefault()
      openFind(undefined, true)
    } else if (plain && key === 'p') {
      event.preventDefault()
      void print()
    } else if (plain && key === 'd') {
      event.preventDefault()
      enterDrawMode(!drawMode)
    } else if (plain && key === 'k' && editor) {
      event.preventDefault()
      openLinkDialog(hfEditor ?? editor)
    } else if (mod && event.altKey && key === 'm') {
      event.preventDefault()
      addComment()
    } else if (mod && event.shiftKey && key === 'c') {
      event.preventDefault()
      actions.wordCount()
    } else if (mod && event.altKey && event.shiftKey && key === 'h') {
      event.preventDefault()
      actions.versionHistory()
    } else if (event.altKey && !mod && key === '/') {
      event.preventDefault()
      rootRef.current?.querySelector<HTMLButtonElement>('[data-menu-search]')?.click()
    } else if (mod && !event.altKey && (key === '=' || key === '+')) {
      event.preventDefault()
      stepZoom(1)
    } else if (mod && !event.altKey && key === '-') {
      event.preventDefault()
      stepZoom(-1)
    } else if (mod && !event.altKey && key === '0') {
      event.preventDefault()
      setManualZoom(null)
    } else if (event.key === 'Escape' && findOpen) {
      closeFind()
    } else if (drawMode && !inField) {
      if (event.key === 'Escape') enterDrawMode(false)
      else if (mod && key === 'z' && !event.shiftKey) {
        event.preventDefault()
        drawing.undo()
      } else if (mod && (key === 'y' || (key === 'z' && event.shiftKey))) {
        event.preventDefault()
        drawing.redo()
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        ink.deleteSelection()
      }
    } else if (mod && !event.altKey && (key === 'z' || key === 'y') && editor && !hfEditor && !inField && !event.defaultPrevented && !(event.target as Element).closest('[contenteditable="true"]')) {
      // Undo and redo still work when the keyboard is on the note but not in its text (after using the ruler,
      // say), and take back page changes too.
      event.preventDefault()
      if (key === 'y' || event.shiftKey) redoNote(editor)
      else undoNote(editor)
    }
  }

  /** Pages as last laid out (positions move with every key typed, so they are read when they are needed). */
  const laidOut = (): PageInfo[] => (editor!.storage.pagination as PaginationStorage).pages
  /** Change whole pages: the text and the drawings on them move together, and one Ctrl+Z takes both back. */
  const changePages = (operation: () => PageChange | null): boolean => {
    if (!editor) return false
    // Changing the text takes the keyboard there; while drawing, Ctrl+Z should go on undoing the drawing.
    if (drawMode) setTimeout(() => rootRef.current?.focus(), 0)
    return recordLinkedChange(editor, () => {
      const change = operation()
      if (!change) return null
      ink.reindex(change.apply)
      return { undo: () => ink.reindex(change.revert), redo: () => ink.reindex(change.apply) }
    })
  }
  const move = (direction: -1 | 1): void => {
    if (changePages(() => movePage(editor!, laidOut(), currentPage, direction))) goToPage(currentPage + direction)
  }
  const pageMenu: MenuEntry[] = editor
    ? [
        { label: tr('Add a page after this one'), onSelect: () => void changePages(() => addPageAfter(editor, laidOut(), currentPage)) },
        { label: tr('Add a page at the end'), onSelect: () => void changePages(() => addPageAfter(editor, laidOut(), pages.length - 1)) },
        { label: tr('Insert page break at cursor'), shortcut: keyLabel('Ctrl+Enter'), onSelect: () => editor.chain().focus().insertPageBreak().run() },
        { separator: true },
        { label: tr('Move this page up'), disabled: currentPage === 0 || currentPage >= pages.length, onSelect: () => move(-1) },
        { label: tr('Move this page down'), disabled: currentPage >= pages.length - 1, onSelect: () => move(1) },
        { separator: true },
        { label: tr('Delete this page'), danger: true, onSelect: () => void changePages(() => deletePage(editor, laidOut(), currentPage)) },
        { separator: true },
        { label: tr('Page setup…'), onSelect: openPageSetup }
      ]
    : []

  // While drawing, undo takes back the newest change to the page, be it a stroke or a page that was added, moved or deleted.
  const pageUndoNext = !!editor && newestLinkedChange(editor, 'undo') > ink.lastChange
  const pageRedoNext = !!editor && newestLinkedChange(editor, 'redo') > ink.lastUndo
  const drawing: InkController = {
    ...ink,
    canUndo: ink.canUndo || pageUndoNext,
    canRedo: ink.canRedo || pageRedoNext,
    undo: () => (editor && newestLinkedChange(editor, 'undo') > ink.lastChange ? void undoNote(editor) : ink.undo()),
    redo: () => (editor && newestLinkedChange(editor, 'redo') > ink.lastUndo ? void redoNote(editor) : ink.redo())
  }

  const primaryRtl = isRtlLanguage(primaryLanguage)
  const stackStyle = {
    ...noteCssVars(format, layoutPage, gap),
    width: metrics.width,
    height: totalHeight,
    transform: zoom === 1 ? undefined : `scale(${zoom})`,
    '--pg-w': `${metrics.width}px`,
    '--stack-h': `${totalHeight}px`,
    '--pg-mt-first': `${firstMarginTop}px`,
    // Controls drawn on the page (header and footer options) divide by this to keep their normal size.
    '--zoom': String(zoom)
  } as React.CSSProperties

  const same = (a: number, b: number): boolean => Math.abs(a - b) < 1
  // Page 1 reports the first-page heights; page 2 the others. A one-page note has nothing after the first page
  // yet, so it uses the first page's heights for both unless the first page is different.
  const differentFirst = headerFooter.differentFirst
  const onFirstMeasure = useCallback(
    (header: number, footer: number) =>
      setHfHeights((current) => {
        const next = { ...current, firstHeader: header, firstFooter: footer }
        if (!differentFirst) Object.assign(next, { header, footer })
        return same(current.firstHeader, next.firstHeader) && same(current.firstFooter, next.firstFooter) && same(current.header, next.header) && same(current.footer, next.footer) ? current : next
      }),
    [differentFirst]
  )
  const onRestMeasure = useCallback((header: number, footer: number) => {
    setHfHeights((current) => (same(current.header, header) && same(current.footer, footer) ? current : { ...current, header, footer }))
  }, [])

  // Headers, footers and drawings are put on the pages in view and a few around them, so a long note stays quick.
  const reach = Math.ceil((scrollRef.current?.clientHeight || window.innerHeight) / (step * zoom)) + 3
  const layered = Array.from({ length: sheetCount }, (_, index) => index).filter((index) => printMode || index < 2 || Math.abs(index - currentPage) <= reach || index === hfEditing?.page || index === typingOn)

  const stack = (
    <div ref={zoomRef} className="note-zoom" style={{ width: metrics.width * zoom, height: totalHeight * zoom - (printMode ? 0.5 : 0) }}>
      {/* The page stack keeps its own direction: an Arabic interface does not mirror the note. */}
      <div className={`page-stack ${hfEditing ? 'hf-active' : ''}`} dir={primaryRtl ? 'rtl' : 'ltr'} style={stackStyle} {...noteDataAttrs(format)}>
        {Array.from({ length: sheetCount }, (_, index) => (
          <div key={index} className={`page-sheet ${page.style}`} style={{ top: index * step, height: metrics.height }}>
            {pages[index]?.footnoteTop != null && <div className="fn-rule" style={{ top: pages[index].footnoteTop! }} />}
          </div>
        ))}
        <EditorContent editor={editor} />
        {layered.map((index) => (
          <HeaderFooterLayer
            key={index}
            hf={headerFooter}
            page={index}
            pageCount={sheetCount}
            top={index * step}
            width={metrics.width}
            height={metrics.height}
            marginLeft={metrics.marginLeft}
            marginRight={metrics.marginRight}
            marginTop={index === 0 ? firstMarginTop : metrics.marginTop}
            marginBottom={metrics.marginBottom}
            editing={hfEditing}
            readOnly={printMode || viewing}
            onStartEdit={startHeaderEdit}
            onStopEdit={stopHeaderEdit}
            onChange={setHeaderFooter}
            onEditor={setHfEditor}
            onMeasure={index === 0 ? onFirstMeasure : index === 1 ? onRestMeasure : undefined}
          />
        ))}
        {layered.map((index) => (
          <div key={index} className="ink-page" style={{ top: index * step, height: metrics.height }} onFocus={() => setTypingOn(index)} onBlur={() => setTypingOn(null)}>
            <InkLayer page={index} elements={ink.pages[index] ?? EMPTY} width={metrics.width} height={metrics.height} scale={1} zoom={zoom} ctl={ink} active={drawMode && !printMode} />
          </div>
        ))}
      </div>
    </div>
  )

  if (printMode) {
    const { widthMm, heightMm } = page.orientation === 'landscape' ? { widthMm: page.heightMm, heightMm: page.widthMm } : page
    return (
      <div className="print-root">
        <style>{`@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`}</style>
        <style>{commentStyles}</style>
        {stack}
      </div>
    )
  }

  const activeEditor = hfEditor ?? editor

  return (
    <div className={`note-pane ${viewing ? 'viewing' : ''}`} ref={rootRef} tabIndex={-1} onKeyDown={onKeyDown} style={{ outline: 'none' }}>
      <style>{commentStyles}</style>
      {activeEditor && (
        <Toolbar
          editor={activeEditor}
          limited={!!hfEditor}
          ink={drawing}
          drawMode={drawMode}
          setDrawMode={enterDrawMode}
          saveState={saveState}
          zoom={zoom}
          setZoom={setManualZoom}
          viewing={viewing}
          setViewing={(value) => {
            setViewing(value)
            // Making the text read-only drops its focus; keep it in this note so shortcuts still work.
            setTimeout(() => (value ? rootRef.current?.focus() : editor?.commands.focus()), 0)
          }}
          compact={compact}
          setCompact={(value) => {
            setCompact(value)
            localStorage.setItem('athar.compactToolbar', value ? '1' : '0')
          }}
          outlineOpen={outlineOpen}
          commentsOpen={commentsOpen}
          commentCount={comments.filter((comment) => !comment.resolved).length}
          defaultFontSize={format.typography.fontSizePt}
          defaultFont={format.typography.enFont}
          defaultLineHeight={format.typography.lineHeight}
          pageColor={page.color}
          setPageColor={(color) => changePage('colour', (current) => ({ ...current, color: color && color.toLowerCase() !== '#ffffff' ? color : undefined }))}
          actions={actions}
        />
      )}
      {editor && (
        <Collapse open={!compact}>
          <Ruler
            editor={activeEditor ?? editor}
            width={baseMetrics.width}
            marginLeft={baseMetrics.marginLeft}
            marginRight={baseMetrics.marginRight}
            zoom={zoom}
            scrollRef={scrollRef}
            disabled={viewing}
            onMargins={(left, right) => changePage('margins', (current) => ({ ...current, margins: { ...current.margins, left: left / MM_TO_PX, right: right / MM_TO_PX } }))}
          />
        </Collapse>
      )}
      <div className="note-body">
        {outlineOpen && editor && <OutlinePanel editor={editor} onClose={() => setOutlineOpen(false)} />}
        <div className="note-main">
          <div className="note-scroll" ref={scrollRef} onScroll={onScroll}>
            {stack}
          </div>
          {editor && !drawMode && !viewing && !hfEditor && <BlockPanel editor={editor} onDocumentStyles={actions.documentStyles} />}
        </div>
        {commentsOpen && editor && (
          <CommentsPanel
            editor={editor}
            comments={comments}
            onChange={setComments}
            activeId={activeComment}
            setActiveId={setActiveComment}
            draftId={draftComment}
            setDraftId={setDraftComment}
            onClose={() => setCommentsOpen(false)}
          />
        )}
        {findOpen && editor && (
          <FindBar
            editor={editor}
            query={findQuery}
            replace={replaceOpen}
            setReplace={setReplaceOpen}
            inputRef={findInput}
            onQuery={(value) => {
              setFindQuery(value)
              editor.commands.setFindQuery(value)
            }}
            onClose={closeFind}
          />
        )}
      </div>
      <div className="status-bar">
        <button className="icon-btn" title={tr('Previous page')} disabled={currentPage === 0} onClick={() => goToPage(currentPage - 1)}>
          <ChevronLeft size={14} />
        </button>
        <span>
          {tr('Page')}{' '}
          <input
            className="page-input"
            key={currentPage}
            defaultValue={currentPage + 1}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                const value = Number((event.target as HTMLInputElement).value)
                if (value > 0) goToPage(value - 1)
                ;(event.target as HTMLInputElement).blur()
              }
              event.stopPropagation()
            }}
          />{' '}
          {tr('of {total}', { total: sheetCount })}
        </span>
        <button className="icon-btn" title={tr('Next page')} disabled={currentPage >= sheetCount - 1} onClick={() => goToPage(currentPage + 1)}>
          <ChevronRight size={14} />
        </button>
        <Dropdown
          trigger={({ onClick }) => (
            <button className="icon-btn" onClick={onClick} title={tr('Add, move or delete pages')}>
              <span className="label">{tr('Pages')}</span>
              <ChevronDown size={11} />
            </button>
          )}
        >
          {(close) => <MenuList items={pageMenu} onDone={close} />}
        </Dropdown>
        <span className="tb-spacer" />
        <span className={`save-state ${saveState}`} title={tr('Notes are saved automatically')}>
          {saveState === 'saved' ? tr('Saved to this computer') : saveState === 'saving' ? tr('Saving…') : saveState === 'error' ? tr('Not saved') : tr('Unsaved changes')}
        </span>
        <span className="tb-sep" />
        <button className="icon-btn" title={tr('Word count')} onClick={actions.wordCount}>
          <span className="label">{tr('{count} words', { count: formatNumber(wordCount) })}</span>
        </button>
        <span className="tb-sep" />
        <button className="icon-btn" title={`${tr('Zoom out')} (${keyLabel('Ctrl+−')})`} onClick={() => stepZoom(-1)}>
          <ZoomOut size={14} />
        </button>
        <button className="icon-btn" title={`${tr('Reset to fit')} (${keyLabel('Ctrl+0')})`} onClick={() => setManualZoom(null)} style={{ minWidth: 46 }}>
          <span className="label">{Math.round(zoom * 100)}%</span>
        </button>
        <button className="icon-btn" title={`${tr('Zoom in')} (${keyLabel('Ctrl+=')})`} onClick={() => stepZoom(1)}>
          <ZoomIn size={14} />
        </button>
      </div>
    </div>
  )
}

function FindBar({ editor, query, onQuery, onClose, inputRef, replace, setReplace }: { editor: Editor; query: string; onQuery: (value: string) => void; onClose: () => void; inputRef: React.RefObject<HTMLInputElement>; replace: boolean; setReplace: (value: boolean) => void }): ReactNode {
  useEditorTick(editor)
  const tr = useT()
  const [replacement, setReplacement] = useState('')
  const leave = useLeaveRef<HTMLDivElement>({ how: 'lift', duration: 150 })
  const state = findKey.getState(editor.state)
  const total = state?.hits.length ?? 0
  return (
    <div
      ref={leave}
      className="find-bar"
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape') onClose()
      }}
    >
      <div className="row" style={{ gap: 4 }}>
        <button className={`icon-btn ${replace ? 'active' : ''}`} title={tr('Replace')} onClick={() => setReplace(!replace)}>
          <Replace size={14} />
        </button>
        <input
          ref={inputRef}
          className="field compact"
          dir="auto"
          placeholder={tr('Find in note')}
          style={{ width: 190 }}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') editor.commands.findStep(event.shiftKey ? -1 : 1)
          }}
        />
        <span className="count">{query ? (total ? tr('{current} of {total}', { current: (state?.current ?? 0) + 1, total }) : tr('No results')) : ''}</span>
        <button className="icon-btn" title={tr('Previous (Shift+Enter)')} disabled={!total} onClick={() => editor.commands.findStep(-1)}>
          <ChevronUp size={15} />
        </button>
        <button className="icon-btn" title={tr('Next (Enter)')} disabled={!total} onClick={() => editor.commands.findStep(1)}>
          <ChevronDown size={15} />
        </button>
        <button className="icon-btn" title={tr('Close (Esc)')} onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      {replace && (
        <div className="row" style={{ gap: 4, marginTop: 5, paddingInlineStart: 32 }}>
          <input
            className="field compact"
            dir="auto"
            placeholder={tr('Replace with')}
            style={{ width: 190 }}
            value={replacement}
            onChange={(event) => setReplacement(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') editor.commands.replaceCurrent(replacement)
            }}
          />
          <button className="btn small" disabled={!total} onClick={() => editor.commands.replaceCurrent(replacement)}>
            {tr('Replace')}
          </button>
          <button
            className="btn small"
            disabled={!total}
            onClick={() => {
              const count = total
              editor.commands.replaceAll(replacement)
              toast(tr('Replaced {count} matches', { count }), 'success')
            }}
          >
            {tr('Replace all')}
          </button>
        </div>
      )}
    </div>
  )
}

function DetailsDialog({ editor, pages, itemId, title, onClose }: { editor: Editor; pages: number; itemId: string | null; title: string; onClose: () => void }): ReactNode {
  const tr = useT()
  const item = itemId ? getItem(itemId) : undefined
  const counts = countText(editor.getText({ blockSeparator: '\n' }))
  const path = item ? folderPath(item) : []
  const rows: [string, string][] = [
    [tr('Name'), title],
    [tr('Location'), path.length ? path.join(' › ') : tr('Library')],
    ...(item
      ? ([
          [tr('Created'), formatDate(item.createdAt)],
          [tr('Modified'), formatDate(item.updatedAt)]
        ] as [string, string][])
      : []),
    [tr('Pages'), String(pages)],
    [tr('Words'), formatNumber(counts.words)],
    [tr('Characters'), formatNumber(counts.characters)],
    [tr('Comments'), String(commentRanges(editor.state.doc).size)]
  ]
  return (
    <Dialog title={tr('Document details')} onClose={onClose} footer={<button className="btn primary" onClick={onClose}>{tr('OK')}</button>}>
      <table className="count-table">
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <td>{label}</td>
              <td dir="auto">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Dialog>
  )
}

export { pageOfPos }
