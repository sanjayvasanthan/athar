import { currentPlatform, defaultFonts, defaultHeaderFooter, type Platform } from './defaults'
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

interface BuiltinSpec {
  id: string
  name: string
  description: string
  content: Json
  /** Page numbers at the bottom right. */
  pageNumbers?: boolean
  /** A header shown on the first page only. */
  firstHeader?: Json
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
  }
]

/** Built-in templates use the user's page setup and styles, always in Calibri (Windows) or Carlito (Mac). */
export function builtinTemplates(page: PageSetup, format: NoteFormat, platform: Platform = currentPlatform()): Template[] {
  return BUILTINS.map(({ pageNumbers, firstHeader, ...spec }) => {
    const headerFooter = defaultHeaderFooter(pageNumbers ? 'bottom-right' : 'none')
    if (firstHeader) Object.assign(headerFooter, { differentFirst: true, firstHeader, firstFooter: structuredClone(headerFooter.footer) })
    return {
      ...spec,
      builtin: true,
      page: structuredClone(page),
      format: { ...structuredClone(format), typography: { ...structuredClone(format.typography), ...defaultFonts(platform) } },
      headerFooter,
      updatedAt: 0
    }
  })
}
