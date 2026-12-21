/**
 * Arabic in PDF text layers.
 *
 * Many PDFs (Google Docs and Chrome exports among them) draw Arabic one glyph
 * at a time, in the order the glyphs sit on the line from left to right, and
 * use the shaped "presentation form" of each letter. pdf.js hands those back as
 * separate items, often in reverse reading order, so selecting the text
 * highlights the wrong letters and copying it gives the words backwards
 * ("ملسو هيلع هللا ىلص" for "صلى الله عليه وسلم").
 *
 * fixArabicItems rebuilds each run of Arabic on a line as one item in reading
 * order: the pieces are put in order by where they sit on the page, right to
 * left; a piece holding several letters is turned round when its letter shapes
 * show it was stored backwards; vowel marks go back onto their letters; and
 * presentation forms become ordinary letters, so copying and search work.
 */

export interface TextPiece {
  str: string
  dir: string
  /** [a, b, c, d, x, y] in PDF units, as pdf.js gives it. */
  transform: number[]
  width: number
  height: number
  fontName: string
  hasEOL: boolean
}

const LETTER = /[\u0621-\u064A\u066E-\u06D3\u06D5\u06EE-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE80-\uFEFC]/
const MARKS_ONLY = /^[\s\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\uFC5E-\uFC63\uFE70-\uFE7F]+$/
const MARK = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\uFC5E-\uFC63\uFE70-\uFE7F]/
const NOT_ARABIC = /[A-Za-z0-9\u00C0-\u024F\u1E00-\u1EFF]/
const DIGITS = /[0-9\u0660-\u0669\u06F0-\u06F9]+/g

/** Turn presentation forms (Arabic and Latin ligatures) into ordinary letters. */
export function normalizeForms(text: string): string {
  return text.replace(/[\uFB00-\uFDFF\uFE70-\uFEFF]/g, (form) => {
    const code = form.codePointAt(0)!
    if (code === 0xfeff) return ''
    const plain = form.normalize('NFKC')
    // Vowel-mark forms come out as a space or tatweel plus the mark: keep just the mark.
    return (code >= 0xfe70 && code <= 0xfe7f) || (code >= 0xfc5e && code <= 0xfc63) ? plain.replace(/[\s\u0640]/g, '') : plain
  })
}

// Arabic Presentation Forms-B, U+FE80–U+FEFC: letters come in groups of
// isolated, final (and, for joining letters, initial and medial) shapes.
const GROUPS = [1, 2, 2, 2, 2, 4, 2, 4, 2, 4, 4, 4, 4, 4, 2, 2, 2, 2, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 2, 2, 4, 2, 2, 2, 2]
const FORMS = new Map<number, 0 | 1 | 2 | 3>()
{
  let code = 0xfe80
  for (const size of GROUPS) for (let i = 0; i < size; i++) FORMS.set(code++, i as 0 | 1 | 2 | 3)
}
const ISOLATED = 0
const FINAL = 1
const INITIAL = 2
const MEDIAL = 3
void ISOLATED

/**
 * How strongly the letters say the text is stored backwards: above 0 backwards,
 * below 0 in reading order, 0 when they cannot tell.
 */
export function backwardsEvidence(text: string): number {
  let score = 0
  for (const word of text.split(/[^\u0621-\u064A\u066E-\u06FF\uFB50-\uFDFF\uFE80-\uFEFC]+/)) {
    const letters = [...word]
    if (letters.length < 2) continue
    const first = FORMS.get(letters[0].codePointAt(0)!)
    const last = FORMS.get(letters[letters.length - 1].codePointAt(0)!)
    // A word read in order starts with a letter's initial shape and ends with its final shape.
    if (first === FINAL || first === MEDIAL) score++
    if (first === INITIAL) score--
    if (last === INITIAL || last === MEDIAL) score++
    if (last === FINAL) score--
    const plain = normalizeForms(word)
    // ى and ة only end words; ال starts them.
    if (/^[ىة]/.test(plain)) score++
    if (/[ىة]$/.test(plain)) score--
    if (plain.length >= 3 && plain.startsWith('ال')) score--
    if (plain.length >= 3 && plain.endsWith('لا')) score++
  }
  return score
}

/** Reverse text stored right-to-left on screen, keeping each vowel mark after its letter and numbers the right way round. */
export function reverseArabic(text: string): string {
  const reversed = [...text].reverse()
  let out = ''
  let pending = ''
  for (const char of reversed) {
    if (MARK.test(char)) pending += char
    else {
      out += char + pending
      pending = ''
    }
  }
  out += pending
  return out.replace(DIGITS, (digits) => [...digits].reverse().join(''))
}

/** Glyphs the PDF gives no letter for come through as control characters. */
const UNKNOWN = /^[\u0000-\u0008\u000E-\u001F]+$/
const isMarkPiece = (str: string): boolean => MARKS_ONLY.test(str)
const isLetterPiece = (str: string): boolean => LETTER.test(str) && !isMarkPiece(str)
const isArabicPiece = (str: string): boolean => (LETTER.test(str) || MARKS_ONLY.test(str)) && !NOT_ARABIC.test(str)
const sizeOf = (piece: TextPiece): number => Math.hypot(piece.transform[2], piece.transform[3]) || piece.height || 10
const letterCount = (str: string): number => [...str].filter((char) => LETTER.test(char)).length

