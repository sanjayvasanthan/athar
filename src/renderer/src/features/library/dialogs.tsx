import type { LibraryItem } from '@shared/types'
import { normalize } from '@shared/text'
import { ChevronDown, ChevronRight, Folder, Library, RotateCcw, Search, Trash2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Dialog, confirmDialog } from '../../components/ui'
import { useT, t } from '../../i18n'
import { childrenOf, deletePermanently, emptyTrash, folderPath, isLive, makeCopy, moveItems, restoreItems, useLibrary } from '../../state/library'
import { openItem } from '../../state/workspace'
import { kindIcon } from './Sidebar'

// ───────────────────────── Move to… ─────────────────────────

function FolderNode({ folder, depth, items, blocked, chosen, onChoose }: { folder: LibraryItem; depth: number; items: LibraryItem[]; blocked: Set<string>; chosen: string | null; onChoose: (id: string) => void }): ReactNode {
  const [open, setOpen] = useState(depth < 1)
  const children = useMemo(() => childrenOf(folder.id, items, { key: 'name', dir: 'asc' }).filter((item) => item.kind === 'folder' && !blocked.has(item.id)), [folder.id, items, blocked])
  return (
    <>
      <div className={`tree-row ${chosen === folder.id ? 'selected' : ''}`} style={{ paddingLeft: 4 + depth * 15 }} onClick={() => onChoose(folder.id)}>
        <span
          className="chevron"
          onClick={(event) => {
            event.stopPropagation()
            setOpen(!open)
          }}
        >
          {children.length ? open ? <ChevronDown size={13} /> : <ChevronRight size={13} /> : null}
        </span>
        <Folder size={15} className="kind folder" />
        <span className="name" dir="auto">
          {folder.name}
        </span>
      </div>
      {open && children.map((child) => <FolderNode key={child.id} folder={child} depth={depth + 1} items={items} blocked={blocked} chosen={chosen} onChoose={onChoose} />)}
    </>
  )
}

export function MoveDialog({ item, onClose }: { item: LibraryItem; onClose: () => void }): ReactNode {
  const items = useLibrary((state) => state.items)
  const [chosen, setChosen] = useState<string | null>(item.parentId)
  // A folder cannot be moved into itself or anything inside it.
  const blocked = useMemo(() => {
    const ids = new Set<string>()
    if (item.kind !== 'folder') return ids
    ids.add(item.id)
    let grew = true
    while (grew) {
      grew = false
      for (const candidate of items) {
        if (candidate.kind === 'folder' && candidate.parentId && ids.has(candidate.parentId) && !ids.has(candidate.id)) {
          ids.add(candidate.id)
          grew = true
        }
      }
    }
    return ids
  }, [item, items])
  const roots = childrenOf(null, items, { key: 'name', dir: 'asc' }).filter((candidate) => candidate.kind === 'folder' && !blocked.has(candidate.id))
  const submit = (): void => {
    if (chosen !== item.parentId) void moveItems([item.id], chosen)
    onClose()
  }
  return (
    <Dialog
      title={t('Move “{name}”', { name: item.name })}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" disabled={chosen === item.parentId} onClick={submit}>
            {t('Move here')}
          </button>
        </>
      }
    >
      <div className="link-list" style={{ height: 300, marginTop: 0 }}>
        <div className={`tree-row ${chosen === null ? 'selected' : ''}`} style={{ paddingLeft: 8 }} onClick={() => setChosen(null)}>
          <Library size={15} className="kind folder" />
          <span className="name">{t('Library (top level)')}</span>
        </div>
        {roots.map((folder) => (
          <FolderNode key={folder.id} folder={folder} depth={1} items={items} blocked={blocked} chosen={chosen} onChoose={setChosen} />
        ))}
      </div>
    </Dialog>
  )
}

// ───────────────────────── Trash ─────────────────────────

