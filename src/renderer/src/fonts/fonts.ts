/**
 * Bundled fonts.
 *
 * English fonts are registered through their @fontsource stylesheets. Arabic
 * fonts are registered by hand under an alias restricted to the Arabic Unicode
 * blocks: placing that alias first in a font stack makes the browser pick the
 * Arabic font for Arabic letters and the English font for everything else, so
 * the two can be chosen independently. The alias also carries a `size-adjust`
 * so Arabic can be scaled relative to the Latin text around it.
 */

// ── English / Latin ──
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

// ── Arabic ──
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

export interface EnglishFont {
  name: string
  kind: 'sans' | 'serif'
}

export const ENGLISH_FONTS: EnglishFont[] = [
  { name: 'Poppins', kind: 'sans' },
  { name: 'Carlito', kind: 'sans' },
  { name: 'Inter', kind: 'sans' },
  { name: 'Noto Serif', kind: 'serif' },
  { name: 'EB Garamond', kind: 'serif' },
  { name: 'Lora', kind: 'serif' }
]

interface ArabicFace {
  url: string
  weight: number
  style: 'normal' | 'italic'
}

export interface ArabicFont {
  name: string
  faces: ArabicFace[]
}

export const ARABIC_FONTS: ArabicFont[] = [
  {
    name: 'Amiri',
    faces: [
      { url: amiri400, weight: 400, style: 'normal' },
      { url: amiri400i, weight: 400, style: 'italic' },
      { url: amiri700, weight: 700, style: 'normal' }
    ]
  },
  { name: 'Amiri Quran', faces: [{ url: amiriQuran400, weight: 400, style: 'normal' }] },
  {
    name: 'Scheherazade New',
    faces: [
      { url: scheherazade400, weight: 400, style: 'normal' },
      { url: scheherazade700, weight: 700, style: 'normal' }
    ]
  },
  {
    name: 'Noto Naskh Arabic',
    faces: [
      { url: naskh400, weight: 400, style: 'normal' },
      { url: naskh700, weight: 700, style: 'normal' }
    ]
  },
  {
    name: 'Noto Kufi Arabic',
    faces: [
      { url: kufi400, weight: 400, style: 'normal' },
      { url: kufi700, weight: 700, style: 'normal' }
    ]
  }
]

/** Arabic, Arabic Supplement, Arabic Extended-A/B and both presentation-form blocks. */
const ARABIC_RANGE =
  'U+0600-06FF, U+0750-077F, U+0870-08FF, U+FB50-FDFF, U+FE70-FEFF, U+10E60-10E7F, U+1EE00-1EEFF'

const registered = new Set<string>()
let sheet: HTMLStyleElement | null = null

/**
 * Returns the CSS family name of an Arabic font at a given scale, registering
 * the alias on first use. Scale 1 = same size as the surrounding Latin text.
 */
export function arabicFamily(name: string, scale = 1): string {
  const font = ARABIC_FONTS.find((candidate) => candidate.name === name) ?? ARABIC_FONTS[0]
  const percent = Math.round(Math.min(2.5, Math.max(0.5, scale)) * 100)
  const alias = `Athar ${font.name} ${percent}`
  if (!registered.has(alias)) {
    registered.add(alias)
    if (!sheet) {
      sheet = document.createElement('style')
      sheet.dataset.athar = 'arabic-fonts'
      document.head.appendChild(sheet)
    }
    sheet.appendChild(
      document.createTextNode(
        font.faces
          .map(
            (face) =>
              `@font-face{font-family:"${alias}";src:url("${face.url}") format("woff2");font-weight:${face.weight};` +
              `font-style:${face.style};font-display:block;size-adjust:${percent}%;unicode-range:${ARABIC_RANGE};}`
          )
          .join('\n')
      )
    )
  }
  return alias
}

const FALLBACK_SANS = '"Inter", "Segoe UI", system-ui, sans-serif'
const FALLBACK_SERIF = '"Noto Serif", "Times New Roman", serif'

/** Full font stack for body text: Arabic alias first, then the English font, then fallbacks. */
export function fontStack(enFont: string, arFont: string, arScale = 1): string {
  const english = ENGLISH_FONTS.find((font) => font.name === enFont) ?? ENGLISH_FONTS[0]
  const fallback = english.kind === 'serif' ? FALLBACK_SERIF : FALLBACK_SANS
  return `"${arabicFamily(arFont, arScale)}", "${english.name}", ${fallback}`
}

export function isArabicFont(name: string): boolean {
  return ARABIC_FONTS.some((font) => font.name === name)
}

/** Wait until every font needed by currently rendered text has loaded. */
export async function fontsReady(): Promise<void> {
  try {
    await document.fonts.ready
  } catch {
    // Layout will simply be re-measured when fonts arrive.
  }
}
