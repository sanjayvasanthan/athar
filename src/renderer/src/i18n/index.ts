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

export interface UiLanguage {
  code: string
  /** The language's name in English. */
  name: string
  /** The language's name in itself. */
  native: string
  rtl: boolean
}

export const UI_LANGUAGES: UiLanguage[] = [
  { code: 'en', name: 'English', native: 'English', rtl: false },
  { code: 'ar', name: 'Arabic', native: 'العربية', rtl: true },
  { code: 'ur', name: 'Urdu', native: 'اردو', rtl: true },
  { code: 'fa', name: 'Persian', native: 'فارسی', rtl: true },
  { code: 'fr', name: 'French', native: 'Français', rtl: false },
  { code: 'de', name: 'German', native: 'Deutsch', rtl: false },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', rtl: false },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia', rtl: false },
  { code: 'ms', name: 'Malay', native: 'Bahasa Melayu', rtl: false },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', rtl: false }
]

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

/** Pick the interface language: the user's choice, or the computer's language when set to automatic. */
export function resolveLanguage(choice: string, locale: string): string {
  if (choice && choice !== 'auto' && UI_LANGUAGES.some((language) => language.code === choice)) return choice
  const base = (locale || 'en').toLowerCase().split(/[-_]/)[0]
  return UI_LANGUAGES.some((language) => language.code === base) ? base : 'en'
}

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

function format(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match))
}

/** Translate a string outside React components (reads the current language). */
export function t(text: string, vars?: Record<string, string | number>): string {
  return format(useI18n.getState().dictionary[text] ?? text, vars)
}

/** Translate inside components; re-renders when the language changes. */
export function useT(): typeof t {
  useI18n((state) => state.dictionary)
  return t
}

/** Shortcut labels: ⌘ ⌥ ⇧ on a Mac, Ctrl / Alt / Shift elsewhere. */
export const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.userAgent)

export function keyLabel(chord: string): string {
  if (!IS_MAC) return chord
  return chord
    .replace(/Ctrl\+/g, '⌘')
    .replace(/Alt\+/g, '⌥')
    .replace(/Shift\+/g, '⇧')
}
