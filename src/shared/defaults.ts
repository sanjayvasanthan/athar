import type {
  ComponentStyle,
  HeadingStyle,
  HeaderFooter,
  Honorific,
  NoteFormat,
  PageSetup,
  PageSizeName,
  Settings
} from './types'
import { DEFAULT_CUSTOM_ACCENT, isHexColour } from './accent'

/** Version 2 (Athar 1.1): Google Docs page sizes, headers and footers, comments, document languages. */
export const SCHEMA_VERSION = 2

/** Zoom a PDF book opens at the first time (136 %, where 100 % is the page's printed size in points). */
export const PDF_OPENING_ZOOM = 1.36
export const APP_NAME = 'Athar'
export const METHODOLOGY_STATEMENT =
  "Our Islamic methodology is to follow the Qur'an and Sunnah upon the understanding of the Salaf."

export type Platform = 'win32' | 'darwin' | 'linux' | string

/** Detect the platform in either process. */
export function currentPlatform(): Platform {
  if (typeof process !== 'undefined' && process.platform) return process.platform
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent
    if (/Mac/i.test(ua)) return 'darwin'
    if (/Win/i.test(ua)) return 'win32'
  }
  return 'linux'
}

const INCH = 25.4

/** Portrait dimensions in millimetres: exactly the sizes offered by Google Docs' Page setup. */
export const PAGE_SIZES: Record<Exclude<PageSizeName, 'Custom'>, { widthMm: number; heightMm: number; label: string }> = {
  Letter: { widthMm: 8.5 * INCH, heightMm: 11 * INCH, label: 'Letter (8.5" x 11")' },
  Tabloid: { widthMm: 11 * INCH, heightMm: 17 * INCH, label: 'Tabloid (11" x 17")' },
  Legal: { widthMm: 8.5 * INCH, heightMm: 14 * INCH, label: 'Legal (8.5" x 14")' },
  Statement: { widthMm: 5.5 * INCH, heightMm: 8.5 * INCH, label: 'Statement (5.5" x 8.5")' },
  Executive: { widthMm: 7.25 * INCH, heightMm: 10.5 * INCH, label: 'Executive (7.25" x 10.5")' },
  Folio: { widthMm: 8.5 * INCH, heightMm: 13 * INCH, label: 'Folio (8.5" x 13")' },
  A3: { widthMm: 297, heightMm: 420, label: 'A3 (29.7 cm x 42 cm)' },
  A4: { widthMm: 210, heightMm: 297, label: 'A4 (21 cm x 29.7 cm)' },
  A5: { widthMm: 148, heightMm: 210, label: 'A5 (14.8 cm x 21 cm)' },
  B4: { widthMm: 250, heightMm: 353, label: 'B4 (25 cm x 35.3 cm)' },
  B5: { widthMm: 176, heightMm: 250, label: 'B5 (17.6 cm x 25 cm)' }
}

export const MM_TO_PX = 96 / 25.4
export const PT_TO_PX = 96 / 72

