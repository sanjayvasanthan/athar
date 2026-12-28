import { EVENT_CHANNEL, type AtharEvent } from '@shared/ipc'
import { customChromeColour } from '@shared/accent'
import type { AccentName, ThemeName } from '@shared/types'
import { BrowserWindow, app, nativeTheme, screen, shell } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const TITLE_BAR_HEIGHT = 40
/** The minimise / maximise / close buttons stop just short of the bottom of the title bar. */
const OVERLAY_HEIGHT = TITLE_BAR_HEIGHT - 2
const IS_MAC = process.platform === 'darwin'

export const THEME_COLORS: Record<ThemeName, { background: string; symbol: string }> = {
  black: { background: '#000000', symbol: '#e8eaed' },
  white: { background: '#ffffff', symbol: '#1f2328' }
}
/** The title bar's colour (--chrome in styles/tokens.css), which Windows also paints behind its own buttons. */
export const CHROME_COLORS: Record<AccentName, Record<ThemeName, string>> = {
  blue: { white: '#f2f7fd', black: '#0e131b' },
  pink: { white: '#fdf3f8', black: '#1a0f15' },
  lavender: { white: '#f5f3fd', black: '#110f1b' },
  green: { white: '#f1f8f4', black: '#0d1611' },
  mono: { white: '#f5f5f5', black: '#141414' },
  beige: { white: '#f8f1e6', black: '#17120d' },
  red: { white: '#fcf2f2', black: '#1a0d0e' },
  custom: { white: '#f2f7fd', black: '#0e131b' }
}
const chromeColor = (theme: ThemeName, accent: AccentName, custom?: string): string =>
  accent === 'custom' ? customChromeColour(custom ?? '', theme) : (CHROME_COLORS[accent] ?? CHROME_COLORS.blue)[theme]

interface WindowState {
  width: number
  height: number
  x?: number
  y?: number
  maximized: boolean
}

const stateFile = (): string => join(app.getPath('userData'), 'window-state.json')

function readWindowState(): WindowState {
  const fallback: WindowState = { width: 1360, height: 860, maximized: false }
  try {
    const state = { ...fallback, ...(JSON.parse(readFileSync(stateFile(), 'utf8')) as Partial<WindowState>) }
    // Ignore a saved position that is no longer on any connected display.
    if (state.x !== undefined && state.y !== undefined) {
      const visible = screen.getAllDisplays().some(({ workArea }) => {
        return (
          state.x! >= workArea.x - 50 &&
          state.y! >= workArea.y - 50 &&
          state.x! < workArea.x + workArea.width - 100 &&
          state.y! < workArea.y + workArea.height - 100
        )
      })
      if (!visible) {
        delete state.x
        delete state.y
      }
    }
    return state
  } catch {
    return fallback
  }
}

function saveWindowState(win: BrowserWindow): void {
  try {
    const bounds = win.getNormalBounds()
    writeFileSync(stateFile(), JSON.stringify({ ...bounds, maximized: win.isMaximized() }))
  } catch {
    // Not critical.
  }
}

export function preloadPath(): string {
  return join(__dirname, '../preload/index.js')
}

export function loadRenderer(win: BrowserWindow, query: Record<string, string> = {}): Promise<void> {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    const url = new URL(devUrl)
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
    return win.loadURL(url.toString())
  }
  return win.loadFile(join(__dirname, '../renderer/index.html'), { query })
}

/** Keep every window on our own pages; real web links open in the user's browser. */
export function lockDownNavigation(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault()
  })
}

let mainWindow: BrowserWindow | null = null
let closing = false

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

export function sendEvent(event: AtharEvent): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(EVENT_CHANNEL, event)
}

export function applyTheme(theme: ThemeName, accent: AccentName = 'blue', custom?: string): void {
  nativeTheme.themeSource = theme === 'black' ? 'dark' : 'light'
  const colors = THEME_COLORS[theme]
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(colors.background)
    // macOS draws its own traffic-light buttons; the overlay only exists on Windows and Linux.
    if (!IS_MAC) mainWindow.setTitleBarOverlay({ color: chromeColor(theme, accent, custom), symbolColor: colors.symbol, height: OVERLAY_HEIGHT })
  }
}

/** Called by the renderer once every pending change is on disk. */
export function finishClosing(): void {
  if (closing && mainWindow && !mainWindow.isDestroyed()) mainWindow.destroy()
}

export function createMainWindow(theme: ThemeName, accent: AccentName, iconPath: string, custom?: string): BrowserWindow {
  const state = readWindowState()
  const colors = THEME_COLORS[theme]
  nativeTheme.themeSource = theme === 'black' ? 'dark' : 'light'
  closing = false

  const win = new BrowserWindow({
    title: 'Athar',
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 900,
    minHeight: 600,
    show: false,
    icon: iconPath,
    backgroundColor: colors.background,
    ...(IS_MAC
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 14, y: 13 } }
      : { titleBarStyle: 'hidden' as const, titleBarOverlay: { color: chromeColor(theme, accent, custom), symbolColor: colors.symbol, height: OVERLAY_HEIGHT } }),
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  })
  mainWindow = win
  lockDownNavigation(win)
  // Right-clicks are shown with Athar's own menu, including spelling suggestions from the system dictionary.
  win.webContents.on('context-menu', (_event, params) => {
    sendEvent({
      type: 'context-menu',
      x: params.x,
      y: params.y,
      misspelledWord: params.misspelledWord,
      suggestions: params.dictionarySuggestions.slice(0, 6),
      isEditable: params.isEditable,
      selectionText: params.selectionText
    })
  })
  if (state.maximized) win.maximize()
  win.once('ready-to-show', () => win.show())

  // Give the renderer a moment to flush autosaves before the window goes away.
  win.on('close', (event) => {
    saveWindowState(win)
    if (closing) return
    closing = true
    event.preventDefault()
    sendEvent({ type: 'flush-saves' })
    setTimeout(() => {
      if (!win.isDestroyed()) win.destroy()
    }, 4000)
  })
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })

  void loadRenderer(win)
  return win
}
