import { API_METHODS, IPC_PREFIX, type AtharApi } from '@shared/ipc'
import { app, dialog, ipcMain, session, shell, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { BACKUP_EXTENSION, backupFolder, createBackupAt, defaultBackupName, listBackups, restoreBackupFrom } from './backup'
import { exportNotePdf, notifyPrintReady, printNote, saveFile } from './exporter'
import { t, useMainLanguage } from './i18n'
import { search } from './search'
import { library } from './storage/library'
import { paths } from './storage/paths'
import {
  deleteTemplate,
  getSettings,
  getWorkspace,
  listTemplates,
  saveSettings,
  saveTemplate,
  saveWorkspace
} from './storage/settings'
import { applyTheme, closingStarted, finishClosing, getMainWindow, sendEvent, takeReopened } from './windows'

type Handlers = {
  [K in keyof AtharApi]: (event: IpcMainInvokeEvent, ...args: Parameters<AtharApi[K]>) => ReturnType<AtharApi[K]>
}

const handlers: Handlers = {
  // ── App ──
  async getAppInfo() {
    return { version: app.getVersion(), dataDir: paths.root(), backupDir: backupFolder(await getSettings()), platform: process.platform, locale: app.getLocale() }
  },
  async getStartupNotices() {
    await library.list()
    return { recovered: library.takeRecovered(), reopened: takeReopened() }
  },
  async quitNow() {
    app.quit()
  },
  async setTheme(_event, theme, accent, custom) {
    applyTheme(theme, accent, custom)
  },
  async openExternal(_event, url) {
    if (/^(https?|mailto):/i.test(url)) await shell.openExternal(url)
  },
  async openDataFolder() {
    await shell.openPath(paths.root())
  },
  async showItemInFolder(_event, path) {
    shell.showItemInFolder(path)
  },
  async closing() {
    closingStarted()
  },
  async flushed(_event, close) {
    finishClosing(close !== false)
  },

  // ── Spelling (uses the operating system's own dictionaries, offline) ──
  async spellcheckLanguages() {
    return process.platform === 'darwin' ? [] : session.defaultSession.availableSpellCheckerLanguages
  },
  async setSpellcheckLanguages(_event, codes) {
    if (process.platform === 'darwin') return [] // macOS detects the language itself
    const available = session.defaultSession.availableSpellCheckerLanguages
    const chosen: string[] = []
    for (const code of codes) {
      const match = available.find((entry) => entry.toLowerCase() === code.toLowerCase()) ?? available.find((entry) => entry.toLowerCase().split('-')[0] === code.toLowerCase().split('-')[0])
      if (match && !chosen.includes(match)) chosen.push(match)
    }
    if (chosen.length) session.defaultSession.setSpellCheckerLanguages(chosen)
    return chosen
  },
  async replaceMisspelling(event, word) {
    event.sender.replaceMisspelling(word)
  },
  async addToDictionary(_event, word) {
    session.defaultSession.addWordToSpellCheckerDictionary(word)
  },
  async editCommand(event, command) {
    const contents = event.sender
    if (command === 'cut') contents.cut()
    else if (command === 'copy') contents.copy()
    else if (command === 'paste') contents.paste()
    else if (command === 'pasteAndMatchStyle') contents.pasteAndMatchStyle()
    else if (command === 'selectAll') contents.selectAll()
  },

  // ── Settings and workspace ──
  getSettings: () => getSettings(),
  async saveSettings(_event, settings) {
    await saveSettings(settings)
    await useMainLanguage(settings.uiLanguage)
    session.defaultSession.setSpellCheckerEnabled(settings.spellcheck)
  },
  getWorkspace: () => getWorkspace(),
  saveWorkspace: (_event, state) => saveWorkspace(state),

  // ── Library ──
  listItems: () => library.list(),
  createFolder: (_event, parentId, name) => library.createFolder(parentId, name),
  createNote: (_event, parentId, name, templateId) => library.createNote(parentId, name, templateId),
  async importPdfs(_event, parentId, files) {
    let chosen = files
    if (!chosen) {
      const win = getMainWindow()
      const options: Electron.OpenDialogOptions = {
        title: t('Import PDF books'),
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: t('PDF documents'), extensions: ['pdf'] }]
      }
      const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
      if (result.canceled) return { items: [], failed: [] }
      chosen = result.filePaths
    }
    return library.importPdfs(parentId, chosen)
  },
  renameItem: (_event, id, name) => library.rename(id, name),
  moveItems: (_event, ids, parentId) => library.move(ids, parentId),
  reorderItem: (_event, id, parentId, beforeId) => library.reorder(id, parentId, beforeId),
  setPinned: (_event, id, pinned) => library.setPinned(id, pinned),
  duplicateItem: (_event, id) => library.duplicate(id),
  makeCopy: (_event, id, options) => library.makeCopy(id, options),
  trashItems: (_event, ids) => library.trash(ids),
  restoreItems: (_event, ids) => library.restore(ids),
  deletePermanently: (_event, ids) => library.deletePermanently(ids),
  emptyTrash: () => library.emptyTrash(),

  // ── Notes ──
  loadNote: (_event, id) => library.loadNote(id),
  saveNote: (_event, doc, plainText) => library.saveNote(doc, plainText),
  listVersions: (_event, id) => library.listVersions(id),
  loadVersion: (_event, id, versionId) => library.loadVersion(id, versionId),

  // ── PDFs ──
  loadPdfState: (_event, id) => library.loadPdfState(id),
  savePdfState: (_event, state) => library.savePdfState(state),
  loadPdfText: (_event, id) => library.loadPdfText(id),
  savePdfText: (_event, id, pages, pageCount, version) => library.savePdfText(id, pages, pageCount, version),
  readPdf: (_event, id) => library.readPdf(id),

  // ── Templates ──
  listTemplates: () => listTemplates(),
  saveTemplate: (_event, template) => saveTemplate(template),
  deleteTemplate: (_event, id) => deleteTemplate(id),

  // ── Search ──
  search: (_event, query) => search(query),

  // ── Export ──
  exportNotePdf: (_event, id, suggestedName) => exportNotePdf(id, suggestedName),
  printNote: (_event, id) => printNote(id),
  saveFile: (_event, suggestedName, filters, data) => saveFile(suggestedName, filters, data),
  async printReady(event, pageCount) {
    notifyPrintReady(event.sender.id, pageCount)
  },

  // ── Backup ──
  async createBackup(_event, chooseLocation) {
    try {
      const settings = await getSettings()
      let target = join(backupFolder(settings), defaultBackupName())
      if (chooseLocation) {
        const win = getMainWindow()
        const options: Electron.SaveDialogOptions = {
          title: t('Export Athar data'),
          defaultPath: defaultBackupName(),
          filters: [{ name: t('Athar backup'), extensions: [BACKUP_EXTENSION] }]
        }
        const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
        if (result.canceled || !result.filePath) return { ok: false, canceled: true }
        target = result.filePath
      }
      return { ok: true, path: await createBackupAt(target) }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  },
  listBackups: () => listBackups(),
  async restoreBackup(_event, file) {
    try {
      let source = file
      if (!source) {
        const win = getMainWindow()
        const options: Electron.OpenDialogOptions = {
          title: t('Restore an Athar backup'),
          properties: ['openFile'],
          defaultPath: backupFolder(await getSettings()),
          filters: [{ name: t('Athar backup'), extensions: [BACKUP_EXTENSION, 'zip'] }]
        }
        const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
        if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true }
        source = result.filePaths[0]
      }
      await restoreBackupFrom(source)
      const restored = await getSettings()
      await useMainLanguage(restored.uiLanguage)
      applyTheme(restored.theme, restored.accent, restored.customAccent)
      sendEvent({ type: 'restored' })
      return { ok: true, path: source }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  },
  async chooseBackupFolder() {
    const win = getMainWindow()
    const options: Electron.OpenDialogOptions = {
      title: t('Choose a folder for backups'),
      properties: ['openDirectory', 'createDirectory']
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  }
}

export function registerIpc(): void {
  for (const method of API_METHODS) {
    const handler = handlers[method] as (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown
    ipcMain.handle(IPC_PREFIX + method, (event, ...args) => handler(event, ...args))
  }
  library.onChange(() => sendEvent({ type: 'library-changed' }))
}
