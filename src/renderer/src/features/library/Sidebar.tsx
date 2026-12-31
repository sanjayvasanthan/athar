import type { LibraryItem, SearchResult } from '@shared/types'
import {
  BookOpen,
  ChevronRight,
  Copy,
  FilePlus2,
  FileText,
  FileUp,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  LayoutTemplate,
  Link2,
  MoreHorizontal,
  Pencil,
  SquareSplitHorizontal,
  Star,
  StarOff,
  Trash2
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import {
  byName,
  childrenOf,
  createFolder,
  createNote,
  duplicateItem,
  importPdfs,
  isLive,
  renameItem,
  reorderItem,
  selectItem,
  setPinned,
  startRenaming,
  targetFolderId,
  toggleExpanded,
  trashItems,
  useLibrary
} from '../../state/library'
import { openContextMenu, openDialog, reportError, type MenuEntry } from '../../state/ui'
import { mergeRefs, useLeaveRef } from '../../components/motion'
import { closeItemPanels, openItem } from '../../state/workspace'
import { copyLink } from '../links/links'
import { queuePdfIndexing } from '../pdf/indexer'
import { MoveDialog, TrashDialog } from './dialogs'
import { TemplatesDialog } from '../templates/TemplatesDialog'
import { focusLastMenu } from '../../components/ui'
import { t } from '../../i18n'
import { useShell } from '../../state/shell'
import { DRAG_TYPE, DropMarker, canDropInto, endTreeDrag, resolveSpot, setDragGhost, setSpot, useTreeDrag, useTreeMotion, zoneFor } from './treeDrag'

export const kindIcon = (item: Pick<LibraryItem, 'kind'>, open = false, size = 15): ReactNode =>
  item.kind === 'folder' ? (
    open ? (
      <FolderOpen size={size} className="kind folder" />
    ) : (
      <Folder size={size} className="kind folder" />
    )
  ) : item.kind === 'pdf' ? (
    <BookOpen size={size} className="kind pdf" />
  ) : (
    <FileText size={size} className="kind note" />
  )

export async function newNoteAndOpen(parentId: string | null, templateId: string | null = null, name?: string): Promise<void> {
  const note = await createNote(parentId, templateId, name)
  if (!note) return
  openItem(note.id)
  // With the library hidden there is nowhere to type a name, so the note itself is ready to write in instead.
  if (useShell.getState().sidebarOpen) startRenaming(note.id)
}

export async function importAndOpen(parentId: string | null, paths: string[] | null = null): Promise<void> {
  const imported = await importPdfs(parentId, paths)
  if (imported.length === 1) openItem(imported[0].id)
  // Books that are not opened straight away are indexed for search in the background.
  else queuePdfIndexing(imported.map((item) => item.id))
}

export function openTemplates(parentId: string | null = targetFolderId()): void {
  openDialog((close) => <TemplatesDialog parentId={parentId} onClose={close} />)
}

async function trashWithPanels(item: LibraryItem): Promise<void> {
  const { items } = useLibrary.getState()
  // Close any open tabs for the item (or for everything inside a folder) before it goes to the trash.
  const ids = new Set([item.id])
  if (item.kind === 'folder') {
    let grew = true
    while (grew) {
      grew = false
      for (const candidate of items) {
        if (candidate.parentId && ids.has(candidate.parentId) && !ids.has(candidate.id)) {
          ids.add(candidate.id)
          grew = true
        }
      }
    }
  }
  closeItemPanels([...ids])
  await trashItems([item.id])
}

function itemMenu(item: LibraryItem): MenuEntry[] {
  const isFolder = item.kind === 'folder'
  return [
    ...(isFolder
      ? ([
          { label: t('New note here'), icon: <FilePlus2 size={15} />, onSelect: () => void newNoteAndOpen(item.id) },
          { label: t('New note from template…'), icon: <LayoutTemplate size={15} />, onSelect: () => openTemplates(item.id) },
          { label: t('New folder here'), icon: <FolderPlus size={15} />, onSelect: () => void createFolder(item.id) },
          { label: t('Import PDFs here…'), icon: <FileUp size={15} />, onSelect: () => void importAndOpen(item.id) }
        ] as MenuEntry[])
      : ([
          { label: t('Open'), icon: kindIcon(item), onSelect: () => openItem(item.id) },
          { label: t('Open to the side'), icon: <SquareSplitHorizontal size={15} />, onSelect: () => openItem(item.id, { split: 'right' }) }
        ] as MenuEntry[])),
    { separator: true },
    { label: t('Rename'), icon: <Pencil size={15} />, shortcut: 'F2', onSelect: () => startRenaming(item.id) },
    { label: t('Move to…'), icon: <FolderInput size={15} />, onSelect: () => openDialog((close) => <MoveDialog item={item} onClose={close} />) },
    ...(isFolder ? [] : ([{ label: t('Duplicate'), icon: <Copy size={15} />, onSelect: () => void duplicateItem(item.id) }] as MenuEntry[])),
    item.pinned
      ? { label: t('Remove from favourites'), icon: <StarOff size={15} />, onSelect: () => void setPinned(item.id, false) }
      : { label: t('Add to favourites'), icon: <Star size={15} />, onSelect: () => void setPinned(item.id, true) },
    ...(isFolder ? [] : ([{ label: t('Copy link'), icon: <Link2 size={15} />, onSelect: () => void copyLink({ itemId: item.id }) }] as MenuEntry[])),
    { separator: true },
    { label: t('Delete'), icon: <Trash2 size={15} />, danger: true, shortcut: 'Del', onSelect: () => void trashWithPanels(item) }
  ]
}

/** Paths of PDF files dropped from Windows Explorer. */
function droppedPdfPaths(event: DragEvent): string[] {
  return Array.from(event.dataTransfer.files)
    .filter((file) => file.name.toLowerCase().endsWith('.pdf'))
    .map((file) => window.athar.pathForFile(file))
    .filter(Boolean)
}

/** While something is dragged over the tree: work out where it would land and show it. */
function handleDragOver(event: DragEvent): void {
  const { dragId } = useTreeDrag.getState()
  const external = !dragId && event.dataTransfer.types.includes('Files')
  if (!dragId && !external) return
  const target = event.target as HTMLElement
  // Favourites are a shortcut list, not a place things can be put.
  if (target.closest('.fav-row, .sidebar-section')) {
    setSpot(null)
    return
  }
  const row = target.closest<HTMLElement>('.tree-row[data-tree-id]')
  const item = row ? useLibrary.getState().byId.get(row.dataset.treeId!) : undefined
  const spot = row && item ? { id: item.id, zone: zoneFor(event, row, item) } : { id: null, zone: 'end' as const }
  if (dragId) {
    // Over the item itself nothing would change, and a folder cannot go inside itself.
    if (spot.id === dragId || !canDropInto(dragId, resolveSpot(spot).parentId)) {
      setSpot(null)
      return
    }
  }
  event.preventDefault()
  event.dataTransfer.dropEffect = external ? 'copy' : 'move'
  setSpot(spot)
}

async function handleDrop(event: DragEvent): Promise<void> {
  event.preventDefault()
  const { dragId, spot } = useTreeDrag.getState()
  endTreeDrag()
  const place = spot ? resolveSpot(spot) : null
  if (dragId) {
    if (place) await reorderItem(dragId, place.parentId, place.beforeId)
    return
  }
  if (event.dataTransfer.files.length) {
    const paths = droppedPdfPaths(event)
    if (paths.length) await importAndOpen(place?.parentId ?? null, paths)
    else reportError(new Error(t('Only PDF files can be imported.')))
  }
}

interface RowProps {
  item: LibraryItem
  depth: number
}

/**
 * Whether a row that is going from the library should fold away: when it was deleted, or the folder it is in was
 * closed. Not when it was moved (it reappears in its new place) or the library switched to search results.
 */
function rowGoes(id: string): boolean {
  const { byId, expanded } = useLibrary.getState()
  const item = byId.get(id)
  if (!item || !isLive(item, byId)) return true
  for (let parent = item.parentId; parent !== null; parent = byId.get(parent)?.parentId ?? null) {
    if (!expanded.has(parent)) return true
  }
  return false
}

function TreeRow({ item, depth }: RowProps): ReactNode {
  const expanded = useLibrary((state) => state.expanded.has(item.id))
  const selected = useLibrary((state) => state.selectedId === item.id)
  const renaming = useLibrary((state) => state.renamingId === item.id)
  const items = useLibrary((state) => state.items)
  const dropInside = useTreeDrag((state) => state.spot?.id === item.id && state.spot.zone === 'inside')
  const dragging = useTreeDrag((state) => state.dragId === item.id)
  const isFolder = item.kind === 'folder'
  const children = useMemo(() => (isFolder && expanded ? childrenOf(item.id, items) : []), [isFolder, expanded, item.id, items])
  const rowLeave = useLeaveRef<HTMLDivElement>({ how: 'fold', duration: 190, when: () => rowGoes(item.id) })
  const emptyLeave = useLeaveRef<HTMLDivElement>({ how: 'fold', duration: 190, when: () => !useLibrary.getState().expanded.has(item.id) || rowGoes(item.id) })
  const pinLeave = useLeaveRef<SVGSVGElement>({ how: 'pop', place: 'over', duration: 170 })

  const activate = (): void => {
    selectItem(item.id)
    if (isFolder) toggleExpanded(item.id)
    else openItem(item.id)
  }

  return (
    <>
      <div
        ref={rowLeave}
        className={`tree-row ${selected ? 'selected' : ''} ${dropInside ? 'drop-target' : ''} ${dragging ? 'dragging' : ''}`}
        style={{ paddingInlineStart: 4 + depth * 15 }}
        title={item.name}
        id={`tree-${item.id}`}
        role="treeitem"
        aria-level={depth + 1}
        aria-selected={selected}
        aria-expanded={isFolder ? expanded : undefined}
        data-tree-id={item.id}
        data-flip={item.id}
        data-depth={depth}
        data-kind={item.kind}
        draggable={!renaming}
        onClick={activate}
        onContextMenu={(event) => {
          selectItem(item.id)
          openContextMenu(event, itemMenu(item))
        }}
        onDragStart={(event) => {
          event.dataTransfer.setData(DRAG_TYPE, item.id)
          event.dataTransfer.effectAllowed = 'move'
          setDragGhost(event, event.currentTarget, item)
          useTreeDrag.setState({ dragId: item.id, spot: null })
        }}
        onDragEnd={endTreeDrag}
      >
        <span className="chevron">{isFolder ? <ChevronRight size={13} className={expanded ? 'open' : ''} /> : null}</span>
        {kindIcon(item, expanded)}
        {renaming ? (
          <RenameInput item={item} />
        ) : (
          <span className="name" dir="auto">
            {item.name}
          </span>
        )}
        {item.pinned && !renaming && <Star ref={pinLeave} size={12} className="pin" fill="currentColor" />}
        {!renaming && (
          <button
            className="icon-btn more"
            title={t('More actions')}
            onClick={(event) => {
              event.stopPropagation()
              selectItem(item.id)
              const rect = event.currentTarget.getBoundingClientRect()
              openContextMenu({ clientX: rect.left, clientY: rect.bottom + 2, preventDefault: () => undefined }, itemMenu(item))
            }}
          >
            <MoreHorizontal size={14} />
          </button>
        )}
      </div>
      {isFolder && expanded && (
        <>
          {children.map((child) => (
            <TreeRow key={child.id} item={child} depth={depth + 1} />
          ))}
          {children.length === 0 && (
            <div ref={emptyLeave} className="tree-empty" data-flip={`empty:${item.id}`} style={{ paddingInlineStart: 27 + (depth + 1) * 15 }}>
              {t('Empty folder')}
            </div>
          )}
        </>
      )}
    </>
  )
}

function RenameInput({ item }: { item: LibraryItem }): ReactNode {
  const [value, setValue] = useState(item.name)
  const ref = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  // The name box fades away over the name as renaming ends.
  const leave = useLeaveRef<HTMLInputElement>({ how: 'fade', place: 'over', duration: 160 })
  const inputRef = useMemo(() => mergeRefs(ref, leave), [leave])
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  const finish = (commit: boolean): void => {
    if (done.current) return
    done.current = true
    startRenaming(null)
    if (commit && value.trim() && value.trim() !== item.name) void renameItem(item.id, value.trim())
  }
  return (
    <input
      ref={inputRef}
      className="rename"
      dir="auto"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter') finish(true)
        else if (event.key === 'Escape') finish(false)
      }}
    />
  )
}

