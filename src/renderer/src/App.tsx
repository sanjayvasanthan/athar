import { defaultSettings } from '@shared/defaults'
import type { SearchResult, WorkspaceState } from '@shared/types'
import { PanelLeft, Search, Settings, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Logo } from './components/Logo'
import { ContextMenuHost, DialogHost, ToastHost } from './components/ui'
import { showContextMenu } from './features/editor/contextMenu'
import { Sidebar, importAndOpen, newNoteAndOpen, openTemplates } from './features/library/Sidebar'
import { Welcome } from './features/onboarding/Welcome'
import { Backdrop } from './components/Backdrop'
import { Ripples } from './components/Ripples'
import { ClickStars } from './components/Galaxy'
import { indexUnindexedPdfs } from './features/pdf/indexer'
import { SettingsDialog, type SettingsSection } from './features/settings/SettingsDialog'
import { handleGlobalKey, setAppCommands } from './features/shortcuts'
import { WelcomeBackground, Workspace } from './features/workspace/Workspace'
import { IS_MAC, keyLabel, resolveLanguage, setUiLanguage, t, useT } from './i18n'
import { createFolder, refreshLibrary, setExpanded, targetFolderId, useLibrary } from './state/library'
import { mayLoseUnsaved, saveEverything } from './state/closing'
import { loadSettings, updateSettings, useSettings } from './state/settings'
import { setSearchQuery, setSidebarOpen, toggleSidebar, useShell } from './state/shell'
import { errorMessage, openDialog, reportError, toast } from './state/ui'
import { closeActiveTab, splitPanel } from './state/workspace'

/** Things that happened while the window was not there to say so. */
async function tellNotices(): Promise<void> {
  const { recovered, reopened } = await window.athar.api.getStartupNotices()
  if (recovered) toast(t('The list of your library was damaged, so it was rebuilt from your notes and books ({count} items). Some names or folders may have changed.', { count: recovered }), 'error')
  if (reopened) toast(t('Athar stopped for a moment and has been opened again. Everything saved is still here.'), 'info')
}

