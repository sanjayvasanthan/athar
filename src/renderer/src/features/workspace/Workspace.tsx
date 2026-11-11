import { SCHEMA_VERSION } from '@shared/defaults'
import type { NoteDoc, Template } from '@shared/types'
import { DockviewReact, themeLight, type DockviewApi, type DockviewReadyEvent, type IDockviewHeaderActionsProps, type IDockviewPanelHeaderProps, type IDockviewPanelProps } from 'dockview-react'
import 'dockview-react/dist/styles/dockview.css'
import { BookOpen, FilePlus2, FileText, FileUp, FolderPlus, LayoutTemplate, SquareSplitHorizontal, SquareSplitVertical, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Logo } from '../../components/Logo'
import { createFolder, isLive, onExpandedChange, revealItem, targetFolderId, useLibrary } from '../../state/library'
import { openContextMenu } from '../../state/ui'
import { PANEL_PREFIX, setDockApi, splitActive } from '../../state/workspace'
import { NoteEditor, type DocSource } from '../editor/NoteEditor'
import { importAndOpen, newNoteAndOpen, openTemplates } from '../library/Sidebar'
import { PdfViewer } from '../pdf/PdfViewer'

// ───────────────────────── Panels ─────────────────────────

function NotePanel({ params }: IDockviewPanelProps<{ itemId: string }>): ReactNode {
  const { itemId } = params
  const name = useLibrary((state) => state.byId.get(itemId)?.name ?? 'Note')
  const source = useMemo<DocSource>(
    () => ({
      key: `note:${itemId}`,
      title: name,
      itemId,
      load: () => window.athar.api.loadNote(itemId),
      save: async (doc, text) => {
        await window.athar.api.saveNote(doc, text)
      }
    }),
    // The session is tied to the note; a rename only changes the title used for exports.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itemId]
  )
  source.title = name
  return (
    <div className="dock-panel">
      <NoteEditor source={source} />
    </div>
  )
}

function PdfPanel({ params }: IDockviewPanelProps<{ itemId: string }>): ReactNode {
  return (
    <div className="dock-panel">
      <PdfViewer itemId={params.itemId} />
    </div>
  )
}

/** Custom templates are edited with the same editor as notes. */
function TemplatePanel({ params, api }: IDockviewPanelProps<{ templateId: string }>): ReactNode {
  const { templateId } = params
  const template = useRef<Template | null>(null)
  const source = useMemo<DocSource>(
    () => ({
      key: `template:${templateId}`,
      title: 'Template',
      itemId: null,
      load: async () => {
        const found = (await window.athar.api.listTemplates()).find((entry) => entry.id === templateId)
        if (!found) throw new Error('This template no longer exists.')
        template.current = found
        api.setTitle(`Template: ${found.name}`)
        return { schemaVersion: SCHEMA_VERSION, id: found.id, content: found.content, page: found.page, format: found.format, ink: {}, updatedAt: found.updatedAt } satisfies NoteDoc
      },
      save: async (doc) => {
        if (!template.current) return
        template.current = { ...template.current, content: doc.content, page: doc.page, format: doc.format }
        await window.athar.api.saveTemplate(template.current)
      }
    }),
    [templateId, api]
  )
  return (
    <div className="dock-panel">
      <NoteEditor source={source} />
    </div>
  )
}

const components = { note: NotePanel, pdf: PdfPanel, template: TemplatePanel }

// ───────────────────────── Tabs ─────────────────────────

function DocTab({ api, containerApi, params }: IDockviewPanelHeaderProps<{ itemId?: string; templateId?: string }>): ReactNode {
  const [title, setTitle] = useState(api.title ?? '')
  useEffect(() => {
    const subscription = api.onDidTitleChange((event) => setTitle(event.title))
    return () => subscription.dispose()
  }, [api])
  const kind = api.component === 'pdf' ? 'pdf' : 'note'
  const close = (): void => api.close()
  return (
    <div
      className="doc-tab"
      title={title}
      onAuxClick={(event) => event.button === 1 && close()}
      onContextMenu={(event) =>
        openContextMenu(event, [
          { label: 'Close', shortcut: 'Ctrl+W', onSelect: close },
          {
            label: 'Close other tabs',
            onSelect: () => {
              for (const panel of [...api.group.panels]) if (panel.id !== api.id) panel.api.close()
            }
          },
          { label: 'Close all tabs', onSelect: () => [...containerApi.panels].forEach((panel) => panel.api.close()) },
          { separator: true },
          { label: 'Split right', icon: <SquareSplitHorizontal size={15} />, disabled: api.group.panels.length < 2, onSelect: () => api.moveTo({ group: api.group, position: 'right' }) },
          { label: 'Split down', icon: <SquareSplitVertical size={15} />, disabled: api.group.panels.length < 2, onSelect: () => api.moveTo({ group: api.group, position: 'bottom' }) },
          ...(params.itemId ? [{ separator: true } as const, { label: 'Show in library', onSelect: () => revealItem(params.itemId!) }] : [])
        ])
      }
    >
      {kind === 'pdf' ? <BookOpen size={14} className="kind pdf" /> : <FileText size={14} className="kind note" />}
      <span className="title" dir="auto">
        {title}
      </span>
      <button
        className="icon-btn close"
        title="Close (Ctrl+W)"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          close()
        }}
      >
        <X size={13} />
      </button>
    </div>
  )
}

