/**
 * Fonts.
 *
 * Three kinds of font are offered, as in Google Docs:
 *  - bundled fonts that ship inside Athar (free licences), always available;
 *  - common system fonts such as Calibri, Arial and Times New Roman, shown when
 *    the computer has them (Calibri falls back to Carlito, which has identical
 *    letter widths, so layout never changes);
 *  - any other installed font, added through "More fonts".
 *
 * A note has an English font and an Arabic font. Each Arabic font is registered
 * under an alias restricted to the Arabic Unicode blocks and placed first in the
 * font stack, so Arabic letters come from the Arabic font and everything else
 * from the English font. The alias also carries a `size-adjust`, which is how
 * the Arabic size relative to English is applied.
 */

// ── Bundled English / Latin ──
import '@fontsource/poppins/400.css'
import '@fontsource/poppins/400-italic.css'
import '@fontsource/poppins/500.css'
import '@fontsource/poppins/600.css'
import '@fontsource/poppins/700.css'
import '@fontsource/poppins/700-italic.css'
import '@fontsource/carlito/400.css'
import '@fontsource/carlito/400-italic.css'
import '@fontsource/carlito/700.css'
import '@fontsource/carlito/700-italic.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/400-italic.css'
import '@fontsource/inter/700.css'
import '@fontsource/inter/700-italic.css'
import '@fontsource/noto-serif/400.css'
import '@fontsource/noto-serif/400-italic.css'
import '@fontsource/noto-serif/700.css'
import '@fontsource/noto-serif/700-italic.css'
import '@fontsource/eb-garamond/400.css'
import '@fontsource/eb-garamond/400-italic.css'
import '@fontsource/eb-garamond/700.css'
import '@fontsource/eb-garamond/700-italic.css'
import '@fontsource/lora/400.css'
import '@fontsource/lora/400-italic.css'
import '@fontsource/lora/700.css'
import '@fontsource/lora/700-italic.css'

// Carlito files, used as the fallback inside the "Calibri" family.
import carlitoLatin400 from '@fontsource/carlito/files/carlito-latin-400-normal.woff2?url'
import carlitoLatin400i from '@fontsource/carlito/files/carlito-latin-400-italic.woff2?url'
import carlitoLatin700 from '@fontsource/carlito/files/carlito-latin-700-normal.woff2?url'
import carlitoLatin700i from '@fontsource/carlito/files/carlito-latin-700-italic.woff2?url'
import carlitoExt400 from '@fontsource/carlito/files/carlito-latin-ext-400-normal.woff2?url'
import carlitoExt400i from '@fontsource/carlito/files/carlito-latin-ext-400-italic.woff2?url'
import carlitoExt700 from '@fontsource/carlito/files/carlito-latin-ext-700-normal.woff2?url'
import carlitoExt700i from '@fontsource/carlito/files/carlito-latin-ext-700-italic.woff2?url'

// ── Bundled Arabic ──
import amiri400 from '@fontsource/amiri/files/amiri-arabic-400-normal.woff2?url'
import amiri400i from '@fontsource/amiri/files/amiri-arabic-400-italic.woff2?url'
import amiri700 from '@fontsource/amiri/files/amiri-arabic-700-normal.woff2?url'
import amiriQuran400 from '@fontsource/amiri-quran/files/amiri-quran-arabic-400-normal.woff2?url'
import naskh400 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.woff2?url'
import naskh700 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-700-normal.woff2?url'
import scheherazade400 from '@fontsource/scheherazade-new/files/scheherazade-new-arabic-400-normal.woff2?url'
import scheherazade700 from '@fontsource/scheherazade-new/files/scheherazade-new-arabic-700-normal.woff2?url'
import kufi400 from '@fontsource/noto-kufi-arabic/files/noto-kufi-arabic-arabic-400-normal.woff2?url'
import kufi700 from '@fontsource/noto-kufi-arabic/files/noto-kufi-arabic-arabic-700-normal.woff2?url'

interface Face {
  /** CSS `src` value, e.g. url("…") format("woff2") or local("Calibri Bold"). */
  src: string
  weight: number
  style: 'normal' | 'italic'
}

export interface FontInfo {
  name: string
  kind: 'sans' | 'serif' | 'mono'
  source: 'bundled' | 'system'
  /** Can draw Arabic letters. */
  arabic: boolean
  /** Can draw Latin letters. */
  latin: boolean
  /** Faces used when the font is an Arabic font (system fonts: local() names). */
  arabicFaces: Face[]
}

const url = (file: string): string => `url("${file}") format("woff2")`
const local = (...names: string[]): string => names.map((name) => `local("${name}")`).join(', ')

