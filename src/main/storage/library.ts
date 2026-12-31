import { EMPTY_DOC, PDF_OPENING_ZOOM, SCHEMA_VERSION, defaultFormat, defaultHeaderFooter, defaultPage, withDefaults } from '@shared/defaults'
import type { CopyOptions, HeaderFooter, ImportResult, LibraryItem, NoteDoc, PdfState, VersionInfo } from '@shared/types'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { basename, extname } from 'node:path'
import { notePlainText, countWords } from '@shared/plainText'
import { t } from '../i18n'
import { SerialQueue, readJson, readJsonSafe, removeQuiet, writeFileAtomic, writeJsonAtomic } from './atomic'
import { migrate } from './migrations'
import { compareLibraryOrder, legacyCompare } from '@shared/libraryOrder'
import { assertId, paths } from './paths'
import { recoverItems } from './recover'
import { getSettings, getTemplate } from './settings'

interface IndexFile {
  schemaVersion: number
  items: LibraryItem[]
}

/**
 * The library index: one small JSON file describing every folder and document.
 * Document bodies live in their own files so that saving a note never rewrites
 * anything but that note.
 */
class Library {
  private items = new Map<string, LibraryItem>()
  private loaded = false
  private recovered = 0
  private queue = new SerialQueue()
  private listeners = new Set<() => void>()

  onChange(listener: () => void): void {
    this.listeners.add(listener)
  }

  /** Swap the files under the library (restoring a backup) while no other change is under way, then read them afresh. */
  replaceWith(swap: () => Promise<void>): Promise<void> {
    return this.queue.run(async () => {
      await swap()
      this.items.clear()
      this.loaded = false
    })
  }

  /** How many items were rebuilt because the index was damaged; told once, so the user can be shown a notice. */
  takeRecovered(): number {
    const count = this.recovered
    this.recovered = 0
    return count
  }

  private async load(): Promise<void> {
    if (this.loaded) return
    const { value: stored } = await readJson<IndexFile>(paths.index())
    this.items.clear()
    let entries: LibraryItem[] = []
    let rebuilt = false
    if (Array.isArray(stored?.items)) entries = migrate('index', stored).items
    else {
      // Neither the index nor its copy can be used. The notes and books are still on disk: build it again from them.
      const recovered = await recoverItems()
      if (recovered) {
        entries = recovered
        rebuilt = true
      }
    }
    if (entries.length) {
      for (const item of entries) {
        if (item?.id) this.items.set(item.id, { ...item, pinned: !!item.pinned, deletedAt: item.deletedAt ?? null })
      }
    }
    await this.placeUnordered()
    if (rebuilt) {
      this.recovered = this.items.size
      await writeJsonAtomic(paths.index(), { schemaVersion: SCHEMA_VERSION, items: [...this.items.values()] } satisfies IndexFile)
    }
    this.loaded = true
  }

  /**
   * Give every item without a place (a library from before 1.4) one after the items that have one, in the order the
   * library was sorted in until then, so it looks the same the first time it is opened. Kept in memory until the next
   * change is saved, which always gives the same result.
   */
  private async placeUnordered(): Promise<void> {
    const loose = [...this.items.values()].filter((item) => typeof item.order !== 'number')
    if (!loose.length) return
    const sort = (await getSettings()).sort ?? { key: 'name', dir: 'asc' }
    const byParent = new Map<string | null, LibraryItem[]>()
    for (const item of loose) byParent.set(item.parentId, [...(byParent.get(item.parentId) ?? []), item])
    for (const [parentId, group] of byParent) {
      let next = this.nextOrder(parentId)
      for (const item of group.sort(legacyCompare(sort))) item.order = next++
    }
  }

  /** The place after the last item in a folder. */
  private nextOrder(parentId: string | null): number {
    let max = -1
    for (const item of this.childrenOf(parentId)) if (typeof item.order === 'number' && item.order > max) max = item.order
    return max + 1
  }

  /** The items in a folder, trashed ones included, in their library order. */
  private ordered(parentId: string | null): LibraryItem[] {
    return this.childrenOf(parentId).sort(compareLibraryOrder)
  }

