import type { AccentName, ThemeName } from '@shared/types'
import type { ReactNode } from 'react'
import { useT } from '../i18n'

/** The interface colours to choose from (their full palettes are in styles/tokens.css). */
export const ACCENTS: AccentName[] = ['blue', 'pink']

/** The logo's two gradient colours for each accent, for previews drawn before the accent is applied. */
export const ACCENT_SWATCH: Record<AccentName, [string, string]> = {
  blue: ['#8ed4ff', '#48a8f0'],
  pink: ['#ffb3d8', '#ea5aa0']
}

/** The window (--workspace) and title bar (--chrome) colours of each theme in each accent, for small previews. */
export const ACCENT_PREVIEW: Record<AccentName, Record<ThemeName, { window: string; chrome: string }>> = {
  blue: { white: { window: '#e7f0fa', chrome: '#f2f7fd' }, black: { window: '#03060b', chrome: '#0e131b' } },
  pink: { white: { window: '#faedf4', chrome: '#fdf3f8' }, black: { window: '#0a0407', chrome: '#1a0f15' } }
}
export const ACCENT_COLOR: Record<AccentName, string> = { blue: '#5bb8f5', pink: '#f27db5' }

export function useAccentName(): (accent: AccentName) => string {
  const t = useT()
  return (accent) => (accent === 'pink' ? t('Pink') : t('Blue'))
}

/** A round swatch of the colour, followed by its name. */
export function AccentLabel({ accent }: { accent: AccentName }): ReactNode {
  const name = useAccentName()
  const [top, bottom] = ACCENT_SWATCH[accent]
  return (
    <>
      <span className="accent-dot" style={{ background: `linear-gradient(135deg, ${top}, ${bottom})` }} />
      {name(accent)}
    </>
  )
}
