import { MM_TO_PX, pagePixels } from '@shared/defaults'
import type { ComponentKind, NoteFormat, PageSetup } from '@shared/types'
import type { CSSProperties } from 'react'
import { ARABIC_SAFETY, arabicFamily, arabicLineHeightCss, fontInfo, fontStack, latinFamily, runFontStack } from '../../fonts/fonts'
import type { PaginationConfig } from './extensions/pagination'

export const PAGE_GAP = 22

export interface PageMetrics {
  width: number
  height: number
  marginTop: number
  marginRight: number
  marginBottom: number
  marginLeft: number
}

export function pageMetrics(page: PageSetup): PageMetrics {
  const { width, height } = pagePixels(page)
  // Keep at least a sliver of writable area even with extreme margin values.
  const clamp = (value: number, limit: number): number => Math.max(0, Math.min(value * MM_TO_PX, limit))
  return {
    width,
    height,
    marginTop: clamp(page.margins.top, height * 0.4),
    marginBottom: clamp(page.margins.bottom, height * 0.4),
    marginLeft: clamp(page.margins.left, width * 0.4),
    marginRight: clamp(page.margins.right, width * 0.4)
  }
}

export function paginationConfig(page: PageSetup, format: NoteFormat, gap: number, firstMarginTop?: number): PaginationConfig {
  const metrics = pageMetrics(page)
  return {
    pageWidth: metrics.width,
    pageHeight: metrics.height,
    marginTop: metrics.marginTop,
    firstMarginTop: firstMarginTop ?? metrics.marginTop,
    marginRight: metrics.marginRight,
    marginBottom: metrics.marginBottom,
    marginLeft: metrics.marginLeft,
    gap,
    footnoteNumbering: format.footnoteNumbering
  }
}

const COMPONENT_PREFIX: Record<ComponentKind, string> = { quran: 'q', hadith: 'h', scholar: 's' }

/**
 * Everything about a note's appearance is expressed as CSS custom properties on
 * the editor root, so changing a document setting restyles the whole note
 * without touching its content. (See styles/editor.css for where they are used.)
 */
export function noteCssVars(format: NoteFormat, page: PageSetup, gap: number): CSSProperties {
  const { typography } = format
  const metrics = pageMetrics(page)
  const english = fontInfo(typography.enFont)
  const fallback = `"${ARABIC_SAFETY()}", ${english.kind === 'serif' ? '"Noto Serif", "Times New Roman", serif' : '"Inter", "Segoe UI", system-ui, sans-serif'}`
  const docArabic = `"${arabicFamily(typography.arFont, typography.arScale) ?? ARABIC_SAFETY()}"`
  const docEnglish = `"${latinFamily(english.name)}"`

  const vars: Record<string, string | number> = {
    '--doc-ar': docArabic,
    '--doc-en': docEnglish,
    '--doc-fallback': fallback,
    '--doc-font': fontStack(typography.enFont, typography.arFont, typography.arScale),
    '--doc-size': `${typography.fontSizePt}pt`,
    '--doc-lh': typography.lineHeight,
    '--doc-pspace': `${typography.paragraphSpacingPt}pt`,
    '--honorific-scale': typography.honorificScale,
    '--fn-size': `${format.footnoteSizePt}pt`,
    '--pg-mt': `${metrics.marginTop}px`,
    '--pg-mr': `${metrics.marginRight}px`,
    '--pg-mb': `${metrics.marginBottom}px`,
    '--pg-ml': `${metrics.marginLeft}px`,
    '--pg-gap': `${gap}px`,
    '--content-h': `${metrics.height - metrics.marginTop - metrics.marginBottom}px`
  }

  // The note's paper colour (pages are white unless the note says otherwise).
  if (page.color && /^#[0-9a-f]{6}$/i.test(page.color)) {
    vars['--page'] = page.color
    // On a dark page the black text cursor cannot be seen: it turns white there.
    if (isDarkColour(page.color)) vars['--caret'] = '#ffffff'
  }

  // Honorifics follow the surrounding text unless the note pins them to one font.
  if (typography.honorificFont) vars['--honorific-font'] = runFontStack(typography.honorificFont)

  format.headings.forEach((heading, index) => {
    vars[`--h${index}-size`] = `${heading.sizePt}pt`
    vars[`--h${index}-weight`] = heading.bold ? 700 : 400
    vars[`--h${index}-style`] = heading.italic ? 'italic' : 'normal'
    vars[`--h${index}-deco`] = heading.underline ? 'underline' : 'none'
    vars[`--h${index}-color`] = heading.color
    vars[`--h${index}-align`] = heading.align
  })

  for (const kind of Object.keys(COMPONENT_PREFIX) as ComponentKind[]) {
    const style = format.components[kind]
    const prefix = `--${COMPONENT_PREFIX[kind]}`
    // Component Arabic has an explicit point size, so its font alias is used unscaled.
    const arabic = `"${arabicFamily(style.arabicFont || typography.arFont, 1) ?? ARABIC_SAFETY()}"`
    vars[`${prefix}-ar-font`] = `${arabic}, ${docEnglish}, ${fallback}`
    // The note's line spacing, as for Arabic pasted into an ordinary paragraph; more only for fonts whose marks need it.
    vars[`${prefix}-ar-lh`] = arabicLineHeightCss(style.arabicFont || typography.arFont)
    vars[`${prefix}-ar-size`] = `${style.arabicSizePt}pt`
    vars[`${prefix}-ar-color`] = style.arabicColor
    vars[`${prefix}-ar-align`] = style.arabicAlign
    vars[`${prefix}-tr-color`] = style.translationColor
    vars[`${prefix}-tr-style`] = style.translationItalic ? 'italic' : 'normal'
    vars[`${prefix}-ref-color`] = style.referenceColor
    vars[`${prefix}-ref-style`] = style.referenceItalic ? 'italic' : 'normal'
    vars[`${prefix}-ref-display`] = style.referenceInline ? 'inline' : 'block'
    vars[`${prefix}-accent`] = style.accentColor
    vars[`${prefix}-bg`] = style.background
    vars[`${prefix}-space`] = `${style.spacingPt}pt`
  }
  return vars as CSSProperties
}

/** data-* attributes that select each component's default frame in CSS. */
export function noteDataAttrs(format: NoteFormat): Record<string, string> {
  return {
    'data-q-frame': format.components.quran.frame,
    'data-h-frame': format.components.hadith.frame,
    'data-s-frame': format.components.scholar.frame
  }
}

/** Whether a #rrggbb colour is dark enough that black does not show up on it (relative luminance below 0.25). */
export function isDarkColour(hex: string): boolean {
  const channel = (index: number): number => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5) < 0.25
}
