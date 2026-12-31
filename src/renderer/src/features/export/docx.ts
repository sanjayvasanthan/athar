import { pagePixels } from '@shared/defaults'
import { containsArabic } from '@shared/text'
import type { ComponentKind, NoteDoc, NoteFormat } from '@shared/types'
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  FootnoteReferenceRun,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  type ILevelsOptions,
  PageBreak,
  PageNumber,
  PageOrientation,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  convertMillimetersToTwip,
  type IParagraphOptions,
  type IRunOptions,
  type ParagraphChild
} from 'docx'
import type { PMJson } from './markdown'

/**
 * Convert a note to a Word document.
 *
 * Text is split into Arabic and non-Arabic runs so that each gets the right
 * font and is flagged right-to-left where needed; paragraphs that begin with
 * Arabic are marked bidirectional. Footnotes become real Word footnotes.
 * Handwriting is not included (Word has no equivalent that round-trips); use
 * PDF export to keep it.
 */

const ARABIC_RUN = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿][؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿\s‌-‏،؛؟.]*/g
const hex = (color: unknown): string | undefined => (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color.slice(1).toUpperCase() : undefined)
const halfPoints = (pt: number): number => Math.round(pt * 2)

interface RunStyle {
  sizePt?: number
  color?: string
  bold?: boolean
  italics?: boolean
  underline?: boolean
  arabicFont?: string
  arabicSizePt?: number
}

interface Context {
  root: PMJson
  format: NoteFormat
  footnotes: Record<number, { children: Paragraph[] }>
  images: Map<string, { data: Uint8Array; type: 'png' | 'jpg' | 'gif'; width: number; height: number }>
  contentWidthPx: number
  /** One numbering per list that has its own numbers or bullets, so each starts afresh instead of running on. */
  lists: { reference: string; levels: ILevelsOptions[] }[]
}

type LevelFormatValue = (typeof LevelFormat)[keyof typeof LevelFormat]
const NUMBER_FORMATS: Record<string, LevelFormatValue> = {
  decimal: LevelFormat.DECIMAL,
  'decimal-leading-zero': LevelFormat.DECIMAL_ZERO,
  'upper-alpha': LevelFormat.UPPER_LETTER,
  'lower-alpha': LevelFormat.LOWER_LETTER,
  'upper-roman': LevelFormat.UPPER_ROMAN,
  'lower-roman': LevelFormat.LOWER_ROMAN,
  'arabic-indic': LevelFormat.HINDI_NUMBERS
}
const BULLETS: Record<string, string> = { disc: '●', circle: '○', square: '■' }
const NESTED_NUMBERS = [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN]

