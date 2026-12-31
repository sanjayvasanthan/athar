/** The languages the interface is available in, shared by the window and the main process. */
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

/** Pick the interface language: the user's choice, or the computer's language when set to automatic. */
export function resolveLanguage(choice: string, locale: string): string {
  if (choice && choice !== 'auto' && UI_LANGUAGES.some((language) => language.code === choice)) return choice
  const base = (locale || 'en').toLowerCase().split(/[-_]/)[0]
  return UI_LANGUAGES.some((language) => language.code === base) ? base : 'en'
}

/** Put values into a string's {placeholders}. */
export function fillPlaceholders(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match))
}
