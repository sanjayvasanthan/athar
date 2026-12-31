import type { CopyOptions, LibraryItem } from '@shared/types'
import { compareLibraryOrder, compareNames } from '@shared/libraryOrder'
import { create } from 'zustand'
import { reportError, toast } from './ui'
import { t } from '../i18n'
import { showLibrary } from './shell'

interface LibraryState {
  items: LibraryItem[]
  byId: Map<string, LibraryItem>
  loaded: boolean
  expanded: Set<string>
  selectedId: string | null
  renamingId: string | null
}

export const useLibrary = create<LibraryState>(() => ({
  items: [],
  byId: new Map(),
  loaded: false,
  expanded: new Set(),
  selectedId: null,
  renamingId: null
}))

const api = (): typeof window.athar.api => window.athar.api

export async function refreshLibrary(): Promise<void> {
  const items = await api().listItems()
  useLibrary.setState({ items, byId: new Map(items.map((item) => [item.id, item])), loaded: true })
}

// ───────────────────────── Queries ─────────────────────────

export function getItem(id: string | null | undefined): LibraryItem | undefined {
  return id ? useLibrary.getState().byId.get(id) : undefined
}

/** True when neither the item nor any of its ancestors is in the trash. */
export function isLive(item: LibraryItem, byId = useLibrary.getState().byId): boolean {
  let current: LibraryItem | undefined = item
  while (current) {
    if (current.deletedAt !== null) return false
    if (current.parentId === null) return true
    current = byId.get(current.parentId)
  }
  return false
}