/** Set up Word's numbering for one list and return its reference. */
function listNumbering(node: PMJson, context: Context, depth: number): string {
  const style = node.attrs?.listStyle ? String(node.attrs.listStyle) : null
  const ordered = node.type === 'orderedList'
  const reference = `athar-list-${context.lists.length + 1}`
  const start = Number(node.attrs?.start ?? 1)
  context.lists.push({
    reference,
    levels: Array.from({ length: 9 }, (_, level) => ({
      level,
      format: !ordered ? LevelFormat.BULLET : ((level === depth && style && NUMBER_FORMATS[style]) || NESTED_NUMBERS[Math.min(level, 2)]),
      // A bullet of one's own is stored as CSS text in quotation marks.
      text: ordered ? `%${level + 1}.` : style ? (BULLETS[style] ?? (style.replace(/["']/g, '').trim() || '●')) : ['●', '○', '■'][Math.min(level, 2)],
      alignment: AlignmentType.START,
      ...(level === depth && Number.isFinite(start) ? { start } : {}),
      style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } }
    }))
  })
  return reference
}

function startsRtl(node: PMJson): boolean {
  if (node.attrs?.dir === 'rtl') return true
  if (node.attrs?.dir === 'ltr') return false
  const text = plainText(node)
  const strong = /[A-Za-zÀ-ɏḀ-ỿ؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/.exec(text)
  return strong ? containsArabic(strong[0]) : false
}

function plainText(node: PMJson): string {
  if (node.type === 'footnote') return ''
  if (node.text) return node.text
  return (node.content ?? []).map(plainText).join('')
}

function runs(nodes: PMJson[] | undefined, context: Context, base: RunStyle = {}): ParagraphChild[] {
  const out: ParagraphChild[] = []
  const { typography } = context.format
  for (const node of nodes ?? []) {
    if (node.type === 'hardBreak') {
      out.push(new TextRun({ break: 1 }))
      continue
    }
    if (node.type === 'pageNumber') {
      out.push(new TextRun({ children: [node.attrs?.kind === 'total' ? PageNumber.TOTAL_PAGES : PageNumber.CURRENT], size: halfPoints(base.sizePt ?? typography.fontSizePt) }))
      continue
    }
    if (node.type === 'footnote') {
      const id = Object.keys(context.footnotes).length + 1
      context.footnotes[id] = { children: [new Paragraph({ bidirectional: startsRtl(node), children: runs(node.content, context, { sizePt: context.format.footnoteSizePt }) })] }
      out.push(new FootnoteReferenceRun(id))
      continue
    }
    if (node.type !== 'text' || !node.text) continue
    const marks = node.marks ?? []
    const mark = (type: string): { attrs?: Record<string, unknown> } | undefined => marks.find((entry) => entry.type === type)
    const textStyle = mark('textStyle')?.attrs ?? {}
    const explicitFont = typeof textStyle.fontFamily === 'string' ? textStyle.fontFamily : undefined
    const explicitSize = typeof textStyle.fontSize === 'string' ? parseFloat(textStyle.fontSize) : undefined
    const sizePt = explicitSize ?? base.sizePt ?? typography.fontSizePt
    const isHonorific = !!mark('honorific')
    const link = mark('link')

    // Split into Arabic and non-Arabic segments.
    const segments: { text: string; arabic: boolean }[] = []
    let last = 0
    for (const match of node.text.matchAll(ARABIC_RUN)) {
      if (match.index! > last) segments.push({ text: node.text.slice(last, match.index), arabic: false })
      segments.push({ text: match[0], arabic: true })
      last = match.index! + match[0].length
    }
    if (last < node.text.length) segments.push({ text: node.text.slice(last), arabic: false })

    const pieces: TextRun[] = segments.map((segment) => {
      const arabicFont = explicitFont && segment.arabic ? explicitFont : (base.arabicFont ?? typography.arFont)
      const latinFont = explicitFont && !segment.arabic ? explicitFont : typography.enFont
      const arabicSize = (base.arabicSizePt ?? sizePt * (explicitSize ? 1 : typography.arScale)) * (isHonorific ? typography.honorificScale / typography.arScale : 1)
      const size = segment.arabic ? arabicSize : sizePt
      const options: IRunOptions = {
        text: segment.text,
        bold: !!mark('bold') || base.bold,
        boldComplexScript: !!mark('bold') || base.bold,
        italics: !!mark('italic') || base.italics,
        italicsComplexScript: !!mark('italic') || base.italics,
        underline: mark('underline') || base.underline || link ? {} : undefined,
        strike: !!mark('strike'),
        superScript: !!mark('superscript'),
        subScript: !!mark('subscript'),
        color: link ? '1155CC' : (hex(textStyle.color) ?? base.color),
        size: halfPoints(size),
        sizeComplexScript: halfPoints(size),
        font: { ascii: latinFont, hAnsi: latinFont, cs: arabicFont, eastAsia: latinFont },
        rightToLeft: segment.arabic,
        shading: mark('highlight') ? { type: ShadingType.CLEAR, color: 'auto', fill: hex(mark('highlight')?.attrs?.color) ?? 'FFF59D' } : undefined
      }
      return new TextRun(options)
    })
    const href = typeof link?.attrs?.href === 'string' ? link.attrs.href : ''
    if (link && /^(https?|mailto):/i.test(href)) out.push(new ExternalHyperlink({ link: href, children: pieces }))
    else out.push(...pieces)
  }
  return out
}

function alignment(node: PMJson, fallback?: string): IParagraphOptions['alignment'] {
  const value = (node.attrs?.textAlign as string | undefined) ?? fallback
  switch (value) {
    case 'center':
      return AlignmentType.CENTER
    case 'right':
      return AlignmentType.RIGHT
    case 'left':
      return AlignmentType.LEFT
    case 'justify':
      return AlignmentType.BOTH
    case 'end':
      return AlignmentType.END
    default:
      return AlignmentType.START
  }
}

function paragraphSpacing(node: PMJson, context: Context): IParagraphOptions['spacing'] {
  const { typography } = context.format
  const lineHeight = Number(node.attrs?.lineHeight) || typography.lineHeight
  return {
    line: Math.round(lineHeight * 240),
    before: node.attrs?.spaceBefore != null ? Number(node.attrs.spaceBefore) * 20 : undefined,
    after: (node.attrs?.spaceAfter != null ? Number(node.attrs.spaceAfter) : typography.paragraphSpacingPt) * 20
  }
}

const HEADING_LEVELS = [HeadingLevel.TITLE, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3]

type Extra = Partial<IParagraphOptions>

function blockNodes(nodes: PMJson[] | undefined, context: Context, extra: Extra = {}, listDepth = -1): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = []
  for (const node of nodes ?? []) {
    switch (node.type) {
      case 'paragraph':
        out.push(new Paragraph({ ...extra, bidirectional: startsRtl(node), alignment: alignment(node), spacing: paragraphSpacing(node, context), children: runs(node.content, context) }))
        break
      case 'heading': {
        const index = Math.min(3, Math.max(0, Number(node.attrs?.level ?? 1) - 1))
        const style = context.format.headings[index]
        out.push(
          new Paragraph({
            ...extra,
            heading: HEADING_LEVELS[index],
            bidirectional: startsRtl(node),
            alignment: alignment(node, style.align),
            spacing: { before: index === 0 ? 0 : 240, after: 60 },
            keepNext: true,
            children: runs(node.content, context, { sizePt: style.sizePt, bold: style.bold, italics: style.italic, underline: style.underline, color: hex(style.color) })
          })
        )
        break
      }
      case 'bulletList':
      case 'orderedList': {
        const depth = listDepth + 1
        const level = Math.min(depth, 8)
        const reference = node.type === 'orderedList' || node.attrs?.listStyle ? listNumbering(node, context, level) : null
        for (const item of node.content ?? []) {
          let first = true
          for (const child of item.content ?? []) {
            if (child.type === 'bulletList' || child.type === 'orderedList') {
              out.push(...blockNodes([child], context, extra, depth))
            } else if (child.type === 'paragraph') {
              const numbering = first
                ? reference
                  ? { numbering: { reference, level } }
                  : { bullet: { level } }
                : { indent: { left: 720 * (depth + 1) } }
              out.push(new Paragraph({ ...extra, ...numbering, bidirectional: startsRtl(child), alignment: alignment(child), spacing: { ...paragraphSpacing(child, context), after: 0 }, children: runs(child.content, context) }))
              first = false
            } else {
              out.push(...blockNodes([child], context, extra, depth))
            }
          }
        }
        break
      }
      case 'blockquote':
        out.push(...blockNodes(node.content, context, { ...extra, indent: { left: 400 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'B9C4CF', space: 8 } } }, listDepth))
        break
      case 'callout': {
        // Word joins neighbouring paragraphs with the same borders into one box, so the lines sit above the first and below the last.
        const rule = { style: BorderStyle.SINGLE, size: 6, color: '000000', space: 4 }
        const ruled = node.attrs?.ruled ? { border: { top: rule, bottom: rule } } : {}
        out.push(...blockNodes(node.content, context, { ...extra, ...ruled, shading: { type: ShadingType.CLEAR, color: 'auto', fill: hex(node.attrs?.color) ?? 'F3F3F3' } }, listDepth))
        break
      }
      case 'horizontalRule':
        out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '8A8A8A', space: 1 } }, spacing: { after: 160 }, children: [] }))
        break
      case 'pageBreak':
        out.push(new Paragraph({ children: [new PageBreak()] }))
        break
      case 'image': {
        const image = context.images.get(String(node.attrs?.src ?? ''))
        if (image) {
          const widthFraction = typeof node.attrs?.width === 'string' ? parseFloat(node.attrs.width) / 100 : 1
          const maxWidth = context.contentWidthPx * (Number.isFinite(widthFraction) ? widthFraction : 1)
          const scale = Math.min(1, maxWidth / image.width)
          out.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: image.data, type: image.type, transformation: { width: Math.round(image.width * scale), height: Math.round(image.height * scale) } })] }))
        }
        break
      }
      case 'islamicBlock': {
        const kind = (node.attrs?.kind ?? 'quran') as ComponentKind
        const style = context.format.components[kind]
        const frame = (node.attrs?.frame as string | null) ?? style.frame
        const framing: Extra =
          frame === 'bar'
            ? { indent: { left: 280 }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: hex(style.accentColor) ?? '5BB8F5', space: 8 } } }
            : frame === 'box'
              ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: hex(style.background) ?? 'F3F8FD' } }
              : {}
        const [arabic, translation, reference] = node.content ?? []
        if (arabic?.content?.length) {
          out.push(
            new Paragraph({
              ...extra,
              ...framing,
              bidirectional: true,
              alignment: style.arabicAlign === 'center' ? AlignmentType.CENTER : style.arabicAlign === 'justify' ? AlignmentType.BOTH : AlignmentType.START,
              spacing: { before: style.spacingPt * 20, after: Math.round(context.format.typography.fontSizePt * context.format.typography.lineHeight * 20), line: Math.round(context.format.typography.lineHeight * 240) },
              children: runs(arabic.content, context, { sizePt: style.arabicSizePt, arabicSizePt: style.arabicSizePt, arabicFont: style.arabicFont || context.format.typography.arFont, color: hex(style.arabicColor) })
            })
          )
        }
        const translationRuns = runs(translation?.content, context, { color: hex(style.translationColor), italics: style.translationItalic })
        const referenceRuns = runs(reference?.content, context, { color: hex(style.referenceColor), italics: style.referenceItalic })
        if (style.referenceInline) {
          const children = [...translationRuns, ...(translationRuns.length && referenceRuns.length ? [new TextRun({ text: ' ' })] : []), ...referenceRuns]
          if (children.length) out.push(new Paragraph({ ...extra, ...framing, bidirectional: translation ? startsRtl(translation) : false, spacing: { after: style.spacingPt * 20 }, children }))
        } else {
          if (translationRuns.length) out.push(new Paragraph({ ...extra, ...framing, bidirectional: translation ? startsRtl(translation) : false, spacing: { after: referenceRuns.length ? 40 : style.spacingPt * 20 }, children: translationRuns }))
          if (referenceRuns.length) out.push(new Paragraph({ ...extra, ...framing, spacing: { after: style.spacingPt * 20 }, children: referenceRuns }))
        }
        break
      }
      case 'taskList':
        for (const item of node.content ?? []) {
          const checked = !!item.attrs?.checked
          item.content?.forEach((child, index) => {
            if (child.type === 'paragraph') {
              const box = index === 0 ? [new TextRun({ text: checked ? '☑ ' : '☐ ' })] : []
              out.push(new Paragraph({ ...extra, indent: { left: 360 * (listDepth + 2) }, bidirectional: startsRtl(child), spacing: { after: 0 }, children: [...box, ...runs(child.content, context, checked ? { color: '80868B' } : {})] }))
            } else out.push(...blockNodes([child], context, extra, listDepth + 1))
          })
        }
        break
      case 'tableOfContents':
        // Word builds its own table of contents from the heading styles; this paragraph lists the headings in place.
        for (const heading of collectHeadings(context.root)) {
          out.push(new Paragraph({ indent: { left: 360 * (heading.level - 1) }, spacing: { after: 40 }, children: [new TextRun({ text: heading.text, bold: heading.level === 1, color: '1155CC' })] }))
        }
        break
      case 'table': {
        const borderless = !!node.attrs?.borderless
        const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
        const borderWidth = typeof node.attrs?.borderWidth === 'number' ? node.attrs.borderWidth : 0.5
        const line = { style: BorderStyle.SINGLE, size: Math.max(2, Math.round(borderWidth * 8)), color: hex(node.attrs?.borderColor) ?? 'B5B5B5' }
        const border = borderless ? none : line
        const columnCount = Math.max(1, ...(node.content ?? []).map((row) => row.content?.length ?? 0))
        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: (node.content ?? []).map(
              (row) =>
                new TableRow({
                  children: (row.content ?? []).map((cell) => {
                    const children = blockNodes(cell.content, context)
                    return new TableCell({
                      width: { size: Math.floor(100 / columnCount), type: WidthType.PERCENTAGE },
                      columnSpan: Number(cell.attrs?.colspan ?? 1) || 1,
                      rowSpan: Number(cell.attrs?.rowspan ?? 1) || 1,
                      shading: cell.attrs?.background ? { type: ShadingType.CLEAR, color: 'auto', fill: hex(cell.attrs.background) ?? 'FFFFFF' } : cell.type === 'tableHeader' && !borderless ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F2F4F6' } : undefined,
                      borders: { top: border, bottom: border, left: border, right: border },
                      children: children.length ? children : [new Paragraph({ children: [] })]
                    })
                  })
                })
            )
          })
        )
        // Word needs a paragraph between consecutive tables and after a final table.
        out.push(new Paragraph({ children: [], spacing: { after: 0, line: 120 } }))
        break
      }
      default:
        if (node.content) out.push(...blockNodes(node.content, context, extra, listDepth))
    }
  }
  return out
}

