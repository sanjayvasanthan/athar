import { defaultSettings } from '@shared/defaults'
import { BrowserWindow, Menu, app, session } from 'electron'
import { join } from 'node:path'
import { runAutoBackupIfDue } from './backup'
import { useMainLanguage } from './i18n'
import { registerIpc } from './ipc'
import { handlePdfRequests, registerPdfScheme } from './pdfProtocol'
import { ensureDataDirs } from './storage/paths'
import { getSettings } from './storage/settings'
import { createMainWindow, getMainWindow, setQuitting } from './windows'

app.setName('Athar')
// Development and automated tests can point Athar at a throw-away data folder.
if (process.env['ATHAR_DATA_DIR']) {
  app.setPath('userData', process.env['ATHAR_DATA_DIR'])
  // Keep default backups inside the sandbox too, away from the real Documents folder.
  app.setPath('documents', join(process.env['ATHAR_DATA_DIR'], 'Documents'))
}
if (process.platform === 'win32') app.setAppUserModelId('com.athar.app')

registerPdfScheme()

const iconPath = (): string => {
  const file = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  return app.isPackaged ? join(process.resourcesPath, file) : join(__dirname, '../../build', file)
}

async function openWindow(): Promise<void> {
  const settings = await getSettings()
  createMainWindow(settings.theme, settings.accent, iconPath(), settings.customAccent)
}

async function start(): Promise<void> {
  ensureDataDirs()
  handlePdfRequests()
  registerIpc()
  // Athar has its own in-window menus. On Windows the native menu bar is hidden; macOS
  // always shows a menu bar, so it gets the standard application, edit and window menus.
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { role: 'appMenu' },
        { role: 'editMenu' },
        { label: 'View', submenu: [{ role: 'togglefullscreen' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }] },
        { role: 'windowMenu' }
      ])
    )
  } else {
    Menu.setApplicationMenu(null)
  }

  // Settings that cannot be read do not stop Athar from opening: the window itself reports it and offers to try again.
  const settings = await getSettings().catch((error) => {
    console.error('Could not read the settings', error)
    return defaultSettings()
  })
  await useMainLanguage(settings.uiLanguage)
  session.defaultSession.setSpellCheckerEnabled(settings.spellcheck)
  // The app is fully offline: refuse any permission request from web content.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'fullscreen' || permission === 'clipboard-sanitized-write' || (permission as string) === 'local-fonts')
  })
  // "More fonts" lists the fonts installed on this computer.
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'fullscreen' || (permission as string) === 'local-fonts' || permission === 'clipboard-sanitized-write')
  // Spell checking only uses dictionaries already on the computer; nothing is downloaded.
  session.defaultSession.setSpellCheckerDictionaryDownloadURL('http://127.0.0.1:9/')

  createMainWindow(settings.theme, settings.accent, iconPath(), settings.customAccent)

  setTimeout(() => {
    runAutoBackupIfDue().catch((error) => console.error('Automatic backup failed:', error))
  }, 15_000)
}

// Animate at the refresh rate of the screen the window is on. Without this, Chromium on Windows takes its pace from
// the main screen alone: on a 120 Hz screen beside a 60 Hz main one, everything would move at 60.
if (process.platform === 'win32') app.commandLine.appendSwitch('enable-features', 'UseCompositorClockVSyncInterval')

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = getMainWindow()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  const started = app.whenReady().then(start)
  // Quitting closes the window first, which waits for everything to be saved; it then carries on (windows.ts).
  app.on('before-quit', () => setQuitting(true))
  app.on('window-all-closed', () => {
    // On macOS, apps conventionally stay open with no windows until the user quits.
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('activate', () => {
    // Clicking the Dock icon on a Mac after the window was closed: only the window is needed again.
    void started.then(() => {
      if (BrowserWindow.getAllWindows().length === 0) return openWindow()
    })
  })
}
