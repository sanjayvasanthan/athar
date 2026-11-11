import { PAGE_SIZES } from '@shared/defaults'
import type { ComponentKind, ComponentStyle, HeadingStyle, NoteFormat, PageSetup, PageSizeName, PageStyle } from '@shared/types'
import type { ReactNode } from 'react'
import { Segmented, Switch } from '../../components/ui'
import { ARABIC_FONTS, ENGLISH_FONTS, fontStack } from '../../fonts/fonts'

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

// ───────────────────────── Page ─────────────────────────

const PAGE_STYLES: { value: PageStyle; label: string }[] = [
  { value: 'blank', label: 'Blank' },
  { value: 'lined', label: 'Lined' },
  { value: 'dotted', label: 'Dotted' },
  { value: 'grid', label: 'Grid' }
]

export function PageFields({ page, onChange }: { page: PageSetup; onChange: (page: PageSetup) => void }): ReactNode {
  const setSize = (size: PageSizeName): void => {
    if (size === 'Custom') onChange({ ...page, size })
    else onChange({ ...page, size, ...PAGE_SIZES[size] })
  }
  const setMargin = (side: keyof PageSetup['margins'], value: number): void => onChange({ ...page, margins: { ...page.margins, [side]: value } })
  return (
    <>
      <Row label="Paper size">
        <Segmented
          value={page.size}
          onChange={setSize}
          options={[
            { value: 'A4', label: 'A4' },
            { value: 'Letter', label: 'US Letter' },
            { value: 'Custom', label: 'Custom' }
          ]}
        />
      </Row>
      {page.size === 'Custom' && (
        <Row label="Custom size">
          <NumberField value={Math.round(page.widthMm * 10) / 10} min={80} max={600} step={1} suffix="mm wide" onChange={(widthMm) => onChange({ ...page, widthMm })} />
          <NumberField value={Math.round(page.heightMm * 10) / 10} min={80} max={900} step={1} suffix="mm tall" onChange={(heightMm) => onChange({ ...page, heightMm })} />
        </Row>
      )}
      <Row label="Orientation">
        <Segmented
          value={page.orientation}
          onChange={(orientation) => onChange({ ...page, orientation })}
          options={[
            { value: 'portrait', label: 'Portrait' },
            { value: 'landscape', label: 'Landscape' }
          ]}
        />
      </Row>
      <Row label="Margins (mm)">
        <span className="row" style={{ gap: 5 }}>
          <span className="hint">Top</span>
          <NumberField width={64} value={page.margins.top} min={0} max={80} step={0.5} onChange={(value) => setMargin('top', value)} />
        </span>
        <span className="row" style={{ gap: 5 }}>
          <span className="hint">Bottom</span>
          <NumberField width={64} value={page.margins.bottom} min={0} max={80} step={0.5} onChange={(value) => setMargin('bottom', value)} />
        </span>
        <span className="row" style={{ gap: 5 }}>
          <span className="hint">Left</span>
          <NumberField width={64} value={page.margins.left} min={0} max={80} step={0.5} onChange={(value) => setMargin('left', value)} />
        </span>
        <span className="row" style={{ gap: 5 }}>
          <span className="hint">Right</span>
          <NumberField width={64} value={page.margins.right} min={0} max={80} step={0.5} onChange={(value) => setMargin('right', value)} />
        </span>
      </Row>
      <Row label="Page style">
        <Segmented value={page.style} onChange={(style) => onChange({ ...page, style })} options={PAGE_STYLES} />
      </Row>
      <p className="hint" style={{ margin: '4px 0 0' }}>
        Pages are always white, in both the black and the white interface theme.
      </p>
    </>
  )
}

// ───────────────────────── Text ─────────────────────────