const systemFaces = (regular: string, bold?: string, italic?: string): Face[] => [
  { src: local(regular), weight: 400, style: 'normal' },
  ...(bold ? [{ src: local(bold), weight: 700, style: 'normal' as const }] : []),
  ...(italic ? [{ src: local(italic), weight: 400, style: 'italic' as const }] : [])
]

const bundledArabic = (faces: [string, number, 'normal' | 'italic'][]): Face[] => faces.map(([file, weight, style]) => ({ src: url(file), weight, style }))

/** The standard font list (Google Docs' everyday fonts that exist offline, plus Athar's bundled fonts). */
export const FONTS: FontInfo[] = [
  { name: 'Calibri', kind: 'sans', source: 'system', latin: true, arabic: true, arabicFaces: systemFaces('Calibri', 'Calibri Bold', 'Calibri Italic') },
  { name: 'Arial', kind: 'sans', source: 'system', latin: true, arabic: true, arabicFaces: systemFaces('Arial', 'Arial Bold', 'Arial Italic') },
  { name: 'Times New Roman', kind: 'serif', source: 'system', latin: true, arabic: true, arabicFaces: systemFaces('Times New Roman', 'Times New Roman Bold', 'Times New Roman Italic') },
  { name: 'Cambria', kind: 'serif', source: 'system', latin: true, arabic: false, arabicFaces: [] },
  { name: 'Georgia', kind: 'serif', source: 'system', latin: true, arabic: false, arabicFaces: [] },
  { name: 'Verdana', kind: 'sans', source: 'system', latin: true, arabic: false, arabicFaces: [] },
  { name: 'Tahoma', kind: 'sans', source: 'system', latin: true, arabic: true, arabicFaces: systemFaces('Tahoma', 'Tahoma Bold') },
  { name: 'Segoe UI', kind: 'sans', source: 'system', latin: true, arabic: true, arabicFaces: systemFaces('Segoe UI', 'Segoe UI Bold', 'Segoe UI Italic') },
  { name: 'Trebuchet MS', kind: 'sans', source: 'system', latin: true, arabic: false, arabicFaces: [] },
  { name: 'Courier New', kind: 'mono', source: 'system', latin: true, arabic: true, arabicFaces: systemFaces('Courier New', 'Courier New Bold') },
  { name: 'Comic Sans MS', kind: 'sans', source: 'system', latin: true, arabic: false, arabicFaces: [] },
  { name: 'Carlito', kind: 'sans', source: 'bundled', latin: true, arabic: false, arabicFaces: [] },
  { name: 'Poppins', kind: 'sans', source: 'bundled', latin: true, arabic: false, arabicFaces: [] },
  { name: 'Inter', kind: 'sans', source: 'bundled', latin: true, arabic: false, arabicFaces: [] },
  { name: 'Noto Serif', kind: 'serif', source: 'bundled', latin: true, arabic: false, arabicFaces: [] },
  { name: 'EB Garamond', kind: 'serif', source: 'bundled', latin: true, arabic: false, arabicFaces: [] },
  { name: 'Lora', kind: 'serif', source: 'bundled', latin: true, arabic: false, arabicFaces: [] },
  {
    name: 'Amiri',
    kind: 'serif',
    source: 'bundled',
    latin: false,
    arabic: true,
    arabicFaces: bundledArabic([
      [amiri400, 400, 'normal'],
      [amiri400i, 400, 'italic'],
      [amiri700, 700, 'normal']
    ])
  },
  { name: 'Amiri Quran', kind: 'serif', source: 'bundled', latin: false, arabic: true, arabicFaces: bundledArabic([[amiriQuran400, 400, 'normal']]) },
  {
    name: 'Scheherazade New',
    kind: 'serif',
    source: 'bundled',
    latin: false,
    arabic: true,
    arabicFaces: bundledArabic([
      [scheherazade400, 400, 'normal'],
      [scheherazade700, 700, 'normal']
    ])
  },
  {
    name: 'Noto Naskh Arabic',
    kind: 'serif',
    source: 'bundled',
    latin: false,
    arabic: true,
    arabicFaces: bundledArabic([
      [naskh400, 400, 'normal'],
      [naskh700, 700, 'normal']
    ])
  },
  {
    name: 'Noto Kufi Arabic',
    kind: 'sans',
    source: 'bundled',
    latin: false,
    arabic: true,
    arabicFaces: bundledArabic([
      [kufi400, 400, 'normal'],
      [kufi700, 700, 'normal']
    ])
  }
]

/** Arabic, Arabic Supplement, Arabic Extended-A/B and both presentation-form blocks. */
const ARABIC_RANGE = 'U+0600-06FF, U+0750-077F, U+0870-08FF, U+FB50-FDFF, U+FE70-FEFF, U+10E60-10E7F, U+1EE00-1EEFF'
const LATIN_RANGE = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD'
const LATIN_EXT_RANGE = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF'

