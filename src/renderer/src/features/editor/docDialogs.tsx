import type { Editor } from '@tiptap/core'
import { generateHTML } from '@tiptap/core'
import { PAGE_SIZES, defaultPage } from '@shared/defaults'
import { DOC_LANGUAGES, docLanguage } from '@shared/languages'
import { normalize } from '@shared/text'
import type { NoteDoc, PageSetup, PageSizeName, PageStyle, VersionInfo } from '@shared/types'
import { Check, Search } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ColorGrid, Dialog, PAGE_COLORS, Segmented, confirmDialog } from '../../components/ui'
import { useT, t } from '../../i18n'
import { updateSettings } from '../../state/settings'
import { reportError, toast } from '../../state/ui'
import { buildExtensions } from './extensions'
import { currentColumn } from './extensions/tables'

const INCH = 25.4
const toInches = (mm: number): number => Math.round((mm / INCH) * 100) / 100
const toMm = (inches: number): number => inches * INCH

function InchField({ value, onChange, label, min = 0, max = 40 }: { value: number; onChange: (mm: number) => void; label: string; min?: number; max?: number }): ReactNode {
  const [text, setText] = useState(String(toInches(value)))
  useEffect(() => setText(String(toInches(value))), [value])
  return (
    <label className="inch-field">
      <span className="form-label">{label}</span>
      <span className="row" style={{ gap: 4 }}>
        <input
          className="field"
          style={{ width: 84 }}
          inputMode="decimal"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            const number = Number(event.target.value)
            if (Number.isFinite(number) && number >= min && number <= max) onChange(toMm(number))
          }}
        />
        <span className="hint">{t('in')}</span>
      </span>
    </label>
  )
}

// ───────────────────────── Page setup (File → Page setup) ─────────────────────────

const PAGE_STYLES: PageStyle[] = ['blank', 'lined', 'dotted', 'grid']

