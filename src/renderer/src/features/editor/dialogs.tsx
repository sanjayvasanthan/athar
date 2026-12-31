import type { ComponentKind, NoteFormat, PageSetup } from '@shared/types'
import { normalize } from '@shared/text'
import { BookOpen, FileText } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Dialog } from '../../components/ui'
import { useT, t } from '../../i18n'
import { folderPath, isLive, useLibrary } from '../../state/library'
import { updateSettings, useSettings } from '../../state/settings'
import { toast } from '../../state/ui'
import {
  HADITH_COLLECTIONS,
  HADITH_GRADES,
  SURAHS,
  hadithReference,
  quranReference,
  scholarReference,
  toArabicDigits,
  type HadithMeta,
  type QuranMeta,
  type QuranRefStyle,
  type ScholarMeta
} from '../islamic/data'
import { withAllahMarks } from '../islamic/arabic'
import { buildLink, headingsInJson, parseLink, pendingLink } from '../links/links'
import type { IslamicBlockContent } from './extensions/islamic'
import { ComponentFields, FootnoteFields, HeadingFields, TypographyFields } from './FormatFields'

const remember = (key: string, fallback: string): string => {
  try {
    return localStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}
const store = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Preference only.
  }
}

// ───────────────────────── Qur'an / ḥadīth / scholar details ─────────────────────────

const TITLES: Record<ComponentKind, string> = { quran: 'Qur’an quotation', hadith: 'Ḥadīth quotation', scholar: 'Scholar quotation' }

interface IslamicDialogProps {
  kind: ComponentKind
  /** Present when editing an existing block. */
  existing?: { arabic: string; translation: string; meta: Record<string, unknown> }
  onSubmit: (content: IslamicBlockContent) => void
  onClose: () => void
  /** CSS font-family the Arabic will appear in, so it can be checked while it is typed or pasted. */
  arabicFont?: string
}

