import { ALLAH, currentPlatform, defaultFonts, defaultHeaderFooter, type Platform } from './defaults'
import type { NoteFormat, PageSetup, Template } from './types'

/** Small helpers for building ProseMirror JSON by hand. */
type Json = Record<string, unknown>
const text = (value: string, marks?: string[]): Json => ({
  type: 'text',
  text: value,
  ...(marks ? { marks: marks.map((type) => ({ type })) } : {})
})
const p = (value = '', attrs: Json = {}): Json => ({
  type: 'paragraph',
  attrs,
  ...(value ? { content: [text(value)] } : {})
})
const hr = (): Json => ({ type: 'horizontalRule' })
const doc = (...content: Json[]): Json => ({ type: 'doc', content })

// ───────── Richer pieces for the study-notes templates ─────────

/** Colours used in students' notes: the teacher's words, other comments, the Qur'an and quotations, and verse text. */
const BLUE = '#1f5ca8'
const GREEN = '#38761d'
const RED = '#c00000'
const PURPLE = '#674ea7'
const GREY = '#7f7f7f'
const HIGHLIGHT_BLUE = '#cfe2f3'
const HIGHLIGHT_GREEN = '#d9ead3'
const BOX_GREY = '#f2f2f2'
const BOX_PINK = '#fce8e8'
const BAR_GREY = '#666666'

interface Style {
  bold?: boolean
  italic?: boolean
  color?: string
  size?: string
  highlight?: string
  honorific?: boolean
}
/** A run of text with any of the styles above. */
const t = (value: string, style: Style = {}): Json => {
  const marks: Json[] = []
  if (style.bold) marks.push({ type: 'bold' })
  if (style.italic) marks.push({ type: 'italic' })
  if (style.color || style.size) marks.push({ type: 'textStyle', attrs: { ...(style.color ? { color: style.color } : {}), ...(style.size ? { fontSize: style.size } : {}) } })
  if (style.highlight) marks.push({ type: 'highlight', attrs: { color: style.highlight } })
  if (style.honorific) marks.push({ type: 'honorific' })
  return { type: 'text', text: value, ...(marks.length ? { marks } : {}) }
}
/** A paragraph; empty runs are left out (the editor does not allow empty text). */
const para = (runs: Json[], attrs: Json = {}): Json => {
  const content = runs.filter((run) => run.type !== 'text' || run.text !== '')
  return { type: 'paragraph', attrs, ...(content.length ? { content } : {}) }
}
const justified = (...runs: Json[]): Json => para(runs, { textAlign: 'justify' })
const centered = (...runs: Json[]): Json => para(runs, { textAlign: 'center' })
const arabic = (value: string, attrs: Json = {}, style: Style = {}): Json => para([t(value, style)], { dir: 'rtl', ...attrs })
const blank = (): Json => ({ type: 'paragraph' })
/** Level 1 = Title, 2 = Heading 1, 3 = Heading 2, 4 = Heading 3. */
const heading = (level: 1 | 2 | 3 | 4, ...runs: Json[]): Json => ({ type: 'heading', attrs: { level }, content: runs })
const box = (color: string, ...content: Json[]): Json => ({ type: 'callout', attrs: { color, ruled: true }, content })
const footnote = (...runs: Json[]): Json => ({ type: 'footnote', content: runs })
const contents = (): Json => ({ type: 'tableOfContents', attrs: { style: 'numbers' } })
const pageBreak = (): Json => ({ type: 'pageBreak' })
const bullets = (...items: Json[][]): Json => ({ type: 'bulletList', content: items.map((runs) => ({ type: 'listItem', content: [para(runs)] })) })
const numbered = (...items: Json[][]): Json => ({ type: 'orderedList', attrs: { start: 1 }, content: items.map((runs) => ({ type: 'listItem', content: [para(runs)] })) })
const quotation = (kind: 'quran' | 'hadith' | 'scholar', arabicText: string, translation: Json[], reference: string): Json => ({
  type: 'islamicBlock',
  attrs: { kind, frame: null, meta: {} },
  content: [
    { type: 'ibArabic', content: [text(arabicText)] },
    { type: 'ibTranslation', content: translation },
    { type: 'ibRef', ...(reference ? { content: [text(reference)] } : {}) }
  ]
})
interface Cell {
  runs: Json[]
  header?: boolean
  background?: string
  colspan?: number
  align?: 'center'
}
const cell = ({ runs, header, background, colspan, align }: Cell): Json => ({
  type: header ? 'tableHeader' : 'tableCell',
  attrs: { colspan: colspan ?? 1, rowspan: 1, ...(background ? { background } : {}) },
  content: [para(runs, align ? { textAlign: align } : {})]
})
const table = (...rows: Cell[][]): Json => ({ type: 'table', content: rows.map((row) => ({ type: 'tableRow', content: row.map(cell) })) })
/** A dark grey bar across a table, naming the section below it. */
const barRow = (label: string, columns: number): Cell[] => [{ runs: [t(label, { color: '#ffffff', bold: true })], header: true, background: BAR_GREY, colspan: columns, align: 'center' }]

