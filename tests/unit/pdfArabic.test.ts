import { describe, expect, it } from 'vitest'
import { backwardsEvidence, fixArabicItems, normalizeForms, reverseArabic, type TextPiece } from '@/features/pdf/arabic'

/** A text item as pdf.js gives it: [text, x, y, width]. */
const item = ([str, x, y, width]: [string, number, number, number], hasEOL = false): TextPiece => ({
  str,
  dir: 'rtl',
  transform: [11, 0, 0, 11, x, y],
  width,
  height: 11,
  fontName: 'f1',
  hasEOL
})
const items = (list: [string, number, number, number][]): TextPiece[] => list.map((entry, index) => item(entry, index === list.length - 1))
const text = (list: TextPiece[]): string[] => list.map((piece) => piece.str)

describe('Arabic in PDF text', () => {
  it('puts single glyphs stored left to right back into reading order', () => {
    // حفظه الله, drawn as shaped glyphs from left to right (as Google Docs exports it).
    const fixed = fixArabicItems(items([['ﻪ', 391, 727, 5], ['ﻈ', 396, 727, 7], ['ﻔ', 402, 727, 5], ['ﺣ', 407, 727, 7], ['ﷲ', 376, 727, 12]]))
    expect(fixed).toHaveLength(1)
    expect(fixed[0].str).toBe('حفظه الله')
    expect(fixed[0].dir).toBe('rtl')
    // One item spanning the whole phrase, so selection covers exactly what is on the page.
    expect(fixed[0].transform[4]).toBe(376)
    expect(fixed[0].width).toBe(414 - 376)
  })

  it('turns round a phrase stored backwards and keeps the English around it', () => {
    const fixed = fixArabicItems([
      { ...item(['Muhammed', 300, 597, 50]), dir: 'ltr' },
      { ...item([' ', 350, 597, 3]), dir: 'ltr' },
      item(['ملسو هيلع هللا ىلص', 353, 597, 60], true)
    ])
    expect(text(fixed)).toEqual(['Muhammed', ' ', 'صلى الله عليه وسلم'])
    // A space after the Arabic is kept for the next word.
    const after = fixArabicItems([item(['ﻪ', 391, 727, 5]), item(['ﻈ', 396, 727, 7]), { ...item([' ', 403, 727, 3]), dir: 'ltr' }, { ...item(['upon', 406, 727, 20]), dir: 'ltr' }])
    expect(text(after)).toEqual(['ظه', ' ', 'upon'])
  })

  it('keeps vowel marks with their letters', () => {
    // بِسْمِ: the marks are separate zero-width items above and below the letters.
    const fixed = fixArabicItems(
      items([
        [' ِ', 457, 595, 0],
        ['ﻢ', 453, 597, 7],
        ['ْ', 464, 603, 0],
        ['ﺴ', 460, 597, 9],
        ['ِ', 469, 593, 0],
        ['ﺑ', 466, 597, 5]
      ])
    )
    expect(fixed[0].str).toBe('بِسْمِ')
  })

  it('rebuilds a vowelled line, skipping a glyph the PDF gives no letter for', () => {
    // بسم الله الرحمن الرحيم with its vowels, as Google Docs draws it; the ب has no letter in the PDF (\u0000).
    const raw: [string, number, number, number][] = [[' ِ', 457.1, 594.5, 0], [' ', 369.7, 597.4, 111.1], ['ﻢ', 453.0, 597.4, 6.6], ['ْ', 463.8, 602.6, 0], ['ﺴ', 459.7, 597.4, 8.8], ['ِ', 469.1, 593.5, 0], ['\u0000', 468.4, 597.4, 3.2], ['ِ', 438.6, 596.3, 0], ['ﷲ', 436.1, 597.4, 14.0], ['\u0000', 406.3, 593.1, 0], ['ﻦ', 402.7, 597.4, 7.4], ['َ', 412.4, 602.6, 0], ['ﻤ', 410.1, 597.4, 5.8], ['ْ', 419.4, 603.3, 0], ['ﺣ', 415.9, 597.4, 7.7], [' ', 423.7, 597.4, 2.3], ['ﱠ', 425.4, 601.8, 0], ['ﺮ', 421.8, 597.4, 5.9], ['ﻟ', 427.7, 597.4, 2.9], ['ا', 430.6, 597.4, 2.5], ['ِ', 376.2, 594.5, 0], ['ﻢ', 372.2, 597.4, 6.6], ['ي', 378.8, 597.4, 3.8], ['ِ', 386.0, 595.2, 0], ['ﺣ', 382.6, 597.4, 7.7], [' ', 390.3, 597.4, 2.3], ['ﱠ', 392.1, 601.8, 0], ['ﺮ', 388.4, 597.4, 5.9], ['ﻟ', 394.4, 597.4, 2.9], ['ا', 397.3, 597.4, 2.5]]
    const fixed = fixArabicItems(items(raw))
    expect(fixed).toHaveLength(1)
    expect(fixed[0].str.normalize('NFC')).toBe('سْمِ اللهِ الرَّحْمَن الرَّحِيمِ'.normalize('NFC'))
  })

  it('separates words where there is a gap between glyphs', () => {
    // سبحانه وتعالى
    const fixed = fixArabicItems(
      items([
        ['ﻪ', 277, 581, 5],
        ['ﻧ', 282, 581, 3],
        ['ﺎ', 284, 581, 3],
        ['ﺤ', 287, 581, 7],
        ['ب', 294, 581, 3],
        ['ﺳ', 297, 581, 7],
        ['ىل', 253, 581, 7],
        ['ﺎ', 260, 581, 3],
        ['ﻌ', 262, 581, 5],
        ['ﺗ', 267, 581, 3],
        ['و', 269, 581, 5]
      ])
    )
    expect(fixed[0].str).toBe('سبحانه وتعالى')
  })

  it('leaves Arabic that is already in reading order alone', () => {
    const fixed = fixArabicItems([{ ...item(['قال رسول الله', 100, 500, 70]), hasEOL: true }])
    expect(fixed[0].str).toBe('قال رسول الله')
    expect(backwardsEvidence('قال رسول الله')).toBeLessThan(0)
    expect(backwardsEvidence('ملسو هيلع هللا ىلص')).toBeGreaterThan(0)
  })

  it('does not touch English, and turns ligatures into plain letters', () => {
    const english = { ...item(['The ﬁrst lesson', 50, 700, 80]), dir: 'ltr' }
    expect(text(fixArabicItems([english]))).toEqual(['The first lesson'])
    expect(normalizeForms('ﻪﻧﺎﺤبﺳ')).toBe('هناحبس')
  })

  it('reverses with marks after their letters and numbers kept', () => {
    expect(reverseArabic('ﻢِ12')).toBe('12ﻢِ')
  })
})
