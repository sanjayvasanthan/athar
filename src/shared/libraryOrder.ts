import type { LibraryItem, SortOrder } from './types'

/**
 * The library is kept in the order the user arranges it by dragging. Each item
 * stores its place among the items in the same folder; anything without one
 * (made before Athar 1.4) is placed after them by `legacyCompare`.
 */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

export const compareNames = (a: Pick<LibraryItem, 'name'>, b: Pick<LibraryItem, 'name'>): number => collator.compare(a.name, b.name)

/** How older versions sorted the library (folders first, then the chosen sort), used once to keep it looking the same. */
export function legacyCompare(order: SortOrder): (a: LibraryItem, b: LibraryItem) => number {
  const direction = order.dir === 'desc' ? -1 : 1
  return (a, b) => {
    if ((a.kind === 'folder') !== (b.kind === 'folder')) return a.kind === 'folder' ? -1 : 1
    const primary = order.key === 'name' || !(order.key in a) ? compareNames(a, b) : a[order.key] - b[order.key]
    return (primary || compareNames(a, b)) * direction
  }
}

export function compareLibraryOrder(a: LibraryItem, b: LibraryItem): number {
  return (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || legacyCompare({ key: 'name', dir: 'asc' })(a, b)
}
