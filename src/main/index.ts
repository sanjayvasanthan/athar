import { BrowserWindow, Menu, app, session } from 'electron'
import { join } from 'node:path'
import { runAutoBackupIfDue } from './backup'
import { registerIpc } from './ipc'
import { handlePdfRequests, registerPdfScheme } from './pdfProtocol'
import { ensureDataDirs } from './storage/paths'
import { getSettings } from './storage/settings'
import { createMainWindow, getMainWindow } from './windows'

app.setName('Athar')
// Development and automated tests can point Athar at a throw-away data folder.
if (process.env['ATHAR_DATA_DIR']) {
  app.setPath('userData', process.env['ATHAR_DATA_DIR'])
  // Keep default backups inside the sandbox too, away from the real Documents folder.
  app.setPath('documents', join(process.env['ATHAR_DATA_DIR'], 'Documents'))
}
if (process.platform === 'win32') app.setAppUserModelId('com.athar.app')

registerPdfScheme()

const iconPath = (): string =>
  app.isPackaged ? join(process.resourcesPath, 'icon.ico') : join(__dirname, '../../build/icon.ico')

async function start(): Promise<void> {
  ensureDataDirs()
  handlePdfRequests()
  registerIpc()
  // Athar has its own in-window menus; the native menu bar is not used.
  Menu.setApplicationMenu(null)

  const settings = await getSettings()
  session.defaultSession.setSpellCheckerEnabled(settings.spellcheck)
  // The app is fully offline: refuse any permission request from web content.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'fullscreen' || permission === 'clipboard-sanitized-write')
  })

  createMainWindow(settings.theme, iconPath())

  setTimeout(() => {
    runAutoBackupIfDue().catch((error) => console.error('Automatic backup failed:', error))
  }, 15_000)
}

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
  app.whenReady().then(start)
  app.on('window-all-closed', () => app.quit())
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void start()
  })
}