export function Sidebar({ searchQuery, results, searching }: { searchQuery: string; results: SearchResult[] | null; searching: boolean }): ReactNode {
  const items = useLibrary((state) => state.items)
  const byId = useLibrary((state) => state.byId)
  const loaded = useLibrary((state) => state.loaded)
  // Subscribed so the tree re-measures (and its rows glide) whenever a folder opens or closes.
  useLibrary((state) => state.expanded)
  const tree = useRef<HTMLDivElement>(null)
  useTreeMotion(tree)

  const roots = useMemo(() => childrenOf(null, items), [items])
  const pinned = useMemo(() => byName(items.filter((item) => item.pinned && isLive(item, byId))), [items, byId])
  const trashCount = useMemo(() => items.filter((item) => item.deletedAt !== null).length, [items])

  const selectedId = useLibrary((state) => state.selectedId)

  /** The library from the keyboard: up and down choose, right and left open and close folders, Enter opens. */
  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement || (event.target as HTMLElement).closest('button')) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const selected = selectedId ? byId.get(selectedId) : undefined
    const rows = Array.from(tree.current?.querySelectorAll<HTMLElement>('[data-tree-id]') ?? [])
    const at = rows.findIndex((row) => row.dataset.treeId === selectedId)
    const choose = (index: number): void => {
      const row = rows[Math.max(0, Math.min(rows.length - 1, index))]
      if (!row) return
      selectItem(row.dataset.treeId!)
      row.scrollIntoView({ block: 'nearest' })
    }
    const rtl = document.documentElement.dir === 'rtl'
    const { expanded } = useLibrary.getState()
    const isOpen = selected?.kind === 'folder' && expanded.has(selected.id)
    let used = true
    if (event.key === 'ArrowDown') choose(at + 1)
    else if (event.key === 'ArrowUp') choose(at < 0 ? rows.length - 1 : at - 1)
    else if (event.key === 'Home') choose(0)
    else if (event.key === 'End') choose(rows.length - 1)
    else if (!selected) used = false
    else if (event.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) {
      if (selected.kind === 'folder' && !isOpen) toggleExpanded(selected.id, true)
      else if (isOpen && childrenOf(selected.id, items).length) choose(at + 1)
    } else if (event.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) {
      if (isOpen) toggleExpanded(selected.id, false)
      else if (selected.parentId) choose(rows.findIndex((row) => row.dataset.treeId === selected.parentId))
    } else if (event.key === 'F2') startRenaming(selected.id)
    else if (event.key === 'Delete') void trashWithPanels(selected)
    else if (event.key === 'Enter' || event.key === ' ') selected.kind === 'folder' ? toggleExpanded(selected.id) : openItem(selected.id)
    else if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      const rect = (rows[at] ?? event.currentTarget).getBoundingClientRect()
      openContextMenu({ clientX: rtl ? rect.right - 30 : rect.left + 30, clientY: rect.bottom, preventDefault: () => undefined }, itemMenu(selected))
      focusLastMenu()
    } else used = false
    if (used) event.preventDefault()
  }

  const searchingNow = searchQuery.trim().length >= 2

  return (
    <>
      <div className="sidebar-head">
        <span className="title">{searchingNow ? t('Search results') : t('Library')}</span>
        <button className="icon-btn" title={t('New note (Ctrl+N)')} onClick={() => void newNoteAndOpen(targetFolderId())}>
          <FilePlus2 size={16} />
        </button>
        <button className="icon-btn" title={t('New note from template (Ctrl+Shift+T)')} onClick={() => openTemplates()}>
          <LayoutTemplate size={16} />
        </button>
        <button className="icon-btn" title={t('New folder (Ctrl+Shift+N)')} onClick={() => void createFolder(targetFolderId())}>
          <FolderPlus size={16} />
        </button>
        <button className="icon-btn" title={t('Import PDF books (Ctrl+O)')} onClick={() => void importAndOpen(targetFolderId())}>
          <FileUp size={16} />
        </button>
      </div>

      {searchingNow ? (
        <div className="sidebar-scroll">
          <SearchResults query={searchQuery} results={results} searching={searching} />
        </div>
      ) : (
        <div
          ref={tree}
          className="sidebar-scroll tree"
          tabIndex={0}
          role="tree"
          aria-label={t('Library')}
          aria-activedescendant={selectedId ? `tree-${selectedId}` : undefined}
          onKeyDown={onKeyDown}
          onClick={(event) => event.target === event.currentTarget && selectItem(null)}
          onContextMenu={(event) => {
            if (event.target !== event.currentTarget) return
            selectItem(null)
            openContextMenu(event, [
              { label: t('New note'), icon: <FilePlus2 size={15} />, onSelect: () => void newNoteAndOpen(null) },
              { label: t('New note from template…'), icon: <LayoutTemplate size={15} />, onSelect: () => openTemplates(null) },
              { label: t('New folder'), icon: <FolderPlus size={15} />, onSelect: () => void createFolder(null) },
              { label: t('Import PDFs…'), icon: <FileUp size={15} />, onSelect: () => void importAndOpen(null) }
            ])
          }}
          onDragOver={handleDragOver}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSpot(null)
          }}
          onDrop={(event) => void handleDrop(event)}
        >
          <DropMarker container={tree} />
          {pinned.length > 0 && (
            <>
              <div className="sidebar-section">{t('Favourites')}</div>
              {pinned.map((item) => (
                <div
                  key={item.id}
                  className="tree-row fav-row"
                  data-flip={`fav:${item.id}`}
                  style={{ paddingInlineStart: 8 }}
                  title={item.name}
                  onClick={() => (item.kind === 'folder' ? (toggleExpanded(item.id, true), selectItem(item.id)) : openItem(item.id))}
                  onContextMenu={(event) => openContextMenu(event, itemMenu(item))}
                >
                  {kindIcon(item)}
                  <span className="name" dir="auto">
                    {item.name}
                  </span>
                </div>
              ))}
              <div className="sidebar-section">{t('All documents')}</div>
            </>
          )}
          {roots.map((item) => (
            <TreeRow key={item.id} item={item} depth={0} />
          ))}
          {loaded && roots.length === 0 && (
            <div className="empty-state" style={{ height: 'auto', padding: '36px 14px' }}>
              <p>{t('Your library is empty.')}</p>
              <p className="hint">{t('Create a folder or a note, or import a PDF book to begin. You decide how everything is organised.')}</p>
            </div>
          )}
        </div>
      )}

      <div className="sidebar-foot">
        <button className="btn ghost small" onClick={() => openDialog((close) => <TrashDialog onClose={close} />)}>
          <Trash2 size={14} /> {t('Trash')}{trashCount ? ` (${trashCount})` : ''}
        </button>
      </div>
    </>
  )
}

