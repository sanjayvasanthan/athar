import type { FileFilter } from '@shared/ipc'
import type { ExportResult } from '@shared/types'
import { BrowserWindow, dialog } from 'electron'
import { promises as fs } from 'node:fs'
import { t } from './i18n'
import { getMainWindow, loadRenderer, lockDownNavigation, preloadPath } from './windows'

/** Characters Windows does not allow in file names. */
export function safeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || t('Untitled')
}

async function chooseSavePath(suggestedName: string, filters: FileFilter[]): Promise<string | null> {
  const parent = getMainWindow()
  const options = { defaultPath: safeFileName(suggestedName), filters }
  const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
  return result.canceled || !result.filePath ? null : result.filePath
}

export async function saveFile(
  suggestedName: string,
  filters: FileFilter[],
  data: Uint8Array | string
): Promise<ExportResult> {
  try {
    const target = await chooseSavePath(suggestedName, filters)
    if (!target) return { ok: false, canceled: true }
    await fs.writeFile(target, data)
    return { ok: true, path: target }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

/** Print windows waiting for the renderer to report that layout is complete. */
const waitingForLayout = new Map<number, (pageCount: number) => void>()

export function notifyPrintReady(webContentsId: number, pageCount: number): void {
  waitingForLayout.get(webContentsId)?.(pageCount)
}

/**
 * Export a note to PDF.
 *
 * The note is rendered in a hidden window by exactly the same editor and
 * pagination code that draws it on screen, then printed with Chromium's PDF
 * backend. Text stays real text (selectable, with embedded fonts and correct
 * Arabic shaping) and handwriting is exported as vector paths.
 */
export async function exportNotePdf(noteId: string, suggestedName: string): Promise<ExportResult> {
  const target = await chooseSavePath(`${suggestedName}.pdf`, [{ name: t('PDF document'), extensions: ['pdf'] }])
  if (!target) return { ok: false, canceled: true }
  return renderNote(noteId, async (win) => {
    const pdf = await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } })
    await fs.writeFile(target, pdf)
    return { ok: true, path: target }
  })
}

/** Print a note on a printer, through the system print dialog. */
export async function printNote(noteId: string): Promise<ExportResult> {
  return renderNote(noteId, (win) =>
    new Promise<ExportResult>((resolve) => {
      win.webContents.print({ printBackground: true, margins: { marginType: 'none' } }, (success, reason) => {
        resolve(success ? { ok: true } : reason === 'Print job canceled' || reason === 'cancelled' ? { ok: false, canceled: true } : { ok: false, error: reason })
      })
    })
  )
}

/** Lay a note out in a hidden window (same code as on screen, no gaps between pages), then hand it to `use`. */
async function renderNote(noteId: string, use: (win: BrowserWindow) => Promise<ExportResult>): Promise<ExportResult> {

  const win = new BrowserWindow({
    show: false,
    width: 1200,
    height: 900,
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  })
  lockDownNavigation(win)
  const id = win.webContents.id
  try {
    const ready = new Promise<number>((resolve, reject) => {
      waitingForLayout.set(id, resolve)
      setTimeout(() => reject(new Error(t('Timed out while preparing the note for export.'))), 90_000)
    })
    await loadRenderer(win, { print: noteId })
    await ready
    return await use(win)
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  } finally {
    waitingForLayout.delete(id)
    if (!win.isDestroyed()) win.destroy()
  }
}
