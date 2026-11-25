import type { ComponentKind, ComponentStyle, HeadingStyle, NoteFormat } from '@shared/types'
import type { ReactNode } from 'react'
import { Segmented, Switch } from '../../components/ui'
import { FONTS, fontStack, isFontAvailable } from '../../fonts/fonts'
import { useSettings } from '../../state/settings'
import { t } from '../../i18n'

/**
 * Form sections for page setup and note formatting. They are used both by the
 * per-note "Document setup" dialog and by Settings (defaults for new notes).
 */

function NumberField({ value, onChange, min, max, step = 1, suffix, width = 76 }: { value: number; onChange: (value: number) => void; min: number; max: number; step?: number; suffix?: string; width?: number }): ReactNode {
  return (
    <span className="row" style={{ gap: 6 }}>
      <input
        type="number"
        className="field"
        style={{ width }}
        value={Number.isFinite(value) ? value : 0}
        min={min}
        max={max}
        step={step}
        onChange={(event) => {
          const next = Number(event.target.value)
          if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)))
        }}
      />
      {suffix && <span className="hint">{suffix}</span>}
    </span>
  )
}

function ColorField({ value, onChange }: { value: string; onChange: (value: string) => void }): ReactNode {
  return <input type="color" className="swatch-input" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(event) => onChange(event.target.value)} />
}

const Row = ({ label, children }: { label: string; children: ReactNode }): ReactNode => (
  <div className="field-row">
    <label>{label}</label>
    <div className="grow row" style={{ flexWrap: 'wrap' }}>
      {children}
    </div>
  </div>
)

// ───────────────────────── Text ─────────────────────────

/** Fonts offered in the style settings: available standard fonts, Athar's own, and "My fonts". */
export function useFontOptions(): { latin: string[]; arabic: string[] } {
  const myFonts = useSettings((state) => state.settings.myFonts)
  const latin = [...new Set([...FONTS.filter((font) => font.latin && isFontAvailable(font.name)).map((font) => font.name), ...myFonts])]
  const arabic = [...new Set([...FONTS.filter((font) => font.arabic && isFontAvailable(font.name)).map((font) => font.name), ...myFonts])]
  return { latin, arabic }
}