const honorific = (phrase: string): Json => t(phrase, { honorific: true })
const hafizahullah = (): Json => honorific(`حفظه ${ALLAH}`)
const sallallahu = (): Json => honorific('ﷺ')
/** “Shaykh [name] حفظه الله said: …” with the teacher's words in blue. */
const teacherSaid = (words: string, prefix = '', footnoteRuns?: Json[]): Json =>
  justified(
    ...(prefix ? [t(prefix, { bold: true }), t(' ')] : []),
    t('Shaykh [name] '),
    hafizahullah(),
    t(' said: '),
    t(words, { color: BLUE }),
    ...(footnoteRuns ? [footnote(...footnoteRuns)] : [])
  )
/** “Ustadh [name] حفظه الله added: …” in green, for another teacher's or a student's comment. */
const otherSaid = (words: string, verb = 'added', highlight?: string): Json =>
  justified(t('Ustadh [name] '), hafizahullah(), t(` ${verb}: `), t(words, { color: GREEN, highlight }))
const sideComment = (words: string): Json[] => [t('Ustadh [name] '), hafizahullah(), t(' added: '), t(words, { color: GREEN })]

/** The opening page: the Basmalah, the contents (filled in from the headings) and the details of the lessons. */
const openingPage = (): Json[] => [
  // Written out in letters: the single ﷽ character is missing from most fonts, Calibri included.
  para([t(`بِسْمِ ${ALLAH} الرَّحْمٰنِ الرَّحِيمِ`, { size: '22pt' })], { dir: 'rtl', textAlign: 'center' }),
  blank(),
  contents(),
  blank(),
  box(
    BOX_GREY,
    centered(t('Notes on [Book title]', { bold: true }), t(' — '), t('اسم الكتاب', { bold: true })),
    centered(t('Explained by Shaykh [name] '), hafizahullah()),
    centered(t('Recordings: [link]  |  PDF of the book: [link]', { color: GREY })),
    centered(t('Questions about these notes, or found a mistake? Contact: [email or group]', { color: GREY, italic: true })),
    centered(t('Key: ', { bold: true }), t('the teacher’s words', { color: BLUE }), t('  ·  '), t('comments added by others', { color: GREEN }), t('  ·  '), t('the Qur’an and quotations', { color: RED }), t('  ·  '), t('key points', { highlight: HIGHLIGHT_BLUE })),
    centered(t('[S]', { bold: true }), t(' = summarised, not word for word', { color: GREY }))
  ),
  pageBreak()
]

