import { describe, expect, it } from 'vitest'
import { DEFAULT_CUSTOM_ACCENT, customAccentVars } from '@shared/accent'
import { defaultSettings, normaliseAppearance, withDefaults } from '@shared/defaults'
import type { Settings } from '@shared/types'

describe('interface colour', () => {
  it('is blue for a new installation', () => {
    expect(defaultSettings('win32').accent).toBe('blue')
  })

  it('is blue for settings saved before the choice existed', () => {
    const { accent: _accent, ...saved } = defaultSettings('win32')
    const loaded = withDefaults<Settings>({ ...saved, theme: 'black' }, defaultSettings('win32'))
    expect(loaded.accent).toBe('blue')
    expect(loaded.theme).toBe('black')
  })

  it('keeps pink once chosen', () => {
    const loaded = withDefaults<Settings>({ ...defaultSettings('win32'), accent: 'pink' }, defaultSettings('win32'))
    expect(loaded.accent).toBe('pink')
  })
})

describe('interface look and colours', () => {
  it('is Classic for a new installation and for settings saved before the choice existed', () => {
    expect(defaultSettings('win32').look).toBe('classic')
    const { look: _look, ...saved } = defaultSettings('win32')
    expect(withDefaults<Settings>(saved as Settings, defaultSettings('win32')).look).toBe('classic')
  })

  it('has a full palette, light and dark surfaces for every colour', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync('src/renderer/src/styles/tokens.css', 'utf8')
    for (const accent of ['pink', 'lavender', 'green', 'mono', 'beige', 'red']) {
      expect(css).toContain(`:root[data-accent='${accent}'] {`)
      expect(css).toContain(`:root[data-theme='white'][data-accent='${accent}'] {`)
      expect(css).toContain(`:root[data-theme='black'][data-accent='${accent}'] {`)
    }
  })
})

describe('custom colour and older saved choices', () => {
  it('works out a full palette from one colour, in both themes', () => {
    for (const theme of ['white', 'black'] as const) {
      const vars = customAccentVars('#3fb6a8', theme)
      for (const name of ['--accent', '--accent-strong', '--accent-rgb', '--accent-deep-rgb', '--logo-top', '--logo-bottom', '--surface-2', '--chrome', '--workspace', '--sidebar-bg', '--border']) {
        expect(vars[name], `${theme} ${name}`).toBeTruthy()
      }
      expect(vars['--accent-rgb']).toMatch(/^\d+, \d+, \d+$/)
    }
    // Dark surfaces stay dark and light ones light, whatever colour is picked.
    expect(customAccentVars('#ff0000', 'black')['--surface-2']).toMatch(/^#[0-2]/)
    expect(customAccentVars('#ff0000', 'white')['--surface-2']).toMatch(/^#f/)
  })

  it('keeps a grey pick grey, and falls back for a bad colour', () => {
    const grey = customAccentVars('#808080', 'white')['--surface-2']
    expect(new Set([grey.slice(1, 3), grey.slice(3, 5), grey.slice(5, 7)]).size).toBe(1)
    expect(customAccentVars('not a colour', 'white')['--accent']).toBe(customAccentVars(DEFAULT_CUSTOM_ACCENT, 'white')['--accent'])
  })

  it('turns cherry blossom into the custom colour and Water into Ripple', () => {
    const old = { ...defaultSettings('win32'), accent: 'cherry', look: 'water' } as unknown as Settings
    const settings = normaliseAppearance(old)
    expect(settings.accent).toBe('custom')
    expect(settings.customAccent).toBe('#ec6a95')
    expect(settings.look).toBe('ripple')
    expect(normaliseAppearance({ ...defaultSettings('win32'), accent: 'nonsense' } as unknown as Settings).accent).toBe('blue')
  })
})
