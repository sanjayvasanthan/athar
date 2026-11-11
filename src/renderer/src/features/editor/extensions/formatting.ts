import { Extension, Mark, mergeAttributes } from '@tiptap/core'
import { ARABIC_FONTS, ENGLISH_FONTS, isArabicFont } from '../../../fonts/fonts'

export type TextDirection = 'ltr' | 'rtl' | null

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    atharFormatting: {
      setFontSize: (size: string | null) => ReturnType
      setFontFamily: (name: string | null) => ReturnType
      /** null = automatic (decided by the first strong character of each paragraph). */
      setDirection: (direction: TextDirection) => ReturnType
      setLineHeight: (value: number | null) => ReturnType
      setParagraphSpacing: (spacing: { before?: number | null; after?: number | null }) => ReturnType
      insertHonorific: (text: string) => ReturnType
    }
  }
}

export const fontSlug = (name: string): string => name.toLowerCase().replace(/\s+/g, '-')

/**
 * Inline font-family for a text run. Arabic fonts replace only the Arabic part
 * of the stack and English fonts only the Latin part, so applying a font to a
 * mixed selection never breaks the other script. The `--ar-*` / `--doc-*`
 * variables are defined on the editor root (see noteStyle.ts).
 */
export function fontFamilyStyle(name: string): string {
  return isArabicFont(name)
    ? `font-family: var(--ar-${fontSlug(name)}), var(--doc-en), var(--doc-fallback)`
    : `font-family: var(--doc-ar), "${name}", var(--doc-fallback)`
}

const KNOWN_FONTS = [...ENGLISH_FONTS.map((font) => font.name), ...ARABIC_FONTS.map((font) => font.name)]
const BLOCK_TYPES = ['paragraph', 'heading']
const LIST_TYPES = ['bulletList', 'orderedList']

/** Font size / family on text runs, and direction / spacing on paragraphs. */
export const Formatting = Extension.create({
  name: 'atharFormatting',

  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize || null,
            renderHTML: (attrs) => (attrs.fontSize ? { style: `font-size: ${attrs.fontSize}` } : {})
          },
          fontFamily: {
            default: null,
            parseHTML: (element) => {
              const tagged = element.getAttribute('data-font')
              if (tagged) return tagged
              const family = element.style.fontFamily
              if (!family) return null
              return KNOWN_FONTS.find((name) => family.toLowerCase().includes(name.toLowerCase())) ?? null
            },
            renderHTML: (attrs) => (attrs.fontFamily ? { 'data-font': attrs.fontFamily, style: fontFamilyStyle(attrs.fontFamily) } : {})
          }
        }
      },
      {
        types: [...BLOCK_TYPES, ...LIST_TYPES],
        attributes: {
          dir: {
            default: null,
            parseHTML: (element) => {
              const dir = element.getAttribute('dir')
              return dir === 'rtl' || dir === 'ltr' ? dir : null
            },
            // "auto" lets a paragraph that starts with Arabic flow right-to-left by itself.
            renderHTML: (attrs) => ({ dir: attrs.dir ?? 'auto' })
          }
        }
      },
      {
        types: BLOCK_TYPES,
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) => (element.style.lineHeight ? Number(element.style.lineHeight) || null : null),
            renderHTML: (attrs) => (attrs.lineHeight ? { style: `line-height: ${attrs.lineHeight}` } : {})
          },
          spaceBefore: {
            default: null,
            parseHTML: (element) => (element.dataset.spaceBefore ? Number(element.dataset.spaceBefore) : null),
            renderHTML: (attrs) => (attrs.spaceBefore != null ? { 'data-space-before': attrs.spaceBefore, style: `margin-top: ${attrs.spaceBefore}pt` } : {})
          },
          spaceAfter: {
            default: null,
            parseHTML: (element) => (element.dataset.spaceAfter ? Number(element.dataset.spaceAfter) : null),
            renderHTML: (attrs) => (attrs.spaceAfter != null ? { 'data-space-after': attrs.spaceAfter, style: `margin-bottom: ${attrs.spaceAfter}pt` } : {})
          }
        }
      }
    ]
  },

  addCommands() {
    return {
      setFontSize:
        (size) =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontSize: size }).removeEmptyTextStyle().run(),
      setFontFamily:
        (name) =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontFamily: name }).removeEmptyTextStyle().run(),
      setDirection:
        (direction) =>
        ({ commands }) => {
          for (const type of [...BLOCK_TYPES, ...LIST_TYPES]) commands.updateAttributes(type, { dir: direction })
          return true
        },
      setLineHeight:
        (value) =>
        ({ commands }) => {
          for (const type of BLOCK_TYPES) commands.updateAttributes(type, { lineHeight: value })
          return true
        },
      setParagraphSpacing:
        (spacing) =>
        ({ commands }) => {
          const attrs: Record<string, number | null> = {}
          if (spacing.before !== undefined) attrs.spaceBefore = spacing.before
          if (spacing.after !== undefined) attrs.spaceAfter = spacing.after
          for (const type of BLOCK_TYPES) commands.updateAttributes(type, attrs)
          return true
        },
      insertHonorific:
        (text) =>
        ({ state, chain }) => {
          // Insert at the end of the selection so that nothing is ever replaced,
          // with a separating space when the preceding character needs one.
          const { to, $to } = state.selection
          const before = $to.parent.isTextblock ? $to.parent.textBetween(Math.max(0, $to.parentOffset - 1), $to.parentOffset, undefined, '￼') : ''
          const needsSpace = before !== '' && !/[\s(\[“"‘'«]/.test(before)
          return chain()
            .focus()
            .setTextSelection(to)
            .insertContent([
              ...(needsSpace ? [{ type: 'text', text: ' ' }] : []),
              { type: 'text', text, marks: [{ type: 'honorific' }] }
            ])
            .unsetMark('honorific')
            .run()
        }
    }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Alt-r': () => this.editor.commands.setDirection('rtl'),
      'Mod-Alt-l': () => this.editor.commands.setDirection('ltr')
    }
  }
})

/**
 * Marks an inserted honorific (رحمه الله, ﷺ …). The phrase is isolated as a
 * right-to-left run so it keeps its word order inside English sentences, and
 * its size can be tuned for the whole note from the document settings.
 */
export const Honorific = Mark.create({
  name: 'honorific',
  inclusive: false,
  parseHTML() {
    return [{ tag: 'span.honorific' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'honorific', dir: 'rtl', lang: 'ar' }), 0]
  }
})
