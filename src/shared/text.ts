/**
 * Text normalisation used by search (library-wide and in-document).
 *
 * - Latin: case-insensitive, and transliteration diacritics are ignored, so
 *   "hadith" finds "ḥadīth" and "sahih" finds "Ṣaḥīḥ".
 * - Arabic: ḥarakāt, tatweel and Qur'anic annotation marks are ignored and the
 *   common letter variants (أ إ آ ٱ → ا, ى → ي, ة → ه) are unified, so a search
 *   typed without diacritics still finds fully vocalised text.
 */

const ARABIC_MARKS = /[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۨ-ۭـ࣓-ࣿ]/
const LATIN_MARKS = /[̀-ͯ]/
const DROP = /[ʿʾʻʼ‘’'`‌-‏‪-‮⁦-⁩]/

const ARABIC_MAP: Record<string, string> = {
  'أ': 'ا',
  'إ': 'ا',
  'آ': 'ا',
  'ٱ': 'ا',
  'ى': 'ي',
  'ئ': 'ي',
  'ؤ': 'و',
  'ة': 'ه'
}

export interface Normalized {
  text: string
  /** map[i] = index in the original string of normalised character i (plus a final end sentinel). */
  map: number[]
}

export function normalizeWithMap(input: string): Normalized {
  let text = ''
  const map: number[] = []
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (ARABIC_MARKS.test(ch) || DROP.test(ch)) continue
    const mapped = ARABIC_MAP[ch]
    if (mapped) {
      text += mapped
      map.push(i)
      continue
    }
    const code = ch.charCodeAt(0)
    if (code < 0x80) {
      text += ch.toLowerCase()
      map.push(i)
      continue
    }
    // Decompose accented Latin letters and drop the combining marks.
    const decomposed = ch.normalize('NFD')
    for (const d of decomposed) {
      if (LATIN_MARKS.test(d)) continue
      const lower = d.toLowerCase()
      for (const l of lower) {
        text += l
        map.push(i)
      }
    }
  }
  map.push(input.length)
  return { text, map }
}

export function normalize(input: string): string {
  return normalizeWithMap(input).text
}

export interface TextHit {
  start: number
  end: number
}

/** Find all occurrences of `query` in `haystack`, returning offsets in the original string. */
export function findAll(haystack: string, query: string, limit = Infinity): TextHit[] {
  const q = normalize(query).trim()
  if (!q) return []
  const { text, map } = normalizeWithMap(haystack)
  const hits: TextHit[] = []
  let from = 0
  while (hits.length < limit) {
    const at = text.indexOf(q, from)
    if (at < 0) break
    hits.push({ start: map[at], end: endOffset(map, at + q.length, haystack) })
    from = at + Math.max(1, q.length)
  }
  return hits
}

/** Extend the end of a match over trailing ignorable marks so highlights cover whole glyph clusters. */
function endOffset(map: number[], normEnd: number, original: string): number {
  let end = map[normEnd - 1] + 1
  while (end < original.length && (ARABIC_MARKS.test(original[end]) || LATIN_MARKS.test(original[end]))) end++
  return end
}

export function makeSnippet(text: string, hit: TextHit, radius = 60): { snippet: string; start: number; end: number } {
  const from = Math.max(0, hit.start - radius)
  const to = Math.min(text.length, hit.end + radius)
  const prefix = from > 0 ? '…' : ''
  const suffix = to < text.length ? '…' : ''
  const body = text.slice(from, to).replace(/\s+/g, ' ')
  // Whitespace collapsing can shift offsets slightly; recompute against the collapsed body.
  const before = text.slice(from, hit.start).replace(/\s+/g, ' ')
  const match = text.slice(hit.start, hit.end).replace(/\s+/g, ' ')
  const start = prefix.length + before.length
  return { snippet: prefix + body + suffix, start, end: start + match.length }
}

export function containsArabic(text: string): boolean {
  return /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/.test(text)
}
