import { findAll, makeSnippet, normalize } from '@shared/text'
import type { LibraryItem, SearchMatch, SearchResult } from '@shared/types'
import { promises as fs } from 'node:fs'
import { library } from './storage/library'
import { paths } from './storage/paths'

/**
 * Library-wide search over folder names, document titles, note text and
 * extracted PDF text.
 *
 * Text is read from the plain-text sidecar files written at save/import time
 * and cached in memory keyed by file modification time, so repeated searches
 * only touch the disk for documents that changed.
 */
interface CachedText {
  mtimeMs: number
  /** One entry for notes; one entry per page for PDFs. */
  parts: string[]
}

const cache = new Map<string, CachedText>()
const MAX_MATCHES_PER_ITEM = 6
const MAX_RESULTS = 200

async function loadText(item: LibraryItem): Promise<string[]> {
  const file = item.kind === 'note' ? paths.noteText(item.id) : paths.pdfText(item.id)
  try {
    const stat = await fs.stat(file)
    const hit = cache.get(item.id)
    if (hit && hit.mtimeMs === stat.mtimeMs) return hit.parts
    const raw = await fs.readFile(file, 'utf8')
    const parsed = item.kind === 'note' ? null : (JSON.parse(raw) as string[] | { pages: string[] })
    const parts = item.kind === 'note' ? [raw] : Array.isArray(parsed) ? parsed : (parsed?.pages ?? [])
    cache.set(item.id, { mtimeMs: stat.mtimeMs, parts })
    return parts
  } catch {
    return []
  }
}

export function clearSearchCache(): void {
  cache.clear()
}

export async function search(query: string): Promise<SearchResult[]> {
  const needle = normalize(query).trim()
  if (needle.length < 2) return []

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
    if (!isLive(item)) continue
    const nameMatch = normalize(item.name).includes(needle)
    const matches: SearchMatch[] = []
    let totalMatches = 0

    if (item.kind !== 'folder') {
      const parts = await loadText(item)
      for (let index = 0; index < parts.length; index++) {
        const hits = findAll(parts[index], query, 500)
        totalMatches += hits.length
        for (const hit of hits) {
          if (matches.length >= MAX_MATCHES_PER_ITEM) break
          matches.push({ ...makeSnippet(parts[index], hit), ...(item.kind === 'pdf' ? { page: index + 1 } : {}) })
        }
      }
    }

    if (nameMatch || totalMatches > 0) {
      results.push({ item, path: pathOf(item), nameMatch, matches, totalMatches })
    }
    // Yield so a very large library never blocks the main process.
    if (results.length % 25 === 24) await new Promise((resolve) => setImmediate(resolve))
  }

  results.sort((a, b) => {
    if (a.nameMatch !== b.nameMatch) return a.nameMatch ? -1 : 1
    if (b.totalMatches !== a.totalMatches) return b.totalMatches - a.totalMatches
    return a.item.name.localeCompare(b.item.name)
  })
  return results.slice(0, MAX_RESULTS)
}
