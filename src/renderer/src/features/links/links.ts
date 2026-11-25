import { getItem } from '../../state/library'
import { toast } from '../../state/ui'
import { openItem, type NavTarget } from '../../state/workspace'
import { t } from '../../i18n'

/**
 * Internal links use the form
 *
 *   athar://open/<document id>?page=12&quote=some%20passage
 *
 * The id is the document's permanent library id, so links keep working after
 * the target is renamed or moved to another folder, and after a restart.
 */
export const LINK_SCHEME = 'athar:'

export interface LinkTarget {
  itemId: string
  page?: number
  quote?: string
}

export function buildLink(target: LinkTarget): string {
  const params = new URLSearchParams()
  if (target.page) params.set('page', String(target.page))
  if (target.quote) params.set('quote', target.quote.slice(0, 300))
  const query = params.toString()
  return `athar://open/${target.itemId}${query ? `?${query}` : ''}`
}

export function parseLink(href: string): LinkTarget | null {
  if (!href.startsWith('athar://open/')) return null
  try {
    const [id, query = ''] = href.slice('athar://open/'.length).split('?')
    const params = new URLSearchParams(query)
    const page = Number(params.get('page'))
    return { itemId: decodeURIComponent(id), page: page > 0 ? page : undefined, quote: params.get('quote') ?? undefined }
  } catch {
    return null
  }
}

/** Human-readable label for a link target, e.g. “Kitāb at-Tawḥīd, p. 42”. */
export function describeLink(target: LinkTarget): string {
  const item = getItem(target.itemId)
  const name = item?.name ?? 'Missing document'
  return target.page ? `${name}, p. ${target.page}` : name
}

/** Follow a link: internal links open in the workspace, web links in the default browser. */
export function followLink(href: string): void {
  const target = parseLink(href)
  if (target) {
    const nav: NavTarget = { page: target.page, quote: target.quote }
    openItem(target.itemId, { beside: true, nav: target.page || target.quote ? nav : undefined })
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