/** The style the study-notes templates use: headings and Qur’an / ḥadīth / scholar blocks as in the students' notes. */
function studyFormat(format: NoteFormat): NoteFormat {
  const [title, h1, h2, h3] = format.headings
  return {
    ...format,
    headings: [
      { ...title, sizePt: 18, bold: true, underline: false, italic: false, color: '#000000', align: 'center' },
      { ...h1, sizePt: 14, bold: true, underline: false, italic: false, color: '#000000', align: 'center' },
      { ...h2, sizePt: 12, bold: true, underline: false, italic: false, color: '#000000', align: 'start' },
      { ...h3, sizePt: 11, bold: true, underline: false, italic: false, color: '#000000', align: 'start' }
    ],
    components: {
      quran: { ...format.components.quran, arabicColor: RED, translationColor: RED, translationItalic: false, referenceColor: '#000000', referenceItalic: false, referenceInline: true, frame: 'plain' },
      hadith: { ...format.components.hadith, arabicAlign: 'center', arabicColor: '#000000', translationColor: BLUE, translationItalic: false, referenceColor: '#000000', referenceItalic: false, referenceInline: true, frame: 'plain' },
      scholar: { ...format.components.scholar, arabicAlign: 'center', arabicColor: RED, translationColor: RED, translationItalic: false, referenceColor: '#000000', referenceItalic: false, referenceInline: true, frame: 'plain' }
    }
  }
}

interface BuiltinSpec {
  id: string
  name: string
  description: string
  content: Json
  /** Page numbers at the bottom right. */
  pageNumbers?: boolean
  /** A header shown on the first page only. */
  firstHeader?: Json
  /** Changes to the user's default styles that the template needs. */
  format?: (format: NoteFormat) => NoteFormat
}

