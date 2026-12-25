import { describe, expect, it, vi } from 'vitest'

vi.mock('../../src/renderer/src/state/library', () => ({ getItem: () => ({ name: 'Usul ath-Thalathah' }) }))
vi.mock('../../src/renderer/src/state/ui', () => ({ toast: () => undefined }))
vi.mock('../../src/renderer/src/state/workspace', () => ({ openItem: () => undefined }))
vi.mock('../../src/renderer/src/i18n', () => ({ t: (text: string) => text }))

const { buildLink, describeLink, headingsInJson, parseLink, sameHeading } = await import('../../src/renderer/src/features/links/links')

describe('links to headings', () => {
  it('round-trips a heading, Arabic included', () => {
    const href = buildLink({ itemId: 'note-1', heading: 'The First Principle - الأصل الأول' })
    expect(parseLink(href)).toEqual({ itemId: 'note-1', page: undefined, quote: undefined, heading: 'The First Principle - الأصل الأول' })
  })

  it('names the note and the heading', () => {
    expect(describeLink({ itemId: 'note-1', heading: 'Tawhid' })).toBe('Usul ath-Thalathah › Tawhid')
  })

  it('finds headings in saved notes, skipping the contents', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'tableOfContents' },
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Introduction ' }, { type: 'text', text: 'المقدمة' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Body' }] },
        { type: 'callout', content: [{ type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'A term' }] }] },
        { type: 'heading', attrs: { level: 2 } }
      ]
    }
    expect(headingsInJson(doc)).toEqual([
      { level: 1, text: 'Introduction المقدمة' },
      { level: 3, text: 'A term' }
    ])
  })

  it('matches headings loosely: case, spacing and Arabic marks', () => {
    expect(sameHeading('The  Chapter on TAWHID', 'the chapter on tawhid')).toBe(true)
    expect(sameHeading('بِسْمِ اللَّهِ', 'بسم الله')).toBe(true)
    expect(sameHeading('Tawhid', 'Shirk')).toBe(false)
  })
})
