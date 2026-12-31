import { countMatches, findAll, locateMatches, normalize } from '@shared/text'
import { withoutRemoteImages } from '../../src/renderer/src/features/editor/images'
import { toMarkdown } from '../../src/renderer/src/features/export/markdown'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getLocale: () => 'en', getPath: () => '.' } }))
const { salvageItems } = await import('../../src/main/storage/recover')

const entry = (id: string, name: string): string =>
  JSON.stringify({ id, kind: 'note', name, parentId: null, createdAt: 1, updatedAt: 1, pinned: false, deletedAt: null })

describe('a damaged library list', () => {
  it('keeps the entries that are still whole', () => {
    const raw = `{"schemaVersion":3,"items":[${entry('a1', 'Fiqh {1} "notes"')},${entry('b2', 'التوحيد')},{"id":"c3","kind":"no`
    expect(salvageItems(raw).map((item) => item.name)).toEqual(['Fiqh {1} "notes"', 'التوحيد'])
  })
  it('finds nothing in rubbish', () => {
    expect(salvageItems('\u0000\u0000{{{')).toEqual([])
  })
})

describe('library search', () => {
  const text = 'Ḥadīth of the day. The hadith, and another ḤADĪTH; الحَدِيثُ والحديث.'
  for (const query of ['hadith', 'الحديث', 'the', 'day.']) {
    it(`finds “${query}” in the same places as searching the text itself`, () => {
      const all = findAll(text, query)
      const plain = normalize(text)
      expect(countMatches(plain, normalize(query))).toBe(all.length)
      expect(locateMatches(text, plain, normalize(query), 10)).toEqual(all)
    })
  }
})

describe('pasted pictures', () => {
  it('keeps pictures that come with the text and leaves out ones on the web', () => {
    const kept = '<img alt="a" src="data:image/png;base64,AAAA">'
    expect(withoutRemoteImages(`<p>x${kept}<img src="https://x.test/a.png"><img src='file:///c:/a.png'><img data-src="data:image/png;base64,A" src="http://y"></p>`)).toBe(`<p>x${kept}</p>`)
  })
})

describe('Markdown', () => {
  const doc = (text: string): string => toMarkdown({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }).trim()
  it('does not turn ordinary lines into lists or headings', () => {
    expect(doc('1. First')).toBe('1\\. First')
    expect(doc('# not a heading')).toBe('\\# not a heading')
    expect(doc('- dash')).toBe('\\- dash')
    expect(doc('In 1998. Later')).toBe('In 1998. Later')
  })
})