/** Google Docs' default: US Letter, portrait, 1-inch margins. */
export function defaultPage(): PageSetup {
  return {
    size: 'Letter',
    widthMm: PAGE_SIZES.Letter.widthMm,
    heightMm: PAGE_SIZES.Letter.heightMm,
    orientation: 'portrait',
    margins: { top: INCH, right: INCH, bottom: INCH, left: INCH },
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

/**
 * Default fonts per platform. Windows ships Calibri (including its Arabic
 * letters), as used in Google Docs. macOS does not, so it uses Carlito, which
 * has identical letter widths, with Noto Naskh Arabic.
 */
export function defaultFonts(platform: Platform = currentPlatform()): { enFont: string; arFont: string } {
  return platform === 'win32' ? { enFont: 'Calibri', arFont: 'Calibri' } : { enFont: 'Carlito', arFont: 'Noto Naskh Arabic' }
}

export function defaultFormat(platform: Platform = currentPlatform()): NoteFormat {
  return {
    typography: {
      ...defaultFonts(platform),
      fontSizePt: 11,
      arScale: 1,
      lineHeight: 1.15,
      paragraphSpacingPt: 0,
      honorificScale: 0.9,
      honorificFont: ''
    },
    headings: [
      heading(14, { align: 'center' }),
      heading(13, { underline: true }),
      heading(12),
      heading(12, { color: '#1c4587' })
    ],
    components: {
      // Every block follows the note's own fonts and colours unless the note's styles change them.
      quran: component({ arabicSizePt: 17 }),
      hadith: component(),
      scholar: component({ referenceItalic: false })
    },
    footnoteNumbering: 'page',
    footnoteSizePt: 10,
    // Page numbers now live in the footer (see defaultHeaderFooter); this setting is kept for old files.
    pageNumbers: 'none'
  }
}

/** New notes start blank, as in Google Docs: page numbers are added from Insert ▸ Page numbers. */
export function defaultHeaderFooter(pageNumbers: NoteFormat['pageNumbers'] = 'none'): HeaderFooter {
  const footer =
    pageNumbers === 'none'
      ? null
      : { type: 'doc', content: [{ type: 'paragraph', attrs: { textAlign: pageNumbers === 'bottom-center' ? 'center' : 'right' }, content: [{ type: 'pageNumber' }] }] }
  return { header: null, footer, firstHeader: null, firstFooter: null, differentFirst: false }
}

/** "Allah" written with its shadda and superscript alif, so every font shows the marks. */
export const ALLAH = 'اللّٰه'

export function defaultHonorifics(): Honorific[] {
  return [
    { id: 'rahimahullah', arabic: `رحمه ${ALLAH}`, transliteration: 'Raḥimahullāh', quick: true, shortcut: 'Alt+1' },
    { id: 'hafizahullah', arabic: `حفظه ${ALLAH}`, transliteration: 'Ḥafiẓahullāh', quick: true, shortcut: 'Alt+2' },
    { id: 'sallallahu', arabic: `صلى ${ALLAH} عليه وسلم`, transliteration: 'Ṣallallāhu ʿalayhi wa sallam', quick: true, shortcut: 'Alt+3' },
    { id: 'subhanahu', arabic: 'سبحانه وتعالى', transliteration: 'Subḥānahu wa taʿālā', quick: true, shortcut: 'Alt+4' },
    { id: 'salla-glyph', arabic: 'ﷺ', transliteration: 'Ṣallallāhu ʿalayhi wa sallam (symbol)', quick: false, shortcut: '' },
    { id: 'alayhissalam', arabic: 'عليه السلام', transliteration: 'ʿAlayhis-salām', quick: false, shortcut: '' },
    { id: 'radiyallahu-anhu', arabic: `رضي ${ALLAH} عنه`, transliteration: 'Raḍiyallāhu ʿanhu', quick: false, shortcut: '' },
    { id: 'radiyallahu-anha', arabic: `رضي ${ALLAH} عنها`, transliteration: 'Raḍiyallāhu ʿanhā', quick: false, shortcut: '' },
    { id: 'radiyallahu-anhum', arabic: `رضي ${ALLAH} عنهم`, transliteration: 'Raḍiyallāhu ʿanhum', quick: false, shortcut: '' }
  ]
}

/** Raise when the built-in honorific buttons change, so unchanged older settings follow (see below). */
export const HONORIFIC_DEFAULTS = 2

/**
 * 1.1.1 made Subḥānahu wa taʿālā the fourth button (Alt+4) instead of ʿAlayhis-salām. Settings that still
 * have the old built-in arrangement get the new one, once; anyone who rearranged their honorifics keeps theirs.
 */
export function upgradeHonorificDefaults<T extends Partial<Settings>>(settings: T): T & { honorificDefaults: number } {
  if ((settings.honorificDefaults ?? 1) >= HONORIFIC_DEFAULTS) return settings as T & { honorificDefaults: number }
  const list = Array.isArray(settings.honorifics) ? settings.honorifics.map((entry) => ({ ...entry })) : null
  if (list) {
    const salam = list.findIndex((entry) => entry.id === 'alayhissalam')
    const subhanahu = list.findIndex((entry) => entry.id === 'subhanahu')
    const unchanged =
      salam >= 0 &&
      subhanahu >= 0 &&
      list[salam].quick &&
      list[salam].shortcut === 'Alt+4' &&
      !list[subhanahu].quick &&
      !list[subhanahu].shortcut
    if (unchanged) {
      list[subhanahu] = { ...list[subhanahu], quick: true, shortcut: 'Alt+4' }
      list[salam] = { ...list[salam], quick: false, shortcut: '' }
      // The buttons follow the order of the list, so Subḥānahu wa taʿālā takes the fourth place.
      ;[list[salam], list[subhanahu]] = [list[subhanahu], list[salam]]
      return { ...settings, honorifics: list, honorificDefaults: HONORIFIC_DEFAULTS }
    }
  }
  return { ...settings, honorificDefaults: HONORIFIC_DEFAULTS }
}

/** Raise when the built-in Qur'an / ḥadīth / scholar styles change, so unchanged older settings follow. */
export const COMPONENT_DEFAULTS = 3

/**
 * 1.2 stopped colouring ḥadīth translations green, stopped forcing Amiri Quran on Qur'an quotations and took the
 * blue side line and italics off scholar quotations:
 * blocks now follow the note's fonts and colours. Saved defaults for new notes that still have the old
 * built-in values get the new ones, once; a style someone chose themselves is kept.
 *
 * 1.5 makes "No frame" the default for scholar quotations: a scholar side bar saved as the default for new notes
 * (as older versions set it) becomes no frame, once.
 */
export function upgradeComponentDefaults<T extends Partial<Settings>>(settings: T): T & { componentDefaults: number } {
  const from = settings.componentDefaults ?? 1
  if (from >= COMPONENT_DEFAULTS) return settings as T & { componentDefaults: number }
  const components = settings.defaultFormat?.components
  if (!components?.quran || !components.hadith) return { ...settings, componentDefaults: COMPONENT_DEFAULTS }
  if (from === 2) {
    const scholar = components.scholar?.frame === 'bar' ? { ...components.scholar, frame: 'plain' as const } : components.scholar
    return { ...settings, defaultFormat: { ...settings.defaultFormat!, components: { ...components, scholar } }, componentDefaults: COMPONENT_DEFAULTS }
  }
  const quran = components.quran.arabicFont === 'Amiri Quran' ? { ...components.quran, arabicFont: '' } : components.quran
  const hadith = components.hadith.translationColor === '#274e13' ? { ...components.hadith, translationColor: '#000000' } : components.hadith
  // Scholar quotations lost their blue side line and italic attribution (the name is now written in the text).
  const oldScholar = components.scholar && components.scholar.frame === 'bar' && components.scholar.accentColor === '#5bb8f5' && components.scholar.referenceItalic && !components.scholar.referenceInline
  const scholar = oldScholar
    ? { ...components.scholar, frame: 'plain' as const, referenceItalic: false, referenceInline: true }
    : components.scholar?.frame === 'bar'
      ? { ...components.scholar, frame: 'plain' as const }
      : components.scholar
  return { ...settings, defaultFormat: { ...settings.defaultFormat!, components: { ...components, quran, hadith, scholar } }, componentDefaults: COMPONENT_DEFAULTS }
}

export function defaultSettings(platform: Platform = currentPlatform()): Settings {
  return {
    schemaVersion: SCHEMA_VERSION,
    onboardingDone: false,
    theme: 'white',
    accent: 'blue',
    customAccent: DEFAULT_CUSTOM_ACCENT,
    look: 'classic',
    defaultPage: defaultPage(),
    defaultFormat: defaultFormat(platform),
    honorifics: defaultHonorifics(),
    honorificDefaults: HONORIFIC_DEFAULTS,
    componentDefaults: COMPONENT_DEFAULTS,
    shortcuts: {},
    sort: { key: 'name', dir: 'asc' },
    sidebarWidth: 280,
    backup: { auto: 'weekly', keep: 5, folder: '', lastBackupAt: 0 },
    spellcheck: true,
    autosaveDelayMs: 800,
    uiLanguage: 'auto',
    defaultLanguages: ['en', 'ar'],
    drawing: { cursor: 'dot', cursorSize: 6 },
    myFonts: []
  }
}

const ACCENT_NAMES = ['blue', 'pink', 'lavender', 'green', 'mono', 'beige', 'red', 'custom']

/**
 * Keep the colour and look to ones this version knows. Cherry blossom became the custom colour (starting from
 * its pink), and the look first called Water is Ripple.
 */
export function normaliseAppearance(settings: Settings): Settings {
  let accent: string = settings.accent
  let look: string = settings.look
  let customAccent = settings.customAccent
  if (accent === 'cherry') {
    accent = 'custom'
    customAccent = '#ec6a95'
  }
  if (!ACCENT_NAMES.includes(accent)) accent = 'blue'
  if (!isHexColour(customAccent)) customAccent = DEFAULT_CUSTOM_ACCENT
  if (look === 'water') look = 'ripple'
  if (look !== 'classic' && look !== 'ripple' && look !== 'galaxy') look = 'classic'
  return { ...settings, accent: accent as Settings['accent'], customAccent, look: look as Settings['look'] }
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
  if (fallback === null) return (value === undefined ? null : value) as T
  return (value === undefined || value === null || typeof value !== typeof fallback ? fallback : value) as T
}

export const EMPTY_DOC = { type: 'doc', content: [{ type: 'paragraph' }] }
