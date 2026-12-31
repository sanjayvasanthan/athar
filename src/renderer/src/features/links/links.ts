import { getItem } from '../../state/library'
import { toast } from '../../state/ui'
import { openItem, type NavTarget } from '../../state/workspace'
import { t } from '../../i18n'

/**
 * Internal links use the form
 *
 *   athar://open/<document id>?page=12&quote=some%20passage
 *   athar://open/<note id>?heading=The%20chapter%20on%20Tawhid
 *
 * The id is the document's permanent library id, so links keep working after
 * the target is renamed or moved to another folder, and after a restart.
 */
export const LINK_SCHEME = 'athar:'

export interface LinkTarget {
  itemId: string
  page?: number
  quote?: string
  /** A heading in a note, found by its text. */
  heading?: string
}

export function buildLink(target: LinkTarget): string {
  const params = new URLSearchParams()
  if (target.page) params.set('page', String(target.page))
  if (target.quote) params.set('quote', target.quote.slice(0, 300))
  if (target.heading) params.set('heading', target.heading.slice(0, 300))
  const query = params.toString()
  return `athar://open/${target.itemId}${query ? `?${query}` : ''}`
}

export function parseLink(href: string): LinkTarget | null {
  if (!href.startsWith('athar://open/')) return null
  try {
    const [id, query = ''] = href.slice('athar://open/'.length).split('?')
    const params = new URLSearchParams(query)
    const page = Number(params.get('page'))
    return { itemId: decodeURIComponent(id), page: page > 0 ? page : undefined, quote: params.get('quote') ?? undefined, heading: params.get('heading') ?? undefined }
  } catch {
    return null
  }
}

/** Human-readable label for a link target, e.g. “Kitāb at-Tawḥīd, p. 42”. */
export function describeLink(target: LinkTarget): string {
  const item = getItem(target.itemId)
  const name = item?.name ?? t('Missing document')
  if (target.heading) return `${name} › ${target.heading}`
  return target.page ? t('{name}, p. {page}', { name, page: target.page }) : name
}

/** Follow a link: internal links open in the workspace, web links in the default browser. */
export function followLink(href: string): void {
  const target = parseLink(href)
  if (target) {
    const nav: NavTarget = { page: target.page, quote: target.quote, heading: target.heading }
    openItem(target.itemId, { beside: true, nav: target.page || target.quote || target.heading ? nav : undefined })
    return
  }
  if (/^(https?|mailto):/i.test(href)) {
    void window.athar.api.openExternal(href)
    return
  }
  toast(t('This link cannot be opened.'), 'error')
}

/** A link copied from the PDF reader, waiting to be pasted into a note. */
let pending: { href: string; label: string } | null = null

export async function copyLink(target: LinkTarget, label = describeLink(target)): Promise<void> {
  const href = buildLink(target)
  pending = { href, label }
  const html = `<a href="${href}">${label.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]!)}</a>`
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([label], { type: 'text/plain' }) })
    ])
    toast(t('Link copied — paste it into a note'), 'success')
  } catch {
    toast(t('Link ready — use Insert ▸ Link in a note to add it'), 'success')
  }
}

export function pendingLink(): { href: string; label: string } | null {
  return pending
}

/** Which library note each open editor shows, so the link box can offer that note's own headings. */
const editorNotes = new WeakMap<object, string>()

export function setEditorNote(editor: object, itemId: string | undefined): void {
  if (itemId) editorNotes.set(editor, itemId)
  else editorNotes.delete(editor)
}

export function editorNote(editor: object): string | undefined {
  return editorNotes.get(editor)
}

/** Headings in a saved note's content (ProseMirror JSON), in order, for linking to. */
export function headingsInJson(content: unknown): { level: number; text: string }[] {
  const out: { level: number; text: string }[] = []
  const textOf = (node: { text?: string; content?: unknown[] }): string =>
    (node.text ?? '') + (Array.isArray(node.content) ? node.content.map((child) => textOf(child as { text?: string; content?: unknown[] })).join('') : '')
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return
    const value = node as { type?: string; attrs?: { level?: number }; content?: unknown[] }
    if (value.type === 'heading') {
      const text = textOf(value as { content?: unknown[] }).trim()
      if (text) out.push({ level: Number(value.attrs?.level) || 1, text })
      return
    }
    if (value.type === 'tableOfContents') return
    if (Array.isArray(value.content)) value.content.forEach(walk)
  }
  walk(content)
  return out
}

/** Compare heading text loosely: case, spacing and Arabic marks aside. */
export function sameHeading(a: string, b: string): boolean {
  const norm = (value: string): string =>
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u06d6-\u06ed]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()
  return norm(a) === norm(b)
}
