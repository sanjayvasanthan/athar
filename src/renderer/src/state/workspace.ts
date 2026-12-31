import type { DockviewApi, IDockviewPanel } from 'dockview-react'
import { create } from 'zustand'
import { getItem, isLive, revealItem, toggleExpanded, useLibrary } from './library'
import { showLibrary } from './shell'
import { autosaveFor, type Autosave } from './autosave'
import { reportError, toast } from './ui'
import { confirmDialog } from '../components/ui'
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

/**
 * Whether any document is open. 'emptying' is the moment the last one is fading out: the Welcome screen's
 * background is already in place behind it then, so it never appears late or in a different place.
 */
export const useDockFill = create<{ fill: 'open' | 'emptying' | 'empty' }>(() => ({ fill: 'open' }))

export function setDockApi(api: DockviewApi | null): void {
  dock = api
  if (!api) return
  const update = (): void => useDockFill.setState({ fill: api.panels.length ? 'open' : 'empty' })
  api.onDidAddPanel(update)
  api.onDidRemovePanel((panel) => {
    // A closed document is no longer the chosen one in the library: the one now showing is, if there is one. A
    // folder or another file chosen there in the meantime stays chosen.
    const itemOf = (id?: string): string | null => (id?.startsWith(PANEL_PREFIX) ? id.slice(PANEL_PREFIX.length) : null)
    const closed = itemOf(panel.id)
    if (closed && !api.getPanel(panel.id) && useLibrary.getState().selectedId === closed) useLibrary.setState({ selectedId: itemOf(api.activePanel?.id) })
    // Closing several at once: the last ones may still be fading out.
    if (!api.panels.length || !allClosing(api)) update()
  })
  update()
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
    toast(t('That document no longer exists.'), 'error')
    return
  }
  if (!isLive(item)) {
    toast(t('“{name}” is in the Trash. Restore it to open it.', { name: item.name }), 'error')
    return
  }
  if (item.kind === 'folder') {
    showLibrary()
    toggleExpanded(item.id, true)
    revealItem(item.id)
    return
  }
  try {
    const id = panelIdFor(item.id)
    const existing = dock.getPanel(id)
    if (existing) {
      keepOpen(id)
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
    reportError(error, t('Could not open the document'))
  }
}

export function openTemplateEditor(templateId: string, name: string): void {
  if (!dock) return
  const id = TEMPLATE_PREFIX + templateId
  const existing = dock.getPanel(id)
  if (existing) {
    keepOpen(id)
    existing.api.setActive()
  } else dock.addPanel({ id, component: 'template', title: t('Template: {name}', { name: name }), params: { templateId } })
}

/** Tabs on their way out: they are still there while they fade, and can still be brought back. */
interface Closing {
  timer: ReturnType<typeof setTimeout>
  /** Everything in the document is on disk. */
  saved: boolean
  /** Show the tab and its document again. */
  restore: () => void
}
const closingPanels = new Map<string, Closing>()
const allClosing = (api: DockviewApi): boolean => api.panels.length > 0 && api.panels.every((panel) => closingPanels.has(panel.id))

/** The Autosave of the document in a tab. */
function autosaveOf(panelId: string): Autosave | undefined {
  if (!panelId.startsWith(PANEL_PREFIX)) return autosaveFor(panelId)
  const itemId = panelId.slice(PANEL_PREFIX.length)
  return autosaveFor(`note:${itemId}`) ?? autosaveFor(`pdf:${itemId}`)
}

/** Take the tab away for good. */
function finishClosing(id: string): void {
  const entry = closingPanels.get(id)
  if (!entry) return
  clearTimeout(entry.timer)
  closingPanels.delete(id)
  dock?.getPanel(id)?.api.close()
}

/** Bring back a tab that was on its way out (it was opened again, or it could not be saved). */
function keepOpen(id: string): void {
  const entry = closingPanels.get(id)
  if (!entry) return
  clearTimeout(entry.timer)
  closingPanels.delete(id)
  entry.restore()
  useDockFill.setState({ fill: 'open' })
}