/** Decode every embedded image once (Word needs the pixel size and raw bytes). */
async function collectImages(doc: PMJson): Promise<Context['images']> {
  const sources = new Set<string>()
  const walk = (node: PMJson): void => {
    if (node.type === 'image' && typeof node.attrs?.src === 'string') sources.add(node.attrs.src)
    node.content?.forEach(walk)
  }
  walk(doc)
  const images: Context['images'] = new Map()
  for (const src of sources) {
    try {
      const element = new Image()
      await new Promise((resolve, reject) => {
        element.onload = resolve
        element.onerror = reject
        element.src = src
      })
      // Re-encode through a canvas so every source format (WebP, SVG …) becomes PNG.
      const canvas = document.createElement('canvas')
      canvas.width = element.naturalWidth || 600
      canvas.height = element.naturalHeight || 400
      canvas.getContext('2d')!.drawImage(element, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (blob) images.set(src, { data: new Uint8Array(await blob.arrayBuffer()), type: 'png', width: canvas.width, height: canvas.height })
    } catch {
      // Skip images that cannot be decoded.
    }
  }
  return images
}

function collectHeadings(root: PMJson): { level: number; text: string }[] {
  const out: { level: number; text: string }[] = []
  const walk = (node: PMJson): void => {
    if (node.type === 'heading') {
      const text = plainText(node).trim()
      if (text) out.push({ level: Number(node.attrs?.level ?? 1), text })
      return
    }
    node.content?.forEach(walk)
  }
  walk(root)
  return out
}

export async function toDocx(note: NoteDoc, title: string): Promise<Uint8Array> {
  const content = note.content as PMJson
  const { format, page } = note
  const { width } = pagePixels(page)
  const marginLeftPx = (page.margins.left * 96) / 25.4
  const marginRightPx = (page.margins.right * 96) / 25.4
  const context: Context = { root: content, format, footnotes: {}, images: await collectImages(content), contentWidthPx: width - marginLeftPx - marginRightPx, lists: [] }
  const children = blockNodes(content.content, context)

  // Headers and footers, including the different first page.
  const hf = note.headerFooter
  const part = (json: unknown): Paragraph[] => {
    const nodes = (json as PMJson | null)?.content ?? []
    return nodes.map((paragraph) =>
      paragraph.type === 'horizontalRule'
        ? new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '8A8A8A', space: 1 } }, children: [] })
        : new Paragraph({ alignment: alignment(paragraph), bidirectional: startsRtl(paragraph), children: runs(paragraph.content, context) })
    )
  }
  const headers = hf?.header || (hf?.differentFirst && hf.firstHeader) ? { default: new Header({ children: part(hf.header) }), ...(hf.differentFirst ? { first: new Header({ children: part(hf.firstHeader) }) } : {}) } : undefined
  const footers = hf?.footer || (hf?.differentFirst && hf.firstFooter) ? { default: new Footer({ children: part(hf.footer) }), ...(hf.differentFirst ? { first: new Footer({ children: part(hf.firstFooter) }) } : {}) } : undefined

  const paper = hex(note.page.color)
  const document = new Document({
    title,
    ...(paper && paper !== 'FFFFFF' ? { background: { color: paper } } : {}),
    creator: 'Athar',
    styles: {
      default: {
        document: {
          run: { font: { ascii: format.typography.enFont, hAnsi: format.typography.enFont, cs: format.typography.arFont }, size: halfPoints(format.typography.fontSizePt) },
          paragraph: { spacing: { line: Math.round(format.typography.lineHeight * 240) } }
        }
      }
    },
    numbering: { config: context.lists },
    footnotes: context.footnotes,
    sections: [
      {
        properties: {
          titlePage: !!hf?.differentFirst,
          page: {
            size: {
              // docx swaps the dimensions itself when the orientation is landscape.
              width: convertMillimetersToTwip(page.widthMm),
              height: convertMillimetersToTwip(page.heightMm),
              orientation: page.orientation === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT
            },
            margin: {
              top: convertMillimetersToTwip(page.margins.top),
              right: convertMillimetersToTwip(page.margins.right),
              bottom: convertMillimetersToTwip(page.margins.bottom),
              left: convertMillimetersToTwip(page.margins.left)
            }
          }
        },
        headers,
        footers,
        children
      }
    ]
  })
  return new Uint8Array(await Packer.toArrayBuffer(document))
}
