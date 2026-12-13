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