  /** Number the items in a folder 0, 1, 2… in the given order. */
  private renumber(siblings: LibraryItem[]): void {
    siblings.forEach((item, index) => (item.order = index))
  }

  private async persist(): Promise<void> {
    const file: IndexFile = { schemaVersion: SCHEMA_VERSION, items: [...this.items.values()] }
    await writeJsonAtomic(paths.index(), file)
    for (const listener of this.listeners) listener()
  }

  private mutate<T>(job: () => Promise<T> | T): Promise<T> {
    return this.queue.run(async () => {
      await this.load()
      // If the change fails, or cannot be written, forget it: what is in memory must always be what is on disk.
      const before = new Map([...this.items].map(([id, item]) => [id, { ...item }]))
      try {
        const result = await job()
        await this.persist()
        return result
      } catch (error) {
        this.items = before
        throw error
      }
    })
  }

  async list(): Promise<LibraryItem[]> {
    return this.queue.run(async () => {
      await this.load()
      return [...this.items.values()]
    })
  }

  async get(id: string): Promise<LibraryItem | null> {
    await this.list()
    return this.items.get(id) ?? null
  }

  private childrenOf(parentId: string | null): LibraryItem[] {
    return [...this.items.values()].filter((item) => item.parentId === parentId)
  }

  private descendants(id: string): LibraryItem[] {
    const out: LibraryItem[] = []
    const walk = (parent: string): void => {
      for (const child of this.childrenOf(parent)) {
        out.push(child)
        if (child.kind === 'folder') walk(child.id)
      }
    }
    walk(id)
    return out
  }

  /** A parent is usable when it is an existing, non-deleted folder (or the root). */
  private validParent(parentId: string | null): string | null {
    if (parentId === null) return null
    const parent = this.items.get(parentId)
    if (!parent || parent.kind !== 'folder') return null
    return parent.id
  }

  private uniqueName(parentId: string | null, wanted: string, ignoreId?: string): string {
    const taken = new Set(
      this.childrenOf(parentId)
        .filter((item) => item.id !== ignoreId && item.deletedAt === null)
        .map((item) => item.name.toLowerCase())
    )
    const base = wanted.trim() || t('Untitled')
    if (!taken.has(base.toLowerCase())) return base
    for (let n = 2; ; n++) {
      const candidate = `${base} ${n}`
      if (!taken.has(candidate.toLowerCase())) return candidate
    }
  }

  private newItem(kind: LibraryItem['kind'], parentId: string | null, name: string): LibraryItem {
    const parent = this.validParent(parentId)
    const now = Date.now()
    const item: LibraryItem = {
      id: randomUUID(),
      kind,
      name: this.uniqueName(parent, name),
      parentId: parent,
      createdAt: now,
      updatedAt: now,
      pinned: false,
      deletedAt: null,
      order: this.nextOrder(parent)
    }
    this.items.set(item.id, item)
    return item
  }

  createFolder(parentId: string | null, name: string): Promise<LibraryItem> {
    return this.mutate(() => this.newItem('folder', parentId, name || t('New folder')))
  }

  createNote(parentId: string | null, name: string, templateId: string | null): Promise<LibraryItem> {
    return this.mutate(async () => {
      const settings = await getSettings()
      const template = templateId ? await getTemplate(templateId) : null
      const item = this.newItem('note', parentId, name || t('Untitled note'))
      const doc: NoteDoc = {
        schemaVersion: SCHEMA_VERSION,
        id: item.id,
        content: template ? template.content : EMPTY_DOC,
        page: structuredClone(template ? template.page : settings.defaultPage),
        format: structuredClone(template ? template.format : settings.defaultFormat),
        ink: {},
        headerFooter: structuredClone(template?.headerFooter ?? defaultHeaderFooter()),
        comments: [],
        languages: [...settings.defaultLanguages],
        updatedAt: item.updatedAt
      }
      await writeJsonAtomic(paths.note(item.id), doc, false)
      await writeFileAtomic(paths.noteText(item.id), notePlainText(doc.content), false)
      return item
    })
  }

