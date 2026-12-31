import type { LibraryItem } from '@shared/types'
import { promises as fs } from 'node:fs'
import { t } from '../i18n'
import { paths } from './paths'

/**
 * Rebuilds the library index when index.json and its backup copy are both damaged or missing. The notes and books
 * themselves are separate files, so nothing in them is lost: whatever can still be read from the damaged copies
 * (names, folders, places) is kept, and every note or book left over is added at the top level.
 */
const ID = '[a-zA-Z0-9_-]{1,64}'

/** Entries that are still whole inside a damaged index. */
export function salvageItems(raw: string): LibraryItem[] {
  const found: LibraryItem[] = []
  for (const match of raw.matchAll(/\{"id":"(?:[^"\\]|\\.)*"(?:[^{}"]|"(?:[^"\\]|\\.)*")*\}/g)) {
    try {
      const item = JSON.parse(match[0]) as LibraryItem
      if (new RegExp(`^${ID}$`).test(item.id) && ['folder', 'note', 'pdf'].includes(item.kind) && typeof item.name === 'string') found.push(item)
    } catch {
      // This entry is damaged too.
    }
  }
  return found
}

async function idsIn(folder: string, extension: string): Promise<string[]> {
  const pattern = new RegExp(`^(${ID})\\.${extension}$`)
  try {
    return (await fs.readdir(folder)).map((name) => pattern.exec(name)?.[1]).filter((id): id is string => !!id)
  } catch {
    return []
  }
}

/** A name for a note whose own is lost: its first line. */
async function firstLine(file: string): Promise<string> {
  try {
    const line = (await fs.readFile(file, 'utf8')).split('\n').find((candidate) => candidate.trim())
    return line ? line.trim().replace(/\s+/g, ' ').slice(0, 60) : ''
  } catch {
    return ''
  }
}

/** The rebuilt items, or null when there is nothing on disk to rebuild from (a new library). */
export async function recoverItems(): Promise<LibraryItem[] | null> {
  const notes = new Set(await idsIn(paths.notesDir(), 'json'))
  const books = new Set(await idsIn(paths.pdfsDir(), 'pdf'))
  const items = new Map<string, LibraryItem>()
  for (const file of [paths.index(), `${paths.index()}.bak`]) {
    const raw = await fs.readFile(file, 'utf8').catch(() => '')
    for (const item of salvageItems(raw)) if (!items.has(item.id)) items.set(item.id, item)
  }
  for (const item of [...items.values()]) {
    if (item.kind === 'note' ? !notes.has(item.id) : item.kind === 'pdf' ? !books.has(item.id) : false) items.delete(item.id)
  }
  const add = async (id: string, kind: 'note' | 'pdf', file: string, name: string): Promise<void> => {
    if (items.has(id)) return
    const stat = await fs.stat(file)
    items.set(id, { id, kind, name, parentId: null, createdAt: Math.round(stat.birthtimeMs), updatedAt: Math.round(stat.mtimeMs), pinned: false, deletedAt: null, ...(kind === 'pdf' ? { sizeBytes: stat.size } : {}) })
  }
  for (const id of notes) await add(id, 'note', paths.note(id), (await firstLine(paths.noteText(id))) || t('Recovered note'))
  for (const id of books) await add(id, 'pdf', paths.pdf(id), t('Recovered book'))
  // Anything whose folder could not be recovered goes to the top level.
  for (const item of items.values()) if (item.parentId !== null && items.get(item.parentId)?.kind !== 'folder') item.parentId = null
  return items.size ? [...items.values()] : null
}