export function TypographyFields({ format, onChange }: { format: NoteFormat; onChange: (format: NoteFormat) => void }): ReactNode {
  const typography = format.typography
  const set = (patch: Partial<NoteFormat['typography']>): void => onChange({ ...format, typography: { ...typography, ...patch } })
  return (
    <>
      <Row label="English font">
        <select className="field" value={typography.enFont} onChange={(event) => set({ enFont: event.target.value })}>
          {ENGLISH_FONTS.map((font) => (
            <option key={font.name} value={font.name}>
              {font.name}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Arabic font">
        <select className="field" value={typography.arFont} onChange={(event) => set({ arFont: event.target.value })}>
          {ARABIC_FONTS.map((font) => (
            <option key={font.name} value={font.name}>
              {font.name}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Text size">
        <NumberField value={typography.fontSizePt} min={7} max={28} step={0.5} suffix="pt" onChange={(fontSizePt) => set({ fontSizePt })} />
      </Row>
      <Row label="Arabic size">
        <input type="range" min={0.8} max={1.8} step={0.05} value={typography.arScale} onChange={(event) => set({ arScale: Number(event.target.value) })} />
        <span className="hint">{Math.round(typography.arScale * 100)}% of the English size</span>
      </Row>
      <Row label="Line spacing">
        <NumberField value={typography.lineHeight} min={1} max={3} step={0.05} onChange={(lineHeight) => set({ lineHeight })} />
      </Row>
      <Row label="Space after paragraphs">
        <NumberField value={typography.paragraphSpacingPt} min={0} max={30} step={1} suffix="pt" onChange={(paragraphSpacingPt) => set({ paragraphSpacingPt })} />
      </Row>
      <Row label="Honorific size">
        <input type="range" min={0.6} max={1.3} step={0.05} value={typography.honorificScale} onChange={(event) => set({ honorificScale: Number(event.target.value) })} />
        <span className="hint">{Math.round(typography.honorificScale * 100)}% of the surrounding text</span>
      </Row>
      <div className="format-preview" style={{ fontFamily: fontStack(typography.enFont, typography.arFont, typography.arScale), fontSize: `${typography.fontSizePt}pt`, lineHeight: typography.lineHeight }}>
        Shaykh Ibn Bāz <span style={{ fontSize: `${typography.honorificScale}em` }}>رحمه الله</span> starts with <i>Bismillāhi ar-Raḥmān ar-Raḥīm</i> — بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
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
            <button type="button" className={`icon-btn ${heading.bold ? 'active' : ''}`} title="Bold" onClick={() => setHeading(index, { bold: !heading.bold })}>
              <b>B</b>
            </button>
            <button type="button" className={`icon-btn ${heading.italic ? 'active' : ''}`} title="Italic" onClick={() => setHeading(index, { italic: !heading.italic })}>
              <i>I</i>
            </button>
            <button type="button" className={`icon-btn ${heading.underline ? 'active' : ''}`} title="Underline" onClick={() => setHeading(index, { underline: !heading.underline })}>
              <u>U</u>
            </button>
            <ColorField value={heading.color} onChange={(color) => setHeading(index, { color })} />
            <select className="field" value={heading.align} onChange={(event) => setHeading(index, { align: event.target.value as HeadingStyle['align'] })}>
              <option value="start">Start</option>
              <option value="center">Centre</option>
              <option value="end">End</option>
            </select>
          </div>
        </div>
      ))}
      <p className="hint">These are the styles applied by the Title and Heading entries of the style menu. Any heading can still be formatted individually.</p>
    </>
  )
}

// ───────────────────────── Islamic components ─────────────────────────

const COMPONENT_NAMES: Record<ComponentKind, string> = { quran: 'Qur’an quotation', hadith: 'Ḥadīth quotation', scholar: 'Scholar quotation' }

export function ComponentFields({ format, kind, onChange }: { format: NoteFormat; kind: ComponentKind; onChange: (format: NoteFormat) => void }): ReactNode {
  const style = format.components[kind]
  const set = (patch: Partial<ComponentStyle>): void => onChange({ ...format, components: { ...format.components, [kind]: { ...style, ...patch } } })
  return (
    <>
      <Row label="Arabic font">
        <select className="field" value={style.arabicFont} onChange={(event) => set({ arabicFont: event.target.value })}>
          <option value="">Same as the note</option>
          {ARABIC_FONTS.map((font) => (
            <option key={font.name} value={font.name}>
              {font.name}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Arabic size and colour">
        <NumberField value={style.arabicSizePt} min={9} max={40} step={0.5} suffix="pt" onChange={(arabicSizePt) => set({ arabicSizePt })} />
        <ColorField value={style.arabicColor} onChange={(arabicColor) => set({ arabicColor })} />
      </Row>
      <Row label="Arabic alignment">
        <Segmented
          value={style.arabicAlign}
          onChange={(arabicAlign) => set({ arabicAlign })}
          options={[
            { value: 'start', label: 'Right' },
            { value: 'center', label: 'Centre' },
            { value: 'justify', label: 'Justified' }
          ]}
        />
      </Row>
      <Row label="Translation">
        <ColorField value={style.translationColor} onChange={(translationColor) => set({ translationColor })} />
        <label className="row">
          <Switch on={style.translationItalic} onChange={(translationItalic) => set({ translationItalic })} /> Italic
        </label>
      </Row>
      <Row label="Reference">
        <ColorField value={style.referenceColor} onChange={(referenceColor) => set({ referenceColor })} />
        <label className="row">
          <Switch on={style.referenceItalic} onChange={(referenceItalic) => set({ referenceItalic })} /> Italic
        </label>
        <label className="row">
          <Switch on={style.referenceInline} onChange={(referenceInline) => set({ referenceInline })} /> On the same line as the translation
        </label>
      </Row>
      <Row label="Frame">
        <Segmented
          value={style.frame}
          onChange={(frame) => set({ frame })}
          options={[
            { value: 'plain', label: 'None' },
            { value: 'bar', label: 'Side bar' },
            { value: 'box', label: 'Shaded box' }
          ]}
        />
        {style.frame === 'bar' && <ColorField value={style.accentColor} onChange={(accentColor) => set({ accentColor })} />}
        {style.frame === 'box' && <ColorField value={style.background} onChange={(background) => set({ background })} />}
      </Row>
      <Row label="Space above and below">
        <NumberField value={style.spacingPt} min={0} max={40} step={1} suffix="pt" onChange={(spacingPt) => set({ spacingPt })} />
      </Row>
      <p className="hint">Applies to every {COMPONENT_NAMES[kind].toLowerCase()} in this note. Individual blocks can override the frame, and their text can be formatted like any other text.</p>
    </>
  )
}

// ───────────────────────── Footnotes and page numbers ─────────────────────────

export function FootnoteFields({ format, onChange }: { format: NoteFormat; onChange: (format: NoteFormat) => void }): ReactNode {
  return (
    <>
      <Row label="Footnote numbering">
        <Segmented
          value={format.footnoteNumbering}
          onChange={(footnoteNumbering) => onChange({ ...format, footnoteNumbering })}
          options={[
            { value: 'page', label: 'Restart on each page' },
            { value: 'continuous', label: 'Continuous' }
          ]}
        />
      </Row>
      <Row label="Footnote text size">
        <NumberField value={format.footnoteSizePt} min={6} max={18} step={0.5} suffix="pt" onChange={(footnoteSizePt) => onChange({ ...format, footnoteSizePt })} />
      </Row>
      <Row label="Page numbers">
        <Segmented
          value={format.pageNumbers}
          onChange={(pageNumbers) => onChange({ ...format, pageNumbers })}
          options={[
            { value: 'none', label: 'None' },
            { value: 'bottom-right', label: 'Bottom right' },
            { value: 'bottom-center', label: 'Bottom centre' }
          ]}
        />
      </Row>
    </>
  )
}
