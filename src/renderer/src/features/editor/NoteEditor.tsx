import { EditorContent, useEditor } from '@tiptap/react'
import { SCHEMA_VERSION } from '@shared/defaults'
import type { NoteDoc, NoteFormat, PageSetup } from '@shared/types'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Dropdown, MenuList, promptDialog } from '../../components/ui'
import { fontsReady } from '../../fonts/fonts'
import { useSettings } from '../../state/settings'
import { openDialog, reportError, toast, type MenuEntry } from '../../state/ui'
import { listenForNavigation, registerSession } from '../../state/workspace'
import { toDocx } from '../export/docx'
import { toMarkdown, type PMJson } from '../export/markdown'
import { InkLayer } from '../ink/InkLayer'
import { useInkController } from '../ink/controller'
import { clearActiveEditor, setActiveEditor } from '../islamic/honorifics'
import { DocumentSetupDialog } from './dialogs'
import { buildExtensions } from './extensions'
import { findKey } from './extensions/find'
import { pageOfPos, type PageInfo, type PaginationStorage } from './extensions/pagination'
import { PAGE_GAP, noteCssVars, noteDataAttrs, pageMetrics, paginationConfig } from './noteStyle'
import { addPageAfter, deletePage, movePage } from './pageOps'
import { Toolbar, openLinkDialog, useEditorTick, type ExportKind, type SaveState } from './Toolbar'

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

  useEffect(() => {
    let cancelled = false
    setDoc(null)
    setError(null)
    source
      .load()
      .then((loaded) => !cancelled && setDoc(loaded))
      .catch((reason) => !cancelled && setError(reason instanceof Error ? reason.message : String(reason)))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.key])

  if (error) {
    return (
      <div className="empty-state">
        <h2>This note could not be opened</h2>
        <p>{error}</p>
      </div>
    )
  }
  if (!doc) {
    return (
      <div className="empty-state">
        <div className="spinner" />
      </div>
    )
  }
  return <LoadedNote key={source.key} source={source} initial={doc} printMode={printMode} onPrintReady={onPrintReady} />
}

const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5]