interface Run {
  start: number
  pieces: TextPiece[]
}

/**
 * Put the Arabic in a page's text items into reading order (see the top of this file).
 * Items that are not Arabic are returned unchanged apart from ligatures such as ﬁ becoming plain letters.
 */
export function fixArabicItems<T extends TextPiece>(items: T[]): T[] {
  // 1. Find runs of Arabic pieces on one line.
  const runs: Run[] = []
  let current: Run | null = null
  let baseline = 0
  const close = (): void => {
    if (current) {
      // Spaces after the Arabic stay as they are, so the next word keeps its space.
      while (current.pieces.length && current.pieces[current.pieces.length - 1].str.trim() === '') current.pieces.pop()
      if (current.pieces.some((piece) => isLetterPiece(piece.str))) runs.push(current)
    }
    current = null
  }
  items.forEach((item, index) => {
    const arabic = item.str !== '' && isArabicPiece(item.str)
    // Spaces and unknown glyphs can sit inside a run, but do not start one.
    const blank = item.str !== '' && (item.str.trim() === '' || UNKNOWN.test(item.str))
    if (!arabic && !(blank && current)) {
      close()
      return
    }
    const y = item.transform[5]
    const size = sizeOf(item)
    const marksOnly = isMarkPiece(item.str)
    if (current && !blank && Math.abs(y - baseline) > size * (marksOnly ? 1.2 : 0.5)) close()
    if (!current) {
      if (blank) return
      current = { start: index, pieces: [] }
      baseline = y
    } else if (!marksOnly && !blank && current.pieces.every((piece) => !isLetterPiece(piece.str))) {
      baseline = y
    }
    current.pieces.push(item)
    if (item.hasEOL) close()
  })
  close()

  // 2. Which way does this page store its glyphs? Runs of single letters show it.
  let leftToRight = 0
  let rightToLeft = 0
  for (const run of runs) {
    const xs = run.pieces.filter((piece) => isLetterPiece(piece.str)).map((piece) => piece.transform[4])
    for (let i = 1; i < xs.length; i++) {
      if (xs[i] > xs[i - 1] + 0.1) leftToRight++
      else if (xs[i] < xs[i - 1] - 0.1) rightToLeft++
    }
  }
  const pageStoresBackwards = leftToRight > rightToLeft

  // 3. Rebuild each run as one item.
  const replaced = new Map<number, { item: T; length: number }>()
  for (const run of runs) {
    const letters = run.pieces.filter((piece) => isLetterPiece(piece.str))
    // A glyph with no known letter still holds its place, and any vowel over it, so they do not land on a neighbour.
    const bases = run.pieces.filter((piece) => isLetterPiece(piece.str) || (UNKNOWN.test(piece.str) && piece.width > 0.5))
    const marks = run.pieces.filter((piece) => isMarkPiece(piece.str) && piece.str.trim() !== '')
    const parts = bases.map((piece) => {
      let text = UNKNOWN.test(piece.str) ? '' : piece.str
      if (letterCount(text) >= 2) {
        const evidence = backwardsEvidence(text)
        if (evidence > 0 || (evidence === 0 && pageStoresBackwards)) text = reverseArabic(text)
      }
      return { piece, x: piece.transform[4], w: Math.max(0, piece.width), text, unknown: UNKNOWN.test(piece.str) }
    })
    // Vowel marks go back onto the letter they sit over.
    for (const mark of marks) {
      const markX = mark.transform[4] + mark.width / 2
      const holder =
        parts.filter((part) => markX >= part.x - 1 && markX <= part.x + part.w + 1).sort((a, b) => a.w - b.w)[0] ??
        [...parts].sort((a, b) => Math.abs(a.x + a.w / 2 - markX) - Math.abs(b.x + b.w / 2 - markX))[0]
      if (holder && !holder.unknown) holder.text += mark.str.replace(/[\s\u0640]/g, '')
    }
    parts.sort((a, b) => b.x + b.w / 2 - (a.x + a.w / 2))
    let text = ''
    parts.forEach((part, index) => {
      const previous = parts[index - 1]
      if (previous) {
        const gap = previous.x - (part.x + part.w)
        if (gap > sizeOf(part.piece) * 0.2 && !/\s$/.test(text) && !/^\s/.test(part.text)) text += ' '
      }
      text += part.text
    })
    const left = Math.min(...parts.map((part) => part.x))
    const right = Math.max(...parts.map((part) => part.x + part.w))
    const first = letters[0] as T
    const transform = [...first.transform]
    transform[4] = left
    const merged: T = {
      ...first,
      str: normalizeForms(text).replace(/\s+/g, ' ').trim(),
      dir: 'rtl',
      transform,
      width: right - left,
      height: Math.max(...letters.map((piece) => piece.height)),
      hasEOL: run.pieces[run.pieces.length - 1].hasEOL
    }
    const lastIndex = items.indexOf(run.pieces[run.pieces.length - 1] as T)
    replaced.set(run.start, { item: merged, length: lastIndex - run.start + 1 })
  }

  const out: T[] = []
  for (let index = 0; index < items.length; index++) {
    const swap = replaced.get(index)
    if (swap) {
      out.push(swap.item)
      index += swap.length - 1
      continue
    }
    const item = items[index]
    const normal = normalizeForms(item.str)
    out.push(normal === item.str ? item : { ...item, str: normal })
  }
  return out
}
