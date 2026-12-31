import { SCHEMA_VERSION, defaultHeaderFooter } from '@shared/defaults'
import type { NoteDoc, Template } from '@shared/types'
import { DockviewReact, themeLight, type DockviewApi, type DockviewReadyEvent, type IDockviewHeaderActionsProps, type IDockviewPanelHeaderProps, type IDockviewPanelProps } from 'dockview-react'
import 'dockview-react/dist/styles/dockview.css'
import { BookOpen, FilePlus2, FileText, FileUp, FolderPlus, LayoutTemplate, SquareSplitHorizontal, SquareSplitVertical, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ErrorBoundary } from '../../components/ErrorBoundary'
import { Logo } from '../../components/Logo'
import { StarField } from '../../components/Galaxy'
import { t, useT } from '../../i18n'
import { savingSuspended } from '../../state/autosave'
import { createFolder, isLive, onExpandedChange, revealItem, targetFolderId, useLibrary } from '../../state/library'
import { openContextMenu } from '../../state/ui'
import { PANEL_PREFIX, closePanelSmoothly, setDockApi, setWorkspaceWriter, splitPanel, useDockFill } from '../../state/workspace'
import { NoteEditor, type DocSource } from '../editor/NoteEditor'
import { importAndOpen, newNoteAndOpen, openTemplates } from '../library/Sidebar'
import { PdfViewer } from '../pdf/PdfViewer'

/** What screen readers are told as tabs open and close. */
const dockMessages = {
  panelOpened: (title: string) => t('{name} opened', { name: title }),
  panelClosed: (title: string) => t('{name} closed', { name: title }),
  closeTab: (title: string) => t('Close {name}', { name: title }),
  closeTabPlain: () => t('Close')
}

// ───────────────────────── Panels ─────────────────────────

/**
 * When a tab is chosen, the keyboard goes to its document, so typing and shortcuts work straight away
 * (unless the user is busy in another text field).
 */
const focusPanel = new Map<string, () => void>()

function useFocusWhenActive(api: IDockviewPanelProps['api']): React.RefObject<HTMLDivElement> {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const focus = (): void => {
      requestAnimationFrame(() => {
        const current = document.activeElement as HTMLElement | null
        const busy = current && !current.closest('.dv-tab') && current.closest('input, textarea, select, [contenteditable="true"], .dialog')
        if (busy || ref.current?.contains(current)) return
        ref.current?.querySelector<HTMLElement>('.note-content, .pdf-pane')?.focus({ preventScroll: true })
      })
    }
    focusPanel.set(api.id, focus)
    const disposable = api.onDidActiveChange(({ isActive }) => isActive && focus())
    // A document that comes into view (its tab chosen, or moved into another pane) fades in over the one it
    // replaces, which stays a moment underneath (see .dv-render-overlay in motion.css), so the switch never
    // flashes the empty background. Only opacity animates: panes never animate their size or scale, because
    // each document is placed over its pane by measuring the pane, and a pane caught mid-animation would be
    // measured wrong.
    const fadeIn = (): void => {
      const element = ref.current
      if (!element) return
      element.classList.remove('pane-arrive')
      void element.offsetWidth
      element.classList.add('pane-arrive')
    }
    const moved = api.onDidGroupChange(fadeIn)
    const shown = api.onDidVisibilityChange(({ isVisible }) => isVisible && fadeIn())
    return () => {
      disposable.dispose()
      moved.dispose()
      shown.dispose()
      if (focusPanel.get(api.id) === focus) focusPanel.delete(api.id)
    }
  }, [api])
  return ref
}

function NotePanel({ params, api }: IDockviewPanelProps<{ itemId: string }>): ReactNode {
  const focusRef = useFocusWhenActive(api)
  const { itemId } = params
  const name = useLibrary((state) => state.byId.get(itemId)?.name) ?? t('Note')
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
    <div className="dock-panel" ref={focusRef} data-panel-id={api.id}>
      <ErrorBoundary>
        <NoteEditor source={source} />
      </ErrorBoundary>
    </div>
  )
}

function PdfPanel({ params, api }: IDockviewPanelProps<{ itemId: string }>): ReactNode {
  const focusRef = useFocusWhenActive(api)
  return (
    <div className="dock-panel" ref={focusRef} data-panel-id={api.id}>
      <ErrorBoundary>
        <PdfViewer itemId={params.itemId} />
      </ErrorBoundary>
    </div>
  )
}

