import { generateHTML, type Editor } from '@tiptap/core'
import { EditorContent, useEditor } from '@tiptap/react'
import type { HeaderFooter } from '@shared/types'
import { Hash, X } from 'lucide-react'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { useLeaveRef } from '../../components/motion'
import { useT } from '../../i18n'
import { buildHeaderExtensions } from './extensions'

/** Distance of the header and footer text from the page edge: half an inch, as in Google Docs. */
export const HEADER_OFFSET = 48

export type HFKind = 'header' | 'footer'

export interface HFEditing {
  kind: HFKind
  page: number
}

const headerExtensions = buildHeaderExtensions()
const htmlCache = new Map<string, string>()

function contentFor(hf: HeaderFooter, kind: HFKind, page: number): unknown | null {
  const first = hf.differentFirst && page === 0
  if (kind === 'header') return first ? hf.firstHeader : hf.header
  return first ? hf.firstFooter : hf.footer
}

function isEmpty(content: unknown): boolean {
  if (!content) return true
  const doc = content as { content?: { content?: unknown[] }[] }
  return !doc.content?.some((block) => block.content?.length)
}

function toHtml(content: unknown): string {
  const key = JSON.stringify(content)
  let html = htmlCache.get(key)
  if (html === undefined) {
    try {
      html = generateHTML(content as never, headerExtensions)
    } catch {
      html = ''
    }
    if (htmlCache.size > 200) htmlCache.clear()
    htmlCache.set(key, html)
  }
  return html
}