  /** Import each file on its own: one that cannot be imported is reported and does not hold back the others. */
  importPdfs(parentId: string | null, files: string[]): Promise<ImportResult> {
    return this.mutate(async () => {
      const result: ImportResult = { items: [], failed: [] }
      for (const file of files) {
        const name = basename(file)
        let item: LibraryItem | null = null
        try {
          const stat = await fs.stat(file)
          if (extname(file).toLowerCase() !== '.pdf' || !stat.isFile() || !(await looksLikePdf(file))) {
            result.failed.push({ name, reason: t('It is not a PDF file.') })
            continue
          }
          item = this.newItem('pdf', parentId, basename(file, extname(file)))
          item.sizeBytes = stat.size
          // The original is copied once and never written to again.
          await fs.copyFile(file, paths.pdf(item.id))
          result.items.push(item)
        } catch (error) {
          if (item) {
            this.items.delete(item.id)
            await removeQuiet(paths.pdf(item.id)).catch(() => undefined)
          }
          result.failed.push({ name, reason: (error as NodeJS.ErrnoException).code === 'ENOENT' ? t('It could not be found.') : (error as Error).message })
        }
      }
      return result
    })
  }

  rename(id: string, name: string): Promise<void> {
    return this.mutate(() => {
      const item = this.items.get(id)
      const clean = name.trim()
      if (!item || !clean) return
      item.name = this.uniqueName(item.parentId, clean, item.id)
      item.updatedAt = Date.now()
    })
  }

  move(ids: string[], parentId: string | null): Promise<void> {
    return this.mutate(() => {
      const target = this.validParent(parentId)
      if (parentId !== null && target === null) throw new Error(t('The destination folder no longer exists.'))
      for (const id of ids) {
        const item = this.items.get(id)
        if (!item || item.parentId === target) continue
        this.moveInto(item, target)
        item.order = this.nextOrder(target)
      }
    })
  }

  /** Change an item's folder, refusing to put a folder inside itself. */
  private moveInto(item: LibraryItem, target: string | null): void {
    if (item.kind === 'folder' && target !== null) {
      // A folder cannot be moved into itself or one of its own subfolders.
      if (target === item.id || this.descendants(item.id).some((child) => child.id === target)) {
        throw new Error(t('“{name}” cannot be moved into itself.', { name: item.name }))
      }
    }
    item.name = this.uniqueName(target, item.name, item.id)
    item.parentId = target
    item.updatedAt = Date.now()
  }

  /** Drag and drop in the library: put an item into a folder, just before another item there (null = at the end). */
  reorder(id: string, parentId: string | null, beforeId: string | null): Promise<void> {
    return this.mutate(() => {
      const item = this.items.get(id)
      if (!item || id === beforeId) return
      const target = this.validParent(parentId)
      if (parentId !== null && target === null) throw new Error(t('The destination folder no longer exists.'))
      if (item.parentId !== target) this.moveInto(item, target)
      const siblings = this.ordered(target).filter((sibling) => sibling.id !== id)
      const index = beforeId ? siblings.findIndex((sibling) => sibling.id === beforeId) : -1
      siblings.splice(index < 0 ? siblings.length : index, 0, item)
      this.renumber(siblings)
    })
  }

  setPinned(id: string, pinned: boolean): Promise<void> {
    return this.mutate(() => {
      const item = this.items.get(id)
      if (item) item.pinned = pinned
    })
  }

  duplicate(id: string): Promise<LibraryItem> {
    const source = this.items.get(id)
    return this.makeCopy(id, { name: t('Copy of {name}', { name: source?.name ?? '' }), parentId: source?.parentId ?? null, includeComments: true, includeAnnotations: true })
  }

  /** "Make a copy": notes, PDFs, or whole folders with everything inside them. */
  makeCopy(id: string, options: CopyOptions): Promise<LibraryItem> {
    return this.mutate(async () => {
      const source = this.items.get(id)
      if (!source) throw new Error(t('That item no longer exists.'))
      const target = this.validParent(options.parentId)
      if (source.kind === 'folder' && target !== null && (target === source.id || this.descendants(source.id).some((child) => child.id === target))) {
        throw new Error(t('A folder cannot be copied into itself.'))
      }
      const copy = await this.copyInto(source, target, options.name.trim() || source.name, options)
      // A copy made in the same folder goes just below the original.
      if (target === source.parentId) {
        const siblings = this.ordered(target).filter((sibling) => sibling.id !== copy.id)
        siblings.splice(siblings.indexOf(source) + 1, 0, copy)
        this.renumber(siblings)
      }
      return copy
    })
  }

