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

/** What one character becomes when text is normalised ('' when it is ignored). Worked out once per character. */
const folded = new Map<string, string>()

function fold(ch: string): string {
  const known = folded.get(ch)
  if (known !== undefined) return known
  let out = ''
  if (!ARABIC_MARKS.test(ch) && !DROP.test(ch)) {
    out = ARABIC_MAP[ch] ?? ''
    // Decompose accented Latin letters and drop the combining marks.
    if (!out) for (const part of ch.normalize('NFD')) if (!LATIN_MARKS.test(part)) out += part.toLowerCase()
  }
  folded.set(ch, out)
  return out
}

export function normalizeWithMap(input: string): Normalized {
  let text = ''
  const map: number[] = []
  for (let i = 0; i < input.length; i++) {
    const out = fold(input[i])
    text += out
    for (let n = 0; n < out.length; n++) map.push(i)
  }
  map.push(input.length)
  return { text, map }
}

export function normalize(input: string): string {
  let text = ''
  for (let i = 0; i < input.length; i++) text += fold(input[i])
  return text
}

/** How many times a normalised query appears in normalised text, up to a limit. */
export function countMatches(plain: string, needle: string, limit = Infinity): number {
  let count = 0
  for (let at = plain.indexOf(needle); at >= 0 && count < limit; at = plain.indexOf(needle, at + needle.length)) count++
  return count
}

/**
 * Where the first few matches are in the original text. Reads the original only as far as the last one, which is
 * much quicker than mapping a whole book when only a handful of results are shown.
 */
export function locateMatches(original: string, plain: string, needle: string, limit: number): TextHit[] {
  const hits: TextHit[] = []
  let index = 0
  let reached = 0
  /** The original position of normalised character `target` (positions are asked for in increasing order). */
  const positionOf = (target: number): number => {
    while (index < original.length) {
      const length = fold(original[index]).length
      if (reached + length > target) return index
      reached += length
      index++
    }
    return original.length
  }
  for (let at = plain.indexOf(needle); at >= 0 && hits.length < limit; at = plain.indexOf(needle, at + needle.length)) {
    const start = positionOf(at)
    let end = positionOf(at + needle.length - 1) + 1
    while (end < original.length && (ARABIC_MARKS.test(original[end]) || LATIN_MARKS.test(original[end]))) end++
    hits.push({ start, end })
  }
  return hits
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