/** Fill in the page-number fields for one page. */
function withPageNumbers(html: string, page: number, total: number): string {
  return html.replace(/(<span[^>]*data-page-number="(page|total)"[^>]*>)#(<\/span>)/g, (_match, open: string, kind: string, close: string) => `${open}${kind === 'total' ? total : page + 1}${close}`)
}

interface LayerProps {
  hf: HeaderFooter
  page: number
  pageCount: number
  top: number
  width: number
  height: number
  marginLeft: number
  marginRight: number
  marginTop: number
  marginBottom: number
  editing: HFEditing | null
  readOnly: boolean
  onStartEdit: (editing: HFEditing) => void
  onStopEdit: () => void
  onChange: (hf: HeaderFooter) => void
  onEditor: (editor: Editor | null) => void
  /** Reports the rendered heights of the header and footer text (page 0 only). */
  onMeasure?: (header: number, footer: number) => void
}

/** The header and footer areas of one page. */
export const HeaderFooterLayer = memo(function HeaderFooterLayer(props: LayerProps): ReactNode {
  const { hf, page, pageCount, top, width, height, marginLeft, marginRight, marginTop, marginBottom, editing, readOnly, onStartEdit, onMeasure } = props
  const t = useT()
  const headerRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLDivElement>(null)
  const contentWidth = width - marginLeft - marginRight

  // Report only real changes: reporting on every render queues an update each time, and React then keeps
  // replaying older ones, so the page re-renders forever (this blanked the window in 1.1.0).
  const reported = useRef<[number, number] | null>(null)
  useLayoutEffect(() => {
    if (!onMeasure) return
    const measure = (): void => {
      const header = headerRef.current?.offsetHeight ?? 0
      const footer = footerRef.current?.offsetHeight ?? 0
      const last = reported.current
      if (last && Math.abs(last[0] - header) < 1 && Math.abs(last[1] - footer) < 1) return
      reported.current = [header, footer]
      onMeasure(header, footer)
    }
    measure()
    const observer = new ResizeObserver(measure)
    if (headerRef.current) observer.observe(headerRef.current)
    if (footerRef.current) observer.observe(footerRef.current)
    return () => observer.disconnect()
  })

  const zone = (kind: HFKind): ReactNode => {
    const content = contentFor(hf, kind, page)
    const active = editing?.kind === kind && editing.page === page
    const firstLabel = hf.differentFirst && page === 0 ? t('First page ') : ''
    return (
      <div
        className={`hf-zone ${kind} ${active ? 'editing' : ''} ${readOnly ? 'read-only' : ''}`}
        style={kind === 'header' ? { top: 0, height: marginTop } : { bottom: 0, height: marginBottom }}
        onDoubleClick={() => !readOnly && onStartEdit({ kind, page })}
        title={readOnly || active ? undefined : kind === 'header' ? t('Double-click to edit the header') : t('Double-click to edit the footer')}
      >
        <div
          ref={kind === 'header' ? headerRef : footerRef}
          className="hf-content"
          style={{ left: marginLeft, width: contentWidth, ...(kind === 'header' ? { top: HEADER_OFFSET } : { bottom: HEADER_OFFSET }) }}
        >
          {active ? (
            <HFEditor {...props} kind={kind} content={content} />
          ) : (
            !isEmpty(content) && <div className="hf-text" dangerouslySetInnerHTML={{ __html: withPageNumbers(toHtml(content), page, pageCount) }} />
          )}
        </div>
        {active && <span className={`hf-label ${kind}`}>{firstLabel + (kind === 'header' ? t('Header') : t('Footer'))}</span>}
      </div>
    )
  }

  return (
    <div className="hf-page" style={{ top, height }}>
      {zone('header')}
      {zone('footer')}
    </div>
  )
})

/** The editor shown in place of a header or footer while it is being edited. */
function HFEditor({ hf, page, kind, content, onChange, onStopEdit, onEditor }: LayerProps & { kind: HFKind; content: unknown | null }): ReactNode {
  const t = useT()
  // The options go with the editor they sit in, so their copy is left on the screen itself.
  const optionsLeave = useLeaveRef<HTMLDivElement>({ how: 'fade', place: 'screen', duration: 150 })
  const first = hf.differentFirst && page === 0
  const latest = useRef(hf)
  latest.current = hf
  const field: keyof HeaderFooter = kind === 'header' ? (first ? 'firstHeader' : 'header') : first ? 'firstFooter' : 'footer'
  const initial = useMemo(() => (content as object | null) ?? { type: 'doc', content: [{ type: 'paragraph' }] }, [content])
  const editor = useEditor({
    extensions: headerExtensions,
    content: initial,
    autofocus: 'end',
    editorProps: { attributes: { class: 'hf-editor', dir: 'auto' } },
    onUpdate: ({ editor: updated }) => {
      const json = updated.getJSON()
      onChange({ ...latest.current, [field]: isEmpty(json) ? null : json })
    }
  })

  useEffect(() => {
    onEditor(editor)
    return () => onEditor(null)
  }, [editor, onEditor])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onStopEdit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onStopEdit])

  return (
    <div className="hf-editing">
      <EditorContent editor={editor} />
      <div ref={optionsLeave} className={`hf-options ${kind}`} onMouseDown={(event) => event.preventDefault()}>
        <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={hf.differentFirst} onChange={(event) => onChange({ ...latest.current, differentFirst: event.target.checked })} />
          {t('Different first page')}
        </label>
        <button className="btn small ghost" onClick={() => editor?.chain().focus().insertPageNumber('page').run()}>
          <Hash size={13} /> {t('Page number')}
        </button>
        <button className="btn small ghost" onClick={() => editor?.chain().focus().insertPageNumber('total').run()}>
          <Hash size={13} /> {t('Page count')}
        </button>
        <button
          className="btn small ghost"
          onClick={() => {
            onChange({ ...latest.current, [field]: null })
            onStopEdit()
          }}
        >
          <X size={13} /> {kind === 'header' ? t('Remove header') : t('Remove footer')}
        </button>
        <button className="btn small primary" onClick={onStopEdit}>
          {t('Done')}
        </button>
      </div>
    </div>
  )
}

/** A header or footer holding just a page number, aligned as requested. */
export function pageNumberContent(align: 'left' | 'center' | 'right'): unknown {
  return { type: 'doc', content: [{ type: 'paragraph', attrs: { textAlign: align }, content: [{ type: 'pageNumber', attrs: { kind: 'page' } }] }] }
}