function LoadedNote({ source, initial, printMode, onPrintReady }: { source: DocSource; initial: NoteDoc; printMode: boolean; onPrintReady?: (pageCount: number) => void }): ReactNode {
  const settings = useSettings((state) => state.settings)
  const [page, setPage] = useState<PageSetup>(initial.page)
  const [format, setFormat] = useState<NoteFormat>(initial.format)
  const [pages, setPages] = useState<PageInfo[]>([{ index: 0, startPos: 0, cleanStart: true, footnoteTop: null }])
  const [manualZoom, setManualZoom] = useState<number | null>(null)
  const [viewportWidth, setViewportWidth] = useState(0)
  const [currentPage, setCurrentPage] = useState(0)
  const [drawMode, setDrawMode] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [wordCount, setWordCount] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const findInput = useRef<HTMLInputElement>(null)

  const gap = printMode ? 0 : PAGE_GAP
  const metrics = pageMetrics(page)

  // ───────────────────────── Saving ─────────────────────────
  const dirty = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout>>()
  const saveChain = useRef<Promise<void>>(Promise.resolve())
  const latest = useRef({ page, format, ink: initial.ink })
  latest.current.page = page
  latest.current.format = format
  const editorRef = useRef<ReturnType<typeof useEditor>>(null)
  const autosaveDelay = settings.autosaveDelayMs

  const snapshot = useCallback((): NoteDoc | null => {
    const editor = editorRef.current
    if (!editor) return null
    return { schemaVersion: SCHEMA_VERSION, id: initial.id, content: editor.getJSON(), page: latest.current.page, format: latest.current.format, ink: latest.current.ink, updatedAt: Date.now() }
  }, [initial.id])

  const saveNow = useCallback((): Promise<void> => {
    clearTimeout(saveTimer.current)
    // Saves are chained so two writes of the same note can never overlap.
    saveChain.current = saveChain.current.then(async () => {
      if (!dirty.current) return
      const editor = editorRef.current
      const doc = snapshot()
      if (!editor || !doc) return
      dirty.current = false
      setSaveState('saving')
      try {
        const text = editor.getText({ blockSeparator: '\n' })
        await source.save(doc, text)
        setWordCount(text.trim() ? text.trim().split(/\s+/).length : 0)
        if (!dirty.current) setSaveState('saved')
      } catch (error) {
        dirty.current = true
        setSaveState('error')
        reportError(error, 'Could not save the note')
      }
    })
    return saveChain.current
  }, [snapshot, source])

  const markDirty = useCallback(() => {
    if (printMode) return
    dirty.current = true
    setSaveState('dirty')
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => void saveNow(), autosaveDelay)
  }, [printMode, saveNow, autosaveDelay])

  const ink = useInkController(initial.ink, (next) => {
    latest.current.ink = next
    markDirty()
  })

  // ───────────────────────── Editor ─────────────────────────
  const extensions = useMemo(() => buildExtensions(), [])
  const editor = useEditor({
    extensions,
    content: initial.content as object,
    editable: !printMode,
    shouldRerenderOnTransaction: false,
    editorProps: { attributes: { class: 'note-content', spellcheck: settings.spellcheck ? 'true' : 'false' } },
    onUpdate: () => markDirty(),
    onFocus: ({ editor: focused }) => setActiveEditor(focused),
    onCreate: ({ editor: created }) => {
      const text = created.getText({ blockSeparator: '\n' }).trim()
      setWordCount(text ? text.split(/\s+/).length : 0)
    }
  })
  editorRef.current = editor

  useEffect(() => {
    if (!editor) return
    setActiveEditor(editor)
    return () => clearActiveEditor(editor)
  }, [editor])

  // Flush pending changes when the tab closes, and let the app ask for a flush before quitting.
  useEffect(() => {
    if (printMode) return
    const unregister = registerSession(source.key, { flush: saveNow })
    return () => {
      unregister()
      void saveNow()
    }
  }, [printMode, saveNow, source.key])

  // ───────────────────────── Pagination ─────────────────────────
  const stableTimer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => {
    if (!editor) return
    const storage = editor.storage.pagination as PaginationStorage
    storage.config = paginationConfig(page, format, gap)
    storage.onLayout = (next) => setPages(next)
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
  }, [editor, page, format, gap, printMode, onPrintReady])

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

  // ───────────────────────── Find ─────────────────────────
  const openFind = useCallback((query?: string) => {
    setFindOpen(true)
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
    editorRef.current?.commands.setFindQuery('')
    editorRef.current?.commands.focus()
  }, [])

  // Jump requests from search results and links.
  useEffect(() => {
    if (!source.itemId || printMode) return
    return listenForNavigation(source.itemId, (target) => {
      if (target.find) setTimeout(() => openFind(target.find), 150)
    })
  }, [source.itemId, printMode, openFind])

  // ───────────────────────── Commands ─────────────────────────
  const openSetup = useCallback(() => {
    openDialog((close) => (
      <DocumentSetupDialog
        page={latest.current.page}
        format={latest.current.format}
        onClose={close}
        onChange={(nextPage, nextFormat) => {
          setPage(nextPage)
          setFormat(nextFormat)
          markDirty()
        }}
      />
    ))
  }, [markDirty])

  const exportAs = useCallback(
    async (kind: ExportKind) => {
      const doc = snapshot()
      if (!doc) return
      try {
        let result
        if (kind === 'pdf') {
          if (!source.itemId) {
            toast('Create a note from this template first, then export that note as a PDF.')
            return
          }
          dirty.current = true
          await saveNow()
          toast('Preparing the PDF…')
          result = await window.athar.api.exportNotePdf(source.itemId, source.title)
        } else if (kind === 'docx') {
          result = await window.athar.api.saveFile(`${source.title}.docx`, [{ name: 'Word document', extensions: ['docx'] }], await toDocx(doc, source.title))
        } else {
          result = await window.athar.api.saveFile(`${source.title}.md`, [{ name: 'Markdown', extensions: ['md'] }], toMarkdown(doc.content as PMJson, source.title))
        }
        if (result.ok && result.path) {
          const path = result.path
          toast(`Exported to ${path}`, 'success', { label: 'Show in folder', run: () => void window.athar.api.showItemInFolder(path) })
        } else if (result.error) {
          toast(`Export failed: ${result.error}`, 'error')
        }
      } catch (error) {
        reportError(error, 'Export failed')
      }
    },
    [snapshot, saveNow, source.itemId, source.title]
  )

  const saveAsTemplate = useCallback(async () => {
    const doc = snapshot()
    if (!doc) return
    const name = await promptDialog({ title: 'Save as template', label: 'Template name', initial: source.title, confirmLabel: 'Save template' })
    if (!name) return
    try {
      await window.athar.api.saveTemplate({ id: crypto.randomUUID(), name, description: 'Custom template', builtin: false, content: doc.content, page: doc.page, format: doc.format, updatedAt: Date.now() })
      toast(`Template “${name}” saved`, 'success')
    } catch (error) {
      reportError(error, 'Could not save the template')
    }
  }, [snapshot, source.title])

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
    if (mod && !event.shiftKey && !event.altKey && key === 'f') {
      event.preventDefault()
      openFind()
    } else if (mod && !event.shiftKey && !event.altKey && key === 'd') {
      event.preventDefault()
      enterDrawMode(!drawMode)
    } else if (mod && event.shiftKey && key === 'e' && !editorRef.current?.isFocused) {
      event.preventDefault()
      void exportAs('pdf')
    } else if (mod && !event.shiftKey && !event.altKey && key === 'k' && editor) {
      event.preventDefault()
      openLinkDialog(editor)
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
        ink.undo()
      } else if (mod && (key === 'y' || (key === 'z' && event.shiftKey))) {
        event.preventDefault()
        ink.redo()
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        ink.deleteSelection()
      }
    }
  }

  const pageMenu: MenuEntry[] = editor
    ? [
        { label: 'Add a page after this one', onSelect: () => ink.commitAll(addPageAfter(editor, pages, currentPage, ink.pages)) },
        { label: 'Add a page at the end', onSelect: () => ink.commitAll(addPageAfter(editor, pages, pages.length - 1, ink.pages)) },
        { label: 'Insert page break at cursor', shortcut: 'Ctrl+Enter', onSelect: () => editor.chain().focus().insertPageBreak().run() },
        { separator: true },
        {
          label: 'Move this page up',
          disabled: currentPage === 0 || currentPage >= pages.length,
          onSelect: () => {
            const next = movePage(editor, pages, currentPage, -1, ink.pages)
            if (next) {
              ink.commitAll(next)
              goToPage(currentPage - 1)
            }
          }
        },
        {
          label: 'Move this page down',
          disabled: currentPage >= pages.length - 1,
          onSelect: () => {
            const next = movePage(editor, pages, currentPage, 1, ink.pages)
            if (next) {
              ink.commitAll(next)
              goToPage(currentPage + 1)
            }
          }
        },
        { separator: true },
        { label: 'Delete this page', danger: true, onSelect: () => ink.commitAll(deletePage(editor, pages, Math.min(currentPage, pages.length - 1), ink.pages)) },
        { separator: true },
        { label: 'Page setup…', onSelect: openSetup }
      ]
    : []

  const stackStyle = {
    ...noteCssVars(format, page, gap),
    width: metrics.width,
    height: totalHeight,
    transform: zoom === 1 ? undefined : `scale(${zoom})`,
    '--pg-w': `${metrics.width}px`,
    '--stack-h': `${totalHeight}px`
  } as React.CSSProperties

  const stack = (
    <div className="note-zoom" style={{ width: metrics.width * zoom, height: totalHeight * zoom - (printMode ? 0.5 : 0) }}>
      <div className="page-stack" style={stackStyle} {...noteDataAttrs(format)}>
        {Array.from({ length: sheetCount }, (_, index) => (
          <div key={index} className={`page-sheet ${page.style}`} style={{ top: index * step, height: metrics.height }}>
            {pages[index]?.footnoteTop != null && <div className="fn-rule" style={{ top: pages[index].footnoteTop! }} />}
            {format.pageNumbers !== 'none' && <div className={`page-number ${format.pageNumbers}`}>{index + 1}</div>}
          </div>
        ))}
        <EditorContent editor={editor} />
        {Array.from({ length: sheetCount }, (_, index) => (
          <div key={index} className="ink-page" style={{ top: index * step, height: metrics.height }}>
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
        {stack}
      </div>
    )
  }

  return (
    <div className="note-pane" ref={rootRef} tabIndex={-1} onKeyDown={onKeyDown} style={{ outline: 'none' }}>
      {editor && (
        <Toolbar
          editor={editor}
          ink={ink}
          drawMode={drawMode}
          setDrawMode={enterDrawMode}
          saveState={saveState}
          onOpenSetup={openSetup}
          onFind={() => openFind()}
          onExport={(kind) => void exportAs(kind)}
          onSaveAsTemplate={source.itemId ? () => void saveAsTemplate() : undefined}
        />
      )}
      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex' }}>
        <div className="note-scroll" ref={scrollRef} onScroll={onScroll}>
          {stack}
        </div>
        {findOpen && editor && (
          <FindBar
            editor={editor}
            query={findQuery}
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
        <button className="icon-btn" title="Previous page" disabled={currentPage === 0} onClick={() => goToPage(currentPage - 1)}>
          <ChevronLeft size={14} />
        </button>
        <span>
          Page{' '}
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
          of {sheetCount}
        </span>
        <button className="icon-btn" title="Next page" disabled={currentPage >= sheetCount - 1} onClick={() => goToPage(currentPage + 1)}>
          <ChevronRight size={14} />
        </button>
        <Dropdown
          trigger={({ onClick }) => (
            <button className="icon-btn" onClick={onClick} title="Add, move or delete pages">
              <span className="label">Pages</span>
              <ChevronDown size={11} />
            </button>
          )}
        >
          {(close) => <MenuList items={pageMenu} onDone={close} />}
        </Dropdown>
        <span className="tb-spacer" />
        <span>{wordCount.toLocaleString()} words</span>
        <span className="tb-sep" />
        <button className="icon-btn" title="Zoom out (Ctrl+−)" onClick={() => stepZoom(-1)}>
          <ZoomOut size={14} />
        </button>
        <button className="icon-btn" title="Reset to fit (Ctrl+0)" onClick={() => setManualZoom(null)} style={{ minWidth: 46 }}>
          <span className="label">{Math.round(zoom * 100)}%</span>
        </button>
        <button className="icon-btn" title="Zoom in (Ctrl+=)" onClick={() => stepZoom(1)}>
          <ZoomIn size={14} />
        </button>
        <button className="icon-btn" title="Fit page width" onClick={() => setManualZoom(Math.round(fitZoom * 100) / 100)}>
          <span className="label">Fit width</span>
        </button>
      </div>
    </div>
  )
}

const EMPTY: never[] = []

function FindBar({ editor, query, onQuery, onClose, inputRef }: { editor: NonNullable<ReturnType<typeof useEditor>>; query: string; onQuery: (value: string) => void; onClose: () => void; inputRef: React.RefObject<HTMLInputElement> }): ReactNode {
  useEditorTick(editor)
  const state = findKey.getState(editor.state)
  const total = state?.hits.length ?? 0
  return (
    <div className="find-bar" onKeyDown={(event) => event.stopPropagation()}>
      <input
        ref={inputRef}
        className="field compact"
        dir="auto"
        placeholder="Find in note"
        style={{ width: 190 }}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') editor.commands.findStep(event.shiftKey ? -1 : 1)
          else if (event.key === 'Escape') onClose()
        }}
      />
      <span className="count">{query ? (total ? `${(state?.current ?? 0) + 1} of ${total}` : 'No results') : ''}</span>
      <button className="icon-btn" title="Previous (Shift+Enter)" disabled={!total} onClick={() => editor.commands.findStep(-1)}>
        <ChevronUp size={15} />
      </button>
      <button className="icon-btn" title="Next (Enter)" disabled={!total} onClick={() => editor.commands.findStep(1)}>
        <ChevronDown size={15} />
      </button>
      <button className="icon-btn" title="Close (Esc)" onClick={onClose}>
        <X size={15} />
      </button>
    </div>
  )
}

export { pageOfPos }