export function PageSetupDialog({ page: initial, onApply, onClose }: { page: PageSetup; onApply: (page: PageSetup) => void; onClose: () => void }): ReactNode {
  const t = useT()
  const [page, setPage] = useState<PageSetup>(initial)
  const setSize = (size: PageSizeName): void => setPage(size === 'Custom' ? { ...page, size } : { ...page, size, widthMm: PAGE_SIZES[size].widthMm, heightMm: PAGE_SIZES[size].heightMm })
  const setMargin = (side: keyof PageSetup['margins'], mm: number): void => setPage({ ...page, margins: { ...page.margins, [side]: mm } })
  const tooLarge = page.margins.left + page.margins.right >= (page.orientation === 'portrait' ? page.widthMm : page.heightMm) - 25 || page.margins.top + page.margins.bottom >= (page.orientation === 'portrait' ? page.heightMm : page.widthMm) - 25
  const submit = (): void => {
    if (tooLarge) {
      toast(t('The margins are too large for this page size.'), 'error')
      return
    }
    onApply(page)
    onClose()
  }
  return (
    <Dialog
      title={t('Page setup')}
      size="wide"
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button
            className="btn ghost left"
            onClick={() => {
              updateSettings({ defaultPage: structuredClone(page) })
              toast(t('New notes will use this page setup'), 'success')
            }}
          >
            {t('Set as default')}
          </button>
          <button className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" onClick={submit}>
            {t('OK')}
          </button>
        </>
      }
    >
      <div className="page-setup">
        <div>
          <span className="form-label">{t('Orientation')}</span>
          <div className="row" style={{ gap: 16, marginBottom: 14 }}>
            {(['portrait', 'landscape'] as const).map((orientation) => (
              <label key={orientation} className="row" style={{ gap: 6 }}>
                <input type="radio" checked={page.orientation === orientation} onChange={() => setPage({ ...page, orientation })} />
                {orientation === 'portrait' ? t('Portrait') : t('Landscape')}
              </label>
            ))}
          </div>
          <label className="form-label">{t('Paper size')}</label>
          <select className="field" style={{ width: '100%', marginBottom: 10 }} value={page.size} onChange={(event) => setSize(event.target.value as PageSizeName)}>
            {(Object.keys(PAGE_SIZES) as (keyof typeof PAGE_SIZES)[]).map((size) => (
              <option key={size} value={size}>
                {PAGE_SIZES[size].label}
              </option>
            ))}
            <option value="Custom">{t('Custom')}</option>
          </select>
          {page.size === 'Custom' && (
            <div className="row" style={{ gap: 12, marginBottom: 10 }}>
              <InchField label={t('Width')} value={page.widthMm} min={3} max={22} onChange={(widthMm) => setPage({ ...page, widthMm })} />
              <InchField label={t('Height')} value={page.heightMm} min={3} max={22} onChange={(heightMm) => setPage({ ...page, heightMm })} />
            </div>
          )}
          <label className="form-label">{t('Page style')}</label>
          <Segmented
            value={page.style}
            onChange={(style) => setPage({ ...page, style })}
            options={PAGE_STYLES.map((style) => ({ value: style, label: t(style === 'blank' ? 'Blank' : style === 'lined' ? 'Lined' : style === 'dotted' ? 'Dotted' : 'Grid') }))}
          />
          <label className="form-label" style={{ marginTop: 12 }}>
            {t('Page colour')}
          </label>
          <ColorGrid colors={PAGE_COLORS} value={page.color ?? null} allowNone noneLabel={t('White')} onPick={(color) => setPage({ ...page, color: color && color.toLowerCase() !== '#ffffff' ? color : undefined })} />
        </div>
        <div>
          <span className="form-label">{t('Margins (inches)')}</span>
          <div className="margin-grid">
            <InchField label={t('Top')} value={page.margins.top} onChange={(mm) => setMargin('top', mm)} />
            <InchField label={t('Bottom')} value={page.margins.bottom} onChange={(mm) => setMargin('bottom', mm)} />
            <InchField label={t('Left')} value={page.margins.left} onChange={(mm) => setMargin('left', mm)} />
            <InchField label={t('Right')} value={page.margins.right} onChange={(mm) => setMargin('right', mm)} />
          </div>
          <button className="btn small ghost" style={{ marginTop: 8 }} onClick={() => setPage({ ...page, margins: defaultPage().margins })}>
            {t('Reset to 1 inch')}
          </button>
          {tooLarge && <p className="hint" style={{ color: 'var(--danger)' }}>{t('The margins are too large for this page size.')}</p>}
        </div>
      </div>
    </Dialog>
  )
}

// ───────────────────────── Table grid picker (+ → Table) ─────────────────────────