const BUILTINS: BuiltinSpec[] = [
  {
    id: 'builtin-blank',
    name: 'Blank note',
    description: 'An empty page with your default formatting.',
    content: doc(p())
  },
  {
    id: 'builtin-lesson',
    name: 'Lesson notes',
    description: 'Book title, teacher, and links to the lecture videos and PDF above a line, on numbered pages.',
    // The title block is a header on the first page only (Different first page), so it does not repeat.
    content: doc(p()),
    firstHeader: doc(
      { type: 'paragraph', attrs: { textAlign: 'center' }, content: [{ type: 'text', text: 'Book Title', marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { fontSize: '14pt' } }] }] },
      p('Taught by Ustadh/Shaykh', { textAlign: 'center' }),
      p('Lecture Videos | PDF', { textAlign: 'center' }),
      hr()
    ),
    pageNumbers: true
  },
  {
    id: 'builtin-explanation',
    name: 'Explanation notes',
    description: 'For any book explained by a teacher: a contents page with the Basmalah, then each chapter with the author’s words in a lined box, a summary, and topics where the teacher’s words are blue, other comments green and the Qur’an red.',
    format: studyFormat,
    pageNumbers: true,
    content: doc(
      ...openingPage(),
      heading(1, t('[Book title] '), t('اسم الكتاب')),
      heading(2, t('[Chapter title]')),
      box(
        BOX_GREY,
        para([t('النص: ', { color: RED }), t('اكتب كلام المؤلف (المتن) هنا.')], { dir: 'rtl', textAlign: 'right' }),
        justified(t('The text: ', { color: RED }), t('Write the author’s words (the matn) in Arabic above, and their translation here.'))
      ),
      heading(3, t('Summary')),
      justified(t('Sum up this chapter in a few lines, in your own words.', { color: RED })),
      blank(),
      heading(3, t('[Topic heading]')),
      teacherSaid('“Write what the teacher said about this point.”', '', sideComment('a comment from another teacher, in green, sits at the foot of the page.')),
      blank(),
      heading(3, t('[Topic heading]')),
      justified(
        t('[S] ', { bold: true }),
        t('Shaykh [name] '),
        hafizahullah(),
        t(' said: '),
        t('A summary of what the teacher explained, with ', { color: BLUE }),
        t('the key sentence highlighted', { color: BLUE, highlight: HIGHLIGHT_BLUE }),
        t(' so it stands out when you revise.', { color: BLUE })
      ),
      otherSaid('Another teacher’s explanation of the same point.', 'said', undefined),
      blank(),
      heading(3, t('Evidence from the Qur’an')),
      justified(t('Allāh said:')),
      quotation('quran', 'اكتب الآية هنا', [t('“Write the meaning of the āyah here.”')], '[Qur’an sūrah:āyah]'),
      teacherSaid('Explain what the āyah shows.'),
      blank(),
      heading(3, t('Evidence from the Sunnah')),
      box('#ffffff', quotation('hadith', 'اكتب نص الحديث هنا', [t('[Companion] narrated that the Prophet '), sallallahu(), t(' said: “Write the meaning of the ḥadīth here.”')], '[Collection and number]')),
      blank(),
      heading(3, t('Reply to: “[State the doubt]”')),
      teacherSaid('Write how the teacher answered it.'),
      blank(),
      heading(3, t('A Saying of the Scholars')),
      box(BOX_PINK, quotation('scholar', 'اكتب قول العالم هنا', [t('“Write the meaning of the scholar’s words here.”')], '[Scholar, book]')),
      blank(),
      heading(3, t('Points to Remember')),
      bullets([t('A short point to memorise.')], [t('Another point, with '), t('its key words', { bold: true }), t(' in bold.')], [t('Books to read next, or a question to ask the teacher.')]),
      blank()
    )
  },
  {
    id: 'builtin-verses',
    name: 'Verse-by-verse notes',
    description: 'For a poem or short text studied a few lines at a time: each group of verses in a lined box with the Arabic above its numbered translation, then the explanation of each term, and the whole text at the end.',
    format: studyFormat,
    pageNumbers: true,
    content: doc(
      ...openingPage(),
      heading(2, t('The Teacher’s Introduction')),
      heading(3, t('[Topic heading]')),
      justified(t('Summary - ', { bold: true }), t('Shaykh [name] '), hafizahullah(), t(' said: '), t('About this field of knowledge, the author and the book.', { color: BLUE })),
      blank(),
      heading(2, t('[Section title] (Verses 1–2)')),
      box(
        BOX_GREY,
        arabic('١ - اكتب البيت الأول هنا', { textAlign: 'center' }, { color: PURPLE }),
        centered(t('1. '), t('The literal meaning of the first verse', { color: PURPLE }), t(' (with words you added to explain it in grey).', { color: GREY })),
        blank(),
        arabic('٢ - اكتب البيت الثاني هنا', { textAlign: 'center' }, { color: PURPLE }),
        centered(t('2. '), t('The literal meaning of the second verse', { color: PURPLE }), t('.'))
      ),
      heading(3, t('Brief Comments')),
      justified(t('What the teacher said about the wording of these verses.')),
      blank(),
      heading(3, t('[Term] - '), t('المصطلح')),
      teacherSaid('The definition of the term, and what it means.', '[S]'),
      blank(),
      otherSaid('A simpler way to put the same definition.', 'said', HIGHLIGHT_GREEN),
      blank(),
      heading(4, t('[A smaller point under the term]')),
      teacherSaid('An example that makes the definition clear.', '[S]'),
      blank(),
      heading(3, t('Comparing the Terms')),
      table(
        [{ runs: [t('Term', { bold: true })], header: true, align: 'center' }, { runs: [t('Meaning', { bold: true })], header: true, align: 'center' }, { runs: [t('Example', { bold: true })], header: true, align: 'center' }],
        [{ runs: [t('[Term]')] }, { runs: [t('')] }, { runs: [t('')] }],
        [{ runs: [t('[Term]')] }, { runs: [t('')] }, { runs: [t('')] }]
      ),
      blank(),
      heading(2, t('[Section title] (Verses 3–4)')),
      box(
        BOX_GREY,
        arabic('٣ - اكتب البيت هنا', { textAlign: 'center' }, { color: PURPLE }),
        centered(t('3. '), t('The meaning of the verse.', { color: PURPLE })),
        blank(),
        arabic('٤ - اكتب البيت هنا', { textAlign: 'center' }, { color: PURPLE }),
        centered(t('4. '), t('The meaning of the verse.', { color: PURPLE }))
      ),
      heading(3, t('[Term] - '), t('المصطلح')),
      teacherSaid('The explanation of this term.', '[S]'),
      blank(),
      pageBreak(),
      heading(1, t('The Full Text '), t('المتن')),
      centered(t('[Name of the poem in English]', { italic: true })),
      box(
        BOX_GREY,
        arabic('١ - البيت الأول', { textAlign: 'center' }),
        centered(t('1. The meaning of the first verse.')),
        blank(),
        arabic('٢ - البيت الثاني', { textAlign: 'center' }),
        centered(t('2. The meaning of the second verse.'))
      ),
      blank()
    )
  },
  {
    id: 'builtin-review',
    name: 'Review sheet',
    description: 'For revising any book: a table of its terms with their meanings and proofs under grey section bars, the main points side by side, points to memorise and questions to test yourself.',
    format: studyFormat,
    pageNumbers: true,
    content: doc(
      heading(1, t('Review: [Book title] '), t('اسم الكتاب')),
      centered(t('Explained by Shaykh [name] '), hafizahullah()),
      blank(),
      heading(3, t('Key Terms')),
      table(
        barRow('[Section of the book]', 3),
        [{ runs: [t('Term', { bold: true })], align: 'center' }, { runs: [t('Meaning', { bold: true })], align: 'center' }, { runs: [t('Proof or example', { bold: true })], align: 'center' }],
        [{ runs: [t('[Term] - المصطلح')] }, { runs: [t('')] }, { runs: [t('')] }],
        [{ runs: [t('[Term] - المصطلح')] }, { runs: [t('')] }, { runs: [t('')] }],
        [{ runs: [t('')] }, { runs: [t('')] }, { runs: [t('')] }],
        barRow('[Next section]', 3),
        [{ runs: [t('Term', { bold: true })], align: 'center' }, { runs: [t('Meaning', { bold: true })], align: 'center' }, { runs: [t('Proof or example', { bold: true })], align: 'center' }],
        [{ runs: [t('[Term] - المصطلح')] }, { runs: [t('')] }, { runs: [t('')] }],
        [{ runs: [t('')] }, { runs: [t('')] }, { runs: [t('')] }]
      ),
      blank(),
      heading(3, t('[Three Points Side by Side]')),
      table(
        [
          { runs: [t('The first point', { color: BLUE, bold: true }), t(' in a sentence or two.', { color: BLUE })], background: '#e8eef5' },
          { runs: [t('The second point', { color: BLUE, bold: true }), t(' in a sentence or two.', { color: BLUE })], background: '#e8eef5' },
          { runs: [t('The third point', { color: BLUE, bold: true }), t(' in a sentence or two.', { color: BLUE })], background: '#e8eef5' }
        ],
        [{ runs: [t('Proof: [reference]')], background: '#e8eef5' }, { runs: [t('Proof: [reference]')], background: '#e8eef5' }, { runs: [t('Proof: [reference]')], background: '#e8eef5' }],
        [{ runs: [t('Allāh said: '), t('“The āyah that proves these points.”', { color: RED }), t(' [Qur’an sūrah:āyah]')], colspan: 3 }]
      ),
      blank(),
      heading(3, t('Points to Memorise')),
      numbered([t('[Point]')], [t('[Point]')], [t('[Point]')]),
      blank(),
      heading(3, t('Test Yourself')),
      numbered([t('[Question]')], [t('[Question]')], [t('[Question]')]),
      box(BOX_GREY, justified(t('Answers: ', { bold: true }), t('write your answers here, then check them against your notes.', { color: GREY }))),
      blank()
    )
  }
]

/** Built-in templates use the user's page setup and styles, always in Calibri (Windows) or Carlito (Mac). */
export function builtinTemplates(page: PageSetup, format: NoteFormat, platform: Platform = currentPlatform()): Template[] {
  return BUILTINS.map(({ pageNumbers, firstHeader, format: adjust, ...spec }) => {
    const headerFooter = defaultHeaderFooter(pageNumbers ? 'bottom-right' : 'none')
    if (firstHeader) Object.assign(headerFooter, { differentFirst: true, firstHeader, firstFooter: structuredClone(headerFooter.footer) })
    const base: NoteFormat = { ...structuredClone(format), typography: { ...structuredClone(format.typography), ...defaultFonts(platform) } }
    return {
      ...spec,
      builtin: true,
      page: structuredClone(page),
      format: adjust ? adjust(base) : base,
      headerFooter,
      updatedAt: 0
    }
  })
}