let sheet: HTMLStyleElement | null = null
const registered = new Set<string>()

function addCss(key: string, css: string): void {
  if (registered.has(key)) return
  registered.add(key)
  if (!sheet) {
    sheet = document.createElement('style')
    sheet.dataset.athar = 'fonts'
    document.head.appendChild(sheet)
  }
  sheet.appendChild(document.createTextNode(css))
}

/**
 * "Athar Calibri": the installed Calibri, with Carlito standing in for any
 * style the computer does not have. Both have the same letter widths.
 */
function registerCalibri(): string {
  const family = 'Athar Calibri'
  const faces: [string, string, number, 'normal' | 'italic', string][] = [
    ['Calibri', carlitoLatin400, 400, 'normal', LATIN_RANGE],
    ['Calibri Italic', carlitoLatin400i, 400, 'italic', LATIN_RANGE],
    ['Calibri Bold', carlitoLatin700, 700, 'normal', LATIN_RANGE],
    ['Calibri Bold Italic', carlitoLatin700i, 700, 'italic', LATIN_RANGE],
    ['Calibri', carlitoExt400, 400, 'normal', LATIN_EXT_RANGE],
    ['Calibri Italic', carlitoExt400i, 400, 'italic', LATIN_EXT_RANGE],
    ['Calibri Bold', carlitoExt700, 700, 'normal', LATIN_EXT_RANGE],
    ['Calibri Bold Italic', carlitoExt700i, 700, 'italic', LATIN_EXT_RANGE]
  ]
  addCss(
    family,
    faces
      .map(([localName, file, weight, style, range]) => `@font-face{font-family:"${family}";src:${local(localName, localName.replace(/ /g, '-'))}, ${url(file)};font-weight:${weight};font-style:${style};font-display:block;unicode-range:${range};}`)
      .join('\n')
  )
  return family
}

/** Fonts added from "More fonts" are not known in advance: describe them on the fly. */
export function fontInfo(name: string): FontInfo {
  return (
    FONTS.find((font) => font.name === name) ?? {
      name,
      kind: 'sans',
      source: 'system',
      latin: true,
      arabic: true,
      arabicFaces: systemFaces(name, `${name} Bold`, `${name} Italic`)
    }
  )
}

/** CSS family name that draws Latin text in `name`. */
export function latinFamily(name: string): string {
  return name === 'Calibri' ? registerCalibri() : name
}

/**
 * CSS family name of the Arabic alias of a font at a given scale, registering it
 * on first use. Returns null for fonts that cannot draw Arabic.
 */
export function arabicFamily(name: string, scale = 1): string | null {
  const font = fontInfo(name)
  if (!font.arabic || !font.arabicFaces.length) return null
  const percent = Math.round(Math.min(2.5, Math.max(0.5, scale)) * 100)
  const alias = `Athar ${font.name} ${percent}`
  addCss(
    alias,
    font.arabicFaces
      .map((face) => `@font-face{font-family:"${alias}";src:${face.src};font-weight:${face.weight};font-style:${face.style};font-display:block;size-adjust:${percent}%;unicode-range:${ARABIC_RANGE};}`)
      .join('\n')
  )
  return alias
}

const GENERIC: Record<FontInfo['kind'], string> = {
  sans: '"Inter", "Segoe UI", system-ui, sans-serif',
  serif: '"Noto Serif", "Times New Roman", serif',
  mono: '"Courier New", monospace'
}

/** Arabic that no chosen font can draw falls back to this bundled font, so it never shows as boxes. */
export const ARABIC_SAFETY = (): string => arabicFamily('Noto Naskh Arabic', 1)!

/** Full font stack for body text: Arabic alias first, then the English font, then fallbacks. */
export function fontStack(enFont: string, arFont: string, arScale = 1): string {
  const english = fontInfo(enFont)
  const arabic = arabicFamily(arFont, arScale)
  return [arabic && `"${arabic}"`, `"${latinFamily(english.name)}"`, `"${ARABIC_SAFETY()}"`, GENERIC[english.kind]].filter(Boolean).join(', ')
}

/**
 * Font stack for a run of text given a font from the toolbar: the chosen font
 * draws whatever it can (Arabic and Latin), and the note's own fonts fill in the rest.
 */
export function runFontStack(name: string): string {
  registerRunLineHeight(name)
  const arabic = arabicFamily(name, 1)
  return [arabic && `"${arabic}"`, `"${latinFamily(name)}"`, 'var(--doc-ar)', 'var(--doc-en)', 'var(--doc-fallback)'].filter(Boolean).join(', ')
}

// ───────────────────────── Room for the ḥarakāt ─────────────────────────

