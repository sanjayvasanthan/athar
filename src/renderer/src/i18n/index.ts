import { UI_LANGUAGES, fillPlaceholders } from '@shared/uiLanguage'
import { create } from 'zustand'

/**
 * Interface translations.
 *
 * Source strings are written in English directly in the code: t('New note').
 * keys.ts lists every such string (npm run i18n:extract keeps it up to date),
 * and each language file is a list of translations in the same order. An empty
 * or missing entry falls back to English, so a partly translated language works.
 * Placeholders use braces: t('Page {page} of {total}', { page, total }).
 *
 * The translations are drafts and should be checked by fluent speakers.
 */

export { UI_LANGUAGES, resolveLanguage, type UiLanguage } from '@shared/uiLanguage'

/** A few words in the script of each interface language not written in Latin letters, to show fonts in it. */
const SCRIPT_SAMPLES: Record<string, string> = {
  ar: 'العلم قبل القول',
  ur: 'علم قول سے پہلے',
  fa: 'دانش پیش از گفتار',
  bn: 'বাংলা লেখা'
}

/** The sample for the current interface language, or null when it is written in Latin letters. */
export function useScriptSample(): string | null {
  return useI18n((state) => SCRIPT_SAMPLES[state.code] ?? null)
}

type Dictionary = Record<string, string>

// Each language is a separate chunk, loaded only when chosen.
const loaders: Record<string, () => Promise<{ default: string[] }>> = {
  ar: () => import('./locales/ar'),
  ur: () => import('./locales/ur'),
  fa: () => import('./locales/fa'),
  fr: () => import('./locales/fr'),
  de: () => import('./locales/de'),
  tr: () => import('./locales/tr'),
  id: () => import('./locales/id'),
  ms: () => import('./locales/ms'),
  bn: () => import('./locales/bn')
}

interface I18nState {
  code: string
  dictionary: Dictionary
  rtl: boolean
}

export const useI18n = create<I18nState>(() => ({ code: 'en', dictionary: {}, rtl: false }))

export async function setUiLanguage(code: string): Promise<void> {
  const language = UI_LANGUAGES.find((entry) => entry.code === code) ?? UI_LANGUAGES[0]
  let dictionary: Dictionary = {}
  if (language.code !== 'en') {
    try {
      const [{ KEYS }, { default: values }] = await Promise.all([import('./keys'), loaders[language.code]()])
      KEYS.forEach((key, index) => {
        if (values[index]) dictionary[key] = values[index]
      })
    } catch (error) {
      console.warn('Could not load translations for', language.code, error)
    }
  }
  useI18n.setState({ code: language.code, dictionary, rtl: language.rtl })
  document.documentElement.lang = language.code
  document.documentElement.dir = language.rtl ? 'rtl' : 'ltr'
}

/** Translate a string outside React components (reads the current language). */
export function t(text: string, vars?: Record<string, string | number>): string {
  return fillPlaceholders(useI18n.getState().dictionary[text] ?? text, vars)
}

/** Translate inside components; re-renders when the language changes. */
export function useT(): typeof t {
  useI18n((state) => state.dictionary)
  return t
}

/** The computer's own way of writing dates and numbers when it is in the interface language, otherwise that language's. */
function locale(): string | undefined {
  const { code } = useI18n.getState()
  // The same digits as the rest of the interface (page numbers, sizes).
  return navigator.language.toLowerCase().split('-')[0] === code ? undefined : `${code}-u-nu-latn`
}

export function formatDate(time: number | Date, options?: Intl.DateTimeFormatOptions): string {
  return new Date(time).toLocaleString(locale(), options ?? { dateStyle: 'medium', timeStyle: 'short' })
}

export function formatNumber(value: number): string {
  return value.toLocaleString(locale())
}

/** Shortcut labels: ⌘ ⌥ ⇧ on a Mac, Ctrl / Alt / Shift elsewhere. */
export const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.userAgent)

export function keyLabel(chord: string): string {
  chord = chord.replace(/Arrow(Left|Right|Up|Down)/g, (_match, way: string) => ({ Left: '←', Right: '→', Up: '↑', Down: '↓' })[way] ?? way)
  if (!IS_MAC) return chord
  return chord
    .replace(/Ctrl\+/g, '⌘')
    .replace(/Alt\+/g, '⌥')
    .replace(/Shift\+/g, '⇧')
}
