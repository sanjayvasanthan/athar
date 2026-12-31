import type { ReactNode } from 'react'
import { create } from 'zustand'

export interface Toast {
  id: number
  kind: 'info' | 'success' | 'error'
  message: string
  action?: { label: string; run: () => void }
  /** Fading out before it is removed. */
  leaving?: boolean
}

export type MenuEntry =
  | {
      label: string
      icon?: ReactNode
      shortcut?: string
      danger?: boolean
      disabled?: boolean
      checked?: boolean
      onSelect: () => void
      /** Shown right-to-left and in Arabic type (honorific menus). */
      arabic?: boolean
    }
  | { label: string; icon?: ReactNode; disabled?: boolean; submenu: MenuEntry[] }
  | { separator: true }
  | { heading: string }

interface DialogEntry {
  id: number
  render: (close: () => void) => ReactNode
}

interface UIState {
  toasts: Toast[]
  dialogs: DialogEntry[]
  contextMenu: { x: number; y: number; items: MenuEntry[] } | null
}

export const useUI = create<UIState>(() => ({ toasts: [], dialogs: [], contextMenu: null }))

let nextId = 1

export function toast(message: string, kind: Toast['kind'] = 'info', action?: Toast['action']): void {
  const id = nextId++
  useUI.setState((state) => ({ toasts: [...state.toasts, { id, kind, message, action }] }))
  setTimeout(() => dismissToast(id), kind === 'error' ? 9000 : action ? 7000 : 3800)
}

/** A toast fades and slips away before it is removed, rather than vanishing. */
export function dismissToast(id: number): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const remove = (): void => useUI.setState((state) => ({ toasts: state.toasts.filter((entry) => entry.id !== id) }))
  if (reduced) return remove()
  useUI.setState((state) => ({ toasts: state.toasts.map((entry) => (entry.id === id ? { ...entry, leaving: true } : entry)) }))
  setTimeout(remove, 220)
}

/** What went wrong, without the wrapping Electron puts round errors from the main process. */
export function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

/** Show an error from a failed operation in a consistent way. */
export function reportError(error: unknown, context?: string): void {
  const message = errorMessage(error)
  console.error(context ?? 'Error', error)
  toast(context ? `${context}: ${message}` : message, 'error')
}

export function openDialog(render: (close: () => void) => ReactNode): () => void {
  const id = nextId++
  const close = (): void => useUI.setState((state) => ({ dialogs: state.dialogs.filter((entry) => entry.id !== id) }))
  useUI.setState((state) => ({ dialogs: [...state.dialogs, { id, render }] }))
  return close
}

export function openContextMenu(event: { clientX: number; clientY: number; preventDefault(): void }, items: MenuEntry[]): void {
  event.preventDefault()
  useUI.setState({ contextMenu: { x: event.clientX, y: event.clientY, items } })
}

export function closeContextMenu(): void {
  useUI.setState({ contextMenu: null })
}
