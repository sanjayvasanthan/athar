import { describe, expect, it } from 'vitest'
import { defaultSettings, withDefaults } from '@shared/defaults'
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
    for (const accent of ['pink', 'cherry', 'lavender', 'green', 'mono', 'beige', 'red']) {
      expect(css).toContain(`:root[data-accent='${accent}'] {`)
      expect(css).toContain(`:root[data-theme='white'][data-accent='${accent}'] {`)
      expect(css).toContain(`:root[data-theme='black'][data-accent='${accent}'] {`)
    }
  })
})
