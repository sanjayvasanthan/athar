/**
 * The custom interface colour: every tone the built-in colours define in styles/tokens.css, worked out from
 * the one colour the user picks on the colour wheel. Used by the renderer (as CSS variables on the page) and
 * by the main process (the colour behind the Windows minimise and close buttons).
 */
import type { ThemeName } from './types'

export const DEFAULT_CUSTOM_ACCENT = '#3fb6a8'

type Hsl = [number, number, number]

const clamp = (value: number, min = 0, max = 100): number => Math.min(max, Math.max(min, value))

export function isHexColour(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function rgbToHsl([r, g, b]: [number, number, number]): Hsl {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255]
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l * 100]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  return [h * 60, s * 100, l * 100]
}

function hslToHex([h, s, l]: Hsl): string {
  const sn = clamp(s) / 100
  const ln = clamp(l) / 100
  const k = (n: number): number => (n + h / 30) % 12
  const a = sn * Math.min(ln, 1 - ln)
  const f = (n: number): number => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return `#${[f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`
}

const rgbList = (hex: string): string => hexToRgb(hex).join(', ')

/** Relative luminance (0 black … 1 white). */
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const c = channel / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The CSS variables for a custom colour in a theme: the accent's tones and the tinted surfaces. */
export function customAccentVars(hex: string, theme: ThemeName): Record<string, string> {
  const base = isHexColour(hex) ? hex.toLowerCase() : DEFAULT_CUSTOM_ACCENT
  const [h, s, l] = rgbToHsl(hexToRgb(base))
  // A very dark or very light pick is moved towards the middle in the theme where it would vanish.
  const lightness = theme === 'black' ? clamp(l, 42, 82) : clamp(l, 30, 72)
  const tone = (dl: number, ds = 0): string => hslToHex([h, s + ds, lightness + dl])
  const accent = hslToHex([h, s, lightness])
  const strong = tone(-9, 4)
  const deep = tone(-20, 6)
  // Grey picks give grey surfaces; vivid picks give gently tinted ones.
  const tint = Math.min(1, s / 80)
  const surface = (sat: number, light: number): string => hslToHex([h, sat * tint, light])
  const vars: Record<string, string> = {
    '--accent': accent,
    '--accent-strong': strong,
    '--accent-contrast': luminance(accent) > 0.4 ? hslToHex([h, Math.min(s, 70), 12]) : '#ffffff',
    '--accent-rgb': rgbList(accent),
    '--accent-deep-rgb': rgbList(deep),
    '--accent-strong-rgb': rgbList(strong),
    '--tone-light': tone(12),
    '--tone-dark': tone(-8),
    '--tone-darkest': tone(-24, 4),
    '--logo-top': tone(14),
    '--logo-bottom': tone(-6),
    '--blue-deep': deep,
    '--blue-sky': accent,
    '--blue-ice': tone(22)
  }
  if (theme === 'white') {
    Object.assign(vars, {
      '--surface-2': surface(80, 97),
      '--surface-3': surface(70, 93),
      '--border': surface(48, 90),
      '--border-strong': surface(42, 83),
      '--workspace': surface(68, 94.5),
      '--chrome': surface(80, 97),
      '--sidebar-bg': `linear-gradient(180deg, ${surface(80, 97)}, ${surface(65, 94.5)})`,
      '--scrollbar': surface(38, 80)
    })
  } else {
    Object.assign(vars, {
      '--surface': surface(36, 4),
      '--surface-2': surface(32, 8),
      '--surface-3': surface(35, 13),
      '--border': surface(31, 15),
      '--border-strong': surface(31, 23),
      '--workspace': surface(50, 3),
      '--chrome': surface(32, 8),
      '--sidebar-bg': `linear-gradient(180deg, ${surface(32, 8)}, ${surface(39, 7)})`,
      '--scrollbar': surface(33, 22)
    })
  }
  return vars
}

/** The window colour behind the title bar for a custom colour (main/windows.ts). */
export function customChromeColour(hex: string, theme: ThemeName): string {
  return customAccentVars(hex, theme)['--chrome']
}

/** The accent itself as shown for a custom colour in a theme (previews and swatches). */
export function customAccentColour(hex: string, theme: ThemeName): string {
  return customAccentVars(hex, theme)['--accent']
}
