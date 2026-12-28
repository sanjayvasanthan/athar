import { defaultSettings } from '@shared/defaults'
import type { SearchResult, WorkspaceState } from '@shared/types'
import { PanelLeft, Search, Settings, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Logo } from './components/Logo'
import { ContextMenuHost, DialogHost, ToastHost } from './components/ui'
import { showContextMenu } from './features/editor/contextMenu'
import { Sidebar, importAndOpen, newNoteAndOpen, openTemplates } from './features/library/Sidebar'
import { Welcome } from './features/onboarding/Welcome'
import { Ripples } from './components/Ripples'
import { indexUnindexedPdfs } from './features/pdf/indexer'
import { SettingsDialog, type SettingsSection } from './features/settings/SettingsDialog'
import { handleGlobalKey, setAppCommands } from './features/shortcuts'
import { Workspace, saveWorkspaceNow } from './features/workspace/Workspace'
import { IS_MAC, keyLabel, resolveLanguage, setUiLanguage, t, useT } from './i18n'
import { createFolder, refreshLibrary, setExpanded, targetFolderId, useLibrary } from './state/library'
import { flushSettings, loadSettings, updateSettings, useSettings } from './state/settings'
import { openDialog, reportError, toast } from './state/ui'
import { closePanelSmoothly, flushAllSessions, getDockApi, splitActive } from './state/workspace'