export function TypographyFields({ format, onChange }: { format: NoteFormat; onChange: (format: NoteFormat) => void }): ReactNode {
  const typography = format.typography
  const fontOptions = useFontOptions()
  const set = (patch: Partial<NoteFormat['typography']>): void => onChange({ ...format, typography: { ...typography, ...patch } })
  return (
    <>
      <Row label={t('English font')}>
        <select className="field" value={typography.enFont} onChange={(event) => set({ enFont: event.target.value })}>
          {fontOptions.latin.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('Arabic font')}>
        <select className="field" value={typography.arFont} onChange={(event) => set({ arFont: event.target.value })}>
          {fontOptions.arabic.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('Text size')}>
        <NumberField value={typography.fontSizePt} min={7} max={28} step={0.5} suffix="pt" onChange={(fontSizePt) => set({ fontSizePt })} />
      </Row>
      <Row label={t('Arabic size')}>
        <input type="range" min={0.8} max={1.8} step={0.05} value={typography.arScale} onChange={(event) => set({ arScale: Number(event.target.value) })} />
        <span className="hint">{Math.round(typography.arScale * 100)}{t('% of the English size')}</span>
      </Row>
      <Row label={t('Line spacing')}>
        <NumberField value={typography.lineHeight} min={1} max={3} step={0.05} onChange={(lineHeight) => set({ lineHeight })} />
      </Row>
      <Row label={t('Space after paragraphs')}>
        <NumberField value={typography.paragraphSpacingPt} min={0} max={30} step={1} suffix="pt" onChange={(paragraphSpacingPt) => set({ paragraphSpacingPt })} />
      </Row>
      <Row label={t('Honorific size')}>
        <input type="range" min={0.6} max={1.3} step={0.05} value={typography.honorificScale} onChange={(event) => set({ honorificScale: Number(event.target.value) })} />
        <span className="hint">{Math.round(typography.honorificScale * 100)}{t('% of the surrounding text')}</span>
      </Row>
      <Row label={t('Honorific font')}>
        <select className="field" value={typography.honorificFont} onChange={(event) => set({ honorificFont: event.target.value })}>
          <option value="">{t('Same as the surrounding text')}</option>
          {fontOptions.arabic.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </Row>
      <div className="format-preview" style={{ fontFamily: fontStack(typography.enFont, typography.arFont, typography.arScale), fontSize: `${typography.fontSizePt}pt`, lineHeight: typography.lineHeight }}>
        {t('Shaykh Ibn Bāz')} <span style={{ fontSize: `${typography.honorificScale}em` }}>رحمه اللّٰه</span> {t('starts with')} <i>{t('Bismillāhi ar-Raḥmān ar-Raḥīm')}</i> — بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
      </div>
    </>
  )
}

// ───────────────────────── Headings ─────────────────────────

const HEADING_NAMES = ['Title', 'Heading 1', 'Heading 2', 'Heading 3']

export function HeadingFields({ format, onChange }: { format: NoteFormat; onChange: (format: NoteFormat) => void }): ReactNode {
  const setHeading = (index: number, patch: Partial<HeadingStyle>): void => {
    const headings = format.headings.map((heading, i) => (i === index ? { ...heading, ...patch } : heading)) as NoteFormat['headings']
    onChange({ ...format, headings })
  }
  return (
    <>
      {format.headings.map((heading, index) => (
        <div key={index} className="field-row" style={{ alignItems: 'center' }}>
          <label
            style={{
              fontSize: `${Math.min(15, heading.sizePt)}pt`,
              fontWeight: heading.bold ? 700 : 400,
              fontStyle: heading.italic ? 'italic' : 'normal',
              textDecoration: heading.underline ? 'underline' : 'none',
              color: 'var(--text)'
            }}
          >
            {HEADING_NAMES[index]}
          </label>
          <div className="grow row" style={{ flexWrap: 'wrap' }}>
            <NumberField width={62} value={heading.sizePt} min={8} max={40} step={0.5} suffix="pt" onChange={(sizePt) => setHeading(index, { sizePt })} />
            <button type="button" className={`icon-btn ${heading.bold ? 'active' : ''}`} title={t('Bold')} onClick={() => setHeading(index, { bold: !heading.bold })}>
              <b>B</b>
            </button>
            <button type="button" className={`icon-btn ${heading.italic ? 'active' : ''}`} title={t('Italic')} onClick={() => setHeading(index, { italic: !heading.italic })}>
              <i>I</i>
            </button>
            <button type="button" className={`icon-btn ${heading.underline ? 'active' : ''}`} title={t('Underline')} onClick={() => setHeading(index, { underline: !heading.underline })}>
              <u>U</u>
            </button>
            <ColorField value={heading.color} onChange={(color) => setHeading(index, { color })} />
            <select className="field" value={heading.align} onChange={(event) => setHeading(index, { align: event.target.value as HeadingStyle['align'] })}>
              <option value="start">{t('Start')}</option>
              <option value="center">{t('Centre')}</option>
              <option value="end">{t('End')}</option>
            </select>
          </div>
        </div>
      ))}
      <p className="hint">{t('These are the styles applied by the Title and Heading entries of the style menu. Any heading can still be formatted individually.')}</p>
    </>
  )
}

// ───────────────────────── Islamic components ─────────────────────────

const COMPONENT_NAMES: Record<ComponentKind, string> = { quran: 'Qur’an quotation', hadith: 'Ḥadīth quotation', scholar: 'Scholar quotation' }

export function ComponentFields({ format, kind, onChange }: { format: NoteFormat; kind: ComponentKind; onChange: (format: NoteFormat) => void }): ReactNode {
  const style = format.components[kind]
  const set = (patch: Partial<ComponentStyle>): void => onChange({ ...format, components: { ...format.components, [kind]: { ...style, ...patch } } })
  const fontOptions = useFontOptions()
  return (
    <>
      <Row label={t('Arabic font')}>
        <select className="field" value={style.arabicFont} onChange={(event) => set({ arabicFont: event.target.value })}>
          <option value="">{t('Same as the note')}</option>
          {fontOptions.arabic.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('Arabic size and colour')}>
        <NumberField value={style.arabicSizePt} min={9} max={40} step={0.5} suffix="pt" onChange={(arabicSizePt) => set({ arabicSizePt })} />
        <ColorField value={style.arabicColor} onChange={(arabicColor) => set({ arabicColor })} />
      </Row>
      <Row label={t('Arabic alignment')}>
        <Segmented
          value={style.arabicAlign}
          onChange={(arabicAlign) => set({ arabicAlign })}
          options={[
            { value: 'start', label: t('Right') },
            { value: 'center', label: t('Centre') },
            { value: 'justify', label: t('Justified') }
          ]}
        />
      </Row>
      <Row label={t('Translation')}>
        <ColorField value={style.translationColor} onChange={(translationColor) => set({ translationColor })} />
        <label className="row">
          <Switch on={style.translationItalic} onChange={(translationItalic) => set({ translationItalic })} /> {t('Italic')}
        </label>
      </Row>
      <Row label={t('Reference')}>
        <ColorField value={style.referenceColor} onChange={(referenceColor) => set({ referenceColor })} />
        <label className="row">
          <Switch on={style.referenceItalic} onChange={(referenceItalic) => set({ referenceItalic })} /> {t('Italic')}
        </label>
        <label className="row">
          <Switch on={style.referenceInline} onChange={(referenceInline) => set({ referenceInline })} /> {t('On the same line as the translation')}
        </label>
      </Row>
      <Row label={t('Frame')}>
        <Segmented
          value={style.frame}
          onChange={(frame) => set({ frame })}
          options={[
            { value: 'plain', label: t('None') },
            { value: 'bar', label: t('Side bar') },
            { value: 'box', label: t('Shaded box') }
          ]}
        />
        {style.frame === 'bar' && <ColorField value={style.accentColor} onChange={(accentColor) => set({ accentColor })} />}
        {style.frame === 'box' && <ColorField value={style.background} onChange={(background) => set({ background })} />}
      </Row>
      <Row label={t('Space above and below')}>
        <NumberField value={style.spacingPt} min={0} max={40} step={1} suffix="pt" onChange={(spacingPt) => set({ spacingPt })} />
      </Row>
      <p className="hint">{t('Applies to every')} {COMPONENT_NAMES[kind].toLowerCase()} {t('in this note. Individual blocks can override the frame, and their text can be formatted like any other text.')}</p>
    </>
  )
}

// ───────────────────────── Footnotes and page numbers ─────────────────────────

export function FootnoteFields({ format, onChange }: { format: NoteFormat; onChange: (format: NoteFormat) => void }): ReactNode {
  return (
    <>
      <Row label={t('Footnote numbering')}>
        <Segmented
          value={format.footnoteNumbering}
          onChange={(footnoteNumbering) => onChange({ ...format, footnoteNumbering })}
          options={[
            { value: 'page', label: t('Restart on each page') },
            { value: 'continuous', label: t('Continuous') }
          ]}
        />
      </Row>
      <Row label={t('Footnote text size')}>
        <NumberField value={format.footnoteSizePt} min={6} max={18} step={0.5} suffix="pt" onChange={(footnoteSizePt) => onChange({ ...format, footnoteSizePt })} />
      </Row>
    </>
  )
}