export function TrashDialog({ onClose }: { onClose: () => void }): ReactNode {
  const items = useLibrary((state) => state.items)
  const byId = useLibrary((state) => state.byId)
  const trashed = useMemo(() => items.filter((item) => item.deletedAt !== null).sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0)), [items])
  const countInside = (folder: LibraryItem): number => {
    let count = 0
    const walk = (id: string): void => {
      for (const item of items) {
        if (item.parentId === id) {
          count++
          if (item.kind === 'folder') walk(item.id)
        }
      }
    }
    walk(folder.id)
    return count
  }
  return (
    <Dialog
      title={t('Trash')}
      size="wide"
      onClose={onClose}
      footer={
        <>
          <button
            className="btn danger left"
            disabled={!trashed.length}
            onClick={async () => {
              if (await confirmDialog({ title: t('Empty the Trash?'), message: t('{count} item{value} and everything inside will be deleted permanently. This cannot be undone.', { count: trashed.length, value: trashed.length === 1 ? '' : 's' }), confirmLabel: t('Delete permanently'), danger: true })) {
                await emptyTrash()
              }
            }}
          >
            {t('Empty Trash')}
          </button>
          <button className="btn primary" onClick={onClose}>
            {t('Done')}
          </button>
        </>
      }
    >
      {trashed.length === 0 ? (
        <div className="empty-state" style={{ height: 160 }}>
          <p>{t('The Trash is empty.')}</p>
          <p className="hint">{t('Deleted folders, notes and PDFs are kept here until you remove them permanently.')}</p>
        </div>
      ) : (
        trashed.map((item) => {
          const inside = item.kind === 'folder' ? countInside(item) : 0
          const path = folderPath(item, byId)
          return (
            <div key={item.id} className="trash-row">
              {kindIcon(item)}
              <div className="grow">
                <div className="truncate" dir="auto">
                  {item.name}
                </div>
                <div className="hint truncate">
                  {path.length ? path.join(' › ') : t('Library')}
                  {inside ? t(' · contains {inside} item{value}', { inside: inside, value: inside === 1 ? '' : 's' }) : ''} {t('· deleted')} {new Date(item.deletedAt ?? 0).toLocaleDateString()}
                </div>
              </div>
              <button className="btn small" onClick={() => void restoreItems([item.id])}>
                <RotateCcw size={13} /> {t('Restore')}
              </button>
              <button
                className="icon-btn"
                title={t('Delete permanently')}
                onClick={async () => {
                  if (await confirmDialog({ title: t('Delete permanently?'), message: t('“{name}”{value} will be deleted permanently. This cannot be undone.', { name: item.name, value: inside ? ` and the ${inside} item${inside === 1 ? '' : 's'} inside it` : '' }), confirmLabel: t('Delete permanently'), danger: true })) {
                    await deletePermanently([item.id])
                  }
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          )
        })
      )}
    </Dialog>
  )
}

// ───────────────────────── Make a copy ─────────────────────────

/** A folder tree to choose a destination from (the library's top level included). */
function FolderPicker({ chosen, onChoose, blocked = new Set<string>() }: { chosen: string | null; onChoose: (id: string | null) => void; blocked?: Set<string> }): ReactNode {
  const t = useT()
  const items = useLibrary((state) => state.items)
  const roots = childrenOf(null, items, { key: 'name', dir: 'asc' }).filter((candidate) => candidate.kind === 'folder' && !blocked.has(candidate.id))
  return (
    <div className="link-list" style={{ height: 220, marginTop: 0 }}>
      <div className={`tree-row ${chosen === null ? 'selected' : ''}`} style={{ paddingLeft: 8 }} onClick={() => onChoose(null)}>
        <Library size={15} className="kind folder" />
        <span className="name">{t('Library (top level)')}</span>
      </div>
      {roots.map((folder) => (
        <FolderNode key={folder.id} folder={folder} depth={1} items={items} blocked={blocked} chosen={chosen} onChoose={(id) => onChoose(id)} />
      ))}
    </div>
  )
}

/** Google Docs' "Make a copy": choose a name and a folder; notes, PDFs and whole folders can be copied. */
export function MakeCopyDialog({ item, onClose }: { item: LibraryItem; onClose: () => void }): ReactNode {
  const t = useT()
  const [name, setName] = useState(t('Copy of {name}', { name: item.name }))
  const [parentId, setParentId] = useState<string | null>(item.parentId)
  const [includeComments, setIncludeComments] = useState(true)
  const [includeAnnotations, setIncludeAnnotations] = useState(true)
  const [busy, setBusy] = useState(false)
  const submit = async (): Promise<void> => {
    if (!name.trim() || busy) return
    setBusy(true)
    const copy = await makeCopy(item.id, { name: name.trim(), parentId, includeComments, includeAnnotations })
    setBusy(false)
    if (!copy) return
    onClose()
    if (copy.kind !== 'folder') openItem(copy.id)
  }
  return (
    <Dialog
      title={item.kind === 'folder' ? t('Copy folder') : t('Make a copy')}
      size="wide"
      onClose={onClose}
      onSubmit={() => void submit()}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" disabled={!name.trim() || busy} onClick={() => void submit()}>
            {busy ? t('Copying…') : t('Make a copy')}
          </button>
        </>
      }
    >
      <label className="form-label">{t('Name')}</label>
      <input className="field" style={{ width: '100%', marginBottom: 12 }} dir="auto" value={name} onChange={(event) => setName(event.target.value)} />
      <label className="form-label">{t('Folder')}</label>
      <FolderPicker chosen={parentId} onChoose={setParentId} blocked={item.kind === 'folder' ? new Set([item.id]) : undefined} />
      {(item.kind === 'note' || item.kind === 'folder') && (
        <label className="row" style={{ marginTop: 12 }}>
          <input type="checkbox" checked={includeComments} onChange={(event) => setIncludeComments(event.target.checked)} />
          {t('Copy comments')}
        </label>
      )}
      {(item.kind === 'pdf' || item.kind === 'folder') && (
        <label className="row" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={includeAnnotations} onChange={(event) => setIncludeAnnotations(event.target.checked)} />
          {t('Copy PDF highlights, drawings and bookmarks')}
        </label>
      )}
      {item.kind === 'folder' && <p className="hint">{t('Everything inside the folder is copied too.')}</p>}
    </Dialog>
  )
}