export function App(): ReactNode {
  const tr = useT()
  const [ready, setReady] = useState(false)
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null)
  const [welcome, setWelcome] = useState(false)
  const sidebarOpen = useShell((state) => state.sidebarOpen)
  const query = useShell((state) => state.query)
  const [failed, setFailed] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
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
        void tellNotices()
        // Catch up on any imported books that were never opened, so search covers them too.
        setTimeout(indexUnindexedPdfs, 4000)
      } catch (error) {
        console.error('Athar could not start', error)
        // The language may be the thing that could not be read, but the words are worth trying for.
        await setUiLanguage(resolveLanguage('auto', navigator.language)).catch(() => undefined)
        setFailed(errorMessage(error))
      }
    })()
  }, [attempt])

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
      await saveEverything()
      if (await mayLoseUnsaved(t('Continue anyway'))) location.reload()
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
      { id: 'toggle-sidebar', title: t('Show or hide the library panel'), defaultChord: 'Ctrl+\\', run: toggleSidebar },
      {
        id: 'close-tab',
        title: t('Close the current tab'),
        defaultChord: 'Ctrl+W',
        run: () => {
          closeActiveTab()
        }
      },
      { id: 'split-right', title: t('Move the current tab to a pane on the right'), defaultChord: 'Ctrl+Alt+ArrowRight', run: () => splitPanel('right') },
      { id: 'split-down', title: t('Move the current tab to a pane below'), defaultChord: 'Ctrl+Alt+ArrowDown', run: () => splitPanel('below') },
      { id: 'toggle-theme', title: t('Switch between the black and white theme'), defaultChord: 'Ctrl+Shift+D', run: () => updateSettings((current) => ({ ...current, theme: current.theme === 'black' ? 'white' : 'black' })) },
      { id: 'settings', title: t('Open settings'), defaultChord: 'Ctrl+,', run: () => openSettings() }
    ])
    window.addEventListener('keydown', handleGlobalKey, true)
    return () => window.removeEventListener('keydown', handleGlobalKey, true)
  }, [openSettings])

  // ───────────────────────── Library-wide search ─────────────────────────
  const items = useLibrary((state) => state.items)
  const searched = useRef('')
  useEffect(() => {
    const text = query.trim()
    if (text.length < 2) {
      searched.current = ''
      setResults(null)
      setSearching(false)
      return
    }
    let cancelled = false
    // The same search again because something in the library changed: the results shown stay until the new ones come.
    const again = searched.current === text
    if (!again) setSearching(true)
    const timer = setTimeout(
      () => {
        window.athar.api
          .search(text)
          .then((found) => {
            if (cancelled) return
            searched.current = text
            setResults(found)
          })
          .catch((error) => !cancelled && reportError(error, t('Search failed')))
          .finally(() => !cancelled && setSearching(false))
      },
      again ? 400 : 220
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, items])

  // ───────────────────────── Sidebar resizing ─────────────────────────
  const [dragging, setDragging] = useState(false)
  const startResize = (event: React.PointerEvent): void => {
    if (event.button !== 0) return
    event.preventDefault()
    setDragging(true)
    const rtl = document.documentElement.dir === 'rtl'
    const onMove = (move: PointerEvent): void => updateSettings({ sidebarWidth: Math.max(200, Math.min(520, rtl ? window.innerWidth - move.clientX : move.clientX)) })
    const onUp = (): void => {
      setDragging(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('blur', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('blur', onUp)
  }
  /** The edge can be moved from the keyboard too: arrows to widen or narrow, Home for the original width. */
  const onResizeKey = (event: React.KeyboardEvent): void => {
    const rtl = document.documentElement.dir === 'rtl'
    const step = event.key === 'ArrowRight' ? 16 : event.key === 'ArrowLeft' ? -16 : 0
    if (!step && event.key !== 'Home') return
    event.preventDefault()
    if (step) updateSettings((current) => ({ ...current, sidebarWidth: Math.max(200, Math.min(520, current.sidebarWidth + (rtl ? -step : step))) }))
    else resetSidebarWidth()
  }
  /** Double-clicking the library's edge glides it back to its original width. */
  const resetSidebarWidth = (): void => {
    setDragging(false)
    updateSettings({ sidebarWidth: defaultSettings().sidebarWidth })
  }

  const platformClass = IS_MAC ? 'platform-mac' : 'platform-win'

  if (failed) {
    return (
      <div className={`app ${platformClass}`}>
        <div className="titlebar">
          <span className="brand">
            <Logo size={22} /> Athar
          </span>
        </div>
        <div className="empty-state" role="alert">
          <Logo size={64} />
          <h2>{t('Athar could not start')}</h2>
          <p>{t('Something in the data folder could not be read. Nothing has been changed or deleted.')}</p>
          <p className="hint">{failed}</p>
          <div className="quick">
            <button
              className="btn primary"
              onClick={() => {
                setFailed(null)
                setAttempt(attempt + 1)
              }}
            >
              {t('Try again')}
            </button>
            <button className="btn" onClick={() => void window.athar.api.openDataFolder()}>
              {t('Open data folder')}
            </button>
            <button className="btn" onClick={() => void window.athar.api.quitNow()}>
              {t('Close Athar')}
            </button>
          </div>
        </div>
        <ToastHost />
      </div>
    )
  }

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
        <button className={`icon-btn ${sidebarOpen ? 'active' : ''}`} title={`${tr('Show or hide the library')} (${keyLabel('Ctrl+\\')})`} onClick={toggleSidebar}>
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
              setSearchQuery(event.target.value)
              if (event.target.value.trim().length >= 2) setSidebarOpen(true)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setSearchQuery('')
                ;(event.target as HTMLInputElement).blur()
              } else if (event.key === 'ArrowDown') {
                event.preventDefault()
                document.querySelector<HTMLElement>('.search-result')?.focus()
              }
            }}
          />
          {query && (
            <button className="icon-btn clear" title={tr('Clear search (Esc)')} onClick={() => setSearchQuery('')}>
              <X size={13} />
            </button>
          )}
        </div>
        <button className="icon-btn" title={`${tr('Settings')} (${keyLabel('Ctrl+,')})`} onClick={() => openSettings()}>
          <Settings size={16} />
        </button>
      </div>

      <div className="app-body">
        <Backdrop />
        <WelcomeBackground />
        {/* The library slides open and closed: the shell's width animates while the panel inside keeps its own width. */}
        <div className={`sidebar-shell ${sidebarOpen ? 'open' : 'closed'} ${dragging ? 'dragging' : ''}`} style={{ width: sidebarOpen ? settings.sidebarWidth : 0 }} aria-hidden={!sidebarOpen || undefined} {...(sidebarOpen ? {} : { inert: '' })}>
          <aside className="sidebar" style={{ width: settings.sidebarWidth }}>
            <Sidebar searchQuery={query} results={results} searching={searching} />
          </aside>
        </div>
        {sidebarOpen && (
          <div
            className={`sidebar-resizer ${dragging ? 'dragging' : ''}`}
            role="separator"
            aria-orientation="vertical"
            aria-label={tr('Width of the library')}
            aria-valuemin={200}
            aria-valuemax={520}
            aria-valuenow={Math.round(settings.sidebarWidth)}
            tabIndex={0}
            onPointerDown={startResize}
            onDoubleClick={resetSidebarWidth}
            onKeyDown={onResizeKey}
          />
        )}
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
      <ClickStars />
    </div>
  )
}
