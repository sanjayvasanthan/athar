import type { AccentName, ThemeName } from '@shared/types'
import type { ReactNode } from 'react'
import { useT } from '../i18n'

/** The interface colours to choose from (their full palettes are in styles/tokens.css). */
export const ACCENTS: AccentName[] = ['blue', 'pink', 'cherry', 'lavender', 'green', 'mono', 'beige', 'red']

/** The logo's two gradient colours for each accent, for previews drawn before the accent is applied. */
export const ACCENT_SWATCH: Record<AccentName, [string, string]> = {
  blue: ['#8ed4ff', '#48a8f0'],
  pink: ['#ffb3d8', '#ea5aa0'],
  cherry: ['#ffc2d6', '#c8234f'],
  lavender: ['#cbbcff', '#6f86ee'],
  green: ['#95e0bd', '#34a877'],
  mono: ['#d9d9d9', '#111111'],
  beige: ['#e0c29c', '#a8784a'],
  red: ['#f28a93', '#c42a3a']
}

/** The window (--workspace) and title bar (--chrome) colours of each theme in each accent, for small previews. */
export const ACCENT_PREVIEW: Record<AccentName, Record<ThemeName, { window: string; chrome: string }>> = {
  blue: { white: { window: '#e7f0fa', chrome: '#f2f7fd' }, black: { window: '#03060b', chrome: '#0e131b' } },
  pink: { white: { window: '#faedf4', chrome: '#fdf3f8' }, black: { window: '#0a0407', chrome: '#1a0f15' } },
  cherry: { white: { window: '#f9ebf0', chrome: '#fdf2f5' }, black: { window: '#0b0406', chrome: '#1b0e12' } },
  lavender: { white: { window: '#eeebfa', chrome: '#f5f3fd' }, black: { window: '#05040b', chrome: '#110f1b' } },
  green: { white: { window: '#e8f3ec', chrome: '#f1f8f4' }, black: { window: '#030805', chrome: '#0d1611' } },
  mono: { white: { window: '#ececec', chrome: '#f5f5f5' }, black: { window: '#050505', chrome: '#141414' } },
  beige: { white: { window: '#f1e8da', chrome: '#f8f1e6' }, black: { window: '#080604', chrome: '#17120d' } },
  red: { white: { window: '#f8eaeb', chrome: '#fcf2f2' }, black: { window: '#0a0404', chrome: '#1a0d0e' } }
}

const ACCENT_COLOR: Record<AccentName, string> = {
  blue: '#5bb8f5',
  pink: '#f27db5',
  cherry: '#ec6a95',
  lavender: '#9b8cf2',
  green: '#4fbf8f',
  mono: '#2b2b2b',
  beige: '#b8895a',
  red: '#d94452'
}

/** The accent's main colour in a theme (black and white turns white on the dark theme). */
export function accentColor(accent: AccentName, theme: ThemeName): string {
  if (accent === 'mono' && theme === 'black') return '#f2f2f2'
  return ACCENT_COLOR[accent] ?? ACCENT_COLOR.blue
}

export function useAccentName(): (accent: AccentName) => string {
  const t = useT()
  return (accent) => {
    switch (accent) {
      case 'pink':
        return t('Pink')
      case 'cherry':
        return t('Cherry blossom')
      case 'lavender':
        return t('Lavender')
      case 'green':
        return t('Green')
      case 'mono':
        return t('Black & white')
      case 'beige':
        return t('Beige')
      case 'red':
        return t('Red')
      default:
        return t('Blue')
    }
  }
}

/** A round swatch of the colour, followed by its name. */
export function AccentLabel({ accent }: { accent: AccentName }): ReactNode {
  const name = useAccentName()
  const [top, bottom] = ACCENT_SWATCH[accent] ?? ACCENT_SWATCH.blue
  return (
    <>
      <span className="accent-dot" style={{ background: `linear-gradient(135deg, ${top}, ${bottom})` }} />
      {name(accent)}
    </>
  )
}
