import { customAccentVars } from '@shared/accent'
import type { AccentName, ThemeName } from '@shared/types'
import type { ReactNode } from 'react'
import { useT } from '../i18n'
import { updateSettings, useSettings } from '../state/settings'
import { ColourWheel } from './ColourWheel'
import { Popover } from './ui'

/**
 * The interface colours to choose from (their full palettes are in styles/tokens.css). The last, custom, is
 * picked on a colour wheel and its palette is worked out from that one colour (shared/accent.ts).
 */
export const ACCENTS: AccentName[] = ['blue', 'pink', 'lavender', 'green', 'mono', 'beige', 'red', 'custom']

type Fixed = Exclude<AccentName, 'custom'>

/** The logo's two gradient colours for each accent, for previews drawn before the accent is applied. */
const ACCENT_SWATCH: Record<Fixed, [string, string]> = {
  blue: ['#8ed4ff', '#48a8f0'],
  pink: ['#ffb3d8', '#ea5aa0'],
  lavender: ['#cbbcff', '#6f86ee'],
  green: ['#95e0bd', '#34a877'],
  mono: ['#d9d9d9', '#111111'],
  beige: ['#e0c29c', '#a8784a'],
  red: ['#f28a93', '#c42a3a']
}

/** The window (--workspace) and title bar (--chrome) colours of each theme in each accent, for small previews. */
const ACCENT_PREVIEW: Record<Fixed, Record<ThemeName, { window: string; chrome: string }>> = {
  blue: { white: { window: '#e7f0fa', chrome: '#f2f7fd' }, black: { window: '#03060b', chrome: '#0e131b' } },
  pink: { white: { window: '#faedf4', chrome: '#fdf3f8' }, black: { window: '#0a0407', chrome: '#1a0f15' } },
  lavender: { white: { window: '#eeebfa', chrome: '#f5f3fd' }, black: { window: '#05040b', chrome: '#110f1b' } },
  green: { white: { window: '#e8f3ec', chrome: '#f1f8f4' }, black: { window: '#030805', chrome: '#0d1611' } },
  mono: { white: { window: '#ececec', chrome: '#f5f5f5' }, black: { window: '#050505', chrome: '#141414' } },
  beige: { white: { window: '#f1e8da', chrome: '#f8f1e6' }, black: { window: '#080604', chrome: '#17120d' } },
  red: { white: { window: '#f8eaeb', chrome: '#fcf2f2' }, black: { window: '#0a0404', chrome: '#1a0d0e' } }
}

const ACCENT_COLOR: Record<Fixed, string> = {
  blue: '#5bb8f5',
  pink: '#f27db5',
  lavender: '#9b8cf2',
  green: '#4fbf8f',
  mono: '#2b2b2b',
  beige: '#b8895a',
  red: '#d94452'
}

/** The accent's main colour in a theme (black and white turns white on the dark theme). */
export function accentColor(accent: AccentName, theme: ThemeName, custom = ''): string {
  if (accent === 'custom') return customAccentVars(custom, theme)['--accent']
  if (accent === 'mono' && theme === 'black') return '#f2f2f2'
  return ACCENT_COLOR[accent] ?? ACCENT_COLOR.blue
}

/** The window and title bar colours of a theme in an accent, for small previews. */
export function accentPreview(accent: AccentName, theme: ThemeName, custom = ''): { window: string; chrome: string } {
  if (accent === 'custom') {
    const vars = customAccentVars(custom, theme)
    return { window: vars['--workspace'], chrome: vars['--chrome'] }
  }
  return (ACCENT_PREVIEW[accent] ?? ACCENT_PREVIEW.blue)[theme]
}

/** The logo's two gradient colours in an accent. */
export function accentSwatch(accent: AccentName, custom = ''): [string, string] {
  if (accent === 'custom') {
    const vars = customAccentVars(custom, 'white')
    return [vars['--logo-top'], vars['--logo-bottom']]
  }
  return ACCENT_SWATCH[accent] ?? ACCENT_SWATCH.blue
}

export function useAccentName(): (accent: AccentName) => string {
  const t = useT()
  return (accent) => {
    switch (accent) {
      case 'pink':
        return t('Pink')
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
      case 'custom':
        return t('Custom')
      default:
        return t('Blue')
    }
  }
}

/** The hue wheel drawn as a small round swatch, for the custom colour before one has been picked. */
export const WHEEL_GRADIENT = 'radial-gradient(circle closest-side, #fff 0%, rgba(255,255,255,0) 100%), conic-gradient(#ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)'

/** A round swatch of the colour, followed by its name. The custom colour shows its colour inside a ring of the wheel. */
export function AccentLabel({ accent }: { accent: AccentName }): ReactNode {
  const name = useAccentName()
  const custom = useSettings((state) => state.settings.customAccent)
  const [top, bottom] = accentSwatch(accent, custom)
  return (
    <>
      {accent === 'custom' ? (
        <span className="accent-dot custom" style={{ background: WHEEL_GRADIENT }}>
          <span style={{ background: `linear-gradient(135deg, ${top}, ${bottom})` }} />
        </span>
      ) : (
        <span className="accent-dot" style={{ background: `linear-gradient(135deg, ${top}, ${bottom})` }} />
      )}
      {name(accent)}
    </>
  )
}

/** The colour wheel for the custom colour, in a small window beside what opened it. Picking recolours live. */
export function CustomAccentPopover({ anchor, onClose }: { anchor: DOMRect; onClose: () => void }): ReactNode {
  const t = useT()
  const custom = useSettings((state) => state.settings.customAccent)
  return (
    <Popover anchor={anchor} onClose={onClose} className="wheel-popover">
      <div className="menu-label">{t('Pick your own colour')}</div>
      <ColourWheel value={custom} onChange={(hex) => updateSettings({ accent: 'custom', customAccent: hex })} />
    </Popover>
  )
}