  private async copyInto(source: LibraryItem, parentId: string | null, name: string, options: CopyOptions): Promise<LibraryItem> {
    // Take the list of children before the copy exists, so a folder copied next to itself is not walked twice.
    const children = source.kind === 'folder' ? this.ordered(source.id).filter((child) => child.deletedAt === null) : []
    const copy = this.newItem(source.kind, parentId, name)
    copy.pageCount = source.pageCount
    copy.sizeBytes = source.sizeBytes
    if (source.kind === 'note') {
      const doc = await this.readNote(source.id)
      const comments = options.includeComments ? doc.comments : []
      const content = options.includeComments ? doc.content : stripCommentMarks(doc.content)
      await writeJsonAtomic(paths.note(copy.id), { ...doc, id: copy.id, content, comments, updatedAt: copy.updatedAt }, false)
      await fs.copyFile(paths.noteText(source.id), paths.noteText(copy.id)).catch(() => undefined)
    } else if (source.kind === 'pdf') {
      await fs.copyFile(paths.pdf(source.id), paths.pdf(copy.id))
      await fs.copyFile(paths.pdfText(source.id), paths.pdfText(copy.id)).catch(() => undefined)
      const state = await readJsonSafe<PdfState>(paths.pdfState(source.id))
      if (state) {
        const kept = options.includeAnnotations ? state : { ...state, annotations: {}, bookmarks: [] }
        await writeJsonAtomic(paths.pdfState(copy.id), { ...kept, id: copy.id }, false)
      }
    } else {
      for (const child of children) await this.copyInto(child, copy.id, child.name, options)
    }
    return copy
  }

  trash(ids: string[]): Promise<void> {
    return this.mutate(() => {
      const now = Date.now()
      for (const id of ids) {
        const item = this.items.get(id)
        if (item && item.deletedAt === null) item.deletedAt = now
      }
    })
  }

  restore(ids: string[]): Promise<void> {
    return this.mutate(() => {
      for (const id of ids) {
        const item = this.items.get(id)
        if (!item) continue
        item.deletedAt = null
        // If the original folder is gone (or itself in the trash), restore to the top level.
        if (item.parentId !== null && !this.isLive(item.parentId)) {
          item.parentId = null
          item.order = this.nextOrder(null)
        }
        item.name = this.uniqueName(item.parentId, item.name, item.id)
      }
    })
  }

  private isLive(id: string): boolean {
    let current = this.items.get(id)
    while (current) {
      if (current.deletedAt !== null) return false
      if (current.parentId === null) return true
      current = this.items.get(current.parentId)
    }
    return false
  }

  deletePermanently(ids: string[]): Promise<void> {
    return this.discard(() => ids.map((id) => this.items.get(id)))
  }

  emptyTrash(): Promise<void> {
    return this.discard(() => [...this.items.values()].filter((item) => item.deletedAt !== null))
  }

  /** Take items (and everything inside them) out of the index, and only once that is saved remove their files. */
  private async discard(pick: () => (LibraryItem | undefined)[]): Promise<void> {
    const doomed = await this.mutate(() => {
      const gone = new Map<string, LibraryItem>()
      for (const item of pick()) {
        if (!item) continue
        for (const victim of [item, ...(item.kind === 'folder' ? this.descendants(item.id) : [])]) gone.set(victim.id, victim)
      }
      for (const id of gone.keys()) this.items.delete(id)
      return [...gone.values()]
    })
    // A file that is still in use elsewhere stays behind unlisted; the item itself is gone either way.
    for (const item of doomed) await this.removeFiles(item).catch((error) => console.warn('Could not remove the files of', item.id, error))
  }

  private async removeFiles(item: LibraryItem): Promise<void> {
    if (item.kind === 'note') {
      await removeQuiet(paths.note(item.id), `${paths.note(item.id)}.bak`, paths.noteText(item.id))
      await fs.rm(paths.noteHistory(item.id), { recursive: true, force: true })
    } else if (item.kind === 'pdf') {
      await removeQuiet(
        paths.pdf(item.id),
        paths.pdfState(item.id),
        `${paths.pdfState(item.id)}.bak`,
        paths.pdfText(item.id)
      )
    }
  }