export function folderPath(item: LibraryItem, byId = useLibrary.getState().byId): string[] {
  const names: string[] = []
  let current = item.parentId ? byId.get(item.parentId) : undefined
  while (current) {
    names.unshift(current.name)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return names
}

export const byName = (items: LibraryItem[]): LibraryItem[] => [...items].sort(compareNames)

/** The live items in a folder, in the order the user arranged them. */
export function childrenOf(parentId: string | null, items: LibraryItem[]): LibraryItem[] {
  return items.filter((item) => item.parentId === parentId && item.deletedAt === null).sort(compareLibraryOrder)
}

/** The folder new items should be created in, based on the current selection. */
export function targetFolderId(): string | null {
  const { selectedId, byId } = useLibrary.getState()
  const selected = selectedId ? byId.get(selectedId) : undefined
  if (!selected || !isLive(selected)) return null
  return selected.kind === 'folder' ? selected.id : selected.parentId
}

// ───────────────────────── Tree state ─────────────────────────

let persistExpanded: (() => void) | null = null
export function onExpandedChange(listener: () => void): void {
  persistExpanded = listener
}

export function setExpanded(ids: Iterable<string>): void {
  useLibrary.setState({ expanded: new Set(ids) })
}

export function toggleExpanded(id: string, force?: boolean): void {
  const expanded = new Set(useLibrary.getState().expanded)
  const open = force ?? !expanded.has(id)
  if (open) expanded.add(id)
  else expanded.delete(id)
  useLibrary.setState({ expanded })
  persistExpanded?.()
}

export function revealItem(id: string): void {
  const { byId } = useLibrary.getState()
  const expanded = new Set(useLibrary.getState().expanded)
  let current = byId.get(id)
  while (current?.parentId) {
    expanded.add(current.parentId)
    current = byId.get(current.parentId)
  }
  useLibrary.setState({ expanded, selectedId: id })
  persistExpanded?.()
}

export function selectItem(id: string | null): void {
  useLibrary.setState({ selectedId: id })
}

/** Rename an item in place, bringing it into view first (its folder may be closed, or search results may be showing). */
export function startRenaming(id: string | null): void {
  if (id) {
    showLibrary()
    revealItem(id)
  }
  useLibrary.setState({ renamingId: id })
}

// ───────────────────────── Mutations ─────────────────────────

async function run<T>(context: string, job: () => Promise<T>): Promise<T | undefined> {
  try {
    const result = await job()
    await refreshLibrary()
    return result
  } catch (error) {
    reportError(error, context)
    await refreshLibrary().catch(() => undefined)
    return undefined
  }
}

export async function createFolder(parentId: string | null): Promise<void> {
  const folder = await run(t('Could not create the folder'), () => api().createFolder(parentId, t('New folder')))
  if (!folder) return
  startRenaming(folder.id)
}

export async function createNote(parentId: string | null, templateId: string | null = null, name = t('Untitled note')): Promise<LibraryItem | undefined> {
  const note = await run(t('Could not create the note'), () => api().createNote(parentId, name, templateId))
  if (!note) return undefined
  if (parentId) toggleExpanded(parentId, true)
  useLibrary.setState({ selectedId: note.id })
  return note
}

export async function importPdfs(parentId: string | null, paths: string[] | null = null): Promise<LibraryItem[]> {
  const { items: imported, failed } = (await run(t('Could not import the PDF'), () => api().importPdfs(parentId, paths))) ?? { items: [], failed: [] }
  if (failed.length === 1) toast(t('“{name}” could not be imported: {reason}', { name: failed[0].name, reason: failed[0].reason }), 'error')
  else if (failed.length) toast(t('{count} files could not be imported: {names}', { count: failed.length, names: failed.map((entry) => `“${entry.name}”`).join(', ') }), 'error')
  if (imported.length) {
    if (parentId) toggleExpanded(parentId, true)
    useLibrary.setState({ selectedId: imported[0].id })
    toast(imported.length === 1 ? t('Imported “{name}”', { name: imported[0].name }) : t('Imported {count} PDFs', { count: imported.length }), 'success')
  }
  return imported
}

export async function renameItem(id: string, name: string): Promise<void> {
  await run(t('Could not rename'), () => api().renameItem(id, name))
}

export async function moveItems(ids: string[], parentId: string | null): Promise<void> {
  await run(t('Could not move'), () => api().moveItems(ids, parentId))
  if (parentId) toggleExpanded(parentId, true)
}

/** Put an item into a folder (null = top level), just before another item there (null = at the end). */
export async function reorderItem(id: string, parentId: string | null, beforeId: string | null): Promise<void> {
  // Move it here at once, so the rows glide to their new places as the item is let go; the saved library follows.
  const { items } = useLibrary.getState()
  const moved = items.find((item) => item.id === id)
  if (moved) {
    const siblings = items.filter((item) => item.parentId === parentId && item.id !== id).sort(compareLibraryOrder)
    const index = beforeId ? siblings.findIndex((item) => item.id === beforeId) : -1
    siblings.splice(index < 0 ? siblings.length : index, 0, { ...moved, parentId })
    const order = new Map(siblings.map((item, place) => [item.id, place]))
    const next = items.map((item) => (order.has(item.id) ? { ...item, parentId: item.id === id ? parentId : item.parentId, order: order.get(item.id) } : item))
    useLibrary.setState({ items: next, byId: new Map(next.map((item) => [item.id, item])) })
  }
  await run(t('Could not move'), () => api().reorderItem(id, parentId, beforeId))
  if (parentId) toggleExpanded(parentId, true)
}

export async function setPinned(id: string, pinned: boolean): Promise<void> {
  await run(t('Could not update the favourite'), () => api().setPinned(id, pinned))
}

export async function duplicateItem(id: string): Promise<void> {
  const copy = await run(t('Could not duplicate'), () => api().duplicateItem(id))
  if (copy) useLibrary.setState({ selectedId: copy.id })
}

export async function makeCopy(id: string, options: CopyOptions): Promise<LibraryItem | undefined> {
  const copy = await run(t('Could not make a copy'), () => api().makeCopy(id, options))
  if (copy) {
    if (copy.parentId) toggleExpanded(copy.parentId, true)
    useLibrary.setState({ selectedId: copy.id })
    toast(t('Copied as “{name}”', { name: copy.name }), 'success')
  }
  return copy
}

export async function trashItems(ids: string[]): Promise<void> {
  const names = ids.map((id) => getItem(id)?.name).filter(Boolean)
  await run(t('Could not delete'), () => api().trashItems(ids))
  toast(names.length === 1 ? t('“{name}” moved to Trash', { name: names[0] ?? '' }) : t('{count} items moved to Trash', { count: names.length }), 'info', {
    label: t('Undo'),
    run: () => void restoreItems(ids)
  })
}

export async function restoreItems(ids: string[]): Promise<void> {
  await run(t('Could not restore'), () => api().restoreItems(ids))
}

export async function deletePermanently(ids: string[]): Promise<void> {
  await run(t('Could not delete permanently'), () => api().deletePermanently(ids))
}

export async function emptyTrash(): Promise<void> {
  await run(t('Could not empty the Trash'), () => api().emptyTrash())
}