export function IslamicBlockDialog({ kind, existing, onSubmit, onClose, arabicFont }: IslamicDialogProps): ReactNode {
  const meta = existing?.meta ?? {}
  const [arabic, setArabic] = useState(existing?.arabic ?? '')
  const [translation, setTranslation] = useState(existing?.translation ?? '')

  // Qur'an
  const [surah, setSurah] = useState(Number(meta.surah) || 1)
  const [ayahFrom, setAyahFrom] = useState(String(meta.ayahFrom ?? ''))
  const [ayahTo, setAyahTo] = useState(String(meta.ayahTo ?? ''))
  const [translator, setTranslator] = useState(String(meta.translator ?? remember('athar.quran.translator', '')))
  const [refStyle, setRefStyle] = useState<QuranRefStyle>((meta.refStyle as QuranRefStyle) ?? (remember('athar.quran.refStyle', 'numeric') as QuranRefStyle))
  const [appendNumber, setAppendNumber] = useState(!existing && remember('athar.quran.appendNumber', '1') === '1')
  // Ḥadīth
  const [collection, setCollection] = useState(String(meta.collection ?? ''))
  const [number, setNumber] = useState(String(meta.number ?? ''))
  const [grade, setGrade] = useState(String(meta.grade ?? ''))
  // Scholar
  const [source, setSource] = useState(String(meta.source ?? ''))

  const submit = (): void => {
    const content: IslamicBlockContent = {}
    let arabicText = withAllahMarks(arabic.trim())
    if (kind === 'quran') {
      const from = Number(ayahFrom)
      const quranMeta: QuranMeta = { surah, ayahFrom: from, ayahTo: Number(ayahTo) || undefined, translator: translator.trim(), refStyle }
      if (appendNumber && from > 0 && arabicText && !/[٠-٩]\s*$/.test(arabicText)) arabicText += ` ${toArabicDigits(Number(ayahTo) > from ? Number(ayahTo) : from)}`
      content.meta = { ...quranMeta }
      if (from > 0) content.reference = [{ type: 'text', text: quranReference(quranMeta) }]
      store('athar.quran.translator', translator.trim())
      store('athar.quran.refStyle', refStyle)
      store('athar.quran.appendNumber', appendNumber ? '1' : '0')
    } else if (kind === 'hadith') {
      const hadithMeta: HadithMeta = { collection: collection.trim(), number: number.trim(), grade: grade.trim() }
      content.meta = { ...hadithMeta }
      if (hadithMeta.collection) content.reference = [{ type: 'text', text: hadithReference(hadithMeta) }]
    } else {
      const scholarMeta: ScholarMeta = { ...(meta as ScholarMeta), source: source.trim() }
      content.meta = { ...scholarMeta }
      // The name is part of the quotation's own text; the reference line is only the source. When editing, a
      // reference is rewritten only if the source was changed, so older blocks keep their attribution line.
      if (!existing || scholarMeta.source !== String(meta.source ?? '').trim()) content.reference = scholarReference(scholarMeta)
    }
    // When editing, leave parts whose text was not changed untouched so their formatting survives.
    if (!existing || arabicText !== existing.arabic) content.arabic = arabicText
    if (!existing || translation.trim() !== existing.translation) content.translation = translation.trim()
    onSubmit(content)
    onClose()
  }

  return (
    <Dialog
      title={existing ? t('Edit {value}', { value: TITLES[kind].toLowerCase() }) : TITLES[kind]}
      size="wide"
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          {!existing && (
            <button
              className="btn ghost left"
              onClick={() => {
                onSubmit({})
                onClose()
              }}
            >
              {t('Insert empty block')}
            </button>
          )}
          <button className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" onClick={submit}>
            {existing ? t('Update') : t('Insert')}
          </button>
        </>
      }
    >
      {kind === 'quran' && (
        <div className="field-row" style={{ flexWrap: 'wrap' }}>
          <div className="grow">
            <label className="form-label">{t('Sūrah')}</label>
            <select className="field" style={{ width: '100%' }} value={surah} onChange={(event) => setSurah(Number(event.target.value))}>
              {SURAHS.map((name, index) => (
                <option key={name} value={index + 1}>
                  {index + 1}. {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="form-label">{t('Āyah')}</label>
            <input className="field" style={{ width: 80 }} inputMode="numeric" placeholder="e.g. 30" value={ayahFrom} onChange={(event) => setAyahFrom(event.target.value.replace(/\D/g, ''))} />
          </div>
          <div>
            <label className="form-label">{t('to (optional)')}</label>
            <input className="field" style={{ width: 80 }} inputMode="numeric" value={ayahTo} onChange={(event) => setAyahTo(event.target.value.replace(/\D/g, ''))} />
          </div>
        </div>
      )}
      <label className="form-label">{t('Arabic text')}</label>
      <textarea className="field arabic" dir="rtl" lang="ar" rows={3} style={{ width: '100%', fontSize: 19, lineHeight: 1.9, ...(arabicFont ? { fontFamily: arabicFont } : {}) }} placeholder={kind === 'scholar' ? 'قال الشيخ ابن عثيمين رحمه اللّٰه: «…»' : undefined} value={arabic} onChange={(event) => setArabic(event.target.value)} />
      {kind === 'quran' && !existing && (
        <label className="row hint" style={{ margin: '4px 0 0' }}>
          <input type="checkbox" checked={appendNumber} onChange={(event) => setAppendNumber(event.target.checked)} /> {t('Add the āyah number after the verse (')}{toArabicDigits(Number(ayahFrom) || 30)})
        </label>
      )}

      <label className="form-label" style={{ marginTop: 12 }}>
        {t('Translation')}
      </label>
      <textarea className="field" dir="auto" rows={3} style={{ width: '100%' }} placeholder={kind === 'scholar' ? t('e.g. Shaykh Ibn ʿUthaymīn said: “…”') : undefined} value={translation} onChange={(event) => setTranslation(event.target.value)} />

      {kind === 'quran' && (
        <div className="field-row" style={{ marginTop: 12 }}>
          <div className="grow">
            <label className="form-label">{t('Translation used (optional)')}</label>
            <input className="field" style={{ width: '100%' }} placeholder={t('e.g. The Noble Qur’an, al-Hilālī and Khān')} value={translator} onChange={(event) => setTranslator(event.target.value)} />
          </div>
          <div>
            <label className="form-label">{t('Reference style')}</label>
            <select className="field" value={refStyle} onChange={(event) => setRefStyle(event.target.value as QuranRefStyle)}>
              <option value="numeric">(25:30)</option>
              <option value="named">{t('(Sūrah al-Furqān 25:30)')}</option>
              <option value="bracket">{t('[al-Furqān: 30]')}</option>
            </select>
          </div>
        </div>
      )}
      {kind === 'hadith' && (
        <div className="field-row" style={{ marginTop: 12 }}>
          <div className="grow">
            <label className="form-label">{t('Collection or source')}</label>
            <input className="field" style={{ width: '100%' }} list="athar-hadith-collections" placeholder={t('e.g. Ṣaḥīḥ Muslim')} value={collection} onChange={(event) => setCollection(event.target.value)} />
            <datalist id="athar-hadith-collections">
              {HADITH_COLLECTIONS.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="form-label">{t('Ḥadīth number')}</label>
            <input className="field" style={{ width: 110 }} placeholder="e.g. 35" value={number} onChange={(event) => setNumber(event.target.value)} />
          </div>
          <div>
            <label className="form-label">{t('Grading (optional)')}</label>
            <input className="field" style={{ width: 130 }} list="athar-hadith-grades" value={grade} onChange={(event) => setGrade(event.target.value)} />
            <datalist id="athar-hadith-grades">
              {HADITH_GRADES.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
        </div>
      )}
      {kind === 'scholar' && (
        <>
          <label className="form-label" style={{ marginTop: 12 }}>
            {t('Source or reference (optional)')}
          </label>
          <input className="field" dir="auto" style={{ width: '100%' }} placeholder={t('e.g. Majmūʿ al-Fatāwā 1/23')} value={source} onChange={(event) => setSource(event.target.value)} />
        </>
      )}
      <p className="hint" style={{ marginBottom: 0 }}>
        {t('Every part stays editable in the note after inserting. Leave a field blank to fill it in later.')}
      </p>
    </Dialog>
  )
}

// ───────────────────────── Links ─────────────────────────

interface LinkDialogProps {
  initialHref: string
  /** Shown when there is no selected text to turn into a link. */
  needsText: boolean
  /** The library note being edited, and its headings as they are now (for linking within the note). */
  noteId?: string
  noteHeadings?: { level: number; text: string }[]
  onSubmit: (href: string, text: string) => void
  onRemove?: () => void
  onClose: () => void
}

type LinkMode = 'library' | 'heading' | 'web'

export function LinkDialog({ initialHref, needsText, noteId, noteHeadings = [], onSubmit, onRemove, onClose }: LinkDialogProps): ReactNode {
  const items = useLibrary((state) => state.items)
  const byId = useLibrary((state) => state.byId)
  const copied = pendingLink()
  const initial = parseLink(initialHref) ?? (initialHref ? null : copied ? parseLink(copied.href) : null)
  const [mode, setMode] = useState<LinkMode>(initialHref && !initial ? 'web' : initial?.heading ? 'heading' : 'library')
  const [query, setQuery] = useState('')
  const [targetId, setTargetId] = useState(initial?.heading ? '' : (initial?.itemId ?? ''))
  const [page, setPage] = useState(initial?.page ? String(initial.page) : '')
  const [url, setUrl] = useState(initial ? '' : initialHref)
  const [text, setText] = useState(!initialHref && copied ? copied.label : '')
  const quote = initial?.quote
  // Heading links: which note, and which of its headings.
  const [headingNote, setHeadingNote] = useState(initial?.heading ? initial.itemId : (noteId ?? ''))
  const [heading, setHeading] = useState(initial?.heading ?? '')
  const [noteQuery, setNoteQuery] = useState('')
  const [loaded, setLoaded] = useState<{ id: string; headings: { level: number; text: string }[] } | null>(null)

  const documents = useMemo(() => {
    const needle = normalize(query)
    return items
      .filter((item) => item.kind !== 'folder' && isLive(item, byId) && (!needle || normalize(item.name).includes(needle)))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 80)
  }, [items, byId, query])
  const notes = useMemo(() => {
    const needle = normalize(noteQuery)
    return items
      .filter((item) => item.kind === 'note' && item.id !== noteId && isLive(item, byId) && (!needle || normalize(item.name).includes(needle)))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 60)
  }, [items, byId, noteQuery, noteId])
  const target = byId.get(targetId)

  // Another note's headings come from its saved copy.
  useEffect(() => {
    if (mode !== 'heading' || !headingNote || headingNote === noteId || loaded?.id === headingNote) return
    let live = true
    window.athar.api
      .loadNote(headingNote)
      .then((doc) => live && setLoaded({ id: headingNote, headings: headingsInJson(doc.content) }))
      .catch(() => live && setLoaded({ id: headingNote, headings: [] }))
    return () => {
      live = false
    }
  }, [mode, headingNote, noteId, loaded])
  const headings = headingNote === noteId ? noteHeadings : loaded?.id === headingNote ? loaded.headings : null
  const headingNoteName = byId.get(headingNote)?.name ?? ''

  const submit = (): void => {
    let href: string
    let label: string
    if (mode === 'library') {
      if (!target) {
        toast(t('Choose a document to link to.'))
        return
      }
      href = buildLink({ itemId: target.id, page: target.kind === 'pdf' && Number(page) > 0 ? Number(page) : undefined, quote: targetId === initial?.itemId ? quote : undefined })
      label = target.kind === 'pdf' && Number(page) > 0 ? t('{name}, p. {page}', { name: target.name, page: Number(page) }) : target.name
    } else if (mode === 'heading') {
      if (!headingNote || !heading) {
        toast(t('Choose a heading to link to.'))
        return
      }
      href = buildLink({ itemId: headingNote, heading })
      label = heading
    } else {
      const trimmed = url.trim()
      if (!trimmed) return
      href = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`
      label = href
    }
    onSubmit(href, text.trim() || label)
    onClose()
  }

  return (
    <Dialog
      title={initialHref ? t('Edit link') : t('Insert link')}
      size="wide"
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          {onRemove && (
            <button
              className="btn ghost left"
              onClick={() => {
                onRemove()
                onClose()
              }}
            >
              {t('Remove link')}
            </button>
          )}
          <button className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" onClick={submit}>
            {initialHref ? t('Update') : t('Insert')}
          </button>
        </>
      }
    >
      <div className="segmented" style={{ marginBottom: 12 }}>
        <button className={mode === 'library' ? 'on' : ''} onClick={() => setMode('library')}>
          {t('A note or PDF in Athar')}
        </button>
        <button className={mode === 'heading' ? 'on' : ''} onClick={() => setMode('heading')}>
          {t('A heading')}
        </button>
        <button className={mode === 'web' ? 'on' : ''} onClick={() => setMode('web')}>
          {t('Web address')}
        </button>
      </div>
      {mode === 'library' && (
        <>
          <input className="field" style={{ width: '100%' }} dir="auto" placeholder={t('Search your notes and books…')} value={query} onChange={(event) => setQuery(event.target.value)} data-autofocus />
          <div className="link-list">
            {documents.map((item) => (
              <button key={item.id} className={`menu-item ${item.id === targetId ? 'focused' : ''}`} onClick={() => setTargetId(item.id)}>
                {item.kind === 'pdf' ? <BookOpen size={15} /> : <FileText size={15} />}
                <span className="truncate" dir="auto">
                  {item.name}
                </span>
                <span className="shortcut truncate" style={{ maxWidth: 220 }}>
                  {folderPath(item, byId).join(' › ')}
                </span>
              </button>
            ))}
            {documents.length === 0 && <div className="hint" style={{ padding: 12 }}>{t('No documents match.')}</div>}
          </div>
          {target?.kind === 'pdf' && (
            <div className="field-row" style={{ marginTop: 10 }}>
              <label>{t('Open at page (optional)')}</label>
              <input className="field" style={{ width: 90, flex: 'none' }} inputMode="numeric" value={page} onChange={(event) => setPage(event.target.value.replace(/\D/g, ''))} />
              {target.pageCount ? <span className="hint">{t('of')} {target.pageCount}</span> : null}
            </div>
          )}
          {quote && targetId === initial?.itemId && (
            <p className="hint" dir="auto">
              {t('Links to the passage: “')}{quote.slice(0, 120)}
              {quote.length > 120 ? '…' : ''}”
            </p>
          )}
        </>
      )}
      {mode === 'heading' && (
        <div className="heading-link">
          <div className="heading-link-notes">
            <input className="field" style={{ width: '100%' }} dir="auto" placeholder={t('Search your notes…')} value={noteQuery} onChange={(event) => setNoteQuery(event.target.value)} data-autofocus />
            <div className="link-list">
              {noteId && !noteQuery && (
                <button className={`menu-item ${headingNote === noteId ? 'focused' : ''}`} onClick={() => setHeadingNote(noteId)}>
                  <FileText size={15} />
                  <span className="truncate">{t('This note')}</span>
                </button>
              )}
              {notes.map((item) => (
                <button key={item.id} className={`menu-item ${item.id === headingNote ? 'focused' : ''}`} onClick={() => setHeadingNote(item.id)}>
                  <FileText size={15} />
                  <span className="truncate" dir="auto">
                    {item.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="heading-link-headings">
            <div className="form-label truncate" dir="auto">
              {!headingNote ? t('Choose a note') : headingNote === noteId ? t('Headings in this note') : t('Headings in {name}', { name: headingNoteName })}
            </div>
            <div className="link-list">
              {headings?.map((entry, index) => (
                <button
                  key={`${index}-${entry.text}`}
                  className={`menu-item heading-level-${Math.min(entry.level, 4)} ${entry.text === heading ? 'focused' : ''}`}
                  onClick={() => setHeading(entry.text)}
                  title={entry.text}
                >
                  <span className="truncate" dir="auto">
                    {entry.text}
                  </span>
                </button>
              ))}
              {headingNote && headings && headings.length === 0 && <div className="hint" style={{ padding: 12 }}>{t('This note has no headings yet. Lines formatted as a Title or Heading appear here.')}</div>}
              {headingNote && !headings && <div className="hint" style={{ padding: 12 }}>{t('Loading…')}</div>}
            </div>
          </div>
        </div>
      )}
      {mode === 'web' && <input className="field" style={{ width: '100%' }} placeholder={t('https://…')} value={url} onChange={(event) => setUrl(event.target.value)} data-autofocus />}
      {needsText && (
        <>
          <label className="form-label" style={{ marginTop: 12 }}>
            {t('Text to display')}
          </label>
          <input className="field" style={{ width: '100%' }} dir="auto" placeholder={mode === 'heading' ? t('Leave blank to use the heading') : t('Leave blank to use the document name')} value={text} onChange={(event) => setText(event.target.value)} />
        </>
      )}
    </Dialog>
  )
}

// ───────────────────────── Document styles ─────────────────────────

type SetupTab = 'text' | 'headings' | 'quran' | 'hadith' | 'scholar' | 'footnotes'

interface DocumentSetupProps {
  page: PageSetup
  format: NoteFormat
  initialTab?: SetupTab
  /** Applies immediately so the note updates behind the dialog. */
  onChange: (page: PageSetup, format: NoteFormat) => void
  onClose: () => void
}

/** File → Document styles: the note's fonts, heading styles, Islamic component styles and footnotes. */
export function DocumentSetupDialog({ page, format: initialFormat, initialTab = 'text', onChange, onClose }: DocumentSetupProps): ReactNode {
  const t = useT()
  const [tab, setTab] = useState<SetupTab>(initialTab)
  const [format, setFormat] = useState(initialFormat)
  const tabs: { id: SetupTab; label: string }[] = [
    { id: 'text', label: t('Text') },
    { id: 'headings', label: t('Headings') },
    { id: 'quran', label: t('Qur’an') },
    { id: 'hadith', label: t('Ḥadīth') },
    { id: 'scholar', label: t('Scholar quotes') },
    { id: 'footnotes', label: t('Footnotes') }
  ]
  const changeFormat = (next: NoteFormat): void => {
    setFormat(next)
    onChange(page, next)
  }
  return (
    <Dialog
      title={t('Document styles')}
      size="wide"
      onClose={onClose}
      footer={
        <>
          <button
            className="btn ghost left"
            title={t('New notes will start with these styles')}
            onClick={() => {
              updateSettings({ defaultFormat: structuredClone(format) })
              toast(t('Saved as the default for new notes'), 'success')
            }}
          >
            {t('Use as default for new notes')}
          </button>
          <button className="btn primary" onClick={onClose}>
            {t('Done')}
          </button>
        </>
      }
    >
      <div className="tab-strip">
        {tabs.map((entry) => (
          <button key={entry.id} className={tab === entry.id ? 'on' : ''} onClick={() => setTab(entry.id)}>
            {entry.label}
          </button>
        ))}
      </div>
      <div style={{ minHeight: 330 }}>
        {tab === 'text' && <TypographyFields format={format} onChange={changeFormat} />}
        {tab === 'headings' && <HeadingFields format={format} onChange={changeFormat} />}
        {(tab === 'quran' || tab === 'hadith' || tab === 'scholar') && <ComponentFields format={format} kind={tab} onChange={changeFormat} />}
        {tab === 'footnotes' && <FootnoteFields format={format} onChange={changeFormat} />}
      </div>
    </Dialog>
  )
}