// ───────────────────────── Open (File → Open) ─────────────────────────

export function QuickOpenDialog({ onClose }: { onClose: () => void }): ReactNode {
  const t = useT()
  const items = useLibrary((state) => state.items)
  const byId = useLibrary((state) => state.byId)
  const [query, setQuery] = useState('')
  const list = useMemo(() => {
    const needle = normalize(query)
    return items
      .filter((entry) => entry.kind !== 'folder' && isLive(entry, byId) && (!needle || normalize(entry.name).includes(needle)))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 100)
  }, [items, byId, query])
  const open = (id: string): void => {
    onClose()
    openItem(id)
  }
  return (
    <Dialog title={t('Open a note or book')} size="wide" onClose={onClose} onSubmit={() => list[0] && open(list[0].id)}>
      <span className="search-inline" style={{ display: 'flex' }}>
        <Search size={14} />
        <input className="field" style={{ flex: 1 }} dir="auto" placeholder={t('Search your library')} value={query} onChange={(event) => setQuery(event.target.value)} data-autofocus />
      </span>
      <div className="link-list" style={{ height: 320 }}>
        {list.map((entry) => (
          <button key={entry.id} className="menu-item" onClick={() => open(entry.id)}>
            {kindIcon(entry)}
            <span className="truncate" dir="auto">
              {entry.name}
            </span>
            <span className="shortcut truncate" style={{ maxWidth: 240 }}>
              {folderPath(entry, byId).join(' › ') || t('Library')}
            </span>
          </button>
        ))}
        {!list.length && <p className="hint" style={{ padding: 12 }}>{t('Nothing matches.')}</p>}
      </div>
    </Dialog>
  )
}
