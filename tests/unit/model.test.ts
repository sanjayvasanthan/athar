import { describe, expect, it } from 'vitest'
import { METHODOLOGY_STATEMENT, defaultFormat, defaultHonorifics, defaultPage, defaultSettings, pagePixels, upgradeHonorificDefaults, withDefaults } from '@shared/defaults'
import { builtinTemplates } from '@shared/templates'
import { hadithReference, quranReference, scholarReference, SURAHS, toArabicDigits } from '@/features/islamic/data'
import { toMarkdown } from '@/features/export/markdown'

describe('defaults', () => {
  it('keeps the methodology statement word for word', () => {
    expect(METHODOLOGY_STATEMENT).toBe("Our Islamic methodology is to follow the Qur'an and Sunnah upon the understanding of the Salaf.")
  })

  it('includes the four required honorifics', () => {
    const arabic = defaultHonorifics().map((entry) => entry.arabic)
    for (const phrase of ['رحمه اللّٰه', 'حفظه اللّٰه', 'صلى اللّٰه عليه وسلم', 'عليه السلام']) expect(arabic).toContain(phrase)
  })

  it('computes page sizes in CSS pixels and applies orientation', () => {
    const letter = pagePixels(defaultPage())
    expect(Math.round(letter.width)).toBe(816)
    expect(Math.round(letter.height)).toBe(1056)
    const landscape = pagePixels({ ...defaultPage(), orientation: 'landscape' })
    expect(Math.round(landscape.width)).toBe(1056)
  })

  it('fills in settings that are missing from an older file', () => {
    const partial = { theme: 'white', backup: { auto: 'daily' } }
    const merged = withDefaults(partial, defaultSettings())
    expect(merged.theme).toBe('white')
    expect(merged.backup.auto).toBe('daily')
    expect(merged.backup.keep).toBe(defaultSettings().backup.keep)
    expect(merged.honorifics.length).toBeGreaterThan(3)
    expect(merged.defaultFormat.typography.enFont).toBe('Calibri')
  })
})

describe('templates', () => {
  it('provides built-in templates that cannot be confused with custom ones', () => {
    const templates = builtinTemplates(defaultPage(), defaultFormat())
    expect(templates.map((template) => template.id)).toEqual(['builtin-blank', 'builtin-lesson', 'builtin-explanation', 'builtin-verses', 'builtin-review'])
    expect(templates.every((template) => template.builtin && template.id.startsWith('builtin-'))).toBe(true)
  })
})

describe('Islamic references', () => {
  it('lists all 114 sūrahs', () => {
    expect(SURAHS).toHaveLength(114)
    expect(SURAHS[24]).toBe('al-Furqān')
  })

  it('formats Qur’an references in each style', () => {
    const base = { surah: 25, ayahFrom: 30, translator: 'The Noble Qur’an, al-Hilālī and Khān' }
    expect(quranReference({ ...base, refStyle: 'numeric' })).toBe('(25:30; T: The Noble Qur’an, al-Hilālī and Khān)')
    expect(quranReference({ surah: 96, ayahFrom: 3, ayahTo: 5, refStyle: 'named' })).toBe('(Sūrah al-ʿAlaq 96:3–5)')
    expect(quranReference({ surah: 2, ayahFrom: 255, refStyle: 'bracket' })).toBe('[al-Baqarah: 255]')
  })

  it('formats ḥadīth and scholar references', () => {
    expect(hadithReference({ collection: 'Ṣaḥīḥ Muslim', number: '35' })).toBe('(Ṣaḥīḥ Muslim 35)')
    expect(hadithReference({ collection: 'Sunan Ibn Mājah', number: '1079', grade: 'Ṣaḥīḥ' })).toBe('(Sunan Ibn Mājah 1079; Ṣaḥīḥ)')
    // The scholar's name is written in the quotation itself; the reference is only the source.
    expect(scholarReference({ source: 'Majmūʿ al-Fatāwā 1/23' })).toEqual([{ type: 'text', text: '(Majmūʿ al-Fatāwā 1/23)' }])
    expect(scholarReference({ source: '  ' })).toEqual([])
  })

  it('writes āyah numbers in Arabic-Indic digits', () => {
    expect(toArabicDigits(30)).toBe('٣٠')
    expect(toArabicDigits('65')).toBe('٦٥')
  })
})

describe('Markdown export', () => {
  it('converts headings, marks, lists, footnotes and quotation blocks', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Introduction' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Bold', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' and ' },
            { type: 'text', text: 'a link', marks: [{ type: 'link', attrs: { href: 'https://example.org' } }] },
            { type: 'footnote', attrs: { id: 'a' }, content: [{ type: 'text', text: 'A source' }] }
          ]
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Outer' }] },
                { type: 'orderedList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Inner' }] }] }] }
              ]
            }
          ]
        },
        {
          type: 'islamicBlock',
          attrs: { kind: 'quran' },
          content: [
            { type: 'ibArabic', content: [{ type: 'text', text: 'ٱقْرَأْ' }] },
            { type: 'ibTranslation', content: [{ type: 'text', text: 'Read!' }] },
            { type: 'ibRef', content: [{ type: 'text', text: '(96:1)' }] }
          ]
        }
      ]
    }
    const markdown = toMarkdown(doc)
    expect(markdown).toContain('## Introduction')
    expect(markdown).toContain('**Bold** and [a link](https://example.org)[^1]')
    expect(markdown).toContain('- Outer\n    1. Inner')
    expect(markdown).toContain('> ٱقْرَأْ\n>\n> Read!\n>\n> (96:1)')
    expect(markdown).toContain('[^1]: A source')
  })
})

