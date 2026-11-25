import { describe, expect, it } from 'vitest'
import { KEYS } from '@/i18n/keys'
import { UI_LANGUAGES, resolveLanguage } from '@/i18n'

const locales = import.meta.glob<{ default: string[] }>('../../src/renderer/src/i18n/locales/*.ts', { eager: true })

const placeholders = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()

describe('interface translations', () => {
  it('has a translation file for every interface language except English', () => {
    const codes = Object.keys(locales).map((path) => path.match(/(\w+)\.ts$/)![1])
    for (const language of UI_LANGUAGES) if (language.code !== 'en') expect(codes).toContain(language.code)
  })

  for (const [path, module] of Object.entries(locales)) {
    const code = path.match(/(\w+)\.ts$/)![1]
    describe(code, () => {
      it('has one entry per interface string, in order', () => {
        expect(module.default).toHaveLength(KEYS.length)
      })

      it('only uses placeholders that exist in the English text', () => {
        const problems: string[] = []
        module.default.forEach((translation, index) => {
          if (!translation) return
          const allowed = new Set(placeholders(KEYS[index]))
          for (const name of placeholders(translation)) if (!allowed.has(name)) problems.push(`${index}: {${name}} in “${translation}” (English: “${KEYS[index]}”)`)
        })
        expect(problems).toEqual([])
      })

      it('keeps the essential placeholders (everything except plural endings)', () => {
        const problems: string[] = []
        module.default.forEach((translation, index) => {
          if (!translation) return
          const needed = placeholders(KEYS[index]).filter((name) => !/^value\d?$/.test(name))
          for (const name of needed) if (!translation.includes(`{${name}}`)) problems.push(`${index}: missing {${name}} in “${translation}”`)
        })
        expect(problems).toEqual([])
      })
    })
  }
})

describe('language choice', () => {
  it('follows the computer when set to automatic, and falls back to English', () => {
    expect(resolveLanguage('auto', 'ar-SA')).toBe('ar')
    expect(resolveLanguage('auto', 'ja-JP')).toBe('en')
    expect(resolveLanguage('fr', 'ar')).toBe('fr')
  })
})
