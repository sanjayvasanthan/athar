import { describe, expect, it } from 'vitest'
import { containsArabic, findAll, makeSnippet, normalize } from '@shared/text'

describe('search normalisation', () => {
  it('ignores case and transliteration diacritics', () => {
    expect(normalize('Ṣaḥīḥ al-Bukhārī')).toBe('sahih al-bukhari')
    expect(normalize('ʿAqīdah')).toBe('aqidah')
  })

  it('ignores Arabic ḥarakāt and unifies letter variants', () => {
    expect(normalize('بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ')).toBe(normalize('بسم الله الرحمن الرحيم'))
    expect(normalize('ٱلْقُرْءَانَ')).toBe(normalize('القرءان'))
    expect(normalize('الإيمان')).toBe(normalize('الايمان'))
  })
})

describe('findAll', () => {
  it('finds unaccented queries in accented text and reports original offsets', () => {
    const text = 'The ḥadīth of Jibrīl is a great ḥadīth.'
    const hits = findAll(text, 'hadith')
    expect(hits).toHaveLength(2)
    expect(text.slice(hits[0].start, hits[0].end)).toBe('ḥadīth')
    expect(text.slice(hits[1].start, hits[1].end)).toBe('ḥadīth')
  })

  it('matches vocalised Arabic from an unvocalised query, covering the trailing marks', () => {
    const text = 'قَالَ رَسُولُ اللَّهِ صلى الله عليه وسلم'
    const [hit] = findAll(text, 'رسول الله')
    expect(text.slice(hit.start, hit.end)).toBe('رَسُولُ اللَّهِ')
  })

  it('respects the limit and ignores empty queries', () => {
    expect(findAll('aaaa', 'a', 2)).toHaveLength(2)
    expect(findAll('anything', '   ')).toHaveLength(0)
  })
})

describe('makeSnippet', () => {
  it('surrounds the match with context and marks where it is', () => {
    const text = `${'x'.repeat(200)} the needle here ${'y'.repeat(200)}`
    const [hit] = findAll(text, 'needle')
    const snippet = makeSnippet(text, hit, 20)
    expect(snippet.snippet.startsWith('…')).toBe(true)
    expect(snippet.snippet.endsWith('…')).toBe(true)
    expect(snippet.snippet.slice(snippet.start, snippet.end)).toBe('needle')
  })
})

describe('containsArabic', () => {
  it('detects Arabic script', () => {
    expect(containsArabic('Shaykh رحمه الله')).toBe(true)
    expect(containsArabic('Raḥimahullāh')).toBe(false)
  })
})
