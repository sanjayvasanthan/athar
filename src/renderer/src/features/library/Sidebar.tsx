import type { LibraryItem, SearchResult, SortKey } from '@shared/types'
import {
  ArrowUpDown,
  BookOpen,
  ChevronDown,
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
import { Dropdown, MenuList } from '../../components/ui'
import {
  childrenOf,
  createFolder,
  createNote,
  duplicateItem,
  importPdfs,
  isLive,
  moveItems,
  renameItem,
  selectItem,
  setPinned,
  sortItems,
  startRenaming,
  targetFolderId,
  toggleExpanded,
  trashItems,
  useLibrary
} from '../../state/library'
import { updateSettings, useSettings } from '../../state/settings'
import { openContextMenu, openDialog, reportError, type MenuEntry } from '../../state/ui'
import { closeItemPanels, openItem } from '../../state/workspace'
import { copyLink } from '../links/links'
import { queuePdfIndexing } from '../pdf/indexer'
import { MoveDialog, TrashDialog } from './dialogs'
import { TemplatesDialog } from '../templates/TemplatesDialog'
import { t } from '../../i18n'

const DRAG_TYPE = 'application/x-athar-item'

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
  startRenaming(note.id)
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

async function handleDrop(event: DragEvent, parentId: string | null): Promise<void> {
  event.preventDefault()
  event.stopPropagation()
  const id = event.dataTransfer.getData(DRAG_TYPE)
  if (id) {
    if (id !== parentId) await moveItems([id], parentId)
    return
  }
  if (event.dataTransfer.files.length) {
    const paths = droppedPdfPaths(event)
    if (paths.length) await importAndOpen(parentId, paths)
    else reportError(new Error('Only PDF files can be imported.'))
  }
}

interface RowProps {
  item: LibraryItem
  depth: number
}

function TreeRow({ item, depth }: RowProps): ReactNode {
  const expanded = useLibrary((state) => state.expanded.has(item.id))
  const selected = useLibrary((state) => state.selectedId === item.id)
  const renaming = useLibrary((state) => state.renamingId === item.id)
  const items = useLibrary((state) => state.items)
  const sort = useSettings((state) => state.settings.sort)
  const [dropTarget, setDropTarget] = useState(false)
  const isFolder = item.kind === 'folder'
  const children = useMemo(() => (isFolder && expanded ? childrenOf(item.id, items, sort) : []), [isFolder, expanded, item.id, items, sort])

  const activate = (): void => {
    selectItem(item.id)
    if (isFolder) toggleExpanded(item.id)
    else openItem(item.id)
  }

  return (
    <>
      <div
        className={`tree-row ${selected ? 'selected' : ''} ${dropTarget ? 'drop-target' : ''}`}
        style={{ paddingLeft: 4 + depth * 15 }}
        title={item.name}
        draggable={!renaming}
        onClick={activate}
        onContextMenu={(event) => {
          selectItem(item.id)
          openContextMenu(event, itemMenu(item))
        }}
        onDragStart={(event) => {
          event.dataTransfer.setData(DRAG_TYPE, item.id)
          event.dataTransfer.effectAllowed = 'move'
        }}
        onDragOver={(event) => {
          if (!isFolder) return
          event.preventDefault()
          event.stopPropagation()
          setDropTarget(true)
        }}
        onDragLeave={() => setDropTarget(false)}
        onDrop={(event) => {
          setDropTarget(false)
          if (isFolder) void handleDrop(event, item.id)
        }}
      >
        <span className="chevron">{isFolder ? expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} /> : null}</span>
        {kindIcon(item, expanded)}
        {renaming ? (
          <RenameInput item={item} />
        ) : (
          <span className="name" dir="auto">
            {item.name}
          </span>
        )}
        {item.pinned && !renaming && <Star size={12} className="pin" fill="currentColor" />}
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
            <div className="tree-empty" style={{ paddingLeft: 27 + (depth + 1) * 15 }}>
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
      ref={ref}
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

const SORT_LABELS: Record<SortKey, string> = { name: 'Name', createdAt: 'Date created', updatedAt: 'Date modified' }

export function Sidebar({ searchQuery, results, searching }: { searchQuery: string; results: SearchResult[] | null; searching: boolean }): ReactNode {
  const items = useLibrary((state) => state.items)
  const byId = useLibrary((state) => state.byId)
  const loaded = useLibrary((state) => state.loaded)
  const sort = useSettings((state) => state.settings.sort)
  const [rootDrop, setRootDrop] = useState(false)

  const roots = useMemo(() => childrenOf(null, items, sort), [items, sort])
  const pinned = useMemo(() => sortItems(items.filter((item) => item.pinned && isLive(item, byId)), { key: 'name', dir: 'asc' }), [items, byId])
  const trashCount = useMemo(() => items.filter((item) => item.deletedAt !== null).length, [items])

  const sortMenu: MenuEntry[] = [
    { heading: t('Sort by') },
    ...(Object.keys(SORT_LABELS) as SortKey[]).map((key) => ({ label: SORT_LABELS[key], checked: sort.key === key, onSelect: () => updateSettings({ sort: { ...sort, key } }) })),
    { separator: true },
    { label: t('Ascending'), checked: sort.dir === 'asc', onSelect: () => updateSettings({ sort: { ...sort, dir: 'asc' } }) },
    { label: t('Descending'), checked: sort.dir === 'desc', onSelect: () => updateSettings({ sort: { ...sort, dir: 'desc' } }) }
  ]

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement) return
    const { selectedId } = useLibrary.getState()
    const selected = selectedId ? byId.get(selectedId) : undefined
    if (!selected) return
    if (event.key === 'F2') startRenaming(selected.id)
    else if (event.key === 'Delete') void trashWithPanels(selected)
    else if (event.key === 'Enter') selected.kind === 'folder' ? toggleExpanded(selected.id) : openItem(selected.id)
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
        <Dropdown
          align="end"
          trigger={({ onClick }) => (
            <button className="icon-btn" title={t('Sort')} onClick={onClick}>
              <ArrowUpDown size={15} />
            </button>
          )}
        >
          {(close) => <MenuList items={sortMenu} onDone={close} />}
        </Dropdown>
      </div>

      {searchingNow ? (
        <div className="sidebar-scroll">
          <SearchResults query={searchQuery} results={results} searching={searching} />
        </div>
      ) : (
        <div
          className={`sidebar-scroll ${rootDrop ? 'drop-root' : ''}`}
          tabIndex={0}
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
          onDragOver={(event) => {
            event.preventDefault()
            setRootDrop(true)
          }}
          onDragLeave={(event) => event.target === event.currentTarget && setRootDrop(false)}
          onDrop={(event) => {
            setRootDrop(false)
            void handleDrop(event, null)
          }}
        >
          {pinned.length > 0 && (
            <>
              <div className="sidebar-section">{t('Favourites')}</div>
              {pinned.map((item) => (
                <div
                  key={item.id}
                  className="tree-row"
                  style={{ paddingLeft: 8 }}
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

function SearchResults({ query, results, searching }: { query: string; results: SearchResult[] | null; searching: boolean }): ReactNode {
  if (!results) return <div className="empty-state" style={{ height: 120 }}>{searching && <div className="spinner" />}</div>
  if (results.length === 0) {
    return (
      <div className="empty-state" style={{ height: 'auto', padding: '30px 14px' }}>
        <p>{t('No results for “')}{query}”.</p>
        <p className="hint">{t('Search looks in folder names, note titles and text, PDF names and PDF text. Diacritics are ignored, so “hadith” also finds “ḥadīth”.')}</p>
      </div>
    )
  }
  return (
    <div className="search-results">
      {results.map((result) => (
        <div key={result.item.id} className="search-result" onClick={() => openItem(result.item.id, result.matches.length ? { nav: { find: query, page: result.matches[0].page } } : {})}>
          <div className="head">
            {kindIcon(result.item)}
            <span className="truncate" dir="auto">
              {result.item.name}
            </span>
            {result.totalMatches > 0 && <span className="hint" style={{ marginLeft: 'auto', flex: 'none' }}>{result.totalMatches}</span>}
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
              {match.page && <span className="page">p. {match.page}</span>}
              {highlightSnippet(match.snippet, match.start, match.end)}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