/** The document has changes that cannot be written: closing it would lose them, so ask. */
async function askAboutUnsaved(panel: IDockviewPanel): Promise<void> {
  panel.api.setActive()
  const discard = await confirmDialog({
    title: t('“{name}” is not saved', { name: panel.title ?? '' }),
    message: t('Athar could not save the latest changes. Check that the disk is not full and that the data folder can be written to. If you close it now, those changes are lost.'),
    confirmLabel: t('Close without saving'),
    cancelLabel: t('Keep it open'),
    danger: true,
    cautious: true
  })
  if (!discard || !dock?.getPanel(panel.id)) return
  autosaveOf(panel.id)?.discard()
  closePanelSmoothly(panel)
}

/**
 * Close a tab smoothly: its tab narrows away (the tabs beside it slide over to fill the gap) while the
 * document fades out, and then it is closed. Only the document's opacity animates, never its size, because
 * documents are laid over their panes by measuring them. Anything not yet saved is saved meanwhile, and if that
 * does not work the tab comes back and the user is asked.
 */
export function closePanelSmoothly(panel: IDockviewPanel | null | undefined, options: { ask?: boolean } = {}): void {
  if (!panel || closingPanels.has(panel.id)) return
  const { id } = panel
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const selector = `[data-panel-id="${CSS.escape(id)}"]`
  const tab = document.querySelector(`.doc-tab${selector}`)?.closest<HTMLElement>('.dv-tab')
  const content = document.querySelector<HTMLElement>(`.dock-panel${selector}`)
  const autosave = autosaveOf(id)
  const pending = autosave?.isDirty() ? autosave : null
  if ((reduced || (!tab && !content)) && !pending) {
    panel.api.close()
    return
  }
  const entry: Closing = {
    saved: !pending,
    timer: setTimeout(() => {
      if (entry.saved) finishClosing(id)
      else faded = true
    }, reduced ? 0 : 190),
    restore: () => {
      tab?.classList.remove('tab-closing')
      if (tab) tab.style.maxWidth = ''
      content?.classList.remove('panel-closing')
    }
  }
  let faded = false
  closingPanels.set(id, entry)
  // Keys pressed from here on are not meant for the document that is going.
  if (content?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
  if (pending) {
    void pending.flush().then(() => {
      if (closingPanels.get(id) !== entry) return
      if (!pending.isDirty() || options.ask === false) {
        entry.saved = true
        if (faded) finishClosing(id)
        return
      }
      keepOpen(id)
      void askAboutUnsaved(panel)
    })
  }
  if (dock && allClosing(dock)) useDockFill.setState({ fill: 'emptying' })
  if (reduced) return
  if (tab) {
    tab.style.maxWidth = `${tab.offsetWidth}px`
    void tab.offsetWidth
    tab.classList.add('tab-closing')
  }
  // Only a document that is showing fades; a hidden one has nothing to see.
  if (content && content.offsetParent !== null) content.classList.add('panel-closing')
}

/** Close the tab being shown. Pressed again while one is still fading, it finishes that one and closes the next. */
export function closeActiveTab(): void {
  const active = dock?.activePanel
  const closing = active && closingPanels.get(active.id)
  if (closing?.saved) finishClosing(active!.id)
  else if (closing) {
    // It is still being saved, so it cannot go yet: the one next to it is meant.
    const { panels } = active!.group
    const at = panels.indexOf(active!)
    closePanelSmoothly([...panels.slice(at + 1), ...panels.slice(0, at).reverse()].find((panel) => !closingPanels.has(panel.id)))
    return
  }
  closePanelSmoothly(dock?.activePanel)
}

/** Close the tabs of items that are being deleted. */
export function closeItemPanels(itemIds: string[]): void {
  if (!dock) return
  for (const itemId of itemIds) closePanelSmoothly(dock.getPanel(panelIdFor(itemId)), { ask: false })
}

/** Move a tab into a pane of its own beside the others in its group (the active tab unless another is given). */
export function splitPanel(direction: SplitDirection, panel = dock?.activePanel): void {
  if (!panel) return
  if (panel.group.panels.length < 2) {
    toast(t('Open another document first, then split to view them side by side.'))
    return
  }
  panel.api.moveTo({ group: panel.group, position: direction === 'right' ? 'right' : 'bottom' })
}

// ───────────────────────── The open tabs, saved between sessions ─────────────────────────

let writeWorkspace: (() => Promise<void>) | null = null
export function setWorkspaceWriter(writer: (() => Promise<void>) | null): void {
  writeWorkspace = writer
}

export async function flushWorkspace(): Promise<void> {
  await writeWorkspace?.()
}
