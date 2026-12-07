import { Fragment, Slice } from '@tiptap/pm/model'

// Arabic letters, and the vowel marks (ḥarakāt) written over and under them.
const LETTER = '\u0621-\u063A\u0641-\u064A\u066E-\u06D3\u06FA-\u06FF'
const MARK = '\u064B-\u065F\u0670'

/**
 * The name of Allah written without its marks: الله, لله, بالله, والله, تالله, فالله, اللهم …
 * Many Arabic fonts (Amiri, Traditional Arabic, Scheherazade, the fonts Google Docs uses for Arabic)
 * draw the shadda and the small upright alif over the name by themselves, so the marks seem to be
 * part of the text. Fonts such as Calibri and Arial draw only the letters that are really there.
 */
const BARE_NAME = new RegExp(`(^|[^${LETTER}${MARK}])((?:[وفبت][${MARK}]*)?(?:ا[${MARK}]*)?لل)(ه)(?=[${MARK}]*(?:م[${MARK}]*)?(?:$|[^${LETTER}${MARK}]))`, 'g')

/** Write the shadda and small alif into the name of Allah wherever it has no marks, so every font shows them. */
export function withAllahMarks(text: string): string {
  return text.replace(BARE_NAME, '$1$2ّٰ$3')
}

function mapText(fragment: Fragment, change: (text: string) => string): Fragment {
  const nodes: import('@tiptap/pm/model').Node[] = []
  fragment.forEach((node) => {
    if (node.isText) {
      const text = change(node.text ?? '')
      nodes.push(text === node.text ? node : node.type.schema.text(text, node.marks))
    } else nodes.push(node.copy(mapText(node.content, change)))
  })
  return Fragment.fromArray(nodes)
}

/** Pasted text with the marks written into the name of Allah (see withAllahMarks). */
export function pasteWithAllahMarks(slice: Slice): Slice {
  return new Slice(mapText(slice.content, withAllahMarks), slice.openStart, slice.openEnd)
}