describe('built-in templates', () => {
  it('always use Calibri on Windows and Carlito on the Mac, whatever the default font', () => {
    const format = { ...defaultFormat('win32'), typography: { ...defaultFormat('win32').typography, enFont: 'Poppins', arFont: 'Amiri' } }
    for (const template of builtinTemplates(defaultPage(), format, 'win32')) expect([template.format.typography.enFont, template.format.typography.arFont]).toEqual(['Calibri', 'Calibri'])
    for (const template of builtinTemplates(defaultPage(), format, 'darwin')) expect([template.format.typography.enFont, template.format.typography.arFont]).toEqual(['Carlito', 'Noto Naskh Arabic'])
  })

  it('gives Lesson notes a first-page-only title header with a line, a blank body, and page numbers', () => {
    const lesson = builtinTemplates(defaultPage(), defaultFormat())[1]
    const header = (lesson.headerFooter?.firstHeader as { content: { type: string; content?: { text: string }[] }[] }).content
    expect(header.map((block) => block.content?.[0]?.text ?? block.type)).toEqual(['Book Title', 'Taught by Ustadh/Shaykh', 'Lecture Videos | PDF', 'horizontalRule'])
    expect(lesson.headerFooter?.differentFirst).toBe(true)
    expect(lesson.headerFooter?.header).toBeNull()
    expect(JSON.stringify(lesson.headerFooter?.footer)).toContain('pageNumber')
    expect(JSON.stringify(lesson.headerFooter?.firstFooter)).toContain('pageNumber')
    expect((lesson.content as { content: unknown[] }).content).toEqual([{ type: 'paragraph', attrs: {} }])
    expect(builtinTemplates(defaultPage(), defaultFormat())[0].headerFooter?.footer).toBeNull()
  })

  it('gives the study-notes templates their own headings and colours without changing the user’s defaults', () => {
    const format = defaultFormat('win32')
    const before = JSON.stringify(format)
    const templates = builtinTemplates(defaultPage(), format, 'win32')
    expect(JSON.stringify(format)).toBe(before)
    for (const id of ['builtin-explanation', 'builtin-verses', 'builtin-review']) {
      const template = templates.find((entry) => entry.id === id)!
      expect(template.format.headings[0]).toMatchObject({ sizePt: 18, align: 'center', bold: true })
      expect(template.format.headings[1]).toMatchObject({ underline: false, align: 'center' })
      expect(template.format.components.quran.translationColor).toBe('#c00000')
      expect(JSON.stringify(template.headerFooter?.footer)).toContain('pageNumber')
      // General templates: nothing tied to a particular book or teacher.
      const words = JSON.stringify(template.content)
      for (const name of ['Hisham', 'Haqqan', 'Bayquni', 'Usul', 'Thalathah', 'Wasitiyyah']) expect(words).not.toContain(name)
    }
    expect(templates.find((entry) => entry.id === 'builtin-lesson')!.format.headings).toEqual(format.headings)
  })

})

describe('honorific buttons', () => {
  it('offers Subḥānahu wa taʿālā as the fourth button and keeps ʿAlayhis-salām in the list', () => {
    const list = defaultHonorifics()
    expect(list.filter((entry) => entry.quick).map((entry) => entry.id)).toEqual(['rahimahullah', 'hafizahullah', 'sallallahu', 'subhanahu'])
    expect(list.find((entry) => entry.id === 'subhanahu')?.shortcut).toBe('Alt+4')
    expect(list.some((entry) => entry.id === 'alayhissalam' && !entry.quick)).toBe(true)
  })

  it('brings unchanged older settings up to date, once', () => {
    const old = defaultHonorifics().map((entry) =>
      entry.id === 'alayhissalam' ? { ...entry, quick: true, shortcut: 'Alt+4' } : entry.id === 'subhanahu' ? { ...entry, quick: false, shortcut: '' } : entry
    )
    const upgraded = upgradeHonorificDefaults({ honorifics: old })
    expect(upgraded.honorifics!.filter((entry) => entry.quick).map((entry) => entry.id)).toContain('subhanahu')
    expect(upgraded.honorifics!.find((entry) => entry.id === 'alayhissalam')?.quick).toBe(false)
    expect(upgraded.honorificDefaults).toBe(2)
    // Someone who later puts ʿAlayhis-salām back keeps it.
    const chosen = upgradeHonorificDefaults({ honorifics: old, honorificDefaults: 2 })
    expect(chosen.honorifics).toBe(old)
  })

  it('leaves honorifics that were rearranged alone', () => {
    const custom = defaultHonorifics().map((entry) => (entry.id === 'alayhissalam' ? { ...entry, quick: true, shortcut: 'Alt+9' } : entry))
    expect(upgradeHonorificDefaults({ honorifics: custom }).honorifics).toEqual(custom)
  })
})