export function App(): ReactNode {
  const tr = useT()
  const [ready, setReady] = useState(false)
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null)
  const [welcome, setWelcome] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[] | null>(null)
  const [searching, setSearching] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const settings = useSettings((state) => state.settings)
  const libraryLoaded = useLibrary((state) => state.loaded)

  // ───────────────────────── Start-up ─────────────────────────
  useEffect(() => {
    void (async () => {
      try {
        const [loadedSettings, loadedWorkspace, info] = await Promise.all([loadSettings(), window.athar.api.getWorkspace(), window.athar.api.getAppInfo(), refreshLibrary()])
        await setUiLanguage(resolveLanguage(loadedSettings.uiLanguage, info.locale))
        setExpanded(loadedWorkspace.expandedFolders)
        setWorkspace(loadedWorkspace)
        setWelcome(!loadedSettings.onboardingDone)
        setReady(true)
        // Catch up on any imported books that were never opened, so search covers them too.
        setTimeout(indexUnindexedPdfs, 4000)
      } catch (error) {
        reportError(error, t('Athar could not start'))
      }
    })()
  }, [])

  // Changing the interface language saves everything and reloads the window, so every label switches over.
  const shownLanguage = useRef<string | null>(null)
  useEffect(() => {
    if (!ready) return
    if (shownLanguage.current === null) {
      shownLanguage.current = settings.uiLanguage
      return
    }
    if (shownLanguage.current === settings.uiLanguage) return
    shownLanguage.current = settings.uiLanguage
    void (async () => {
      await Promise.allSettled([flushAllSessions(), flushSettings(), saveWorkspaceNow(getDockApi())])
      location.reload()
    })()
  }, [settings.uiLanguage, ready])

  const openSettings = useCallback((section: SettingsSection = 'appearance') => {
    openDialog((close) => <SettingsDialog initial={section} onClose={close} onShowWelcome={() => setWelcome(true)} />)
  }, [])

  // Events from the main process, and requests from elsewhere in the interface.
  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout>
    const unsubscribe = window.athar.onEvent((event) => {
      if (event.type === 'library-changed') {
        clearTimeout(refreshTimer)
        refreshTimer = setTimeout(() => void refreshLibrary(), 120)
      } else if (event.type === 'flush-saves') {
        // The window is closing: write everything, then tell the main process it may close.
        void (async () => {
          await Promise.allSettled([flushAllSessions(), flushSettings(), saveWorkspaceNow(getDockApi())])
          await window.athar.api.flushed()
        })()
      } else if (event.type === 'restored') {
        location.reload()
      } else if (event.type === 'context-menu') {
        showContextMenu(event)
      }
    })
    const onOpenSettings = (event: Event): void => openSettings(((event as CustomEvent).detail as SettingsSection) ?? 'appearance')
    window.addEventListener('athar:open-settings', onOpenSettings)
    return () => {
      unsubscribe()
      clearTimeout(refreshTimer)
      window.removeEventListener('athar:open-settings', onOpenSettings)
    }
  }, [openSettings])

  // ───────────────────────── Keyboard shortcuts ─────────────────────────
  useEffect(() => {
    setAppCommands([
      { id: 'new-note', title: t('New note'), defaultChord: 'Ctrl+N', run: () => void newNoteAndOpen(targetFolderId()) },
      { id: 'new-from-template', title: t('New note from template'), defaultChord: 'Ctrl+Shift+T', run: () => openTemplates() },
      { id: 'new-folder', title: t('New folder'), defaultChord: 'Ctrl+Shift+N', run: () => void createFolder(targetFolderId()) },
      { id: 'import-pdf', title: t('Import PDF books'), defaultChord: 'Ctrl+O', run: () => void importAndOpen(targetFolderId()) },
      {
        id: 'search',
        title: t('Search the whole library'),
        defaultChord: 'Ctrl+Shift+F',
        run: () => {
          setSidebarOpen(true)
          searchInput.current?.focus()
          searchInput.current?.select()
        }
      },
      { id: 'toggle-sidebar', title: t('Show or hide the library panel'), defaultChord: 'Ctrl+\\', run: () => setSidebarOpen((open) => !open) },
      {
        id: 'close-tab',
        title: t('Close the current tab'),
        defaultChord: 'Ctrl+W',
        run: () => {
          closePanelSmoothly(getDockApi()?.activePanel)
        }
      },
      { id: 'split-right', title: t('Move the current tab to a pane on the right'), defaultChord: 'Ctrl+Alt+ArrowRight', run: () => splitActive('right') },
      { id: 'split-down', title: t('Move the current tab to a pane below'), defaultChord: 'Ctrl+Alt+ArrowDown', run: () => splitActive('below') },
      { id: 'toggle-theme', title: t('Switch between the black and white theme'), defaultChord: 'Ctrl+Shift+D', run: () => updateSettings((current) => ({ ...current, theme: current.theme === 'black' ? 'white' : 'black' })) },
      { id: 'settings', title: t('Open settings'), defaultChord: 'Ctrl+,', run: () => openSettings() }
    ])
    window.addEventListener('keydown', handleGlobalKey, true)
    return () => window.removeEventListener('keydown', handleGlobalKey, true)
  }, [openSettings])

  // ───────────────────────── Library-wide search ─────────────────────────
  useEffect(() => {
    const text = query.trim()
    if (text.length < 2) {
      setResults(null)
      setSearching(false)
      return
    }
    let cancelled = false
    setSearching(true)
    const timer = setTimeout(() => {
      window.athar.api
        .search(text)
        .then((found) => {
          if (!cancelled) setResults(found)
        })
        .catch((error) => !cancelled && reportError(error, t('Search failed')))
        .finally(() => !cancelled && setSearching(false))
    }, 220)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query])

  // ───────────────────────── Sidebar resizing ─────────────────────────
  const [dragging, setDragging] = useState(false)
  const startResize = (event: React.PointerEvent): void => {
    event.preventDefault()
    setDragging(true)
    const rtl = document.documentElement.dir === 'rtl'
    const onMove = (move: PointerEvent): void => updateSettings({ sidebarWidth: Math.max(200, Math.min(520, rtl ? window.innerWidth - move.clientX : move.clientX)) })
    const onUp = (): void => {
      setDragging(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }
  /** Double-clicking the library's edge glides it back to its original width. */
  const resetSidebarWidth = (): void => {
    setDragging(false)
    updateSettings({ sidebarWidth: defaultSettings().sidebarWidth })
  }

  const platformClass = IS_MAC ? 'platform-mac' : 'platform-win'

  if (!ready || !workspace || !libraryLoaded) {
    return (
      <div className={`app ${platformClass}`}>
        <div className="titlebar">
          <span className="brand">
            <Logo size={22} /> Athar
          </span>
        </div>
        <div className="empty-state">
          <Logo size={64} />
          <div className="spinner" />
        </div>
        <ToastHost />
      </div>
    )
  }

  return (
    <div className={`app ${platformClass}`}>
      <div className="titlebar">
        <button className={`icon-btn ${sidebarOpen ? 'active' : ''}`} title={`${tr('Show or hide the library')} (${keyLabel('Ctrl+\\')})`} onClick={() => setSidebarOpen(!sidebarOpen)}>
          <PanelLeft size={16} />
        </button>
        <span className="brand">
          <Logo size={22} /> Athar
        </span>
        <div className="search-box">
          <Search size={14} />
          <input
            ref={searchInput}
            dir="auto"
            placeholder={`${tr('Search folders, notes and books')}  (${keyLabel('Ctrl+Shift+F')})`}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              if (event.target.value.trim().length >= 2) setSidebarOpen(true)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setQuery('')
                ;(event.target as HTMLInputElement).blur()
              }
            }}
          />
          {query && (
            <button className="icon-btn clear" title={tr('Clear search (Esc)')} onClick={() => setQuery('')}>
              <X size={13} />
            </button>
          )}
        </div>
        <button className="icon-btn" title={`${tr('Settings')} (${keyLabel('Ctrl+,')})`} onClick={() => openSettings()}>
          <Settings size={16} />
        </button>
      </div>

      <div className="app-body">
        {/* The library slides open and closed: the shell's width animates while the panel inside keeps its own width. */}
        <div className={`sidebar-shell ${sidebarOpen ? 'open' : 'closed'} ${dragging ? 'dragging' : ''}`} style={{ width: sidebarOpen ? settings.sidebarWidth : 0 }} aria-hidden={!sidebarOpen || undefined} {...(sidebarOpen ? {} : { inert: '' })}>
          <aside className="sidebar" style={{ width: settings.sidebarWidth }}>
            <Sidebar searchQuery={query} results={results} searching={searching} />
          </aside>
        </div>
        {sidebarOpen && <div className={`sidebar-resizer ${dragging ? 'dragging' : ''}`} onPointerDown={startResize} onDoubleClick={resetSidebarWidth} title={tr('Drag to resize the library. Double-click to return it to its original width.')} />}
        <Workspace initialLayout={workspace.layout} />
      </div>

      {welcome && (
        <Welcome
          onDone={() => {
            setWelcome(false)
            if (!settings.onboardingDone) {
              updateSettings({ onboardingDone: true })
              toast(t('Welcome to Athar. Create a folder or a note to begin.'), 'success')
            }
          }}
        />
      )}
      <DialogHost />
      <ContextMenuHost />
      <ToastHost />
      <Ripples />
    </div>
  )
}
