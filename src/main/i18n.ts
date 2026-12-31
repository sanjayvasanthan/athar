import { fillPlaceholders, resolveLanguage } from '@shared/uiLanguage'
import { app } from 'electron'

/**
 * Interface translations for the main process: file dialogs, default names and error messages. They come from the
 * same lists as the window's (src/renderer/src/i18n), which npm run i18n:extract keeps up to date for both.
 */
const loaders: Record<string, () => Promise<{ default: string[] }>> = {
  ar: () => import('../renderer/src/i18n/locales/ar'),
  ur: () => import('../renderer/src/i18n/locales/ur'),
  fa: () => import('../renderer/src/i18n/locales/fa'),
  fr: () => import('../renderer/src/i18n/locales/fr'),
  de: () => import('../renderer/src/i18n/locales/de'),
  tr: () => import('../renderer/src/i18n/locales/tr'),
  id: () => import('../renderer/src/i18n/locales/id'),
  ms: () => import('../renderer/src/i18n/locales/ms'),
  bn: () => import('../renderer/src/i18n/locales/bn')
}

let current = 'en'
let dictionary = new Map<string, string>()

/** Follow the interface language chosen in Settings ('auto' = the computer's). */
export async function useMainLanguage(choice: string): Promise<void> {
  const code = resolveLanguage(choice, app.getLocale())
  if (code === current) return
  const next = new Map<string, string>()
  if (code !== 'en') {
    try {
      const [{ KEYS }, { default: values }] = await Promise.all([import('../renderer/src/i18n/keys'), loaders[code]()])
      KEYS.forEach((key, index) => values[index] && next.set(key, values[index]))
    } catch (error) {
      console.warn('Could not load translations for', code, error)
    }
  }
  current = code
  dictionary = next
}

export function t(text: string, vars?: Record<string, string | number>): string {
  return fillPlaceholders(dictionary.get(text) ?? text, vars)
}
