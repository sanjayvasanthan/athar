import type { DockviewApi, IDockviewPanel } from 'dockview-react'
import { getItem, isLive, revealItem, useLibrary } from './library'
import { reportError, toast } from './ui'
import { t } from '../i18n'

/** A place inside a document to jump to after opening it. */
export interface NavTarget {
  /** 1-based PDF page. */
  page?: number
  /** Text to search for and highlight (notes and PDFs). */
  find?: string
  /** A quoted passage to flash on the target PDF page. */
  quote?: string
  /** A heading in a note to scroll to, by its text. */
  heading?: string
}

export type SplitDirection = 'right' | 'below'

let dock: DockviewApi | null = null

export const PANEL_PREFIX = 'doc:'
export const TEMPLATE_PREFIX = 'template:'
export const panelIdFor = (itemId: string): string => PANEL_PREFIX + itemId

export function setDockApi(api: DockviewApi | null): void {
  dock = api
}

export function getDockApi(): DockviewApi | null {
  return dock
}

// ───────────────────────── Navigation requests ─────────────────────────

const pendingNav = new Map<string, NavTarget>()
const navListeners = new Map<string, (target: NavTarget) => void>()

/** Called by a viewer when it is ready to receive jump requests. Returns an unsubscribe function. */
export function listenForNavigation(itemId: string, listener: (target: NavTarget) => void): () => void {
  navListeners.set(itemId, listener)
  const pending = pendingNav.get(itemId)
  if (pending) {
    pendingNav.delete(itemId)
    listener(pending)
  }
  return () => {
    if (navListeners.get(itemId) === listener) navListeners.delete(itemId)
  }
}

function requestNavigation(itemId: string, target: NavTarget): void {
  const listener = navListeners.get(itemId)
  if (listener) listener(target)
  else pendingNav.set(itemId, target)
}

// ───────────────────────── Opening documents ─────────────────────────

interface OpenOptions {
  nav?: NavTarget
  /** Open in a new split next to the active document. */
  split?: SplitDirection
  /** Prefer a different pane than the active one (used when following links). */
  beside?: boolean
}

export function openItem(itemId: string, options: OpenOptions = {}): void {
  const item = getItem(itemId)
  if (!dock || !item) {
    toast('That document no longer exists.', 'error')
    return
  }
  if (!isLive(item)) {
    toast(t('“{name}” is in the Trash. Restore it to open it.', { name: item.name }), 'error')
    return
  }
  if (item.kind === 'folder') {
    revealItem(item.id)
    return
  }
  try {
    const id = panelIdFor(item.id)
    const existing = dock.getPanel(id)
    if (existing) {
      existing.api.setActive()
    } else {
      const active = dock.activePanel
      let position: Parameters<DockviewApi['addPanel']>[0]['position']
      if (options.split && active) {
        position = { referencePanel: active.id, direction: options.split }
      } else if (options.beside && active) {
        const other = dock.groups.find((group) => group !== active.group)
        position = other ? { referenceGroup: other.id } : { referencePanel: active.id, direction: 'right' }
      }
      dock.addPanel({ id, component: item.kind, title: item.name, params: { itemId: item.id }, position })
    }
    if (options.nav) requestNavigation(item.id, options.nav)
    useLibrary.setState({ selectedId: item.id })
  } catch (error) {
    reportError(error, 'Could not open the document')
  }
}

export function openTemplateEditor(templateId: string, name: string): void {
  if (!dock) return
  const id = TEMPLATE_PREFIX + templateId
  const existing = dock.getPanel(id)
  if (existing) existing.api.setActive()
  else dock.addPanel({ id, component: 'template', title: t('Template: {name}', { name: name }), params: { templateId } })
}

const closingPanels = new Set<string>()

/**
 * Close a tab smoothly: its tab narrows away (the tabs beside it slide over to fill the gap) while the
 * document fades out, and then it is closed. Only the document's opacity animates, never its size, because
 * documents are laid over their panes by measuring them.
 */
export function closePanelSmoothly(panel: IDockviewPanel | null | undefined): void {
  if (!panel || closingPanels.has(panel.id)) return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const selector = `[data-panel-id="${CSS.escape(panel.id)}"]`
  const tab = document.querySelector(`.doc-tab${selector}`)?.closest<HTMLElement>('.dv-tab')
  const content = document.querySelector<HTMLElement>(`.dock-panel${selector}`)
  if (reduced || (!tab && !content)) {
    panel.api.close()
    return
  }
  closingPanels.add(panel.id)
  if (tab) {
    tab.style.maxWidth = `${tab.offsetWidth}px`
    void tab.offsetWidth
    tab.classList.add('tab-closing')
  }
  // Only a document that is showing fades; a hidden one has nothing to see.
  if (content && content.offsetParent !== null) content.classList.add('panel-closing')
  setTimeout(() => {
    closingPanels.delete(panel.id)
    if (dock?.getPanel(panel.id)) panel.api.close()
  }, 190)
}

export function closeItemPanels(itemIds: string[]): void {
  if (!dock) return
  for (const itemId of itemIds) dock.getPanel(panelIdFor(itemId))?.api.close()
}

export function splitActive(direction: SplitDirection): void {
  if (!dock?.activePanel) return
  const panel = dock.activePanel
  if (panel.group.panels.length < 2) {
    toast('Open another document first, then split to view them side by side.')
    return
  }
  panel.api.moveTo({ group: panel.group, position: direction === 'right' ? 'right' : 'bottom' })
}

// ───────────────────────── Open document sessions ─────────────────────────

interface DocSession {
  flush: () => Promise<void>
}

const sessions = new Map<string, DocSession>()

export function registerSession(key: string, session: DocSession): () => void {
  sessions.set(key, session)
  return () => {
    if (sessions.get(key) === session) sessions.delete(key)
  }
}

/** Write every pending change in every open document to disk. */
export async function flushAllSessions(): Promise<void> {
  await Promise.allSettled([...sessions.values()].map((session) => session.flush()))
}

export async function flushSession(key: string): Promise<void> {
  await sessions.get(key)?.flush()
}