function highlightSnippet(snippet: string, start: number, end: number): ReactNode {
  return (
    <>
      {snippet.slice(0, start)}
      <mark>{snippet.slice(start, end)}</mark>
      {snippet.slice(end)}
    </>
  )
}

/** Up and down move through the results (and back up to the search box); Enter opens one. */
function onResultKey(event: React.KeyboardEvent<HTMLDivElement>): void {
  const entries = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('.search-result'))
  const at = entries.indexOf(event.target as HTMLElement)
  if (at < 0) return
  if (event.key === 'ArrowDown') entries[at + 1]?.focus()
  else if (event.key === 'ArrowUp') (entries[at - 1] ?? document.querySelector<HTMLElement>('.search-box input'))?.focus()
  else if (event.key === 'Enter' || event.key === ' ') entries[at].click()
  else return
  event.preventDefault()
}

function SearchResults({ query, results, searching }: { query: string; results: SearchResult[] | null; searching: boolean }): ReactNode {
  if (!results) return <div className="empty-state" style={{ height: 120 }}>{searching && <div className="spinner" />}</div>
  if (results.length === 0) {
    return (
      <div className="empty-state" style={{ height: 'auto', padding: '30px 14px' }}>
        <p>{t('No results for “{query}”.', { query })}</p>
        <p className="hint">{t('Search looks in folder names, note titles and text, PDF names and PDF text. Diacritics are ignored, so “hadith” also finds “ḥadīth”.')}</p>
      </div>
    )
  }
  return (
    <div className="search-results" onKeyDown={onResultKey}>
      {results.map((result) => (
        <div key={result.item.id} className="search-result" role="button" tabIndex={0} onClick={() => openItem(result.item.id, result.matches.length ? { nav: { find: query, page: result.matches[0].page } } : {})}>
          <div className="head">
            {kindIcon(result.item)}
            <span className="truncate" dir="auto">
              {result.item.name}
            </span>
            {result.totalMatches > 0 && <span className="hint" style={{ marginInlineStart: 'auto', flex: 'none' }}>{result.totalMatches}</span>}
          </div>
          <div className="path">{result.path.length ? result.path.join(' › ') : t('Library')}</div>
          {result.matches.map((match, index) => (
            <div
              key={index}
              className="snippet"
              dir="auto"
              onClick={(event) => {
                event.stopPropagation()
                openItem(result.item.id, { nav: { find: query, page: match.page } })
              }}
            >
              {match.page && <span className="page">{t('p. {page}', { page: match.page })}</span>}
              {highlightSnippet(match.snippet, match.start, match.end)}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
