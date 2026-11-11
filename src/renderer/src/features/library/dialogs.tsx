import type { LibraryItem } from '@shared/types'
import { ChevronDown, ChevronRight, Folder, Library, RotateCcw, Trash2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Dialog, confirmDialog } from '../../components/ui'
import { childrenOf, deletePermanently, emptyTrash, folderPath, moveItems, restoreItems, useLibrary } from '../../state/library'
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
      title={`Move “${item.name}”`}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={chosen === item.parentId} onClick={submit}>
            Move here
          </button>
        </>
      }
    >
      <div className="link-list" style={{ height: 300, marginTop: 0 }}>
        <div className={`tree-row ${chosen === null ? 'selected' : ''}`} style={{ paddingLeft: 8 }} onClick={() => setChosen(null)}>
          <Library size={15} className="kind folder" />
          <span className="name">Library (top level)</span>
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
      title="Trash"
      size="wide"
      onClose={onClose}
      footer={
        <>
          <button
            className="btn danger left"
            disabled={!trashed.length}
            onClick={async () => {
              if (await confirmDialog({ title: 'Empty the Trash?', message: `${trashed.length} item${trashed.length === 1 ? '' : 's'} and everything inside will be deleted permanently. This cannot be undone.`, confirmLabel: 'Delete permanently', danger: true })) {
                await emptyTrash()
              }
            }}
          >
            Empty Trash
          </button>
          <button className="btn primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      {trashed.length === 0 ? (
        <div className="empty-state" style={{ height: 160 }}>
          <p>The Trash is empty.</p>
          <p className="hint">Deleted folders, notes and PDFs are kept here until you remove them permanently.</p>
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
                  {path.length ? path.join(' › ') : 'Library'}
                  {inside ? ` · contains ${inside} item${inside === 1 ? '' : 's'}` : ''} · deleted {new Date(item.deletedAt ?? 0).toLocaleDateString()}
                </div>
              </div>
              <button className="btn small" onClick={() => void restoreItems([item.id])}>
                <RotateCcw size={13} /> Restore
              </button>
              <button
                className="icon-btn"
                title="Delete permanently"
                onClick={async () => {
                  if (await confirmDialog({ title: 'Delete permanently?', message: `“${item.name}”${inside ? ` and the ${inside} item${inside === 1 ? '' : 's'} inside it` : ''} will be deleted permanently. This cannot be undone.`, confirmLabel: 'Delete permanently', danger: true })) {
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