  // ───────────────────────── Notes ─────────────────────────

  private async readNote(id: string): Promise<NoteDoc> {
    assertId(id)
    const stored = (await readJsonSafe<NoteDoc>(paths.note(id))) ?? (await this.newestVersion(id))
    if (!stored) throw new Error(t('This note could not be read from disk.'))
    const doc = migrate('note', stored)
    return {
      ...doc,
      id,
      content: doc.content ?? EMPTY_DOC,
      page: withDefaults(doc.page, defaultPage()),
      format: withDefaults(doc.format, defaultFormat()),
      ink: doc.ink ?? {},
      headerFooter: withDefaults<HeaderFooter>(doc.headerFooter, defaultHeaderFooter('none')),
      comments: Array.isArray(doc.comments) ? doc.comments : [],
      languages: Array.isArray(doc.languages) && doc.languages.length ? doc.languages : ['en', 'ar']
    }
  }

  /** Last resort for a note whose file and backup copy are both damaged: the latest version kept in its history. */
  private async newestVersion(id: string): Promise<NoteDoc | null> {
    for (const version of await this.listVersions(id)) {
      const stored = await readJsonSafe<NoteDoc>(join(paths.noteHistory(id), `${version.id}-${version.words}.json`)).catch(() => null)
      if (stored) return stored
    }
    return null
  }

  async loadNote(id: string): Promise<NoteDoc> {
    return this.readNote(id)
  }

  /** Save a note body. Returns the new modification time. */
  async saveNote(doc: NoteDoc, plainText: string): Promise<number> {
    assertId(doc.id)
    const now = Date.now()
    await writeJsonAtomic(paths.note(doc.id), { ...doc, schemaVersion: SCHEMA_VERSION, updatedAt: now })
    await writeFileAtomic(paths.noteText(doc.id), plainText, false)
    await this.snapshot(doc, plainText, now).catch((error) => console.warn('Could not record a version', error))
    // Touch the index entry without blocking the save on it.
    void this.mutate(() => {
      const item = this.items.get(doc.id)
      if (item) item.updatedAt = now
    }).catch((error) => console.warn('Could not record when the note was changed', error))
    return now
  }

  // ───────────────────────── Version history ─────────────────────────
  //
  // A copy of a note is kept at most every five minutes while it is being edited,
  // so earlier versions can be restored. Older versions are thinned out: all from
  // the last day, one per hour for a week, one per day after that (up to 200).

  private async snapshot(doc: NoteDoc, plainText: string, now: number): Promise<void> {
    const folder = paths.noteHistory(doc.id)
    const versions = await this.listVersions(doc.id)
    if (versions[0] && now - versions[0].createdAt < 5 * 60_000) return
    const words = countWords(plainText)
    await fs.mkdir(folder, { recursive: true })
    await writeJsonAtomic(join(folder, `${now}-${words}.json`), { ...doc, schemaVersion: SCHEMA_VERSION, updatedAt: now }, false)
    await this.pruneVersions(doc.id, [{ id: String(now), createdAt: now, sizeBytes: 0, words }, ...versions], now)
  }

  private async pruneVersions(id: string, versions: VersionInfo[], now: number): Promise<void> {
    const keep = new Set<string>()
    const buckets = new Set<string>()
    for (const version of versions) {
      const age = now - version.createdAt
      const bucket = age < 86_400_000 ? version.id : age < 7 * 86_400_000 ? `h${Math.floor(version.createdAt / 3_600_000)}` : `d${Math.floor(version.createdAt / 86_400_000)}`
      if (buckets.has(bucket) || keep.size >= 200) continue
      buckets.add(bucket)
      keep.add(version.id)
    }
    for (const version of versions) {
      if (!keep.has(version.id)) await removeQuiet(join(paths.noteHistory(id), `${version.id}-${version.words}.json`))
    }
  }

