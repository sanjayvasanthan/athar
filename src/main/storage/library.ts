import { EMPTY_DOC, SCHEMA_VERSION, withDefaults, defaultFormat, defaultPage } from '@shared/defaults'
import type { LibraryItem, NoteDoc, PdfState } from '@shared/types'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { basename, extname } from 'node:path'
import { SerialQueue, readJsonSafe, removeQuiet, writeFileAtomic, writeJsonAtomic } from './atomic'
import { migrate } from './migrations'
import { assertId, paths } from './paths'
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
  private queue = new SerialQueue()
  private listeners = new Set<() => void>()

  onChange(listener: () => void): void {
    this.listeners.add(listener)
  }

  /** Forget the in-memory index (used after restoring a backup). */
  reset(): void {
    this.items.clear()
    this.loaded = false
  }

  private async load(): Promise<void> {
    if (this.loaded) return
    const stored = await readJsonSafe<IndexFile>(paths.index())
    this.items.clear()
    if (stored?.items) {
      for (const item of migrate('index', stored).items) {
        if (item?.id) this.items.set(item.id, { ...item, pinned: !!item.pinned, deletedAt: item.deletedAt ?? null })
      }
    }
    this.loaded = true
  }

  private async persist(): Promise<void> {
    const file: IndexFile = { schemaVersion: SCHEMA_VERSION, items: [...this.items.values()] }
    await writeJsonAtomic(paths.index(), file)
    for (const listener of this.listeners) listener()
  }

  private mutate<T>(job: () => Promise<T> | T): Promise<T> {
    return this.queue.run(async () => {
      await this.load()
      const result = await job()
      await this.persist()
      return result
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
    const base = wanted.trim() || 'Untitled'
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
      deletedAt: null
    }
    this.items.set(item.id, item)
    return item
  }

  createFolder(parentId: string | null, name: string): Promise<LibraryItem> {
    return this.mutate(() => this.newItem('folder', parentId, name || 'New folder'))
  }

  createNote(parentId: string | null, name: string, templateId: string | null): Promise<LibraryItem> {
    return this.mutate(async () => {
      const settings = await getSettings()
      const template = templateId ? await getTemplate(templateId) : null
      const item = this.newItem('note', parentId, name || 'Untitled note')
      const doc: NoteDoc = {
        schemaVersion: SCHEMA_VERSION,
        id: item.id,
        content: template ? template.content : EMPTY_DOC,
        page: structuredClone(template ? template.page : settings.defaultPage),
        format: structuredClone(template ? template.format : settings.defaultFormat),
        ink: {},
        updatedAt: item.updatedAt
      }
      await writeJsonAtomic(paths.note(item.id), doc, false)
      await writeFileAtomic(paths.noteText(item.id), '', false)
      return item
    })
  }

  importPdfs(parentId: string | null, files: string[]): Promise<LibraryItem[]> {
    return this.mutate(async () => {
      const created: LibraryItem[] = []
      for (const file of files) {
        if (extname(file).toLowerCase() !== '.pdf') continue
        const stat = await fs.stat(file)
        if (!stat.isFile()) continue
        const header = Buffer.alloc(5)
        const handle = await fs.open(file, 'r')
        try {
          await handle.read(header, 0, 5, 0)
        } finally {
          await handle.close()
        }
        if (header.toString('latin1') !== '%PDF-') throw new Error(`“${basename(file)}” is not a valid PDF file.`)
        const item = this.newItem('pdf', parentId, basename(file, extname(file)))
        item.sizeBytes = stat.size
        // The original is copied once and never written to again.
        await fs.copyFile(file, paths.pdf(item.id))
        created.push(item)
      }
      return created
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
      if (parentId !== null && target === null) throw new Error('The destination folder no longer exists.')
      for (const id of ids) {
        const item = this.items.get(id)
        if (!item || item.parentId === target) continue
        if (item.kind === 'folder' && target !== null) {
          // A folder cannot be moved into itself or one of its own subfolders.
          if (target === item.id || this.descendants(item.id).some((child) => child.id === target)) {
            throw new Error(`“${item.name}” cannot be moved into itself.`)
          }
        }
        item.name = this.uniqueName(target, item.name, item.id)
        item.parentId = target
        item.updatedAt = Date.now()
      }
    })
  }

  setPinned(id: string, pinned: boolean): Promise<void> {
    return this.mutate(() => {
      const item = this.items.get(id)
      if (item) item.pinned = pinned
    })
  }

  duplicate(id: string): Promise<LibraryItem> {
    return this.mutate(async () => {
      const source = this.items.get(id)
      if (!source || source.kind === 'folder') throw new Error('Only notes and PDFs can be duplicated.')
      const copy = this.newItem(source.kind, source.parentId, `${source.name} (copy)`)
      copy.pageCount = source.pageCount
      copy.sizeBytes = source.sizeBytes
      if (source.kind === 'note') {
        const doc = await this.readNote(source.id)
        await writeJsonAtomic(paths.note(copy.id), { ...doc, id: copy.id, updatedAt: copy.updatedAt }, false)
        await fs.copyFile(paths.noteText(source.id), paths.noteText(copy.id)).catch(() => undefined)
      } else {
        await fs.copyFile(paths.pdf(source.id), paths.pdf(copy.id))
        await fs.copyFile(paths.pdfText(source.id), paths.pdfText(copy.id)).catch(() => undefined)
        const state = await readJsonSafe<PdfState>(paths.pdfState(source.id))
        if (state) await writeJsonAtomic(paths.pdfState(copy.id), { ...state, id: copy.id }, false)
      }
      return copy
    })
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
        if (item.parentId !== null && !this.isLive(item.parentId)) item.parentId = null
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
    return this.mutate(async () => {
      for (const id of ids) {
        const item = this.items.get(id)
        if (!item) continue
        const doomed = [item, ...(item.kind === 'folder' ? this.descendants(item.id) : [])]
        for (const victim of doomed) {
          this.items.delete(victim.id)
          await this.removeFiles(victim)
        }
      }
    })
  }

  emptyTrash(): Promise<void> {
    return this.mutate(async () => {
      const trashed = [...this.items.values()].filter((item) => item.deletedAt !== null)
      for (const item of trashed) {
        const doomed = [item, ...(item.kind === 'folder' ? this.descendants(item.id) : [])]
        for (const victim of doomed) {
          this.items.delete(victim.id)
          await this.removeFiles(victim)
        }
      }
    })
  }

  private async removeFiles(item: LibraryItem): Promise<void> {
    if (item.kind === 'note') {
      await removeQuiet(paths.note(item.id), `${paths.note(item.id)}.bak`, paths.noteText(item.id))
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
    const stored = await readJsonSafe<NoteDoc>(paths.note(id))
    if (!stored) throw new Error('This note could not be read from disk.')
    const doc = migrate('note', stored)
    return {
      ...doc,
      id,
      content: doc.content ?? EMPTY_DOC,
      page: withDefaults(doc.page, defaultPage()),
      format: withDefaults(doc.format, defaultFormat()),
      ink: doc.ink ?? {}
    }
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
    // Touch the index entry without blocking the save on it.
    void this.mutate(() => {
      const item = this.items.get(doc.id)
      if (item) item.updatedAt = now
    })
    return now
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
      zoom: 1,
      fitMode: 'width',
      updatedAt: 0
    }
    return stored ? { ...fallback, ...migrate('pdfState', stored), id } : fallback
  }

  async savePdfState(state: PdfState): Promise<void> {
    assertId(state.id)
    await writeJsonAtomic(paths.pdfState(state.id), { ...state, schemaVersion: SCHEMA_VERSION, updatedAt: Date.now() })
  }

  async loadPdfText(id: string): Promise<string[] | null> {
    const pages = await readJsonSafe<string[]>(paths.pdfText(assertId(id)))
    return Array.isArray(pages) ? pages : null
  }

  async savePdfText(id: string, pages: string[], pageCount: number): Promise<void> {
    await writeJsonAtomic(paths.pdfText(assertId(id)), pages, false)
    await this.mutate(() => {
      const item = this.items.get(id)
      if (item) item.pageCount = pageCount
    })
  }

  async readPdf(id: string): Promise<Uint8Array> {
    return fs.readFile(paths.pdf(assertId(id)))
  }
}

export const library = new Library()
