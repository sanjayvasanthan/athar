import { defaultSettings } from '@shared/defaults'
import type { Settings } from '@shared/types'
import { create } from 'zustand'
import { reportError } from './ui'

interface SettingsState {
  settings: Settings
  loaded: boolean
}

export const useSettings = create<SettingsState>(() => ({ settings: defaultSettings(), loaded: false }))

export function applyThemeToDocument(theme: Settings['theme'], accent: Settings['accent'] = 'blue', look: Settings['look'] = 'classic'): void {
  document.documentElement.dataset.theme = theme
  document.documentElement.dataset.accent = accent
  document.documentElement.dataset.look = look
}

/** Changing the theme or colour fades the whole window from the old look to the new one instead of flicking. */
function crossfade(change: () => void): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || !document.startViewTransition || document.visibilityState !== 'visible') change()
  else document.startViewTransition(change)
}

export async function loadSettings(): Promise<Settings> {
  const settings = await window.athar.api.getSettings()
  applyThemeToDocument(settings.theme, settings.accent, settings.look)
  useSettings.setState({ settings, loaded: true })
  return settings
}

let saveTimer: ReturnType<typeof setTimeout> | undefined

/** Update settings immediately in memory and persist shortly afterwards. */
export function updateSettings(patch: Partial<Settings> | ((current: Settings) => Settings)): void {
  const current = useSettings.getState().settings
  const next = typeof patch === 'function' ? patch(current) : { ...current, ...patch }
  useSettings.setState({ settings: next })
  if (next.theme !== current.theme || next.accent !== current.accent) {
    crossfade(() => applyThemeToDocument(next.theme, next.accent, next.look))
    void window.athar.api.setTheme(next.theme, next.accent)
  } else if (next.look !== current.look) {
    crossfade(() => applyThemeToDocument(next.theme, next.accent, next.look))
  }
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    window.athar.api.saveSettings(useSettings.getState().settings).catch((error) => reportError(error, 'Could not save settings'))
  }, 250)
}

export async function flushSettings(): Promise<void> {
  clearTimeout(saveTimer)
  await window.athar.api.saveSettings(useSettings.getState().settings)
}