function GroupActions({ group }: IDockviewHeaderActionsProps): ReactNode {
  const [count, setCount] = useState(group.panels.length)
  useEffect(() => {
    const update = (): void => setCount(group.panels.length)
    const added = group.api.onDidActivePanelChange(update)
    update()
    return () => added.dispose()
  }, [group])
  return (
    <div className="dock-actions">
      <button className="icon-btn" title="Move this tab to a new pane on the right (view two documents side by side)" disabled={count < 2} onClick={() => splitActive('right')}>
        <SquareSplitHorizontal size={14} />
      </button>
      <button className="icon-btn" title="Move this tab to a new pane below" disabled={count < 2} onClick={() => splitActive('below')}>
        <SquareSplitVertical size={14} />
      </button>
    </div>
  )
}

function EmptyWorkspace(): ReactNode {
  return (
    <div className="welcome-pane">
      <div className="empty-state">
        <Logo size={72} variant="mark" />
        <h2>Athar</h2>
        <p>Open a note or a book from the library, or start something new. Drag a tab to the edge of the workspace to view two documents side by side.</p>
        <div className="quick">
          <button className="btn primary" onClick={() => void newNoteAndOpen(targetFolderId())}>
            <FilePlus2 size={15} /> New note
          </button>
          <button className="btn" onClick={() => openTemplates()}>
            <LayoutTemplate size={15} /> From template
          </button>
          <button className="btn" onClick={() => void importAndOpen(targetFolderId())}>
            <FileUp size={15} /> Import PDF
          </button>
          <button className="btn" onClick={() => void createFolder(targetFolderId())}>
            <FolderPlus size={15} /> New folder
          </button>
        </div>
      </div>
    </div>
  )
}

// ───────────────────────── Workspace ─────────────────────────

/**
 * The multi-document area: tabs that can be dragged between panes, split
 * horizontally or vertically and resized. The layout is saved and restored
 * between sessions.
 */
export function Workspace({ initialLayout }: { initialLayout: unknown | null }): ReactNode {
  const dock = useRef<DockviewApi | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout>>()

  const persist = (): void => {
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      if (!dock.current) return
      void window.athar.api.saveWorkspace({ layout: dock.current.toJSON(), expandedFolders: [...useLibrary.getState().expanded] })
    }, 500)
  }

  const onReady = (event: DockviewReadyEvent): void => {
    const api = event.api
    dock.current = api
    setDockApi(api)
    if (initialLayout) {
      try {
        api.fromJSON(initialLayout as Parameters<DockviewApi['fromJSON']>[0])
        // Drop tabs whose document was deleted since the layout was saved.
        const { byId } = useLibrary.getState()
        for (const panel of [...api.panels]) {
          if (!panel.id.startsWith(PANEL_PREFIX)) continue
          const item = byId.get(panel.id.slice(PANEL_PREFIX.length))
          if (!item || !isLive(item, byId)) panel.api.close()
          else panel.api.setTitle(item.name)
        }
      } catch (error) {
        console.warn('Saved workspace layout could not be restored', error)
        api.clear()
      }
    }
    api.onDidLayoutChange(persist)
    api.onDidActivePanelChange(({ panel }) => {
      if (panel?.id.startsWith(PANEL_PREFIX)) useLibrary.setState({ selectedId: panel.id.slice(PANEL_PREFIX.length) })
    })
    onExpandedChange(persist)
  }

  // Keep tab titles in step with renames, and close tabs for documents that were deleted.
  useEffect(
    () =>
      useLibrary.subscribe((state) => {
        const api = dock.current
        if (!api) return
        for (const panel of [...api.panels]) {
          if (!panel.id.startsWith(PANEL_PREFIX)) continue
          const item = state.byId.get(panel.id.slice(PANEL_PREFIX.length))
          if (!item || !isLive(item, state.byId)) panel.api.close()
          else if (panel.title !== item.name) panel.api.setTitle(item.name)
        }
      }),
    []
  )

  useEffect(
    () => () => {
      setDockApi(null)
      clearTimeout(saveTimer.current)
    },
    []
  )

  return (
    <div className="workspace athar-dock">
      <DockviewReact
        theme={themeLight}
        components={components}
        defaultTabComponent={DocTab}
        rightHeaderActionsComponent={GroupActions}
        watermarkComponent={EmptyWorkspace}
        onReady={onReady}
        disableFloatingGroups
        defaultRenderer="always"
      />
    </div>
  )
}

/** Immediately write the current layout (used before the window closes). */
export async function saveWorkspaceNow(api: DockviewApi | null): Promise<void> {
  if (!api) return
  await window.athar.api.saveWorkspace({ layout: api.toJSON(), expandedFolders: [...useLibrary.getState().expanded] })
}