export function TableGridPicker({ onPick }: { onPick: (rows: number, cols: number) => void }): ReactNode {
  const t = useT()
  const [hover, setHover] = useState({ rows: 0, cols: 0 })
  const visibleRows = Math.min(20, Math.max(5, hover.rows + 1))
  const visibleCols = Math.min(20, Math.max(5, hover.cols + 1))
  return (
    <div className="table-grid-picker" onMouseLeave={() => setHover({ rows: 0, cols: 0 })}>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${visibleCols}, 18px)` }}>
        {Array.from({ length: visibleRows * visibleCols }, (_, index) => {
          const row = Math.floor(index / visibleCols) + 1
          const col = (index % visibleCols) + 1
          const on = row <= hover.rows && col <= hover.cols
          return <button key={index} type="button" className={`cell ${on ? 'on' : ''}`} onMouseEnter={() => setHover({ rows: row, cols: col })} onClick={() => onPick(row, col)} aria-label={`${row} × ${col}`} />
        })}
      </div>
      <div className="hint" style={{ textAlign: 'center', marginTop: 6 }}>
        {hover.rows ? `${hover.cols} × ${hover.rows}` : t('Choose the table size')}
      </div>
    </div>
  )
}

// ───────────────────────── Table properties ─────────────────────────

const BORDER_WIDTHS = [0, 0.5, 1, 1.5, 2, 3, 4]

export function TablePropertiesDialog({ editor, onClose }: { editor: Editor; onClose: () => void }): ReactNode {
  const t = useT()
  const table = editor.getAttributes('table')
  const cell = editor.isActive('tableHeader') ? editor.getAttributes('tableHeader') : editor.getAttributes('tableCell')
  const [borderColor, setBorderColor] = useState<string>(table.borderColor ?? '#b5b5b5')
  const [borderWidth, setBorderWidth] = useState<number>(table.borderless ? 0 : (table.borderWidth ?? 0.5))
  const [cellPadding, setCellPadding] = useState<number>(table.cellPadding ?? 3)
  const [align, setAlign] = useState<string>(table.align ?? 'left')
  const [background, setBackground] = useState<string>(cell.background ?? '#ffffff')
  const [valign, setValign] = useState<string>(cell.verticalAlign ?? 'top')
  const submit = (): void => {
    const chain = editor.chain().focus()
    chain.setTableAttributes({ borderColor, borderWidth: borderWidth || null, borderless: borderWidth === 0, cellPadding, align: align === 'left' ? null : align })
    chain.setCellAttribute('background', background.toLowerCase() === '#ffffff' ? null : background)
    chain.setCellAttribute('verticalAlign', valign === 'top' ? null : valign)
    chain.run()
    onClose()
  }
  return (
    <Dialog
      title={t('Table properties')}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" onClick={submit}>
            {t('OK')}
          </button>
        </>
      }
    >
      <h4 className="dialog-section">{t('Table border')}</h4>
      <div className="field-row">
        <label>{t('Border colour')}</label>
        <input type="color" className="swatch-input" value={borderColor} onChange={(event) => setBorderColor(event.target.value)} />
      </div>
      <div className="field-row">
        <label>{t('Border width')}</label>
        <select className="field" value={borderWidth} onChange={(event) => setBorderWidth(Number(event.target.value))}>
          {BORDER_WIDTHS.map((width) => (
            <option key={width} value={width}>
              {width === 0 ? t('No border') : `${width} pt`}
            </option>
          ))}
        </select>
      </div>
      <h4 className="dialog-section">{t('Cell')}</h4>
      <div className="field-row">
        <label>{t('Cell background colour')}</label>
        <input type="color" className="swatch-input" value={background} onChange={(event) => setBackground(event.target.value)} />
        <span className="hint">{t('Applies to the selected cells')}</span>
      </div>
      <div className="field-row">
        <label>{t('Vertical alignment')}</label>
        <Segmented
          value={valign}
          onChange={setValign}
          options={[
            { value: 'top', label: t('Top') },
            { value: 'middle', label: t('Middle') },
            { value: 'bottom', label: t('Bottom') }
          ]}
        />
      </div>
      <div className="field-row">
        <label>{t('Cell padding')}</label>
        <input className="field" type="number" min={0} max={30} step={0.5} style={{ width: 80, flex: 'none' }} value={cellPadding} onChange={(event) => setCellPadding(Number(event.target.value) || 0)} />
        <span className="hint">{t('pt')}</span>
      </div>
      <h4 className="dialog-section">{t('Alignment')}</h4>
      <div className="field-row">
        <label>{t('Table alignment')}</label>
        <Segmented
          value={align}
          onChange={setAlign}
          options={[
            { value: 'left', label: t('Left') },
            { value: 'center', label: t('Centre') },
            { value: 'right', label: t('Right') }
          ]}
        />
      </div>
    </Dialog>
  )
}

export function sortCurrentColumn(editor: Editor, direction: 'asc' | 'desc'): void {
  editor.chain().focus().sortTable(currentColumn(editor.state), direction).run()
}

// ───────────────────────── Special characters ─────────────────────────

interface CharGroup {
  name: string
  chars: { ch: string; name: string }[]
}

const c = (ch: string, name: string): { ch: string; name: string } => ({ ch, name })

const CHAR_GROUPS: CharGroup[] = [
  {
    name: 'Islamic',
    chars: [
      c('ﷺ', 'Ṣallallāhu ʿalayhi wa sallam'),
      c('ﷻ', 'Jalla jalāluhu'),
      c('ﷲ', 'Allāh (ligature)'),
      c('ﷰ', 'Ṣallā (ligature)'),
      c('﷽', 'Bismillāh ar-Raḥmān ar-Raḥīm'),
      c('۝', 'End of āyah'),
      c('۞', 'Start of rubʿ al-ḥizb'),
      c('۩', 'Place of sajdah'),
      c('﴾', 'Ornate left parenthesis'),
      c('﴿', 'Ornate right parenthesis'),
      c('؏', 'ʿAlayhis-salām sign'),
      c('ؑ', 'ʿAlayhis-salām (mark)'),
      c('ؐ', 'Ṣallallāhu ʿalayhi wa sallam (mark)'),
      c('ؒ', 'Raḥmatullāhi ʿalayh (mark)'),
      c('ؓ', 'Raḍiyallāhu ʿanhu (mark)'),
      c('ؔ', 'Takhallus'),
      c('٭', 'Arabic five-pointed star')
    ]
  },
  {
    name: 'Arabic marks',
    chars: [
      c('َ', 'Fatḥah'),
      c('ُ', 'Ḍammah'),
      c('ِ', 'Kasrah'),
      c('ْ', 'Sukūn'),
      c('ّ', 'Shaddah'),
      c('ً', 'Tanwīn fatḥ'),
      c('ٌ', 'Tanwīn ḍamm'),
      c('ٍ', 'Tanwīn kasr'),
      c('ٰ', 'Superscript alif'),
      c('ٓ', 'Maddah'),
      c('ٔ', 'Hamzah above'),
      c('ٕ', 'Hamzah below'),
      c('ٱ', 'Alif waṣlah'),
      c('ء', 'Hamzah'),
      c('ـ', 'Tatwīl'),
      c('،', 'Arabic comma'),
      c('؛', 'Arabic semicolon'),
      c('؟', 'Arabic question mark'),
      c('٪', 'Arabic percent')
    ]
  },
  {
    name: 'Transliteration',
    chars: 'ā ī ū ḥ ṣ ḍ ṭ ẓ ʿ ʾ ḏ ṯ ġ ḫ ẖ Ā Ī Ū Ḥ Ṣ Ḍ Ṭ Ẓ Ḏ Ṯ Ġ Ḫ'.split(' ').map((ch) => c(ch, `Letter ${ch}`))
  },
  {
    name: 'Arabic digits',
    chars: [...'٠١٢٣٤٥٦٧٨٩', ...'۰۱۲۳۴۵۶۷۸۹'].map((ch, index) => c(ch, index < 10 ? `Arabic-Indic ${index}` : `Persian ${index - 10}`))
  },
  {
    name: 'Punctuation',
    chars: '— – … « » “ ” ‘ ’ • · § ¶ † ‡ ′ ″ ¡ ¿'.split(' ').map((ch) => c(ch, ch))
  },
  {
    name: 'Symbols',
    chars: '° × ÷ ± ≈ ≠ ≤ ≥ → ← ↑ ↓ ↔ ⇒ ✓ ✗ ★ ☆ ♦ ● ○ ■ □ © ® ™ € £ $'.split(' ').map((ch) => c(ch, ch))
  }
]

export function SpecialCharactersDialog({ onInsert, onClose }: { onInsert: (text: string) => void; onClose: () => void }): ReactNode {
  const t = useT()
  const [group, setGroup] = useState(CHAR_GROUPS[0].name)
  const [query, setQuery] = useState('')
  const [hovered, setHovered] = useState<{ ch: string; name: string } | null>(null)
  const chars = useMemo(() => {
    if (!query.trim()) return CHAR_GROUPS.find((entry) => entry.name === group)?.chars ?? []
    const needle = normalize(query)
    return CHAR_GROUPS.flatMap((entry) => entry.chars).filter((entry) => normalize(entry.name).includes(needle) || entry.ch === query.trim())
  }, [group, query])
  const preview = (ch: string): string => (/[ً-ٰٟ]/.test(ch) ? `ب${ch}` : ch)
  return (
    <Dialog title={t('Insert special characters')} size="wide" onClose={onClose}>
      <div className="row" style={{ marginBottom: 10 }}>
        <select className="field" value={group} onChange={(event) => setGroup(event.target.value)} disabled={!!query.trim()}>
          {CHAR_GROUPS.map((entry) => (
            <option key={entry.name} value={entry.name}>
              {t(entry.name)}
            </option>
          ))}
        </select>
        <span className="search-inline">
          <Search size={14} />
          <input className="field" placeholder={t('Search by name')} value={query} onChange={(event) => setQuery(event.target.value)} />
        </span>
      </div>
      <div className="char-grid">
        {chars.map((entry) => (
          <button key={entry.ch + entry.name} className="char-cell" title={entry.name} onMouseEnter={() => setHovered(entry)} onClick={() => onInsert(entry.ch)}>
            {preview(entry.ch)}
          </button>
        ))}
      </div>
      <div className="hint" style={{ minHeight: 20, marginTop: 8 }}>
        {hovered ? `${hovered.name}  ·  U+${hovered.ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}` : t('Click a character to insert it at the cursor.')}
      </div>
    </Dialog>
  )
}

// ───────────────────────── Word count ─────────────────────────

export function countText(text: string): { words: number; characters: number; noSpaces: number } {
  const trimmed = text.trim()
  return { words: trimmed ? trimmed.split(/\s+/).length : 0, characters: text.replace(/\n/g, '').length, noSpaces: text.replace(/\s/g, '').length }
}

export function WordCountDialog({ editor, pages, onClose }: { editor: Editor; pages: number; onClose: () => void }): ReactNode {
  const t = useT()
  const all = countText(editor.getText({ blockSeparator: '\n' }))
  const { from, to, empty } = editor.state.selection
  const selection = empty ? null : countText(editor.state.doc.textBetween(from, to, '\n', ' '))
  const rows: [string, number, number | undefined][] = [
    [t('Pages'), pages, undefined],
    [t('Words'), all.words, selection?.words],
    [t('Characters'), all.characters, selection?.characters],
    [t('Characters excluding spaces'), all.noSpaces, selection?.noSpaces]
  ]
  return (
    <Dialog title={t('Word count')} onClose={onClose} footer={<button className="btn primary" onClick={onClose}>{t('OK')}</button>}>
      <table className="count-table">
        <thead>
          <tr>
            <th />
            <th>{t('Document')}</th>
            {selection && <th>{t('Selection')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value, selected]) => (
            <tr key={label}>
              <td>{label}</td>
              <td>{value.toLocaleString()}</td>
              {selection && <td>{selected === undefined ? '' : selected.toLocaleString()}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </Dialog>
  )
}

// ───────────────────────── Version history ─────────────────────────

export function VersionHistoryDialog({ itemId, onRestore, onClose }: { itemId: string; onRestore: (doc: NoteDoc) => void; onClose: () => void }): ReactNode {
  const t = useT()
  const [versions, setVersions] = useState<VersionInfo[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [doc, setDoc] = useState<NoteDoc | null>(null)
  const extensions = useMemo(() => buildExtensions(), [])

  useEffect(() => {
    window.athar.api
      .listVersions(itemId)
      .then((list) => {
        setVersions(list)
        if (list[0]) setSelected(list[0].id)
      })
      .catch((error) => reportError(error, t('Could not load the version history')))
  }, [itemId, t])

  useEffect(() => {
    if (!selected) return
    setDoc(null)
    window.athar.api
      .loadVersion(itemId, selected)
      .then(setDoc)
      .catch((error) => reportError(error, t('Could not open that version')))
  }, [itemId, selected, t])

  const html = useMemo(() => {
    if (!doc) return ''
    try {
      return generateHTML(doc.content as never, extensions)
    } catch {
      return ''
    }
  }, [doc, extensions])

  const restore = async (): Promise<void> => {
    if (!doc) return
    const when = new Date(Number(selected)).toLocaleString()
    if (!(await confirmDialog({ title: t('Restore this version?'), message: t('The note will go back to how it was on {when}. The current version is kept in the history, so this can be undone.', { when }), confirmLabel: t('Restore') }))) return
    onRestore(doc)
    onClose()
  }

  const groupLabel = (time: number): string => {
    const date = new Date(time)
    const today = new Date()
    const yesterday = new Date(Date.now() - 86_400_000)
    if (date.toDateString() === today.toDateString()) return t('Today')
    if (date.toDateString() === yesterday.toDateString()) return t('Yesterday')
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
  }

  return (
    <Dialog
      title={t('Version history')}
      size="xwide"
      onClose={onClose}
      footer={
        <>
          <span className="hint left">{t('A version is kept automatically every few minutes while you edit.')}</span>
          <button className="btn" onClick={onClose}>
            {t('Close')}
          </button>
          <button className="btn primary" disabled={!doc} onClick={() => void restore()}>
            {t('Restore this version')}
          </button>
        </>
      }
    >
      <div className="history">
        <div className="history-list">
          {versions === null && <div className="spinner" style={{ margin: 20 }} />}
          {versions?.length === 0 && <p className="hint">{t('No earlier versions yet. Versions are saved as you edit.')}</p>}
          {versions?.map((version, index) => {
            const label = groupLabel(version.createdAt)
            const showGroup = index === 0 || groupLabel(versions[index - 1].createdAt) !== label
            return (
              <div key={version.id}>
                {showGroup && <div className="menu-heading">{label}</div>}
                <button className={`history-item ${selected === version.id ? 'on' : ''}`} onClick={() => setSelected(version.id)}>
                  <span>{new Date(version.createdAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
                  <span className="hint">{t('{count} words', { count: version.words.toLocaleString() })}</span>
                  {index === 0 && <span className="tag">{t('Latest')}</span>}
                </button>
              </div>
            )
          })}
        </div>
        <div className="history-preview">{doc ? <div className="note-content preview" dir="ltr" dangerouslySetInnerHTML={{ __html: html }} /> : selected && <div className="spinner" style={{ margin: 30 }} />}</div>
      </div>
    </Dialog>
  )
}

// ───────────────────────── Language (File → Language) ─────────────────────────

export function LanguageDialog({ languages, onChange, onClose }: { languages: string[]; onChange: (languages: string[]) => void; onClose: () => void }): ReactNode {
  const t = useT()
  const [chosen, setChosen] = useState<string[]>(languages.map((code) => docLanguage(code)?.code ?? code))
  const [query, setQuery] = useState('')
  const [available, setAvailable] = useState<string[] | null>(null)
  useEffect(() => {
    void window.athar.api.spellcheckLanguages().then(setAvailable)
  }, [])
  const spellable = (code: string): boolean | null => {
    if (available === null) return null
    if (available.length === 0) return true // macOS checks every language itself
    const base = code.toLowerCase().split('-')[0]
    return available.some((entry) => entry.toLowerCase() === code.toLowerCase() || entry.toLowerCase().split('-')[0] === base)
  }
  const list = useMemo(() => {
    const needle = normalize(query)
    return DOC_LANGUAGES.filter((language) => !needle || normalize(language.name).includes(needle) || normalize(language.native).includes(needle))
  }, [query])
  const toggle = (code: string): void => setChosen((current) => (current.includes(code) ? current.filter((entry) => entry !== code) : [...current, code]))
  const makePrimary = (code: string): void => setChosen((current) => [code, ...current.filter((entry) => entry !== code)])
  const submit = (): void => {
    if (!chosen.length) return
    onChange(chosen)
    onClose()
  }
  return (
    <Dialog
      title={t('Language')}
      size="wide"
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" disabled={!chosen.length} onClick={submit}>
            {t('OK')}
          </button>
        </>
      }
    >
      <p className="hint" style={{ marginTop: 0 }}>
        {t('Choose the languages this note is written in. The first is the main language; spelling is checked in all of them where the computer has a dictionary.')}
      </p>
      <div className="lang-chosen">
        {chosen.map((code, index) => {
          const language = docLanguage(code)
          return (
            <span key={code} className={`chip ${index === 0 ? 'primary' : ''}`} title={index === 0 ? t('Main language') : t('Click to make this the main language')} onClick={() => makePrimary(code)}>
              {language?.name ?? code}
              <button className="chip-x" onClick={(event) => (event.stopPropagation(), toggle(code))} aria-label={t('Remove')}>
                ×
              </button>
            </span>
          )
        })}
      </div>
      <span className="search-inline" style={{ display: 'flex', marginTop: 10 }}>
        <Search size={14} />
        <input className="field" style={{ flex: 1 }} placeholder={t('Search languages')} value={query} onChange={(event) => setQuery(event.target.value)} data-autofocus />
      </span>
      <div className="link-list" style={{ height: 280 }}>
        {list.map((language) => {
          const on = chosen.includes(language.code)
          const spell = spellable(language.code)
          return (
            <button key={language.code} className={`menu-item ${on ? 'focused' : ''}`} onClick={() => toggle(language.code)}>
              <span style={{ width: 16 }}>{on && <Check size={14} />}</span>
              <span>{language.name}</span>
              <span className="hint" dir="auto">
                {language.native}
              </span>
              <span className="shortcut">{spell === false ? t('No spell check on this computer') : ''}</span>
            </button>
          )
        })}
      </div>
      {available !== null && available.length > 0 && chosen.some((code) => spellable(code) === false) && (
        <p className="hint" style={{ marginBottom: 0 }}>
          {t('To check spelling in more languages, add them in Windows Settings → Time & language → Language & region.')}
        </p>
      )}
    </Dialog>
  )
}

// ───────────────────────── Custom line & paragraph spacing ─────────────────────────

export function CustomSpacingDialog({ editor, defaultLineHeight, onClose }: { editor: Editor; defaultLineHeight: number; onClose: () => void }): ReactNode {
  const t = useT()
  const attrs = editor.isActive('heading') ? editor.getAttributes('heading') : editor.getAttributes('paragraph')
  const [line, setLine] = useState<number>(attrs.lineHeight ?? defaultLineHeight)
  const [before, setBefore] = useState<number>(attrs.spaceBefore ?? 0)
  const [after, setAfter] = useState<number>(attrs.spaceAfter ?? 0)
  const submit = (): void => {
    editor.chain().focus().setLineHeight(line).setParagraphSpacing({ before: before || null, after: after || null }).run()
    onClose()
  }
  return (
    <Dialog
      title={t('Custom spacing')}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" onClick={submit}>
            {t('Apply')}
          </button>
        </>
      }
    >
      <h4 className="dialog-section">{t('Line spacing')}</h4>
      <div className="field-row">
        <label>{t('Custom')}</label>
        <input className="field" type="number" min={0.5} max={5} step={0.05} style={{ width: 90, flex: 'none' }} value={line} onChange={(event) => setLine(Number(event.target.value) || 1)} />
      </div>
      <h4 className="dialog-section">{t('Paragraph spacing')}</h4>
      <div className="field-row">
        <label>{t('Before')}</label>
        <input className="field" type="number" min={0} max={96} step={1} style={{ width: 90, flex: 'none' }} value={before} onChange={(event) => setBefore(Number(event.target.value) || 0)} />
        <span className="hint">{t('pt')}</span>
      </div>
      <div className="field-row">
        <label>{t('After')}</label>
        <input className="field" type="number" min={0} max={96} step={1} style={{ width: 90, flex: 'none' }} value={after} onChange={(event) => setAfter(Number(event.target.value) || 0)} />
        <span className="hint">{t('pt')}</span>
      </div>
    </Dialog>
  )
}
