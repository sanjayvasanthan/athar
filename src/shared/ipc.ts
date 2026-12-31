import type {
  BackupInfo,
  CopyOptions,
  ExportResult,
  ImportResult,
  LibraryItem,
  NoteDoc,
  PdfState,
  SearchResult,
  Settings,
  Template,
  ThemeName,
  AccentName,
  VersionInfo,
  WorkspaceState
} from './types'

export interface AppInfo {
  version: string
  dataDir: string
  backupDir: string
  platform: string
  /** The computer's language, e.g. "en-GB" or "ar". */
  locale: string
}

/** What was under the pointer when the user right-clicked in a page. */
export interface ContextMenuInfo {
  x: number
  y: number
  misspelledWord: string
  suggestions: string[]
  isEditable: boolean
  selectionText: string
}

export interface FileFilter {
  name: string
  extensions: string[]
}

/** The complete surface the renderer may call in the main process. */
export interface AtharApi {
  // App
  getAppInfo(): Promise<AppInfo>
  setTheme(theme: ThemeName, accent: AccentName, custom?: string): Promise<void>
  openExternal(url: string): Promise<void>
  openDataFolder(): Promise<void>
  showItemInFolder(path: string): Promise<void>
  /** Things to tell the user once after opening: a library index rebuilt from its files, or a window brought back after it stopped. */
  getStartupNotices(): Promise<{ recovered: number; reopened: boolean }>
  /** Close Athar (from the screen shown when it could not start). */
  quitNow(): Promise<void>
  /** The window was asked to close and has begun saving. */
  closing(): Promise<void>
  /** Every pending change is written and the window may now close; false when the user chose to keep it open. */
  flushed(close: boolean): Promise<void>

  // Spelling
  /** Languages Windows (or macOS) can spell-check. */
  spellcheckLanguages(): Promise<string[]>
  setSpellcheckLanguages(codes: string[]): Promise<string[]>
  replaceMisspelling(word: string): Promise<void>
  addToDictionary(word: string): Promise<void>
  /** Clipboard and selection commands, run by the browser engine (works for paste, unlike scripts). */
  editCommand(command: 'cut' | 'copy' | 'paste' | 'pasteAndMatchStyle' | 'selectAll'): Promise<void>

  // Settings and workspace
  getSettings(): Promise<Settings>
  saveSettings(settings: Settings): Promise<void>
  getWorkspace(): Promise<WorkspaceState>
  saveWorkspace(state: WorkspaceState): Promise<void>

  // Library
  listItems(): Promise<LibraryItem[]>
  createFolder(parentId: string | null, name: string): Promise<LibraryItem>
  createNote(parentId: string | null, name: string, templateId: string | null): Promise<LibraryItem>
  /** With no paths, a file picker is shown. */
  importPdfs(parentId: string | null, paths: string[] | null): Promise<ImportResult>
  renameItem(id: string, name: string): Promise<void>
  moveItems(ids: string[], parentId: string | null): Promise<void>
  /** Put an item into a folder (null = top level), just before another item there (null = at the end). */
  reorderItem(id: string, parentId: string | null, beforeId: string | null): Promise<void>
  setPinned(id: string, pinned: boolean): Promise<void>
  duplicateItem(id: string): Promise<LibraryItem>
  makeCopy(id: string, options: CopyOptions): Promise<LibraryItem>
  trashItems(ids: string[]): Promise<void>
  restoreItems(ids: string[]): Promise<void>
  deletePermanently(ids: string[]): Promise<void>
  emptyTrash(): Promise<void>

  // Notes
  loadNote(id: string): Promise<NoteDoc>
  saveNote(doc: NoteDoc, plainText: string): Promise<number>
  listVersions(id: string): Promise<VersionInfo[]>
  loadVersion(id: string, versionId: string): Promise<NoteDoc>

  // PDFs
  loadPdfState(id: string): Promise<PdfState>
  savePdfState(state: PdfState): Promise<void>
  /** Extracted page text, or null when the PDF has not been indexed yet. */
  /** The book's extracted page text, with the version of the extraction that produced it (1 for older files). */
  loadPdfText(id: string): Promise<{ version: number; pages: string[] } | null>
  savePdfText(id: string, pages: string[], pageCount: number, version: number): Promise<void>
  readPdf(id: string): Promise<Uint8Array>

  // Templates
  listTemplates(): Promise<Template[]>
  saveTemplate(template: Template): Promise<void>
  deleteTemplate(id: string): Promise<void>

  // Search
  search(query: string): Promise<SearchResult[]>

  // Export
  exportNotePdf(id: string, suggestedName: string): Promise<ExportResult>
  /** Open the system print dialog for a note. */
  printNote(id: string): Promise<ExportResult>
  saveFile(suggestedName: string, filters: FileFilter[], data: Uint8Array | string): Promise<ExportResult>
  /** Called by the hidden print window once the note is laid out. */
  printReady(pageCount: number): Promise<void>

  // Backup
  createBackup(chooseLocation: boolean): Promise<ExportResult>
  listBackups(): Promise<BackupInfo[]>
  /** With no file, a file picker is shown. The app reloads after a successful restore. */
  restoreBackup(file: string | null): Promise<ExportResult>
  chooseBackupFolder(): Promise<string | null>
}

export const API_METHODS = [
  'getAppInfo',
  'setTheme',
  'openExternal',
  'openDataFolder',
  'showItemInFolder',
  'getStartupNotices',
  'quitNow',
  'closing',
  'flushed',
  'spellcheckLanguages',
  'setSpellcheckLanguages',
  'replaceMisspelling',
  'addToDictionary',
  'editCommand',
  'getSettings',
  'saveSettings',
  'getWorkspace',
  'saveWorkspace',
  'listItems',
  'createFolder',
  'createNote',
  'importPdfs',
  'renameItem',
  'moveItems',
  'reorderItem',
  'setPinned',
  'duplicateItem',
  'makeCopy',
  'trashItems',
  'restoreItems',
  'deletePermanently',
  'emptyTrash',
  'loadNote',
  'saveNote',
  'listVersions',
  'loadVersion',
  'loadPdfState',
  'savePdfState',
  'loadPdfText',
  'savePdfText',
  'readPdf',
  'listTemplates',
  'saveTemplate',
  'deleteTemplate',
  'search',
  'exportNotePdf',
  'printNote',
  'saveFile',
  'printReady',
  'createBackup',
  'listBackups',
  'restoreBackup',
  'chooseBackupFolder'
] as const satisfies readonly (keyof AtharApi)[]

export type AtharEvent =
  | { type: 'library-changed' }
  | { type: 'restored' }
  | { type: 'flush-saves' }
  | ({ type: 'context-menu' } & ContextMenuInfo)

export const IPC_PREFIX = 'athar:'
export const EVENT_CHANNEL = 'athar:event'
export const PDF_PROTOCOL = 'athar-pdf'