  async listVersions(id: string): Promise<VersionInfo[]> {
    assertId(id)
    let names: string[] = []
    try {
      names = await fs.readdir(paths.noteHistory(id))
    } catch {
      return []
    }
    const out: VersionInfo[] = []
    for (const name of names) {
      const match = /^(\d+)-(\d+)\.json$/.exec(name)
      if (!match) continue
      const stat = await fs.stat(join(paths.noteHistory(id), name))
      out.push({ id: match[1], createdAt: Number(match[1]), words: Number(match[2]), sizeBytes: stat.size })
    }
    return out.sort((a, b) => b.createdAt - a.createdAt)
  }

  async loadVersion(id: string, versionId: string): Promise<NoteDoc> {
    assertId(id)
    if (!/^\d+$/.test(versionId)) throw new Error(t('That version no longer exists.'))
    const version = (await this.listVersions(id)).find((entry) => entry.id === versionId)
    if (!version) throw new Error(t('That version no longer exists.'))
    const stored = await readJsonSafe<NoteDoc>(join(paths.noteHistory(id), `${version.id}-${version.words}.json`))
    if (!stored) throw new Error(t('That version could not be read.'))
    const doc = migrate('note', stored)
    return {
      ...doc,
      id,
      page: withDefaults(doc.page, defaultPage()),
      format: withDefaults(doc.format, defaultFormat()),
      ink: doc.ink ?? {},
      headerFooter: withDefaults<HeaderFooter>(doc.headerFooter, defaultHeaderFooter('none')),
      comments: doc.comments ?? [],
      languages: doc.languages ?? ['en', 'ar']
    }
  }

  // ───────────────────────── PDFs ─────────────────────────

  async loadPdfState(id: string): Promise<PdfState> {
    assertId(id)
    const stored = await readJsonSafe<PdfState>(paths.pdfState(id))
    const fallback: PdfState = {
      schemaVersion: SCHEMA_VERSION,
      id,
      annotations: {},
      bookmarks: [],
      lastPage: 1,
      // A book opens at 136 % the first time; after that it keeps whatever zoom it was left at.
      zoom: PDF_OPENING_ZOOM,
      fitMode: 'custom',
      updatedAt: 0
    }
    return stored ? { ...fallback, ...migrate('pdfState', stored), id } : fallback
  }

  async savePdfState(state: PdfState): Promise<void> {
    assertId(state.id)
    await writeJsonAtomic(paths.pdfState(state.id), { ...state, schemaVersion: SCHEMA_VERSION, updatedAt: Date.now() })
  }

  /** Older files hold just the array of pages (version 1). */
  async loadPdfText(id: string): Promise<{ version: number; pages: string[] } | null> {
    const stored = await readJsonSafe<string[] | { version: number; pages: string[] }>(paths.pdfText(assertId(id)))
    if (Array.isArray(stored)) return { version: 1, pages: stored }
    return stored && Array.isArray(stored.pages) ? { version: Number(stored.version) || 1, pages: stored.pages } : null
  }

  async savePdfText(id: string, pages: string[], pageCount: number, version = 1): Promise<void> {
    await writeJsonAtomic(paths.pdfText(assertId(id)), { version, pages }, false)
    await this.mutate(() => {
      const item = this.items.get(id)
      if (item) item.pageCount = pageCount
    })
  }

  async readPdf(id: string): Promise<Uint8Array> {
    return fs.readFile(paths.pdf(assertId(id)))
  }
}

async function looksLikePdf(file: string): Promise<boolean> {
  // The marker is normally the very first thing; some programs put a little before it, and readers accept that.
  const head = Buffer.alloc(1024)
  const handle = await fs.open(file, 'r')
  try {
    const { bytesRead } = await handle.read(head, 0, head.length, 0)
    return head.subarray(0, bytesRead).toString('latin1').includes('%PDF-')
  } finally {
    await handle.close()
  }
}

export const library = new Library()

/** Remove comment highlights from a note's content (used when copying without comments). */
function stripCommentMarks(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripCommentMarks)
  if (!node || typeof node !== 'object') return node
  const out: Record<string, unknown> = { ...(node as Record<string, unknown>) }
  if (Array.isArray(out.marks)) {
    out.marks = (out.marks as { type: string }[]).filter((mark) => mark.type !== 'comment')
    if (!(out.marks as unknown[]).length) delete out.marks
  }
  if (Array.isArray(out.content)) out.content = (out.content as unknown[]).map(stripCommentMarks)
  return out
}
