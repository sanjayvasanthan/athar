import type { LibraryItem } from '@shared/types'
import { useLayoutEffect, useRef, type DragEvent, type ReactNode, type RefObject } from 'react'
import { create } from 'zustand'
import { childrenOf, toggleExpanded, useLibrary } from '../../state/library'

/**
 * Arranging the library by dragging. While an item is dragged over the tree, the
 * spot it would land on is shown by a glowing marker that glides between rows
 * (or, over the middle of a folder, by tinting that folder). After the drop the
 * rows slide to their new places instead of jumping.
 */
export const DRAG_TYPE = 'application/x-athar-item'

export type DropZone = 'before' | 'after' | 'inside' | 'end'
export interface DropSpot {
  /** The row under the pointer, or null for the empty space below the last row. */
  id: string | null
  zone: DropZone
}

interface TreeDragState {
  dragId: string | null
  spot: DropSpot | null
}

export const useTreeDrag = create<TreeDragState>(() => ({ dragId: null, spot: null }))

const sameSpot = (a: DropSpot | null, b: DropSpot | null): boolean => a?.id === b?.id && a?.zone === b?.zone

export function setSpot(spot: DropSpot | null): void {
  if (!sameSpot(useTreeDrag.getState().spot, spot)) useTreeDrag.setState({ spot })
  armAutoExpand(spot)
}

export function endTreeDrag(): void {
  useTreeDrag.setState({ dragId: null, spot: null })
  armAutoExpand(null)
}

// A collapsed folder held under the pointer for a moment opens, so items can be dropped deeper in.
let expandTimer: number | undefined
let expandFor: string | null = null
function armAutoExpand(spot: DropSpot | null): void {
  const id = spot?.zone === 'inside' ? spot.id : null
  if (id === expandFor) return
  window.clearTimeout(expandTimer)
  expandFor = id
  if (id && !useLibrary.getState().expanded.has(id)) expandTimer = window.setTimeout(() => toggleExpanded(id, true), 650)
}

/** Which part of a row the pointer is over: folders take drops in their middle, anything takes them above or below. */
export function zoneFor(event: DragEvent, row: HTMLElement, item: LibraryItem): DropZone {
  const rect = row.getBoundingClientRect()
  const y = (event.clientY - rect.top) / rect.height
  if (item.kind === 'folder') return y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside'
  return y < 0.5 ? 'before' : 'after'
}

/** Where a drop lands: the folder (null = top level) and the item it goes in front of (null = at the end). */
export function resolveSpot(spot: DropSpot): { parentId: string | null; beforeId: string | null } {
  const { byId, items, expanded } = useLibrary.getState()
  const item = spot.id ? byId.get(spot.id) : undefined
  if (!item || spot.zone === 'end') return { parentId: null, beforeId: null }
  if (spot.zone === 'inside') return { parentId: item.id, beforeId: null }
  if (spot.zone === 'before') return { parentId: item.parentId, beforeId: item.id }
  // Just below an open folder is the top of that folder.
  if (item.kind === 'folder' && expanded.has(item.id)) return { parentId: item.id, beforeId: childrenOf(item.id, items)[0]?.id ?? null }
  const siblings = childrenOf(item.parentId, items)
  return { parentId: item.parentId, beforeId: siblings[siblings.indexOf(item) + 1]?.id ?? null }
}

/** A folder cannot go inside itself or one of its own subfolders. */
export function canDropInto(dragId: string, parentId: string | null): boolean {
  const { byId } = useLibrary.getState()
  let current = parentId ? byId.get(parentId) : undefined
  while (current) {
    if (current.id === dragId) return false
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return true
}

/** The picture that follows the pointer: the item's icon and name on a small tinted card. */
export function setDragGhost(event: DragEvent, row: HTMLElement, item: LibraryItem): void {
  const ghost = document.createElement('div')
  ghost.className = 'drag-ghost'
  const icon = row.querySelector('svg.kind')
  if (icon) ghost.append(icon.cloneNode(true))
  const name = document.createElement('span')
  name.textContent = item.name
  name.dir = 'auto'
  ghost.append(name)
  document.body.append(ghost)
  event.dataTransfer.setDragImage(ghost, 16, 15)
  requestAnimationFrame(() => ghost.remove())
}

/** The marker showing where a dragged item will land. It glides from one gap to the next. */
export function DropMarker({ container }: { container: RefObject<HTMLElement> }): ReactNode {
  const spot = useTreeDrag((state) => state.spot)
  const expanded = useLibrary((state) => state.expanded)
  const marker = useRef<HTMLDivElement>(null)
  const shown = useRef(false)

  useLayoutEffect(() => {
    const element = marker.current
    const root = container.current
    if (!element || !root) return
    let top: number | null = null
    let indent = 0
    if (spot && spot.zone !== 'inside') {
      const rows = [...root.querySelectorAll<HTMLElement>('.tree-row[data-tree-id]')]
      if (spot.zone === 'end') {
        const last = rows.filter((row) => row.dataset.depth === '0').pop()
        const bottom = rows[rows.length - 1]
        if (last && bottom) {
          top = bottom.offsetTop + bottom.offsetHeight
          indent = parseFloat(last.style.paddingInlineStart) || 0
        }
      } else {
        const row = rows.find((candidate) => candidate.dataset.treeId === spot.id)
        if (row) {
          // Below an open folder the item goes inside it, so the marker is indented one level.
          const intoFolder = spot.zone === 'after' && row.dataset.kind === 'folder' && expanded.has(spot.id ?? '')
          top = spot.zone === 'before' ? row.offsetTop : row.offsetTop + row.offsetHeight
          indent = (parseFloat(row.style.paddingInlineStart) || 0) + (intoFolder ? 15 : 0)
        }
      }
    }
    if (top === null) {
      element.classList.remove('on')
      shown.current = false
      return
    }
    // The first time it appears it is placed without gliding there from wherever it was last.
    if (!shown.current) element.style.transition = 'none'
    element.style.transform = `translateY(${top - 1}px)`
    element.style.insetInlineStart = `${indent + 22}px`
    element.classList.add('on')
    if (!shown.current) {
      void element.offsetWidth
      element.style.transition = ''
    }
    shown.current = true
  }, [spot, expanded, container])

  return <div ref={marker} className="drop-marker" aria-hidden />
}

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Rows that change place glide there (after a drop, a new item, or a folder opening or closing above them), and
 * rows that appear fade in. Runs after every render of the tree.
 */
export function useTreeMotion(container: RefObject<HTMLElement>): void {
  const tops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const root = container.current
    if (!root) return
    const previous = tops.current
    const next = new Map<string, number>()
    const animate = previous.size > 0 && !reducedMotion()
    for (const row of root.querySelectorAll<HTMLElement>('[data-flip]')) {
      const key = row.dataset.flip!
      const top = row.offsetTop
      next.set(key, top)
      if (!animate) continue
      const before = previous.get(key)
      if (before === undefined) {
        row.animate([{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
      } else if (before !== top && Math.abs(before - top) < 2000) {
        row.animate([{ transform: `translateY(${before - top}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
      }
    }
    tops.current = next
  })
}
