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
const h = (level: number, value: string): Json => ({ type: 'heading', attrs: { level }, content: [text(value)] })
const li = (value = ''): Json => ({ type: 'listItem', content: [p(value)] })
const bullets = (...items: string[]): Json => ({ type: 'bulletList', content: items.map(li) })
const numbered = (...items: string[]): Json => ({ type: 'orderedList', content: items.map(li) })
const hr = (): Json => ({ type: 'horizontalRule' })
const block = (kind: 'quran' | 'hadith' | 'scholar'): Json => ({
  type: 'islamicBlock',
  attrs: { kind },
  content: [{ type: 'ibArabic' }, { type: 'ibTranslation' }, { type: 'ibRef' }]
})
const doc = (...content: Json[]): Json => ({ type: 'doc', content })

interface BuiltinSpec {
  id: string
  name: string
  description: string
  content: Json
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
    description: 'Title, teacher, and headed sections with bullet points for notes taken in a class or lecture series.',
    content: doc(
      h(1, 'LESSON TITLE'),
      p('Taught by …', { textAlign: 'center' }),
      hr(),
      h(2, 'Introduction'),
      h(3, 'Topic'),
      p('Opening statement or definition'),
      bullets('First point', 'Second point'),
      h(3, 'Evidences'),
      block('quran'),
      block('hadith'),
      h(3, 'Benefits'),
      numbered('', '')
    )
  },
  {
    id: 'builtin-book',
    name: 'Book study (sharḥ)',
    description: 'Follow a text and its explanation: the matn, the scholar’s commentary, and your own benefits.',
    content: doc(
      h(1, 'BOOK TITLE'),
      p('Author · Explained by …', { textAlign: 'center' }),
      hr(),
      h(2, 'About the text'),
      bullets('Author:', 'Explainer:', 'Edition / print:'),
      h(2, 'Chapter 1'),
      h(3, 'Text (matn)'),
      block('scholar'),
      h(3, 'Explanation'),
      bullets('', ''),
      h(3, 'Benefits'),
      numbered('', '')
    )
  },
  {
    id: 'builtin-tafsir',
    name: 'Qur’an tafsīr notes',
    description: 'An āyah with its translation, word meanings, tafsīr and derived benefits.',
    content: doc(
      h(1, 'SŪRAH — ĀYĀT'),
      hr(),
      h(2, 'Āyah'),
      block('quran'),
      h(3, 'Meanings of the words'),
      bullets('', ''),
      h(3, 'Tafsīr'),
      p(),
      block('scholar'),
      h(3, 'Benefits and rulings'),
      numbered('', '')
    )
  },
  {
    id: 'builtin-hadith',
    name: 'Ḥadīth study',
    description: 'A ḥadīth with its source, narrator, vocabulary, explanation and benefits.',
    content: doc(
      h(1, 'ḤADĪTH'),
      hr(),
      block('hadith'),
      h(3, 'The narrator'),
      p(),
      h(3, 'Vocabulary'),
      bullets('', ''),
      h(3, 'Explanation'),
      p(),
      h(3, 'Benefits'),
      numbered('', '')
    )
  }
]

export function builtinTemplates(page: PageSetup, format: NoteFormat): Template[] {
  return BUILTINS.map((spec) => ({
    ...spec,
    builtin: true,
    page: structuredClone(page),
    format: structuredClone(format),
    updatedAt: 0
  }))
}
