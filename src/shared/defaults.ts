import type {
  ComponentStyle,
  HeadingStyle,
  Honorific,
  NoteFormat,
  PageSetup,
  PageSizeName,
  Settings
} from './types'

export const SCHEMA_VERSION = 1
export const APP_NAME = 'Athar'
export const METHODOLOGY_STATEMENT =
  "Our Islamic methodology is to follow the Qur'an and Sunnah upon the understanding of the Salaf."

/** Portrait dimensions in millimetres. */
export const PAGE_SIZES: Record<Exclude<PageSizeName, 'Custom'>, { widthMm: number; heightMm: number }> = {
  A4: { widthMm: 210, heightMm: 297 },
  Letter: { widthMm: 215.9, heightMm: 279.4 }
}

export const MM_TO_PX = 96 / 25.4
export const PT_TO_PX = 96 / 72

export function defaultPage(): PageSetup {
  return {
    size: 'A4',
    ...PAGE_SIZES.A4,
    orientation: 'portrait',
    margins: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
    style: 'blank'
  }
}

/** Effective page size in CSS pixels after applying orientation. */
export function pagePixels(page: PageSetup): { width: number; height: number } {
  const w = page.widthMm * MM_TO_PX
  const h = page.heightMm * MM_TO_PX
  return page.orientation === 'landscape' ? { width: h, height: w } : { width: w, height: h }
}

const heading = (sizePt: number, extra: Partial<HeadingStyle> = {}): HeadingStyle => ({
  sizePt,
  bold: true,
  italic: false,
  underline: false,
  color: '#000000',
  align: 'start',
  ...extra
})

const component = (extra: Partial<ComponentStyle> = {}): ComponentStyle => ({
  arabicFont: '',
  arabicSizePt: 16,
  arabicColor: '#000000',
  arabicAlign: 'start',
  translationColor: '#000000',
  translationItalic: false,
  referenceColor: '#000000',
  referenceItalic: true,
  referenceInline: true,
  frame: 'plain',
  accentColor: '#5bb8f5',
  background: '#f3f8fd',
  spacingPt: 8,
  ...extra
})

export function defaultFormat(): NoteFormat {
  return {
    typography: {
      enFont: 'Poppins',
      arFont: 'Amiri',
      fontSizePt: 11,
      arScale: 1.25,
      lineHeight: 1.5,
      paragraphSpacingPt: 0,
      honorificScale: 0.9
    },
    headings: [
      heading(14, { align: 'center' }),
      heading(13, { underline: true }),
      heading(12),
      heading(12, { color: '#1c4587' })
    ],
    components: {
      quran: component({ arabicFont: 'Amiri Quran', arabicSizePt: 17 }),
      hadith: component({ translationColor: '#274e13' }),
      scholar: component({ frame: 'bar', referenceInline: false })
    },
    footnoteNumbering: 'page',
    footnoteSizePt: 10,
    pageNumbers: 'bottom-right'
  }
}

export function defaultHonorifics(): Honorific[] {
  return [
    { id: 'rahimahullah', arabic: 'رحمه الله', transliteration: 'Raḥimahullāh', quick: true, shortcut: 'Alt+1' },
    { id: 'hafizahullah', arabic: 'حفظه الله', transliteration: 'Ḥafiẓahullāh', quick: true, shortcut: 'Alt+2' },
    {
      id: 'sallallahu',
      arabic: 'صلى الله عليه وسلم',
      transliteration: 'Ṣallallāhu ʿalayhi wa sallam',
      quick: true,
      shortcut: 'Alt+3'
    },
    { id: 'alayhissalam', arabic: 'عليه السلام', transliteration: 'ʿAlayhis-salām', quick: true, shortcut: 'Alt+4' },
    { id: 'salla-glyph', arabic: 'ﷺ', transliteration: 'Ṣallallāhu ʿalayhi wa sallam (symbol)', quick: false, shortcut: '' },
    { id: 'subhanahu', arabic: 'سبحانه وتعالى', transliteration: 'Subḥānahu wa taʿālā', quick: false, shortcut: '' },
    { id: 'radiyallahu-anhu', arabic: 'رضي الله عنه', transliteration: 'Raḍiyallāhu ʿanhu', quick: false, shortcut: '' },
    { id: 'radiyallahu-anha', arabic: 'رضي الله عنها', transliteration: 'Raḍiyallāhu ʿanhā', quick: false, shortcut: '' },
    { id: 'radiyallahu-anhum', arabic: 'رضي الله عنهم', transliteration: 'Raḍiyallāhu ʿanhum', quick: false, shortcut: '' }
  ]
}

export function defaultSettings(): Settings {
  return {
    schemaVersion: SCHEMA_VERSION,
    onboardingDone: false,
    theme: 'black',
    defaultPage: defaultPage(),
    defaultFormat: defaultFormat(),
    honorifics: defaultHonorifics(),
    shortcuts: {},
    sort: { key: 'name', dir: 'asc' },
    sidebarWidth: 280,
    backup: { auto: 'weekly', keep: 5, folder: '', lastBackupAt: 0 },
    spellcheck: false,
    autosaveDelayMs: 800
  }
}

/** Fill in any fields missing from `value` using `fallback` (recursively for plain objects). */
export function withDefaults<T>(value: unknown, fallback: T): T {
  if (Array.isArray(fallback)) return (Array.isArray(value) ? value : fallback) as T
  if (fallback !== null && typeof fallback === 'object') {
    const src = value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
    const out: Record<string, unknown> = { ...src }
    for (const [k, v] of Object.entries(fallback as Record<string, unknown>)) {
      out[k] = withDefaults(src[k], v)
    }
    return out as T
  }
  return (value === undefined || value === null || typeof value !== typeof fallback ? fallback : value) as T
}

export const EMPTY_DOC = { type: 'doc', content: [{ type: 'paragraph' }] }