/**
 * Height of fully vowelled Arabic in each bundled font, from the top of the highest mark to the bottom
 * of the lowest, in ems (measured with a sample full of shaddas, small alifs and kasras).
 * Installed fonts are measured on this computer instead; for reference, Calibri is 1.31, Segoe UI 1.38,
 * Courier New 1.27, Arial and Times New Roman 1.18, and Tahoma 1.53.
 */
const BUNDLED_INK: Record<string, number> = { Amiri: 2.04, 'Amiri Quran': 2.01, 'Scheherazade New': 1.96, 'Noto Kufi Arabic': 1.68, 'Noto Naskh Arabic': 1.52 }
const VOWELLED = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ فَسَيَكْفِيكَهُمُ إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ لِيُؤْتِيَ'
/** Fonts taller than this need more than ordinary line spacing, or the marks of one line touch the next. */
const TALL_INK = 1.45
const inkCache = new Map<string, number>()

function arabicInk(name: string): number {
  const known = BUNDLED_INK[name] ?? inkCache.get(name)
  if (known !== undefined) return known
  let ink = 0
  try {
    const context = document.createElement('canvas').getContext('2d')
    if (context) {
      context.font = `100px "${name}", monospace`
      const metrics = context.measureText(VOWELLED)
      ink = (metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) / 100
    }
  } catch {
    // Measuring is only a refinement: without it the note's own spacing is used.
  }
  inkCache.set(name, ink)
  return ink
}

/**
 * Line height that keeps the ḥarakāt of one line of this font clear of the next, or null when the
 * note's ordinary spacing is already enough (Calibri, Arial, Times New Roman, Segoe UI, Courier New).
 * Fonts with tall marks (Amiri, Amiri Quran, Scheherazade New, Noto Kufi, Noto Naskh, Tahoma) need more.
 */
export function arabicLineHeight(name: string): number | null {
  if (!fontInfo(name).arabic) return null
  const ink = arabicInk(name)
  return ink > TALL_INK ? Math.round(ink * 0.9 * 20) / 20 : null
}

/** CSS line-height for Arabic in a font: the note's spacing, raised only as far as the font needs. */
export function arabicLineHeightCss(name: string): string {
  const needed = arabicLineHeight(name)
  return needed ? `max(var(--doc-lh), ${needed})` : 'var(--doc-lh)'
}

/** Words given a tall font from the toolbar inside a quotation's Arabic get the room they need too. */
function registerRunLineHeight(name: string): void {
  if (typeof document === 'undefined' || registered.has(`lh:${name}`)) return
  const needed = arabicLineHeight(name)
  if (!needed) {
    registered.add(`lh:${name}`)
    return
  }
  addCss(`lh:${name}`, `.note-content .ib-arabic [data-font="${CSS.escape(name)}"]{line-height:max(var(--doc-lh), ${needed});}`)
}

// ───────────────────────── Availability ─────────────────────────

let installed: Set<string> | null = null

/**
 * Names of the font families installed on this computer, via the Local Font
 * Access API. Falls back to measuring text when the API is unavailable.
 */
export async function installedFonts(): Promise<string[]> {
  if (installed) return [...installed].sort((a, b) => a.localeCompare(b))
  const names = new Set<string>()
  try {
    const query = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts
    if (query) for (const font of await query()) names.add(font.family)
  } catch {
    // Permission refused or API missing: fall through to the measurement check.
  }
  if (!names.size) for (const font of FONTS) if (font.source === 'system' && measureAvailable(font.name)) names.add(font.name)
  installed = names
  return [...names].sort((a, b) => a.localeCompare(b))
}

function measureAvailable(name: string): boolean {
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return false
  const sample = 'mmmmmmmmmmlli1WQ@#'
  return ['monospace', 'serif', 'sans-serif'].some((generic) => {
    context.font = `48px ${generic}`
    const base = context.measureText(sample).width
    context.font = `48px "${name}", ${generic}`
    return context.measureText(sample).width !== base
  })
}

/** Is a system font usable here? Bundled fonts always are; Calibri always is (Carlito stands in). */
export function isFontAvailable(name: string): boolean {
  const font = fontInfo(name)
  if (font.source === 'bundled' || name === 'Calibri') return true
  if (installed) return installed.has(name)
  return measureAvailable(name)
}

/** Wait until every font needed by currently rendered text has loaded. */
export async function fontsReady(): Promise<void> {
  try {
    await document.fonts.ready
  } catch {
    // Layout will simply be re-measured when fonts arrive.
  }
}

// Kept for code that only needs to know whether a name is one of the Arabic-only fonts.
export function isArabicOnlyFont(name: string): boolean {
  const font = fontInfo(name)
  return font.arabic && !font.latin
}
