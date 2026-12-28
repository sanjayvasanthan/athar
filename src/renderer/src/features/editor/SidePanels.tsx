import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import type { NoteComment } from '@shared/types'
import { Check, MessageSquareText, Pencil, RotateCcw, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLeaveRef } from '../../components/motion'
import { useT } from '../../i18n'
import { commentRanges, goToPosition, headingsOf } from './extensions/docs'
import { glideTo } from './glide'
import { useEditorTick } from './Toolbar'

// ───────────────────────── Outline ─────────────────────────

export function OutlinePanel({ editor, onClose }: { editor: Editor; onClose: () => void }): ReactNode {
  useEditorTick(editor)
  const t = useT()
  const headings = headingsOf(editor.state.doc)
  const cursor = editor.state.selection.from
  const current = [...headings].reverse().find((heading) => heading.pos <= cursor)
  // It slides back out to the side it came from as it closes.
  const leave = useLeaveRef<HTMLElement>({ how: 'slide-start', place: 'over', duration: 200 })
  return (
    <aside ref={leave} className="side-panel outline-panel">
      <div className="side-head">
        <span>{t('Outline')}</span>
        <button className="icon-btn" onClick={onClose} title={t('Close')}>
          <X size={14} />
        </button>
      </div>
      {headings.length === 0 && <p className="hint side-empty">{t('Headings you add to the note will appear here.')}</p>}
      {headings.map((heading) => (
        <button key={heading.pos} className={`outline-item level-${heading.level} ${current?.pos === heading.pos ? 'on' : ''}`} dir="auto" onClick={() => goToPosition(editor, heading.pos)} title={heading.text}>
          {heading.text}
        </button>
      ))}
    </aside>
  )
}

// ───────────────────────── Comments ─────────────────────────

interface CommentsProps {
  editor: Editor
  comments: NoteComment[]
  onChange: (comments: NoteComment[]) => void
  activeId: string | null
  setActiveId: (id: string | null) => void
  draftId: string | null
  setDraftId: (id: string | null) => void
  onClose: () => void
}

const timeAgo = (time: number): string => new Date(time).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export function CommentsPanel({ editor, comments, onChange, activeId, setActiveId, draftId, setDraftId, onClose }: CommentsProps): ReactNode {
  useEditorTick(editor)
  const t = useT()
  const [showResolved, setShowResolved] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const ranges = commentRanges(editor.state.doc)
  const leave = useLeaveRef<HTMLElement>({ how: 'slide-end', place: 'over', duration: 200 })

  // Comments in the order their text appears in the note; comments whose text was deleted go last.
  const ordered = useMemo(
    () => [...comments].sort((a, b) => (ranges.get(a.id)?.from ?? Infinity) - (ranges.get(b.id)?.from ?? Infinity) || a.createdAt - b.createdAt),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [comments, editor.state.doc]
  )
  const open = ordered.filter((comment) => !comment.resolved)
  const resolved = ordered.filter((comment) => comment.resolved)

  const select = (comment: NoteComment): void => {
    setActiveId(comment.id)
    const range = ranges.get(comment.id)
    if (!range) return
    const { state, view } = editor
    view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, range.from, range.to)))
    view.focus()
    requestAnimationFrame(() => glideTo(view, range.from))
  }

  const update = (id: string, patch: Partial<NoteComment>): void => onChange(comments.map((comment) => (comment.id === id ? { ...comment, ...patch, updatedAt: Date.now() } : comment)))
  const remove = (id: string): void => {
    editor.commands.unsetComment(id)
    onChange(comments.filter((comment) => comment.id !== id))
    if (draftId === id) setDraftId(null)
  }

  const card = (comment: NoteComment): ReactNode => {
    const writing = draftId === comment.id || editingId === comment.id
    const missing = !ranges.has(comment.id)
    return (
      <div key={comment.id} className={`comment-card ${activeId === comment.id ? 'on' : ''} ${comment.resolved ? 'resolved' : ''}`} onClick={() => !writing && select(comment)}>
        <div className="comment-quote" dir="auto">
          {missing ? <em>{t('The commented text was deleted')}</em> : `“${(ranges.get(comment.id)?.text ?? comment.quote).slice(0, 90)}”`}
        </div>
        {writing ? (
          <CommentEditor
            initial={comment.text}
            onSave={(text) => {
              update(comment.id, { text })
              setDraftId(null)
              setEditingId(null)
            }}
            onCancel={() => {
              if (draftId === comment.id && !comment.text) remove(comment.id)
              setDraftId(null)
              setEditingId(null)
            }}
          />
        ) : (
          <>
            <div className="comment-text" dir="auto">
              {comment.text}
            </div>
            <div className="comment-meta">
              <span className="hint">{timeAgo(comment.updatedAt)}</span>
              <span className="grow" />
              {comment.resolved ? (
                <button className="icon-btn" title={t('Reopen')} onClick={(event) => (event.stopPropagation(), update(comment.id, { resolved: false }))}>
                  <RotateCcw size={13} />
                </button>
              ) : (
                <button className="icon-btn" title={t('Mark as resolved and hide')} onClick={(event) => (event.stopPropagation(), update(comment.id, { resolved: true }))}>
                  <Check size={14} />
                </button>
              )}
              <button className="icon-btn" title={t('Edit')} onClick={(event) => (event.stopPropagation(), setEditingId(comment.id))}>
                <Pencil size={13} />
              </button>
              <button className="icon-btn" title={t('Delete')} onClick={(event) => (event.stopPropagation(), remove(comment.id))}>
                <Trash2 size={13} />
              </button>
            </div>
          </>
        )}
      </div>
    )
  }

  return (
    <aside ref={leave} className="side-panel comments-panel">
      <div className="side-head">
        <span>{t('Comments')}</span>
        <button className="icon-btn" onClick={onClose} title={t('Close')}>
          <X size={14} />
        </button>
      </div>
      {open.length === 0 && !draftId && (
        <div className="side-empty">
          <MessageSquareText size={22} />
          <p className="hint">{t('Select some text and choose Add comment to leave a note to yourself.')}</p>
        </div>
      )}
      {open.map(card)}
      {resolved.length > 0 && (
        <>
          <button className="btn small ghost" style={{ margin: '6px 10px' }} onClick={() => setShowResolved(!showResolved)}>
            {showResolved ? t('Hide resolved comments') : t('Show {count} resolved', { count: resolved.length })}
          </button>
          {showResolved && resolved.map(card)}
        </>
      )}
    </aside>
  )
}

function CommentEditor({ initial, onSave, onCancel }: { initial: string; onSave: (text: string) => void; onCancel: () => void }): ReactNode {
  const t = useT()
  const [text, setText] = useState(initial)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <div className="comment-editor" onClick={(event) => event.stopPropagation()}>
      <textarea
        ref={ref}
        className="field"
        dir="auto"
        rows={3}
        placeholder={t('Add a comment')}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && text.trim()) onSave(text.trim())
          if (event.key === 'Escape') onCancel()
        }}
      />
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
        <button className="btn small" onClick={onCancel}>
          {t('Cancel')}
        </button>
        <button className="btn small primary" disabled={!text.trim()} onClick={() => onSave(text.trim())}>
          {t('Comment')}
        </button>
      </div>
    </div>
  )
}
