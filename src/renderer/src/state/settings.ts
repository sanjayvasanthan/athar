import { customAccentVars } from '@shared/accent'
import { defaultSettings } from '@shared/defaults'
import type { Settings } from '@shared/types'
import { create } from 'zustand'
import { reportError } from './ui'
import { t } from '../i18n'

interface SettingsState {
  settings: Settings
  loaded: boolean
}

export const useSettings = create<SettingsState>(() => ({ settings: defaultSettings(), loaded: false }))

let customVars: string[] = []

export function applyThemeToDocument(theme: Settings['theme'], accent: Settings['accent'] = 'blue', look: Settings['look'] = 'classic', custom = ''): void {
  const root = document.documentElement
  root.dataset.theme = theme
  root.dataset.accent = accent
  root.dataset.look = look
  // The custom colour has no block in tokens.css: its tones are set on the page itself, and cleared again when
  // another colour is chosen.
  for (const name of customVars) root.style.removeProperty(name)
  customVars = []
  if (accent === 'custom') {
    for (const [name, value] of Object.entries(customAccentVars(custom, theme))) {
      root.style.setProperty(name, value)
      customVars.push(name)
    }
  }
}

/** Changing the theme or colour fades the whole window from the old look to the new one instead of flicking. */
function crossfade(change: () => void): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || !document.startViewTransition || document.visibilityState !== 'visible') change()
  else document.startViewTransition(change)
}

export async function loadSettings(): Promise<Settings> {
  const settings = await window.athar.api.getSettings()
  applyThemeToDocument(settings.theme, settings.accent, settings.look, settings.customAccent)
  useSettings.setState({ settings, loaded: true })
  return settings
}

let saveTimer: ReturnType<typeof setTimeout> | undefined
let chromeTimer: ReturnType<typeof setTimeout> | undefined

/** Update settings immediately in memory and persist shortly afterwards. */
export function updateSettings(patch: Partial<Settings> | ((current: Settings) => Settings)): void {
  const current = useSettings.getState().settings
  const next = typeof patch === 'function' ? patch(current) : { ...current, ...patch }
  useSettings.setState({ settings: next })
  if (next.theme !== current.theme || next.accent !== current.accent) {
    crossfade(() => applyThemeToDocument(next.theme, next.accent, next.look, next.customAccent))
    void window.athar.api.setTheme(next.theme, next.accent, next.customAccent)
  } else if (next.look !== current.look) {
    crossfade(() => applyThemeToDocument(next.theme, next.accent, next.look, next.customAccent))
  } else if (next.customAccent !== current.customAccent && next.accent === 'custom') {
    // Dragging round the colour wheel: recolour at once, without a cross-fade for every step.
    applyThemeToDocument(next.theme, next.accent, next.look, next.customAccent)
    clearTimeout(chromeTimer)
    chromeTimer = setTimeout(() => void window.athar.api.setTheme(next.theme, next.accent, next.customAccent), 120)
  }
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    window.athar.api.saveSettings(useSettings.getState().settings).catch((error) => reportError(error, t('Could not save settings')))
  }, 250)
}

export async function flushSettings(): Promise<void> {
  clearTimeout(saveTimer)
  // Settings that were never read (Athar could not start) are only defaults, and must not replace the real ones.
  if (!useSettings.getState().loaded) return
  await window.athar.api.saveSettings(useSettings.getState().settings)
}
