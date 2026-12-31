import { describe, expect, it } from 'vitest'
import { COMPONENT_DEFAULTS, defaultFormat, defaultSettings, upgradeComponentDefaults } from '@shared/defaults'
import type { Settings } from '@shared/types'

// Settings saved before 1.2, which have no componentDefaults yet.
function savedBefore12(): Partial<Settings> {
  const { componentDefaults: _version, ...rest } = defaultSettings('win32')
  return rest
}
import { withAllahMarks } from '@/features/islamic/arabic'

const NAME = 'اللّٰه'

describe('the name of Allah in pasted text', () => {
  it('gets its shadda and small alif when written without marks', () => {
    expect(withAllahMarks('قال الله تعالى')).toBe(`قال ${NAME} تعالى`)
    expect(withAllahMarks('الله')).toBe(NAME)
    expect(withAllahMarks('الحمد لله')).toBe('الحمد للّٰه')
    expect(withAllahMarks('بسم الله والله بالله تالله فالله ولله')).toBe('بسم اللّٰه واللّٰه باللّٰه تاللّٰه فاللّٰه وللّٰه')
    expect(withAllahMarks('اللهم اغفر لنا')).toBe('اللّٰهم اغفر لنا')
    expect(withAllahMarks('(الله)، الله.')).toBe(`(${NAME})، ${NAME}.`)
  })

  it('leaves the name alone when it already has marks', () => {
    for (const text of ['اللَّهِ', 'اللّٰه', 'لِلَّهِ', 'بِاللَّهِ']) expect(withAllahMarks(text)).toBe(text)
  })

  it('leaves other words that start the same way alone', () => {
    for (const text of ['اللهب', 'اللهو', 'عبدالله', 'Allah']) expect(withAllahMarks(text)).toBe(text)
  })
})

describe('block styles', () => {
  it('new notes write quotations in the note’s own fonts and colours', () => {
    const { quran, hadith, scholar } = defaultFormat('win32').components
    expect(quran.arabicFont).toBe('')
    expect(hadith.translationColor).toBe('#000000')
    expect(scholar.frame).toBe('plain')
    expect(scholar.referenceItalic).toBe(false)
    expect(scholar.translationItalic).toBe(false)
  })

  it('upgrades saved defaults that still have the old built-in styles, once', () => {
    const old = savedBefore12() as Settings
    const stored = {
      ...old,
      defaultFormat: {
        ...old.defaultFormat,
        components: {
          ...old.defaultFormat.components,
          quran: { ...old.defaultFormat.components.quran, arabicFont: 'Amiri Quran' },
          hadith: { ...old.defaultFormat.components.hadith, translationColor: '#274e13' },
          scholar: { ...old.defaultFormat.components.scholar, frame: 'bar' as const, referenceItalic: true, referenceInline: false }
        }
      }
    }
    const upgraded = upgradeComponentDefaults(stored)
    expect(upgraded.defaultFormat?.components.scholar.frame).toBe('plain')
    expect(upgraded.defaultFormat?.components.scholar.referenceItalic).toBe(false)
    expect(upgraded.defaultFormat?.components.quran.arabicFont).toBe('')
    expect(upgraded.defaultFormat?.components.hadith.translationColor).toBe('#000000')
    expect(upgraded.componentDefaults).toBe(COMPONENT_DEFAULTS)
  })

  it('keeps styles someone chose themselves', () => {
    const old = savedBefore12() as Settings
    const chosen = { ...old, defaultFormat: { ...old.defaultFormat, components: { ...old.defaultFormat.components, quran: { ...old.defaultFormat.components.quran, arabicFont: 'Scheherazade New' }, hadith: { ...old.defaultFormat.components.hadith, translationColor: '#1155cc' } } } }
    const upgraded = upgradeComponentDefaults(chosen)
    expect(upgraded.defaultFormat?.components.quran.arabicFont).toBe('Scheherazade New')
    expect(upgraded.defaultFormat?.components.hadith.translationColor).toBe('#1155cc')
    // Already upgraded: a later choice of the old values is respected.
    const later = upgradeComponentDefaults({ ...upgraded, defaultFormat: { ...upgraded.defaultFormat!, components: { ...upgraded.defaultFormat!.components, hadith: { ...upgraded.defaultFormat!.components.hadith, translationColor: '#274e13' } } } })
    expect(later.defaultFormat?.components.hadith.translationColor).toBe('#274e13')
  })

  it('makes No frame the default for scholar quotations in 1.5 settings, once', () => {
    const current = defaultSettings('win32')
    const with15 = { ...current, componentDefaults: 2, defaultFormat: { ...current.defaultFormat, components: { ...current.defaultFormat.components, scholar: { ...current.defaultFormat.components.scholar, frame: 'bar' as const } } } }
    const upgraded = upgradeComponentDefaults(with15)
    expect(upgraded.defaultFormat?.components.scholar.frame).toBe('plain')
    expect(upgraded.componentDefaults).toBe(COMPONENT_DEFAULTS)
    // Chosen again afterwards: kept.
    const again = upgradeComponentDefaults({ ...upgraded, defaultFormat: { ...upgraded.defaultFormat!, components: { ...upgraded.defaultFormat!.components, scholar: { ...upgraded.defaultFormat!.components.scholar, frame: 'bar' as const } } } })
    expect(again.defaultFormat?.components.scholar.frame).toBe('bar')
    expect(defaultSettings('win32').defaultFormat.components.scholar.frame).toBe('plain')
  })
})