/** Custom templates are edited with the same editor as notes. */
function TemplatePanel({ params, api }: IDockviewPanelProps<{ templateId: string }>): ReactNode {
  const { templateId } = params
  const focusRef = useFocusWhenActive(api)
  const template = useRef<Template | null>(null)
  const source = useMemo<DocSource>(
    () => ({
      key: `template:${templateId}`,
      title: t('Template'),
      itemId: null,
      load: async () => {
        const found = (await window.athar.api.listTemplates()).find((entry) => entry.id === templateId)
        if (!found) throw new Error(t('This template no longer exists.'))
        template.current = found
        api.setTitle(t('Template: {name}', { name: found.name }))
        return { schemaVersion: SCHEMA_VERSION, id: found.id, content: found.content, page: found.page, format: found.format, ink: {}, headerFooter: found.headerFooter ?? defaultHeaderFooter(), comments: [], languages: ['en', 'ar'], updatedAt: found.updatedAt } satisfies NoteDoc
      },
      save: async (doc) => {
        if (!template.current) return
        template.current = { ...template.current, content: doc.content, page: doc.page, format: doc.format, headerFooter: doc.headerFooter }
        await window.athar.api.saveTemplate(template.current)
      }
    }),
    [templateId, api]
  )
  return (
    <div className="dock-panel" ref={focusRef} data-panel-id={api.id}>
      <ErrorBoundary>
        <NoteEditor source={source} />
      </ErrorBoundary>
    </div>
  )
}

const components = { note: NotePanel, pdf: PdfPanel, template: TemplatePanel }

/** Dragging a tab along the top bar slides the other tabs apart to show where it will land. */
const dockTheme = { ...themeLight, tabAnimation: 'smooth' as const }

// ───────────────────────── Tabs ─────────────────────────

