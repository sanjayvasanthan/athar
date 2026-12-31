import { notePlainText } from '@shared/plainText'
import { countMatches, locateMatches, makeSnippet, normalize } from '@shared/text'
import type { LibraryItem, SearchMatch, SearchResult } from '@shared/types'
import { promises as fs } from 'node:fs'
import { library } from './storage/library'
import { paths } from './storage/paths'

/**
 * Library-wide search over folder names, document titles, note text and
 * extracted PDF text.
 *
 * Text is read from the plain-text sidecar files written at save/import time
 * and cached in memory keyed by file modification time, together with the form
 * that is searched (without diacritics), so repeated searches only touch the
 * disk, and only prepare text again, for documents that changed.
 */
interface CachedText {
  mtimeMs: number
  /** One entry for notes; one entry per page for PDFs. */
  parts: TextPart[]
}

interface TextPart {
  text: string
  /** The text as it is searched (see normalize). */
  plain: string
}

const cache = new Map<string, CachedText>()
const MAX_MATCHES_PER_ITEM = 6
const MAX_RESULTS = 200

async function loadText(item: LibraryItem): Promise<TextPart[]> {
  const file = item.kind === 'note' ? paths.noteText(item.id) : paths.pdfText(item.id)
  try {
    const stat = await fs.stat(file)
    const hit = cache.get(item.id)
    if (hit && hit.mtimeMs === stat.mtimeMs) return hit.parts
    let raw = await fs.readFile(file, 'utf8')
    // Notes restored from an earlier version, or made from a template, were once saved without their text.
    if (item.kind === 'note' && !raw) raw = await fs.readFile(paths.note(item.id), 'utf8').then((json) => notePlainText((JSON.parse(json) as { content?: unknown }).content), () => '')
    const parsed = item.kind === 'note' ? null : (JSON.parse(raw) as string[] | { pages: string[] })
    const texts = item.kind === 'note' ? [raw] : Array.isArray(parsed) ? parsed : (parsed?.pages ?? [])
    const parts: TextPart[] = []
    for (const text of texts) {
      parts.push({ text, plain: normalize(text) })
      await breathe()
    }
    cache.set(item.id, { mtimeMs: stat.mtimeMs, parts })
    return parts
  } catch {
    return []
  }
}

// Hand control back now and then, so a large library never holds up the main process (and with it the window).
let busySince = 0
async function breathe(): Promise<void> {
  const now = performance.now()
  if (busySince && now - busySince < 10) return
  await new Promise((resolve) => setImmediate(resolve))
  busySince = performance.now()
}

/** Only the newest search matters: one still running for what was typed before stops. */
let latest = 0

export function clearSearchCache(): void {
  cache.clear()
}

export async function search(query: string): Promise<SearchResult[]> {
  const needle = normalize(query).trim()
  if (needle.length < 2) return []
  const mine = ++latest
  busySince = performance.now()

  const items = await library.list()
  const byId = new Map(items.map((item) => [item.id, item]))

  const isLive = (item: LibraryItem): boolean => {
    let current: LibraryItem | undefined = item
    while (current) {
      if (current.deletedAt !== null) return false
      if (current.parentId === null) return true
      current = byId.get(current.parentId)
    }
    return false
  }
  const pathOf = (item: LibraryItem): string[] => {
    const names: string[] = []
    let current = item.parentId ? byId.get(item.parentId) : undefined
    while (current) {
      names.unshift(current.name)
      current = current.parentId ? byId.get(current.parentId) : undefined
    }
    return names
  }

  const results: SearchResult[] = []
  for (const item of items) {
    if (mine !== latest) return []
    if (!isLive(item)) continue
    const nameMatch = normalize(item.name).includes(needle)
    const matches: SearchMatch[] = []
    let totalMatches = 0

    if (item.kind !== 'folder') {
      const parts = await loadText(item)
      for (let index = 0; index < parts.length; index++) {
        const { text, plain } = parts[index]
        const count = countMatches(plain, needle, 500)
        if (!count) continue
        totalMatches += count
        for (const hit of locateMatches(text, plain, needle, MAX_MATCHES_PER_ITEM - matches.length)) {
          matches.push({ ...makeSnippet(text, hit), ...(item.kind === 'pdf' ? { page: index + 1 } : {}) })
        }
      }
    }

    if (nameMatch || totalMatches > 0) {
      results.push({ item, path: pathOf(item), nameMatch, matches, totalMatches })
    }
    await breathe()
  }

  results.sort((a, b) => {
    if (a.nameMatch !== b.nameMatch) return a.nameMatch ? -1 : 1
    if (b.totalMatches !== a.totalMatches) return b.totalMatches - a.totalMatches
    return a.item.name.localeCompare(b.item.name)
  })
  return results.slice(0, MAX_RESULTS)
}