function DocTab({ api, containerApi, params }: IDockviewPanelHeaderProps<{ itemId?: string; templateId?: string }>): ReactNode {
  const [title, setTitle] = useState(api.title ?? '')
  useEffect(() => {
    const subscription = api.onDidTitleChange((event) => setTitle(event.title))
    return () => subscription.dispose()
  }, [api])
  const kind = api.component === 'pdf' ? 'pdf' : 'note'
  const close = (): void => {
    closePanelSmoothly(containerApi.getPanel(api.id))
  }
  return (
    <div
      className="doc-tab"
      data-panel-id={api.id}
      title={title}
      // Clicking the tab of the document already shown also hands it the keyboard.
      onClick={() => focusPanel.get(api.id)?.()}
      onAuxClick={(event) => event.button === 1 && close()}
      onContextMenu={(event) =>
        openContextMenu(event, [
          { label: t('Close'), shortcut: 'Ctrl+W', onSelect: close },
          {
            label: t('Close other tabs'),
            onSelect: () => {
              for (const panel of [...api.group.panels]) if (panel.id !== api.id) closePanelSmoothly(panel)
            }
          },
          { label: t('Close all tabs'), onSelect: () => [...containerApi.panels].forEach((panel) => closePanelSmoothly(panel)) },
          { separator: true },
          {
            label: t('Split right'),
            icon: <SquareSplitHorizontal size={15} />,
            disabled: api.group.panels.length < 2,
            onSelect: () => {
              api.moveTo({ group: api.group, position: 'right' })
            }
          },
          {
            label: t('Split down'),
            icon: <SquareSplitVertical size={15} />,
            disabled: api.group.panels.length < 2,
            onSelect: () => {
              api.moveTo({ group: api.group, position: 'bottom' })
            }
          },
          ...(params.itemId ? [{ separator: true } as const, { label: t('Show in library'), onSelect: () => revealItem(params.itemId!) }] : [])
        ])
      }
    >
      {kind === 'pdf' ? <BookOpen size={14} className="kind pdf" /> : <FileText size={14} className="kind note" />}
      <span className="title" dir="auto">
        {title}
      </span>
      <button
        className="icon-btn close"
        title={t('Close (Ctrl+W)')}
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

function GroupActions({ group, containerApi }: IDockviewHeaderActionsProps): ReactNode {
  const tr = useT()
  const [count, setCount] = useState(group.panels.length)
  useEffect(() => {
    const update = (): void => setCount(group.panels.length)
    const changed = containerApi.onDidLayoutChange(update)
    update()
    return () => changed.dispose()
  }, [group, containerApi])
  return (
    <div className="dock-actions">
      <button className="icon-btn" title={tr('Move this tab to a new pane on the right (view two documents side by side)')} disabled={count < 2} onClick={() => splitPanel('right', group.activePanel)}>
        <SquareSplitHorizontal size={14} />
      </button>
      <button className="icon-btn" title={tr('Move this tab to a new pane below')} disabled={count < 2} onClick={() => splitPanel('below', group.activePanel)}>
        <SquareSplitVertical size={14} />
      </button>
    </div>
  )
}

/**
 * The Welcome screen's moving background. It lies behind the library, the tabs and the documents alike (App.tsx)
 * rather than inside the empty dock: it runs on under the library's edge instead of being cut off there, and it is
 * already in place while the last document fades out.
 */
export function WelcomeBackground(): ReactNode {
  const fill = useDockFill((state) => state.fill)
  if (fill === 'open') return null
  return (
    <div className="welcome-pane welcome-back" aria-hidden>
      <StarField />
    </div>
  )
}

function EmptyWorkspace(): ReactNode {
  const tr = useT()
  return (
    <div className="welcome-pane welcome-front">
      <div className="empty-state">
        <Logo size={72} variant="mark" />
        <h2>Athar</h2>
        <p>{tr('Open a note or a book from the library, or start something new. Drag a tab onto a document to view two side by side.')}</p>
        <div className="quick">
          <button className="btn primary" onClick={() => void newNoteAndOpen(targetFolderId())}>
            <FilePlus2 size={15} /> {tr('New note')}
          </button>
          <button className="btn" onClick={() => openTemplates()}>
            <LayoutTemplate size={15} /> {tr('From template')}
          </button>
          <button className="btn" onClick={() => void importAndOpen(targetFolderId())}>
            <FileUp size={15} /> {tr('Import PDF')}
          </button>
          <button className="btn" onClick={() => void createFolder(targetFolderId())}>
            <FolderPlus size={15} /> {tr('New folder')}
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
      if (!dock.current || savingSuspended()) return
      window.athar.api.saveWorkspace({ layout: dock.current.toJSON(), expandedFolders: [...useLibrary.getState().expanded] }).catch((error) => console.warn('Could not save the open tabs', error))
    }, 500)
  }

  const onReady = (event: DockviewReadyEvent): void => {
    const api = event.api
    dock.current = api
    setDockApi(api)
    setWorkspaceWriter(() => {
      clearTimeout(saveTimer.current)
      return window.athar.api.saveWorkspace({ layout: api.toJSON(), expandedFolders: [...useLibrary.getState().expanded] })
    })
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
    // Split previews appear only over a document, and never over the pane a lone tab is being
    // dragged out of (there is nothing to split it from).
    api.onWillShowOverlay((overlay) => {
      const data = overlay.getData()
      if (overlay.kind === 'content' && data && data.groupId === overlay.group?.id && overlay.group.panels.length <= 1) overlay.preventDefault()
    })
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
          if (!item || !isLive(item, state.byId)) closePanelSmoothly(panel, { ask: false })
          else if (panel.title !== item.name) panel.api.setTitle(item.name)
        }
      }),
    []
  )

  useEffect(
    () => () => {
      setDockApi(null)
      setWorkspaceWriter(null)
      clearTimeout(saveTimer.current)
    },
    []
  )

  const tr = useT()
  const fill = useDockFill((state) => state.fill)
  const dropLabels = `.athar-dock{--athar-drop-move:${JSON.stringify(tr('Move here'))};--athar-drop-left:${JSON.stringify(tr('Split left'))};--athar-drop-right:${JSON.stringify(tr('Split right'))};--athar-drop-top:${JSON.stringify(tr('Split above'))};--athar-drop-bottom:${JSON.stringify(tr('Split below'))}}`
  return (
    <div className={`workspace athar-dock${fill === 'open' ? '' : ` dock-${fill}`}`}>
      <style>{dropLabels}</style>
      <DockviewReact
        theme={dockTheme}
        components={components}
        defaultTabComponent={DocTab}
        rightHeaderActionsComponent={GroupActions}
        watermarkComponent={EmptyWorkspace}
        onReady={onReady}
        disableFloatingGroups
        messages={dockMessages}
        defaultRenderer="always"
        // Dragging a tab: no thin strips along the outer edges of the window, and the preview
        // always covers the half of the pane the document will take (or the whole pane for "move here").
        dndEdges={false}
        dropOverlayModel={() => ({ size: { value: 50, type: 'percentage' }, activationSize: { value: 30, type: 'percentage' }, smallWidthBoundary: 0, smallHeightBoundary: 0 })}
      />
    </div>
  )
}

/** Immediately write the current layout (used before the window closes). */
